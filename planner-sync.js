/* 학습계획(Dayly) 연동
 * 두 사이트가 같은 주소(ohan9i.github.io)를 쓰므로, 같은 브라우저에서 학습계획에 로그인해 두면
 * 그 로그인 정보를 그대로 사용한다. 시험을 마치면 그날 날짜에 완료된 계획으로 기록한다.
 * 서버 주소와 공개 키(publishable key)는 학습계획 사이트의 배포 파일에서 읽어 온다.
 */
(function () {
  'use strict';
  const PLANNER_PATH = '/dayly-study/';
  const CONF_KEY = 'fq-planner-conf-v1';
  const SDK = 'vendor/supabase-js-2.120.0.js';
  const DETAILS_PREFIX = 'dayly:details:v2:';

  function sessionKey() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (/^sb-[a-z0-9]+-auth-token$/.test(k)) return k;
      }
    } catch (e) {}
    return null;
  }
  function storedUser() {
    const k = sessionKey(); if (!k) return null;
    try { const v = JSON.parse(localStorage.getItem(k)); return v && (v.user || (v.currentSession && v.currentSession.user)) || null; } catch (e) { return null; }
  }

  async function discoverConfig() {
    try { const c = JSON.parse(localStorage.getItem(CONF_KEY)); if (c && c.url && c.key) return c; } catch (e) {}
    const html = await (await fetch(PLANNER_PATH, { cache: 'no-cache' })).text();
    const srcs = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map(m => new URL(m[1], location.origin + PLANNER_PATH).href);
    let url = null, key = null;
    for (const s of srcs) {
      const js = await (await fetch(s)).text();
      url = url || (js.match(/https:\/\/[a-z0-9]{10,40}\.supabase\.co/) || [])[0];
      key = key || (js.match(/sb_publishable_[A-Za-z0-9_\-]{10,}/) || [])[0];
      if (!key) {
        for (const m of js.matchAll(/eyJ[A-Za-z0-9_\-]+\.eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/g)) {
          try { const p = JSON.parse(atob(m[0].split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); if (p.role === 'anon') { key = m[0]; break; } } catch (e) {}
        }
      }
      if (url && key) break;
    }
    if (!url || !key) throw new Error('학습계획 서버 정보를 찾지 못했어요.');
    const c = { url, key };
    try { localStorage.setItem(CONF_KEY, JSON.stringify(c)); } catch (e) {}
    return c;
  }

  let clientPromise = null;
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = SDK; s.onload = res; s.onerror = () => rej(new Error('연동 도구를 불러오지 못했어요.')); document.head.appendChild(s); });
  }
  function client() {
    if (!clientPromise) clientPromise = (async () => { const c = await discoverConfig(); await loadSdk(); return window.supabase.createClient(c.url, c.key); })();
    clientPromise.catch(() => { clientPromise = null; });
    return clientPromise;
  }

  async function workspace(sb, uid) {
    const r = await sb.from('workspaces').select('id,name,owner_id').order('created_at');
    if (r.error) throw r.error;
    const list = r.data || [];
    let remembered = ''; try { remembered = localStorage.getItem('dayly.workspace.' + uid) || ''; } catch (e) {}
    return list.find(x => x.id === remembered) || list.find(x => x.owner_id === uid) || list[0] || null;
  }

  const localDate = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // 시험 결과 한 번을 완료된 계획으로 저장한다.
  async function record(r) {
    const sb = await client();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('학습계획에 로그인되어 있지 않아요.');
    const uid = session.user.id;
    const space = await workspace(sb, uid);
    if (!space) throw new Error('기록할 학습계획 공간이 없어요.');
    const title = ('영단어 ' + r.label + ' (' + r.score + '/' + r.total + ')').slice(0, 150);
    const wrong = r.wrong.join(', ');
    const items = [
      '맞힘 ' + r.score + '개, 틀림 ' + (r.total - r.score) + '개 (' + r.pct + '%)',
      r.mode + ', ' + r.total + '문제' + (r.partial ? ', 중간에 그만둠' : ''),
      r.wrong.length ? ('틀린 단어: ' + (wrong.length > 900 ? wrong.slice(0, 900) + ' 외' : wrong)) : '틀린 단어 없음',
    ];
    const id = crypto.randomUUID();
    let ins = await sb.from('tasks').insert({ id, title, date: localDate(), details: DETAILS_PREFIX + JSON.stringify(items), detail_items: items, workspace_id: space.id, created_by: uid });
    if (ins.error && ['PGRST204', '42703'].includes(ins.error.code))
      ins = await sb.from('tasks').insert({ id, title, date: localDate(), details: DETAILS_PREFIX + JSON.stringify(items), workspace_id: space.id, created_by: uid });
    if (ins.error) throw new Error(ins.error.message);
    const done = await sb.rpc('set_task_completion', { p_task_id: id, p_workspace_id: space.id, p_completed: true });
    if (done.error) throw new Error('기록은 했지만 완료 표시는 못 했어요: ' + done.error.message);
    return { space: space.name };
  }

  window.PlannerSync = {
    loggedIn: () => !!sessionKey(),
    email: () => { const u = storedUser(); return u && u.email || ''; },
    plannerUrl: location.origin + PLANNER_PATH,
    record,
  };
})();
