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

  // 기록은 언제나 "내가 주인인 공간"에 적는다. 학습계획에서 고른 공간이 내 공간이면 그곳, 아니면 내 개인 공간.
  // (공유받은 남의 공간에 적으면 그 사람 기록과 섞이고 지워질 수 있었다)
  async function workspace(sb, uid) {
    try { await sb.rpc('ensure_personal_workspace'); } catch (e) {}
    const r = await sb.from('workspaces').select('id,name,owner_id').order('created_at');
    if (r.error) throw r.error;
    const list = r.data || [];
    let remembered = ''; try { remembered = localStorage.getItem('dayly.workspace.' + uid) || ''; } catch (e) {}
    return list.find(x => x.id === remembered && x.owner_id === uid) || list.find(x => x.owner_id === uid) || null;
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

  // ── 한 Day는 하루에 한 줄 ──
  // "DAY3 test 38/42", 오답을 다시 풀면 같은 줄을 "DAY3 test 38/42 (오답 4/4)"로 고친다.
  // 오답 노트 시험은 "오답노트 test 5/7" 한 줄.
  // 이전 날짜에 같은 Day를 푼 기록이 있으면 "DAY3 복습 test 38/42"
  const LINE_NEW = /^DAY(\d+)( 복습)? (?:test (\d+)\/(\d+)(?: \(오답 (\d+)\/(\d+)\))?|오답 test (\d+)\/(\d+))$/;
  const LINE_OLD = /^DAY(\d+)\((오답 재시험|틀린 단어|남은 단어)\) test (\d+)\/(\d+)$/;
  const NOTE = /^오답노트 test (\d+)\/(\d+)$/;
  const WSUM = /^오답 (?:test )?(\d+)\/(\d+)$/;
  const WSUM_CUTOFF = '2026-12-10', WSUM_FLAG = 'fq-wsum-clean-1';
  const TODAY = /^Today (?:test (\d+)\/(\d+)(?: \(오답 (\d+)\/(\d+)\))?|오답 test (\d+)\/(\d+))$/;
  // 줄 하나를 {key, main:[a,b], wrong:[a,b]} 로 읽는다. 단어 시험 줄이 아니면 null.
  function parseLine(text) {
    const t = String(text).trim(); let m;
    if ((m = t.match(LINE_NEW))) return m[7] != null ? { key: 'D' + m[1], day: +m[1], review: !!m[2], wrong: [+m[7], +m[8]] }
      : { key: 'D' + m[1], day: +m[1], review: !!m[2], main: [+m[3], +m[4]], wrong: m[5] != null ? [+m[5], +m[6]] : null };
    if ((m = t.match(LINE_OLD))) return m[2] === '남은 단어' ? { key: 'D' + m[1], day: +m[1], main: [+m[3], +m[4]] } : { key: 'D' + m[1], day: +m[1], wrong: [+m[3], +m[4]] };
    if ((m = t.match(WSUM))) return { key: 'WSUM', sum: [+m[1], +m[2]] };
    if ((m = t.match(NOTE))) return { key: 'NOTE', note: [+m[1], +m[2]] };
    if ((m = t.match(TODAY))) return m[5] != null ? { key: 'TODAY', wrong: [+m[5], +m[6]] }
      : { key: 'TODAY', main: [+m[1], +m[2]], wrong: m[3] != null ? [+m[3], +m[4]] : null };
    return null;
  }
  function merge(a, b) { // b가 나중 기록
    if (a.key === 'WSUM') return b;
    // 중간에 그만둔 시험은 그날 이미 더 많이 푼 기록을 덮어쓰지 않는다
    if (b.partial && b.main && a.main && a.main[1] > b.main[1]) return a;
    return { key: a.key, day: a.day, review: a.main ? a.review : b.review, main: b.main || a.main || null, wrong: b.wrong || (b.main ? null : a.wrong) || null, note: b.note || a.note || null };
  }
  function lineText(r) {
    if (r.key === 'WSUM') return '오답 test ' + r.sum[0] + '/' + r.sum[1];
    if (r.key === 'NOTE') return '오답노트 test ' + r.note[0] + '/' + r.note[1];
    const name = r.key === 'TODAY' ? 'Today' : 'DAY' + r.day + (r.review ? ' 복습' : '');
    if (!r.main) return name + ' 오답 test ' + r.wrong[0] + '/' + r.wrong[1];
    return name + ' test ' + r.main[0] + '/' + r.main[1];
  }
  // 세부 항목 목록에서 같은 Day 줄을 하나로 합친다. 합친 줄은 처음 줄의 자리와 체크 상태를 그대로 쓴다.
  // ctx = {date, first}: first[day]가 이 날짜보다 이르면 그 Day 줄은 복습이다.
  function tidy(items, extra, ctx) {
    const out = [], at = {}; let changed = false;
    items.concat(extra ? [extra] : []).forEach(it => {
      const r = parseLine(it.text);
      if (!r) { out.push(it); return; }
      // 예전 방식의 오답 기록("오답노트 test", "DAY3 오답 test", "(오답 4/4)")은 전체 오답 줄 "오답 a/b" 하나로 대신한다
      if (r.key === 'NOTE' || (r.key !== 'WSUM' && !r.main)) { changed = true; return; }
      // 고치기 전(2026-12-10까지)에는 Day 시험만 풀어도 "오답 a/b" 줄이 저절로 적혔다. 그 줄은 한 번 지운다.
      if (r.key === 'WSUM' && ctx && ctx.cleanWsum && ctx.date <= WSUM_CUTOFF) { changed = true; return; }
      r.wrong = null;
      if (it.partial) r.partial = true;
      if (at[r.key] == null) { at[r.key] = out.length; out.push(Object.assign({}, it, { _r: r })); return; }
      const first = out[at[r.key]]; first._r = merge(first._r, r); changed = true;
    });
    out.forEach(it => { if (it._r) {
      const r = it._r, f = ctx && ctx.first && r.day != null && r.main ? ctx.first[r.day] : null;
      if (f && f < ctx.date) r.review = true;
      const t = lineText(r); if (t !== it.text) { it.text = t; changed = true; } delete it._r; } });
    return { items: out, changed };
  }

  // 그날의 [영어] 계획 아래에 시험 결과를 적고 체크한다. 같은 Day 줄이 이미 있으면 그 줄을 고친다.
  // 그날 [영어] 계획이 없거나 고칠 권한이 없으면 [영어] 계획을 새로 만든다.
  async function addLine(sb, space, uid, date, line, partial, first) {
    const found = await sb.from('tasks').select('id,title,date,details,detail_items,created_by,created_at')
      .eq('workspace_id', space.id).eq('date', date).is('deleted_at', null).order('created_at');
    if (found.error) throw new Error(found.error.message);
    // 내가 만든 [영어]에만 적는다. 같은 공간의 다른 사람 [영어]는 건드리지 않는다.
    const english = (found.data || []).filter(t => String(t.title).trim() === ENGLISH && t.created_by === uid);
    const key = (parseLine(line) || {}).key;
    // 같은 Day 줄이 있는 [영어]를 먼저 고른다.
    english.sort((a, b) => (itemsOf(b).some(i => (parseLine(i.text) || {}).key === key) ? 1 : 0) - (itemsOf(a).some(i => (parseLine(i.text) || {}).key === key) ? 1 : 0));
    let taskId = null, detailId = null, created = false, text = line;
    for (const t of english) {
      const nid = t.id + '-vocab-' + Date.now();
      const res = tidy(itemsOf(t), { id: nid, text: line, partial }, { date, first });
      const mine = res.items.find(i => (parseLine(i.text) || {}).key === key);
      const up = await sb.rpc('update_task_content', { p_task_id: t.id, p_workspace_id: space.id, p_title: t.title, p_date: t.date,
        p_items: res.items.map(i => ({ id: i.id, text: i.text })), p_request_id: null });
      if (!up.error) { taskId = t.id; detailId = mine.id; text = mine.text; break; }
      if (up.error.code !== '42501') throw new Error(up.error.message);
    }
    if (!taskId) {
      const pr = parseLine(line);
      if (pr && pr.day != null && pr.main && first && first[pr.day] && first[pr.day] < date) pr.review = true;
      text = pr ? lineText(pr) : line;
      taskId = await newEnglishTask(sb, space, uid, date, text);
      detailId = taskId + '-detail-0'; created = true;
    }
    const done = await sb.rpc('set_task_completion', { p_task_id: taskId, p_workspace_id: space.id, p_completed: true, p_detail_id: detailId });
    if (done.error) throw new Error('기록은 했지만 체크 표시는 못 했어요: ' + done.error.message);
    return { created, text };
  }

  // 이미 흩어져 적힌 줄(같은 날 같은 Day 여러 줄)을 한 줄로 정리한다.
  // 내 [영어] 계획에서 Day마다 처음 시험 본 날짜
  function firstOf(tasks, uid) {
    const first = {};
    tasks.forEach(t => {
      if (uid && t.created_by && t.created_by !== uid) return;
      itemsOf(t).forEach(i => { const r = parseLine(i.text); if (r && r.day != null && r.main && (!first[r.day] || t.date < first[r.day])) first[r.day] = t.date; });
    });
    return first;
  }
  async function englishTasks(sb) {
    const r = await sb.from('tasks').select('id,title,date,details,detail_items,workspace_id,created_by,created_at')
      .eq('title', ENGLISH).is('deleted_at', null).order('created_at');
    if (r.error) throw new Error(r.error.message);
    return r.data || [];
  }
  async function firstDates(sb, uid) { return firstOf(await englishTasks(sb), uid); }
  async function tidyAll(sb, uid) {
    const tasks = await englishTasks(sb);
    const first = firstOf(tasks, uid);
    let cleanWsum = false; try { cleanWsum = !localStorage.getItem(WSUM_FLAG + ':' + uid); } catch (e) {}
    let n = 0;
    for (const t of tasks) {
      if (t.created_by !== uid) continue; // 다른 사람의 계획은 정리하지 않는다
      const res = tidy(itemsOf(t), null, { date: t.date, first, cleanWsum });
      if (!res.changed) continue;
      const up = await sb.rpc('update_task_content', { p_task_id: t.id, p_workspace_id: t.workspace_id, p_title: t.title, p_date: t.date,
        p_items: res.items.map(i => ({ id: i.id, text: i.text })), p_request_id: null });
      if (up.error) { if (up.error.code === '42501') continue; throw new Error(up.error.message); }
      n++;
    }
    if (cleanWsum) try { localStorage.setItem(WSUM_FLAG + ':' + uid, '1'); } catch (e) {}
    return { n, first };
  }

  // ── 지워진 기록 되살리기 ──
  // 예전에는 공유 공간에서 다른 사람의 [영어] 계획에도 적었기 때문에, 같은 날 같은 Day를 둘이 풀면
  // 한 사람의 줄이 다른 사람의 줄로 덮여 지워졌다. 학습계획 서버의 변경 기록(task_change_history)에서
  // 내가 적었던 줄을 찾아, 지금 내 공간의 내 [영어]에 없으면 다시 적는다.
  // 그리고 다른 사람 계획에 남아 있는 내 줄(마지막으로 적은 사람이 나인 줄)은 내 공간으로 옮겨 온다.
  const RESTORE_FLAG = 'fq-restore-2';
  function vocabMap(items) {
    const m = {};
    items.forEach(i => { const r = parseLine(i.text); if (r && (r.main || r.key === 'WSUM')) m[r.key] = i.text; });
    return m;
  }
  const scoreOf = t => { const r = parseLine(t); return r ? JSON.stringify(r.main || r.sum || null) : t; };
  async function historyRows(sb, col, val) {
    const rows = [];
    for (let p = 0; p < 40; p++) {
      const r = await sb.from('task_change_history').select('task_id,workspace_id,changed_by,changed_at,before_record,after_record')
        .eq(col, val).filter('after_record->>title', 'eq', ENGLISH).order('changed_at').range(p * 300, p * 300 + 299);
      if (r.error) throw new Error(r.error.message);
      if (Array.isArray(r.data)) rows.push(...r.data);
      if (!Array.isArray(r.data) || r.data.length < 300) break;
    }
    return rows;
  }
  // 과제 하나의 변경 기록에서 줄 종류(Day, Today, 오답)별로 마지막에 그 줄을 적은 사람과,
  // 그 전에 다른 사람이 적어 두었던 줄(덮어써진 줄)
  function lastWriters(rows) {
    const who = {};
    rows.forEach(h => {
      const b = h.before_record ? vocabMap(itemsOf(h.before_record)) : {}, a = vocabMap(itemsOf(h.after_record));
      Object.keys(a).forEach(k => {
        if (a[k] === b[k]) return;
        const cur = who[k];
        if (cur && cur.by === h.changed_by) { cur.text = a[k]; return; }
        who[k] = { by: h.changed_by, text: a[k], prev: cur ? cur.text : null };
      });
    });
    return who;
  }
  async function restoreMine(sb, uid) {
    const space = await workspace(sb, uid);
    if (!space) return { n: 0 };
    const mine = {}; // mine[date][key] = 내가 마지막으로 적은 줄
    for (const h of await historyRows(sb, 'changed_by', uid)) {
      const after = h.after_record, before = h.before_record;
      const date = after.date; if (!date) continue;
      const own = after.created_by === uid;
      const b = before ? vocabMap(itemsOf(before)) : {}, a = vocabMap(itemsOf(after));
      const m = mine[date] = mine[date] || {};
      Object.keys(a).forEach(k => {
        if (a[k] === b[k]) return;
        if (!own && b[k] && scoreOf(a[k]) === scoreOf(b[k])) return; // 남의 줄 이름만 바꾼 정리
        if (!own && before && itemsOf(before).filter(i => (parseLine(i.text) || {}).key === k).length > 1) return; // 남의 줄 여러 개를 합친 정리
        m[k] = a[k];
      });
      Object.keys(b).forEach(k => { if (!(k in a) && m[k] === b[k]) delete m[k]; });
    }
    const tasks = await englishTasks(sb);
    const first = firstOf(tasks, uid);
    let n = 0;
    // 1) 내 공간의 내 [영어]에 없는 줄을 다시 적는다
    for (const date of Object.keys(mine).sort()) {
      for (const k of Object.keys(mine[date])) {
        const text = mine[date][k];
        if (k === 'WSUM' && date <= WSUM_CUTOFF) continue; // 저절로 적혔던 오답 줄은 되살리지 않는다
        const here = tasks.filter(t => t.workspace_id === space.id && t.created_by === uid && t.date === date);
        const have = here.map(t => vocabMap(itemsOf(t))[k]).filter(Boolean);
        if (have.some(x => scoreOf(x) === scoreOf(text))) continue;
        await addLine(sb, space, uid, date, text, false, first);
        n++;
      }
    }
    // 2) 다른 사람 계획이나 다른 공간에 남은 내 줄은 지운다 (1에서 내 공간에 이미 적었다)
    for (const t of tasks) {
      if (t.workspace_id === space.id && t.created_by === uid) continue;
      const m = mine[t.date]; if (!m) continue;
      const items = itemsOf(t);
      const cand = items.filter(i => { const r = parseLine(i.text); return r && m[r.key] === i.text; });
      if (!cand.length) continue;
      const who = lastWriters(await historyRows(sb, 'task_id', t.id));
      let touched = false;
      const keep = [];
      items.forEach(i => {
        const r = parseLine(i.text), w = r && who[r.key];
        if (!cand.includes(i) || !w || w.by !== uid) { keep.push(i); return; }
        touched = true;
        // 내가 남의 줄을 덮어썼던 자리면 그 사람의 원래 줄로 되돌리고, 아니면 내 줄만 뺀다
        if (w.prev) keep.push({ id: i.id, text: w.prev });
      });
      if (!touched) continue;
      let res;
      if (!keep.length && t.created_by === uid) res = await sb.rpc('archive_task', { p_task_id: t.id, p_workspace_id: t.workspace_id, p_request_id: null });
      else res = await sb.rpc('update_task_content', { p_task_id: t.id, p_workspace_id: t.workspace_id, p_title: t.title, p_date: t.date,
        p_items: keep.map(i => ({ id: i.id, text: i.text })), p_request_id: null });
      if (res.error) { if (res.error.code === '42501') continue; throw new Error(res.error.message); }
      n++;
    }
    return { n, space: space.name };
  }
  async function restore() {
    const { sb, uid } = await signedIn();
    let done = false; try { done = !!localStorage.getItem(RESTORE_FLAG + ':' + uid); } catch (e) {}
    if (done) return { n: 0 };
    const r = await restoreMine(sb, uid);
    try { localStorage.setItem(RESTORE_FLAG + ':' + uid, '1'); } catch (e) {}
    return r;
  }

  async function signedIn() {
    const sb = await client();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('학습계획에 로그인되어 있지 않아요.');
    return { sb, uid: session.user.id };
  }

  // 오늘 [영어] 계획 아래에 r.lines를 적는다. 예: "DAY3 test 38/42", "Today test 17/20", "오답 3/12".
  // 같은 종류 줄이 그날 이미 있으면 새 줄을 만들지 않고 그 줄을 고친다.
  async function record(r) {
    const { sb, uid } = await signedIn();
    const space = await workspace(sb, uid);
    if (!space) throw new Error('기록할 학습계획 공간이 없어요.');
    const out = []; let created = false;
    const first = r.lines.some(l => /^DAY/.test(l.text)) ? await firstDates(sb, uid).catch(() => ({})) : {};
    for (const l of r.lines) {
      const res = await addLine(sb, space, uid, localDate(), l.text, !!l.partial, first);
      out.push(res.text); created = created || res.created;
    }
    return { space: space.name, lines: out, line: out.join(', '), created };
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
    const mySpace = await workspace(sb, uid);
    const suffix = { ' 다시 풀기': '(오답 재시험)', ' 틀린 단어': '(틀린 단어)', ' 남은 단어': '(남은 단어)' };
    let moved = 0;
    for (const t of r.data || []) {
      const m = String(t.title).match(OLD); if (!m) continue;
      const space = (spaces.data || []).find(x => x.id === t.workspace_id); if (!space || !mySpace) continue;
      const label = m[3] ? '오답노트' : 'DAY' + m[1] + (suffix[m[2]] || '');
      // 위 label은 예전 형식이고, addLine이 한 줄로 합쳐 새 형식으로 고친다.
      await addLine(sb, mySpace, uid, t.date, label + ' test ' + m[4] + '/' + m[5]);
      const del = await sb.rpc('archive_task', { p_task_id: t.id, p_workspace_id: t.workspace_id, p_request_id: null });
      if (del.error) throw new Error('새 방식으로 옮겼지만 예전 계획은 지우지 못했어요: ' + del.error.message);
      moved++;
    }
    const tidied = await tidyAll(sb, uid);
    return { n: moved + tidied.n, first: tidied.first };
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

  // 이 페이지에서 바로 학습계획 계정으로 로그인한다. 같은 주소라서 학습계획 사이트도 함께 로그인된다.
  async function signIn(email, password) {
    const sb = await client();
    const r = await sb.auth.signInWithPassword({ email: String(email).trim(), password });
    if (r.error) throw new Error(/invalid/i.test(r.error.message) ? '이메일 또는 비밀번호가 맞지 않아요.' : r.error.message);
    return true;
  }

  window.PlannerSync = {
    loggedIn: () => !!sessionKey(),
    email: () => { const u = storedUser(); return u && u.email || ''; },
    plannerUrl: location.origin + PLANNER_PATH,
    record,
    migrateOld,
    restore,
    signIn,
    loadProgress,
    saveProgress,
  };
})();
