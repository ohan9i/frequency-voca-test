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

  const ENGLISH = '[영어]';
  const PROGRESS_PREFIX = 'dayly:progress:v1:';

  // 학습계획 서버(private.task_progress)와 같은 규칙으로 세부 항목과 그 id를 읽는다.
  function itemsOf(t) {
    if (typeof t.details === 'string' && t.details.startsWith(PROGRESS_PREFIX)) {
      try {
        const p = JSON.parse(t.details.slice(PROGRESS_PREFIX.length));
        if (p && Array.isArray(p.items)) {
          const texts = p.items.map(x => x.text);
          if (!Array.isArray(t.detail_items) || JSON.stringify(t.detail_items) === JSON.stringify(texts))
            return p.items.map(x => ({ id: x.id, text: x.text }));
        }
      } catch (e) {}
    }
    let texts = Array.isArray(t.detail_items) ? t.detail_items : null;
    if (!texts && typeof t.details === 'string' && t.details.startsWith(DETAILS_PREFIX)) {
      try { texts = JSON.parse(t.details.slice(DETAILS_PREFIX.length)); } catch (e) { texts = null; }
    }
    if (!texts) texts = String(t.details || '').split(/\r\n|\r|\n/);
    const out = [];
    texts.forEach((v, i) => { if (String(v).trim()) out.push({ id: t.id + '-detail-' + i, text: String(v).trim() }); });
    return out;
  }

  async function newEnglishTask(sb, space, uid, date, line) {
    const id = crypto.randomUUID(); const items = [line];
    let ins = await sb.from('tasks').insert({ id, title: ENGLISH, date, details: DETAILS_PREFIX + JSON.stringify(items), detail_items: items, workspace_id: space.id, created_by: uid });
    if (ins.error && ['PGRST204', '42703'].includes(ins.error.code))
      ins = await sb.from('tasks').insert({ id, title: ENGLISH, date, details: DETAILS_PREFIX + JSON.stringify(items), workspace_id: space.id, created_by: uid });
    if (ins.error) throw new Error(ins.error.message);
    return id;
  }

  // 그날의 [영어] 계획 아래에 세부 항목 한 줄을 추가하고 체크한다.
  // 그날 [영어] 계획이 없거나 고칠 권한이 없으면 [영어] 계획을 새로 만든다.
  async function addLine(sb, space, uid, date, line) {
    const found = await sb.from('tasks').select('id,title,date,details,detail_items,created_by,created_at')
      .eq('workspace_id', space.id).eq('date', date).is('deleted_at', null).order('created_at');
    if (found.error) throw new Error(found.error.message);
    const english = (found.data || []).filter(t => String(t.title).trim() === ENGLISH);
    let taskId = null, detailId = null, created = false;
    for (const t of english) {
      const items = itemsOf(t);
      const nid = t.id + '-vocab-' + Date.now();
      const up = await sb.rpc('update_task_content', { p_task_id: t.id, p_workspace_id: space.id, p_title: t.title, p_date: t.date,
        p_items: items.concat([{ id: nid, text: line }]), p_request_id: null });
      if (!up.error) { taskId = t.id; detailId = nid; break; }
      if (up.error.code !== '42501') throw new Error(up.error.message);
    }
    if (!taskId) {
      taskId = await newEnglishTask(sb, space, uid, date, line);
      detailId = taskId + '-detail-0'; created = true;
    }
    const done = await sb.rpc('set_task_completion', { p_task_id: taskId, p_workspace_id: space.id, p_completed: true, p_detail_id: detailId });
    if (done.error) throw new Error('기록은 했지만 체크 표시는 못 했어요: ' + done.error.message);
    return created;
  }

  async function signedIn() {
    const sb = await client();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('학습계획에 로그인되어 있지 않아요.');
    return { sb, uid: session.user.id };
  }

  // 시험 결과를 오늘 [영어] 계획 아래 "DAY3 test 38/42"로 적는다.
  async function record(r) {
    const { sb, uid } = await signedIn();
    const space = await workspace(sb, uid);
    if (!space) throw new Error('기록할 학습계획 공간이 없어요.');
    const line = r.label + ' test ' + r.score + '/' + r.total;
    const created = await addLine(sb, space, uid, localDate(), line);
    return { space: space.name, line, created };
  }

  // 예전 방식("영단어 Day 2 (5/42)" 계획)으로 적힌 기록을 새 방식으로 옮긴다.
  // 같은 날짜의 [영어] 아래에 줄을 추가한 뒤, 예전 계획은 휴지통으로 보낸다(설정에서 복원 가능).
  const OLD = /^영단어 (?:Day (\d+)( 다시 풀기| 틀린 단어| 남은 단어)?|(오답 노트)) \((\d+)\/(\d+)\)$/;
  async function migrateOld() {
    const { sb, uid } = await signedIn();
    const r = await sb.from('tasks').select('id,title,date,workspace_id,created_at').eq('created_by', uid)
      .like('title', '영단어 %').is('deleted_at', null).order('created_at');
    if (r.error) throw new Error(r.error.message);
    const spaces = await sb.from('workspaces').select('id,name,owner_id');
    if (spaces.error) throw new Error(spaces.error.message);
    const suffix = { ' 다시 풀기': '(오답 재시험)', ' 틀린 단어': '(틀린 단어)', ' 남은 단어': '(남은 단어)' };
    let moved = 0;
    for (const t of r.data || []) {
      const m = String(t.title).match(OLD); if (!m) continue;
      const space = (spaces.data || []).find(x => x.id === t.workspace_id); if (!space) continue;
      const label = m[3] ? '오답노트' : 'DAY' + m[1] + (suffix[m[2]] || '');
      await addLine(sb, space, uid, t.date, label + ' test ' + m[4] + '/' + m[5]);
      const del = await sb.rpc('archive_task', { p_task_id: t.id, p_workspace_id: t.workspace_id, p_request_id: null });
      if (del.error) throw new Error('새 방식으로 옮겼지만 예전 계획은 지우지 못했어요: ' + del.error.message);
      moved++;
    }
    return moved;
  }

  // 단어 진도(칸 수, 틀린 단어, 최고 점수)는 학습계획 계정 정보(user_metadata)의 fq_voca 자리에 둔다.
  // 그래서 같은 계정으로 로그인한 휴대폰, 노트북 어디서나 같은 진도가 보인다.
  const META = 'fq_voca';
  async function loadProgress() {
    const { sb } = await signedIn();
    const r = await sb.auth.getUser();
    if (r.error) throw new Error(r.error.message);
    const m = r.data && r.data.user && r.data.user.user_metadata;
    return m && m[META] || null;
  }
  async function saveProgress(p) {
    const { sb } = await signedIn();
    const r = await sb.auth.updateUser({ data: { [META]: p } });
    if (r.error) throw new Error(r.error.message);
    return true;
  }

  window.PlannerSync = {
    loggedIn: () => !!sessionKey(),
    email: () => { const u = storedUser(); return u && u.email || ''; },
    plannerUrl: location.origin + PLANNER_PATH,
    record,
    migrateOld,
    loadProgress,
    saveProgress,
  };
})();
