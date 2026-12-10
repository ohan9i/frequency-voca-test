/* Frequency VOCA TEST — 단어 시험 + 공부 */
(function () {
  'use strict';
  const DAYS = window.VOCA.days;
  const $app = document.getElementById('app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NUM = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

  // ── 저장소 ──
  const KEY = 'fq-voca-v1';
  let store;
  try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { store = {}; }
  store.box = store.box || {}; store.wrong = store.wrong || {}; store.best = store.best || {}; store.pref = store.pref || { mode: 'choice', order: 'shuffle' }; store.tested = store.tested || {};
  // 전체 오답: 어느 시험에서 틀렸든 단어 하나당 한 칸. {단어: {t: 마지막으로 틀린 때, ok: 그 뒤에 맞혔는지, d: Day, m: 마지막 수정}}
  store.wrongs = store.wrongs || {};
  const wordKey = w => w.w.toLowerCase().replace(/\s+/g, ' ').trim();
  if (store.wrong && Object.keys(store.wrong).length) {
    Object.keys(store.wrong).forEach(k => { const i = k.indexOf('|'); const d = +k.slice(0, i), w = k.slice(i + 1).toLowerCase(); if (!store.wrongs[w]) store.wrongs[w] = { t: store.wrong[k], ok: 0, d, m: store.wrong[k] }; });
  }
  delete store.wrong;
  const save = (quiet) => { if (!quiet) store.u = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} if (!quiet) pushLater(); };
  const wkey = (d, w) => d + '|' + w.w;

  function markWrong(d, w) { const now = Date.now(); store.wrongs[wordKey(w)] = { t: now, ok: 0, d, m: now }; }
  function markRight(w) { const x = store.wrongs[wordKey(w)]; if (x && !x.ok) { x.ok = 1; x.m = Date.now(); } }
  const isOpenWrong = w => { const x = store.wrongs[wordKey(w)]; return !!(x && !x.ok); };
  function wrongStats() { const ks = Object.keys(store.wrongs); return { total: ks.length, ok: ks.filter(k => store.wrongs[k].ok).length }; }
  // 오답 단어를 책 속 단어로 (같은 단어가 여러 Day에 있으면 마지막으로 틀린 Day의 것)
  function wrongItems(onlyOpen) {
    const byKey = {}; DAYS.forEach(d => d.words.forEach(w => { const k = wordKey(w); (byKey[k] = byKey[k] || []).push({ d: d.day, w }); }));
    return Object.keys(store.wrongs).filter(k => byKey[k] && (!onlyOpen || !store.wrongs[k].ok))
      .sort((a, b) => (store.wrongs[a].ok - store.wrongs[b].ok) || (store.wrongs[b].t - store.wrongs[a].t))
      .map(k => { const c = byKey[k]; const x = store.wrongs[k]; return c.find(y => y.d === x.d) || c[0]; });
  }

  // ── 다른 기기와 진도 맞추기 (학습계획 계정에 저장) ──
  // 계정에 저장하는 모양: Day마다 "단어별 칸 수(0~5).틀린 단어 표시(0/1)", 최고 점수, 설정, 마지막 수정 시각
  function packProgress() {
    const days = {};
    DAYS.forEach(d => {
      let b = '', w = '';
      d.words.forEach(x => { const k = wkey(d.day, x); b += Math.min(5, store.box[k] || 0); });
      if (/[1-5]/.test(b)) days[d.day] = b;
    });
    const wrongs = {}; Object.keys(store.wrongs).forEach(k => { const x = store.wrongs[k]; wrongs[k] = [x.t, x.ok ? 1 : 0, x.d, x.m]; });
    return { v: 1, u: store.u || 0, days, wrongs, best: store.best, pref: store.pref, tested: store.tested, today: store.today || null };
  }
  function mergeProgress(r) {
    if (!r || r.v !== 1 || !r.days) return false;
    const newer = (r.u || 0) > (store.u || 0); let changed = false;
    DAYS.forEach(d => {
      const str = r.days[d.day] || ''; const parts = str.split('.'); const b = parts[0] || '', w = parts[1] || '';
      d.words.forEach((x, i) => {
        const k = wkey(d.day, x); const rb = +b[i] || 0;
        if (rb > (store.box[k] || 0)) { store.box[k] = rb; changed = true; }
        // 예전 형식(Day별 틀린 단어 표시)으로 저장된 기록
        if (!r.wrongs && w[i] === '1') { const wk = wordKey(x); if (!store.wrongs[wk]) { store.wrongs[wk] = { t: r.u, ok: 0, d: d.day, m: r.u }; changed = true; } }
      });
    });
    Object.keys(r.wrongs || {}).forEach(k => {
      const a = r.wrongs[k]; const mine = store.wrongs[k];
      if (!mine || (a[3] || 0) > (mine.m || 0)) { store.wrongs[k] = { t: a[0], ok: a[1], d: a[2], m: a[3] }; changed = true; }
    });
    Object.keys(r.best || {}).forEach(d => { if ((r.best[d] || 0) > (store.best[d] || 0)) { store.best[d] = r.best[d]; changed = true; } });
    Object.keys(r.tested || {}).forEach(d => { const v = firstTested(store.tested[d], r.tested[d]); if (v !== store.tested[d]) { store.tested[d] = v; changed = true; } });
    if (r.today && (!store.today || r.today.date > store.today.date || (r.today.date === store.today.date && newer))) { if (JSON.stringify(r.today) !== JSON.stringify(store.today)) { store.today = r.today; changed = true; } }
    if (newer) { if (r.pref) Object.assign(store.pref, r.pref); store.u = r.u; }
    return changed;
  }
  let pushTimer = null, syncReady = false;
  function pushLater(now) {
    const P = window.PlannerSync; if (!P || !P.loggedIn() || !syncReady) return;
    clearTimeout(pushTimer);
    // 올리기 전에 계정에 저장된 진도를 먼저 읽어 합친다. 다른 기기 기록을 덮어써 지우는 일이 없게.
    pushTimer = setTimeout(() => { pushTimer = null; P.loadProgress().then(r => { if (mergeProgress(r)) save(true); return P.saveProgress(packProgress()); }).catch(e => console.warn('progress push', e)); }, now ? 0 : 2500);
  }
  function pullProgress() {
    const P = window.PlannerSync; if (!P || !P.loggedIn()) return;
    P.loadProgress().then(r => {
      const localNewer = (store.u || 0) > ((r && r.u) || 0);
      const changed = mergeProgress(r);
      syncReady = true;
      if (changed) { save(true); if (!state) route(); toast('다른 기기에서 한 학습 기록을 불러왔어요'); }
      if (localNewer || changed) pushLater(true);
    }).catch(e => { console.warn('progress pull', e); setTimeout(pullProgress, 20000); }); // 못 읽었으면 올리지 않고 다시 읽는다
  }
  window.addEventListener('pagehide', () => { if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; pushLater(true); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !state) pullProgress(); });

  // ── 발음 듣기 (미국 영어) ──
  const TTS = window.speechSynthesis;
  let voice = null;
  function pickVoice() {
    if (!TTS) return;
    const vs = TTS.getVoices().filter(v => /^en[-_]US/i.test(v.lang));
    const pref = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Guy', 'Allison', 'Ava', 'Alex'];
    voice = pref.map(n => vs.find(v => v.name.indexOf(n) >= 0)).find(Boolean) || vs.find(v => v.localService) || vs[0] || null;
  }
  if (TTS) { pickVoice(); if (TTS.addEventListener) TTS.addEventListener('voiceschanged', pickVoice); }
  const CITE = /\(\d{2}\.[^)]*\)/g;
  function sayText(t) {
    return String(t).replace(CITE, ' ').replace(/\(pl\.[^)]*\)/g, '').replace(/([a-z])\(([a-z]+)\)/gi, '$1$2').replace(/\([^)]*\)/g, ' ').replace(/[~\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function speak(text) {
    if (!TTS || !window.SpeechSynthesisUtterance) { toast('이 브라우저에서는 발음 듣기가 안 돼요'); return; }
    TTS.cancel();
    const u = new SpeechSynthesisUtterance(sayText(text));
    u.lang = 'en-US'; if (voice) u.voice = voice; u.rate = 0.92;
    TTS.speak(u);
  }
  const SPK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const spk = (text, label) => '<button class="spk" type="button" data-say="' + esc(text) + '" aria-label="' + (label || '발음 듣기') + '">' + SPK + '</button>';

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 1600);
  }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const dayOf = n => DAYS.find(d => d.day === n);
  const units = w => { const u = []; w.s.forEach((s, si) => s.parts.forEach((p, pi) => u.push({ si, pi, p: p.p, m: p.m }))); return u; };

  // ── 렌더 조각: 책 본문과 같은 엔트리 ──
  function boxesHTML(k) {
    const n = store.box[k] || 0; let h = '<span class="boxes" title="맞힌 횟수 ' + n + '/5">';
    for (let i = 0; i < 5; i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>';
    return h + '</span>';
  }
  function markWord(text, w, c) {
    // 예문 속 표제어(변화형 포함)를 분홍색으로
    if (c) return esc(text.slice(0, c[0])) + '<mark>' + esc(text.slice(c[0], c[1])) + '</mark>' + esc(text.slice(c[1]));
    const base = w.w.replace(/\(.*$/, '').trim().split(/\s+/)[0].toLowerCase();
    if (!base || base.length < 2) return esc(text);
    const stem = base.length > 4 ? base.slice(0, base.length - (/(e|y)$/.test(base) ? 1 : 0)) : base;
    const re = new RegExp('\\b(' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[a-z]*)', 'gi');
    return esc(text).replace(re, '<mark>$1</mark>');
  }
  function senseHTML(w, s, si, cls) {
    let h = '<div class="sense ' + (cls || '') + '" data-si="' + si + '"><div class="s-head"><span class="num">' + (si + 1) + '</span>';
    s.parts.forEach(p => { if (p.p) h += '<span class="pos">' + esc(p.p) + '</span>'; h += '<span class="mean">' + esc(p.m) + '</span>'; });
    h += '</div>';
    if (s.pt) h += '<div class="pattern">' + esc(s.pt) + '</div>';
    if (s.e || s.k) h += '<div class="ex">' + (s.e ? '<div class="e">' + markWord(s.e, w, s.c) + spk(s.e, '예문 듣기') + '</div>' : '') + (s.k ? '<div class="k">' + esc(s.k) + '</div>' : '') + '</div>';
    return h + '</div>';
  }
  function entryHTML(d, w, opts) {
    opts = opts || {};
    const k = wkey(d, w);
    let h = '<article class="entry">';
    h += '<div class="entry-top">' + (w.f ? '<span class="fbadge">f: ' + esc(w.f) + '</span>' : '') + '<span class="leader"></span>' + boxesHTML(k) + '</div>';
    h += '<div class="hw ' + (opts.small ? 'sm' : '') + '"><span class="say" data-say="' + esc(w.w) + '">' + esc(w.w) + '</span>' + spk(w.w) + '</div>';
    h += '<div class="senses">' + w.s.map((s, si) => senseHTML(w, s, si, opts.marks ? opts.marks[si] : '')).join('') + '</div>';
    if (w.d && w.d.length) {
      let c = 0, cf = 0;
      h += '<div class="derivs">' + w.d.map(x => {
        const lab = x.cf ? 'cf' + (++cf) : String(++c);
        return '<div class="drv"><span class="dnum ' + (x.cf ? 'cf' : '') + '">' + lab + '</span><span><span class="de say" data-say="' + esc(x.e) + '">' + esc(x.e) + '</span> <span class="dk">' + esc(x.k) + '</span></span></div>';
      }).join('') + '</div>';
    }
    (w.t || []).forEach(t => { h += '<div class="tip"><b>센티</b><span>' + esc(t) + '</span></div>'; });
    return h + '</article>';
  }

  // ── 로그인 ──
  let pendingSync = null;
  const IN_APP = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(|Line\/|DaumApps|everytimeApp/i.test(navigator.userAgent || '');
  function loginForm() {
    const P = window.PlannerSync;
    return '<form class="login-box" id="loginForm"><b>학습계획(Dayly) 계정으로 로그인</b><span class="lsub">로그인하면 시험 결과가 학습계획에 기록되고, 진도가 계정에 저장돼서 지워지지 않아요.</span>' +
      '<input type="email" name="email" autocomplete="username" placeholder="이메일" required>' +
      '<input type="password" name="pw" autocomplete="current-password" placeholder="비밀번호" required>' +
      '<button class="btn sm" type="submit">로그인</button> <a href="' + P.plannerUrl + '" target="_blank" rel="noopener">계정 만들기</a><span class="lerr" id="loginErr"></span></form>';
  }
  document.addEventListener('submit', e => {
    if (e.target.id !== 'loginForm') return;
    e.preventDefault();
    const f = e.target, P = window.PlannerSync, err = document.getElementById('loginErr');
    const btn = f.querySelector('button'); btn.disabled = true; err.textContent = '';
    P.signIn(f.email.value, f.pw.value).then(() => {
      toast('로그인했어요. 기록을 불러오는 중이에요'); afterLogin();
      if (pendingSync && document.getElementById('syncBox')) { const fn = pendingSync; pendingSync = null; fn(); } else route();
    })
      .catch(x => { btn.disabled = false; err.textContent = x.message || String(x); });
  });

  // ── 홈 ──
  function home() {
    state = null;
    const total = DAYS.reduce((a, d) => a + d.words.length, 0);
    const ws = wrongStats(); const wrongN = ws.total;
    let h = '<div class="sec-title"><h1>VOCA TEST<span class="dot"></span></h1></div>';
    h += '<p class="lead">Day를 골라 <b>단어의 모든 뜻</b>을 맞혀 보세요. 답을 내면 책처럼 모든 뜻과 기출 예문, 파생어가 펼쳐지고, 맞힐 때마다 단어 옆 <b>□□□□□</b> 다섯 칸이 하나씩 채워집니다. 총 ' + DAYS.length + ' Days, ' + total + '단어</p>';
    const P = window.PlannerSync;
    h += '<div class="home-tools"><button class="btn ghost sm" data-act="wrongnote"' + (wrongN ? '' : ' disabled') + '>오답 노트 ' + ws.ok + '/' + ws.total + '</button>' +
      (P ? '<span class="sync-pill ' + (P.loggedIn() ? 'on' : '') + '">' + (P.loggedIn() ? '학습계획 연동 중' + (P.email() ? ' (' + esc(P.email()) + ')' : '') : '학습계획에 로그인하면 결과가 자동 기록돼요') + '</span>' : '') + '</div>';
    if (P && !P.loggedIn()) h += loginForm();
    if (IN_APP) h += '<div class="sync err inapp"><span>카카오톡, 인스타그램 같은 앱 안의 브라우저에서는 학습 기록이 지워질 수 있어요. 크롬이나 사파리에서 열어 주세요.</span></div>';
    h += todayPanel();
    let lastCh = 0;
    DAYS.forEach(d => {
      const ch = d.chapter || 1;
      if (ch !== lastCh) { lastCh = ch; h += (ch > 1 ? '</div>' : '') + '<div class="chapter"><span class="c">Chapter ' + ch + '</span><span class="s">' + esc(d.chapterName || '') + '</span></div><div class="days">'; }
      const done = d.words.filter(w => (store.box[wkey(d.day, w)] || 0) >= 1).length;
      const best = store.best[d.day];
      h += '<button class="day" data-day="' + d.day + '">' + (best != null ? '<span class="best">' + best + '%</span>' : '') +
        '<div class="dn">Day ' + d.day + '</div><div class="meta">' + d.words.length + '단어, 맞힌 단어 ' + done + '</div>' +
        '<div class="bar"><i style="width:' + Math.round(done / d.words.length * 100) + '%"></i></div></button>';
    });
    h += '</div><p class="foot">' + (P && P.loggedIn() ? '학습 기록은 학습계획 계정에 저장돼서 휴대폰, 노트북 어디서 열어도 이어서 할 수 있어요.' : '학습 기록은 이 기기에만 저장돼요. 학습계획에 로그인하면 다른 기기와도 이어져요.') + '</p>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ── Today Test: 지금까지 시험 본 Day에서 날마다 무작위 20단어 ──
  const TODAY_N = 20;
  const localDate = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  // 처음 푼 날짜를 남긴다. 1은 날짜를 모르는 예전 기록. 날짜를 아는 쪽, 그중 이른 날짜를 고른다.
  function firstTested(a, b) {
    if (!a) return b || a; if (!b) return a;
    if (typeof a !== 'string') return typeof b === 'string' ? b : a;
    if (typeof b !== 'string') return a;
    return b < a ? b : a;
  }
  // 이전 날짜에 푼 기록이 있으면 이번 시험은 복습
  const isReview = d => { const t = store.tested[d]; return !!t && (typeof t !== 'string' || t < localDate()); };
  function studiedDays() {
    return DAYS.filter(d => store.tested[d.day] || store.best[d.day] != null || d.words.some(w => store.box[wkey(d.day, w)] || (store.wrongs[wordKey(w)] && store.wrongs[wordKey(w)].d === d.day))).map(d => d.day);
  }
  function seeded(str) { let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
  // 같은 날에는 어느 기기에서 열어도 같은 20단어가 나온다 (날짜와 시험 범위로 정해짐)
  function todayList() {
    const days = studiedDays(); const date = localDate();
    const rnd = seeded(date + '|' + days.join(','));
    const pool = []; days.forEach(n => dayOf(n).words.forEach(w => pool.push({ d: n, w })));
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, TODAY_N).map(x => ({ d: x.d, w: x.w, si: Math.floor(rnd() * x.w.s.length) }));
  }
  function dayRange(days) {
    const r = []; days.forEach(n => { const last = r[r.length - 1]; if (last && last[1] === n - 1) last[1] = n; else r.push([n, n]); });
    return r.map(x => x[0] === x[1] ? 'Day ' + x[0] : 'Day ' + x[0] + '~' + x[1]).join(', ');
  }
  function todayPanel() {
    const days = studiedDays(); const date = localDate(); const t = store.today && store.today.date === date ? store.today : null; const p = store.pref;
    let h = '<div class="panel today"><div class="today-head"><h3><span class="tt">Today Test</span></h3><span class="tdate">' + date.slice(5).replace('-', '.') + '</span></div>';
    if (!days.length) return h + '<p>Day 시험을 하나라도 보면, 그때부터 날마다 지금까지 본 Day에서 무작위로 ' + TODAY_N + '단어를 골라 점검해요.</p></div>';
    const n = Math.min(TODAY_N, days.reduce((a, d) => a + dayOf(d).words.length, 0));
    h += '<p>' + esc(dayRange(days)) + '에서 무작위 ' + n + '단어. 매일 새로 뽑혀요.' + (p.mode === 'type' ? ' 주관식은 단어마다 뜻 하나를 골라 예문 빈칸으로 물어요.' : p.mode === 'mean' ? ' 뜻 쓰기는 단어마다 뜻 하나를 골라 한글 뜻을 직접 써요.' : '') + '</p>';
    h += '<div class="seg" id="modeSeg"><button data-mode="choice" class="' + (p.mode === 'choice' ? 'on' : '') + '">객관식</button><button data-mode="type" class="' + (p.mode === 'type' ? 'on' : '') + '">예문 빈칸</button><button data-mode="mean" class="' + (p.mode === 'mean' ? 'on' : '') + '">뜻 쓰기</button></div>';
    h += '<div class="row">' + (t ? '<span class="today-done">오늘 <b>' + t.score + ' / ' + t.total + '</b> 완료</span><button class="btn ghost" data-act="today">다시 풀기</button>' : '<button class="btn" data-act="today">오늘의 ' + n + '문제 시작</button>') + '</div></div>';
    return h;
  }

  // ── Day 화면 ──
  function dayView(n) {
    const d = dayOf(n);
    const wrongIn = d.words.filter(w => isOpenWrong(w)).length;
    const p = store.pref;
    let h = '<div class="day-hero"><span class="big">Day ' + n + '</span><span class="big-o">Day ' + n + '</span></div>';
    h += '<div class="panel"><h3>단어 공부</h3><p>책 순서대로 단어를 훑어봅니다. 뜻 가리기를 켜면 분홍색 뜻이 가려지고, 누르면 하나씩 보입니다.</p><button class="btn ghost" data-act="study" data-day="' + n + '">Day ' + n + ' 단어장 보기</button></div>';
    h += '<div class="panel"><h3>VOCA TEST</h3><p>객관식은 보기 중 <b>맞는 뜻을 모두</b> 고릅니다. 주관식은 <b>뜻마다 한 문제</b>씩, 예문 빈칸에 들어갈 단어를 쓰거나(예문 빈칸) 단어를 보고 그 뜻을 한글로 씁니다(뜻 쓰기). 한 단어의 뜻을 모두 맞혀야 □ 한 칸이 채워져요.</p>';
    h += '<div class="seg" id="modeSeg"><button data-mode="choice" class="' + (p.mode === 'choice' ? 'on' : '') + '">객관식 (모든 뜻 고르기)</button><button data-mode="type" class="' + (p.mode === 'type' ? 'on' : '') + '">주관식 (예문 빈칸)</button><button data-mode="mean" class="' + (p.mode === 'mean' ? 'on' : '') + '">주관식 (뜻 쓰기)</button></div>';
    h += '<label class="chk"><input type="checkbox" id="optShuffle" ' + (p.order === 'shuffle' ? 'checked' : '') + '>순서 섞기</label>';
    h += '<div class="row"><button class="btn" data-act="test" data-day="' + n + '" data-set="all">전체 ' + qCount(d.words.map(w => ({ d: n, w })), p.mode) + '문제 시작</button>';
    h += '<button class="btn ghost" data-act="test" data-day="' + n + '" data-set="wrong"' + (wrongIn ? '' : ' disabled') + '>오답 단어 ' + wrongIn + '</button></div></div>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ── 단어장 ──
  function study(n) {
    const d = dayOf(n);
    let h = '<div class="sec-title"><h2>Day ' + n + ' <span class="kr">단어장</span></h2></div>';
    h += '<div class="study-tools row"><label class="chk" style="margin:0"><input type="checkbox" id="hideMeans">뜻 가리기</label><label class="chk" style="margin:0"><input type="checkbox" id="writeMeans">뜻 직접 쓰기</label><span class="spacer"></span><button class="btn sm" data-act="test" data-day="' + n + '" data-set="all">이 Day 시험 보기</button></div>';
    h += '<div class="write-bar" id="writeBar" hidden><span>뜻 자리에 한글 뜻을 직접 쓰고 Enter를 누르면 바로 채점돼요. 핵심 뜻 하나만 맞으면 정답이에요.</span><span class="ws" id="writeScore"></span><button class="btn sm" data-act="writecheck">모두 채점</button><button class="btn ghost sm" data-act="writereset">다시 쓰기</button></div>';
    h += '<div class="study" id="studyList" data-day="' + n + '">' + d.words.map(w => entryHTML(n, w)).join('') + '</div>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // 단어장 뜻 직접 쓰기: 뜻 자리를 빈칸으로 바꾸고 그 자리에서 한글 뜻을 쓴다
  function setWriteMode(on) {
    const list = document.getElementById('studyList'); if (!list) return;
    const n = +list.dataset.day; const d = dayOf(n);
    document.getElementById('writeBar').hidden = !on;
    if (on) { const hm = document.getElementById('hideMeans'); if (hm.checked) { hm.checked = false; list.classList.remove('hide-means'); } }
    list.classList.toggle('write-means', on);
    list.querySelectorAll('.entry').forEach((el, wi) => {
      const w = d.words[wi];
      el.querySelectorAll('.sense').forEach((se, si) => {
        const head = se.querySelector('.s-head');
        head.querySelectorAll('.mean').forEach((m, j) => { m.hidden = on; });
        let box = head.querySelector('.wm');
        if (on && !box) {
          box = document.createElement('input'); box.className = 'wm'; box.type = 'text'; box.autocomplete = 'off'; box.spellcheck = false;
          box.placeholder = '뜻 쓰기'; box.dataset.wi = wi; box.dataset.si = si; box.enterKeyHint = 'next';
          const res = document.createElement('span'); res.className = 'wres';
          head.appendChild(box); head.appendChild(res);
        }
        if (!on && box) { box.remove(); const r = head.querySelector('.wres'); if (r) r.remove(); se.classList.remove('w-ok', 'w-no'); }
      });
    });
    updateWriteScore();
  }
  function gradeWrite(box) {
    const list = document.getElementById('studyList'); const d = dayOf(+list.dataset.day);
    const w = d.words[+box.dataset.wi]; const sn = w.s[+box.dataset.si]; const se = box.closest('.sense');
    const v = box.value.trim(); const res = se.querySelector('.wres');
    se.classList.remove('w-ok', 'w-no');
    if (!v) { res.textContent = ''; return; }
    const ok = meanOK(v, sn);
    se.classList.add(ok ? 'w-ok' : 'w-no');
    res.innerHTML = (ok ? '<b>정답</b> ' : '<b>다시</b> ') + esc(sn.parts.map(p => p.m).join(' / '));
  }
  function updateWriteScore() {
    const el = document.getElementById('writeScore'); if (!el) return;
    const all = document.querySelectorAll('#studyList .wm').length;
    const ok = document.querySelectorAll('#studyList .sense.w-ok').length, done = ok + document.querySelectorAll('#studyList .sense.w-no').length;
    el.textContent = all ? '맞힘 ' + ok + ' / ' + all + (done < all ? ' (채점 ' + done + ')' : '') : '';
  }

  // ── 시험 ──
  let state = null;
  // 주관식은 뜻(갈래)마다 한 문제: 그 뜻의 기출 예문에서 단어 자리를 비운다
  function expand(list) {
    const out = [];
    list.forEach(x => { if (x.si != null) out.push(x); else x.w.s.forEach((s, si) => out.push({ d: x.d, w: x.w, si })); });
    return out;
  }
  function byWord(list) {
    const seen = new Set(), out = [];
    list.forEach(x => { const k = wkey(x.d, x.w); if (!seen.has(k)) { seen.add(k); out.push({ d: x.d, w: x.w }); } });
    return out;
  }
  const perSense = mode => mode === 'type' || mode === 'mean';
  const qCount = (list, mode) => perSense(mode) ? expand(list).length : byWord(list).length;
  function startTest(list, label) {
    if (!list.length) { toast('풀 문제가 없어요'); return; }
    const p = store.pref;
    let q = perSense(p.mode) ? expand(list) : byWord(list);
    q = p.order === 'shuffle' ? shuffle(q) : q;
    const tally = {};
    q.forEach(x => { const k = wkey(x.d, x.w); (tally[k] = tally[k] || { left: 0, bad: 0, w: x.w }).left++; });
    state = { list: q, i: 0, score: 0, wrong: [], label, mode: p.mode, answered: false, tally };
    question();
  }
  function headHTML() {
    const s = state;
    return '<div class="vt-head"><div class="vt-title">VOCA TEST<span>VOCA TEST</span><span>VOCA TEST</span></div>' +
      '<div class="vt-row"><span class="vt-score">Score:</span><span class="vt-box">' + s.score + ' / ' + s.list.length + '</span><span class="vt-pill">' + esc(s.label) + '</span></div>' +
      '<div class="progress"><i style="width:' + (s.i / s.list.length * 100) + '%"></i></div></div>';
  }
  function buildChoices(item) {
    const { d, w } = item; const mine = units(w);
    const mineTxt = new Set(mine.map(u => norm(u.m)));
    // 같은 Day(부족하면 전체)에서 다른 단어 뜻을 오답 보기로
    let pool = [];
    const add = src => src.forEach(o => { if (o.w === w.w) return; units(o).forEach(u => { const t = norm(u.m); if (!mineTxt.has(t) && !overlap(t, mineTxt)) pool.push({ p: u.p, m: u.m, ok: false }); }); });
    add(dayOf(d).words);
    if (pool.length < 8) DAYS.forEach(x => x.day !== d && add(x.words));
    const samePos = shuffle(pool.filter(c => mine.some(u => u.p && u.p === c.p)));
    const others = shuffle(pool);
    const nWrong = Math.max(3, Math.min(5, 8 - mine.length));
    const picked = []; const seen = new Set();
    for (const c of samePos.concat(others)) { const t = norm(c.m); if (seen.has(t)) continue; seen.add(t); picked.push(c); if (picked.length >= nWrong) break; }
    return shuffle(mine.map(u => ({ p: u.p, m: u.m, ok: true, si: u.si })).concat(picked));
  }
  function overlap(t, set) {
    for (const s of set) { if (!s || !t) continue; const a = t.split(','), b = s.split(','); if (a.some(x => x.length > 1 && b.includes(x))) return true; }
    return false;
  }
  function norm(t) {
    return String(t).replace(/\(.*?\)|\[.*?\]/g, m => m.length < 6 ? '' : m).replace(/[~\-…'"‘’“”]/g, '').replace(/^\s*(을|를|에|에게|와|과|의|이|가|으로|로)\s+/, '').replace(/\s+/g, '').replace(/[\/;]/g, ',').toLowerCase();
  }

  // 빈칸 문제: 그 뜻의 예문 가운데 단어가 들어 있는 한 문장(출처 포함)
  function clozeOf(s) {
    if (!s || !s.e || !s.c) return null;
    const segs = []; let a = 0, m; const re = new RegExp(CITE.source, 'g');
    while ((m = re.exec(s.e))) { segs.push([a, m.index + m[0].length]); a = m.index + m[0].length; }
    if (a < s.e.length) segs.push([a, s.e.length]);
    const g = segs.find(x => x[0] <= s.c[0] && s.c[1] <= x[1]) || [0, s.e.length];
    return { pre: s.e.slice(g[0], s.c[0]).replace(/^\s+/, ''), ans: s.e.slice(s.c[0], s.c[1]), post: s.e.slice(s.c[1], g[1]).replace(/\s+$/, '') };
  }
  const cleanAns = t => String(t).toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z' -]/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  function baseForms(w) {
    const x = w.w.replace(/\(pl\.[^)]*\)/g, '').trim(); const out = new Set();
    out.add(x.replace(/\(([a-z]+)\)/gi, '$1').replace(/\([^)]*\)/g, ''));
    out.add(x.replace(/\([^)]*\)/g, ''));
    (x.match(/\(([a-z ]+)\)/gi) || []).forEach(p => out.add(p.slice(1, -1)));
    return [...out].map(cleanAns).filter(Boolean);
  }
  function senseHead(s) {
    return '<div class="s-head">' + s.parts.map(p => (p.p ? '<span class="pos">' + esc(p.p) + '</span>' : '') + '<span class="mean">' + esc(p.m) + '</span>').join('') + '</div>';
  }

  // ── 뜻 쓰기 채점: 뜻 가운데 핵심어 하나만 맞아도 정답 (띄어쓰기, 괄호, 끝말 차이는 봐준다) ──
  function splitTop(t) {
    const out = []; let cur = '', dep = 0;
    for (const ch of t) { if ('([{'.includes(ch)) dep++; if (')]}'.includes(ch)) dep = Math.max(0, dep - 1); if ((ch === ',' || ch === ';') && !dep) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out.map(x => x.trim()).filter(Boolean);
  }
  function bracketVariants(p) {
    const m = p.match(/^(.*?)([가-힣A-Za-z0-9]*)\[([^\]]*)\](.*)$/);
    if (!m) return [p];
    const out = [];
    bracketVariants(m[4]).forEach(rest => {
      out.push(m[1] + m[2] + rest);
      m[3].split('/').forEach(a => { out.push(m[1] + a.trim() + rest); out.push(m[1] + m[2] + a.trim() + rest); });
    });
    return out;
  }
  const kn = t => String(t).replace(/~\s*(을|를|에게|에서|에|와|과|의|이|가|으로|로)?\s*/g, '').replace(/[^가-힣A-Za-z0-9]/g, '').toLowerCase();
  const kstem = t => t.replace(/(시키다|하다|되다|해지다|지다|이다|하는|되는|한|된|적인|적으로|적|스러운|스럽다|하게|히|의|함|됨|기|음|에|다)$/, '');
  function meanKeys(s) {
    const keys = new Set();
    s.parts.forEach(pp => splitTop(pp.m).forEach(piece => {
      const noAnti = piece.replace(/\(↔[^)]*\)/g, '').replace(/\([A-Za-z .\/]+\)/g, '');
      [noAnti.replace(/\([^)]*\)/g, ''), noAnti.replace(/[()]/g, '')].forEach(v => bracketVariants(v).forEach(x => {
        const k = kn(x); if (k) keys.add(k);
        // '으로부터 발생하다'처럼 앞말이 붙은 뜻은 뒷부분('발생하다')만 써도 된다
        const ws = x.trim().split(/\s+/);
        for (let i = 1; i < ws.length; i++) { const t = kn(ws.slice(i).join(' ')); if (t.length >= 3 && kstem(t).length >= 2) keys.add(t); }
      }));
    }));
    return [...keys];
  }
  function meanOK(input, s) {
    const keys = meanKeys(s);
    const chunks = [input].concat(input.split(/[,\/;·]+|\s+또는\s+/)).map(kn).filter(c => c.length >= 1);
    return chunks.some(c => keys.some(k => {
      if (c === k) return true;
      const cs = kstem(c), ks = kstem(k);
      if (!cs) return false; // '하다'처럼 끝말만 쓴 답은 안 된다
      if (cs && cs === ks) return true;
      if (c.length >= 2 && k.includes(c) && c.length >= k.length * 0.5) return true;
      if (k.length >= 2 && c.includes(k) && k.length >= c.length * 0.4) return true;
      if (cs.length >= 2 && ks.length >= 2 && (ks === cs || (ks.includes(cs) && cs.length >= ks.length * 0.6) || (cs.includes(ks) && ks.length >= cs.length * 0.6))) return true;
      return false;
    }));
  }
  window.__meanOK = (t, m) => meanOK(t, { parts: [{ m }] });

  function question() {
    const s = state; s.answered = false;
    const item = s.list[s.i]; const { d, w } = item;
    let h = headHTML();
    if (s.mode === 'choice') {
      const nU = units(w).length;
      h += '<div class="q-instr"><span class="n">' + (s.i + 1) + '</span>다음 영어 단어의 우리말 뜻을 <u>모두</u> 고르시오.</div>';
      h += '<div class="qcard"><span class="tab">Day ' + d + '</span><div class="entry-top" style="margin-right:26px">' + (w.f ? '<span class="fbadge">f: ' + esc(w.f) + '</span>' : '') + '<span class="leader"></span>' + boxesHTML(wkey(d, w)) + '</div>';
      h += '<div class="hw"><span class="say" data-say="' + esc(w.w) + '">' + esc(w.w) + '</span>' + spk(w.w) + '</div>';
      h += '<div class="hint">뜻 <b>' + nU + '개</b>' + (w.s.length > 1 ? ', 품사/의미 ' + w.s.length + '갈래' : '') + '</div>';
      s.choices = buildChoices(item); s.sel = new Set();
      h += '<div class="choices">' + s.choices.map((c, i) => '<button class="choice" data-ci="' + i + '"><span class="ck"></span>' + (c.p ? '<span class="pos">' + esc(c.p) + '</span>' : '') + '<span>' + esc(c.m) + '</span></button>').join('') + '</div>';
    } else if (s.mode === 'mean') {
      const sn = w.s[item.si];
      h += '<div class="q-instr"><span class="n">' + (s.i + 1) + '</span>다음 영어 단어의 뜻을 한글로 쓰시오.</div>';
      h += '<div class="qcard"><span class="tab">Day ' + d + '</span><div class="entry-top" style="margin-right:26px">' + (w.f ? '<span class="fbadge">f: ' + esc(w.f) + '</span>' : '') + '<span class="leader"></span>' + boxesHTML(wkey(d, w)) + '</div>';
      h += '<div class="hw"><span class="say" data-say="' + esc(w.w) + '">' + esc(w.w) + '</span>' + spk(w.w) + '</div>';
      h += '<div class="sense cloze"><div class="s-head"><span class="num">' + (item.si + 1) + '</span>' + sn.parts.map(p => p.p ? '<span class="pos">' + esc(p.p) + '</span>' : '').join('') + '<span class="mean-q">?</span></div>';
      if (sn.pt) h += '<div class="pattern">' + esc(sn.pt) + '</div>';
      if (sn.e) h += '<div class="ex"><div class="e">' + markWord(sn.e, w, sn.c) + spk(sn.e, '예문 듣기') + '</div></div>';
      h += '</div>';
      h += '<div class="hint">' + (w.s.length > 1 ? '이 단어의 뜻 ' + w.s.length + '갈래 가운데 ' + (item.si + 1) + '번 뜻, ' : '') + '핵심 뜻 하나만 맞으면 정답</div>';
      h += '<input class="typeline kr" id="typed" type="text" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="한글 뜻 쓰기">';
    } else {
      const sn = w.s[item.si]; const cz = clozeOf(sn); const first = (cz ? cz.ans : baseForms(w)[0] || w.w).trim()[0] || '';
      h += '<div class="q-instr"><span class="n">' + (s.i + 1) + '</span>' + (cz ? '빈칸에 들어갈 단어를 문장에 맞는 형태로 쓰시오.' : '다음 뜻을 가진 영어 단어를 쓰시오.') + '</div>';
      h += '<div class="qcard"><span class="tab">Day ' + d + '</span><div class="entry-top" style="margin-right:26px">' + (w.f ? '<span class="fbadge">f: ' + esc(w.f) + '</span>' : '') + '<span class="leader"></span>' + boxesHTML(wkey(d, w)) + '</div>';
      h += '<div class="sense cloze"><div class="s-head"><span class="num">' + (item.si + 1) + '</span>' + senseHead(sn).replace(/^<div class="s-head">|<\/div>$/g, '') + '</div>';
      if (cz) {
        const len = Math.max(2, cz.ans.length - 1);
        h += '<div class="ex"><div class="e">' + esc(cz.pre) + '<span class="blank"><b>' + esc(first) + '</b><i style="width:' + Math.min(12, len * 0.5 + 0.5).toFixed(1) + 'em"></i></span>' + esc(cz.post) + '</div></div>';
      }
      h += '</div>';
      h += '<div class="hint">' + (w.s.length > 1 ? '이 단어의 뜻 ' + w.s.length + '갈래 가운데 ' + (item.si + 1) + '번, ' : '') + '<b>' + esc(first) + '</b>로 시작</div>';
      h += '<input class="typeline" id="typed" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="' + esc(first) + '로 시작하는 단어">';
    }
    h += '<div class="actions"><button class="btn" data-act="check">정답 확인</button><button class="btn ghost" data-act="dunno">모르겠어요</button><span class="spacer"></span><button class="btn ghost sm" data-act="quit">그만하기</button></div>';
    h += '<div id="reveal"></div></div>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
    const ta = document.getElementById('typed'); if (ta) ta.focus();
  }

  function check(giveUp) {
    const s = state; if (s.answered) return; s.answered = true;
    const item = s.list[s.i]; const { w } = item;
    if (s.mode === 'choice') {
      const hitSense = w.s.map(() => true);
      const btns = $app.querySelectorAll('.choice');
      let allRight = !giveUp;
      s.choices.forEach((c, i) => {
        const on = s.sel.has(i); const b = btns[i];
        if (c.ok && on) b.classList.add('right');
        else if (c.ok && !on) { b.classList.add('missed'); allRight = false; hitSense[c.si] = false; }
        else if (!c.ok && on) { b.classList.add('wrong'); allRight = false; }
        b.disabled = true;
      });
      return finish(allRight, { marks: allRight ? null : hitSense.map(x => x ? 'hit' : 'miss'), missed: hitSense.filter(x => !x).length, giveUp });
    }
    if (s.mode === 'mean') {
      const inp = document.getElementById('typed'); const raw = giveUp ? '' : inp.value.trim(); inp.disabled = true;
      const ok = !!raw && meanOK(raw, w.s[item.si]);
      const marks = w.s.map((x, i) => i === item.si ? 'cur ' + (ok ? 'hit' : 'miss') : '');
      return finish(ok, { marks, typed: raw, giveUp });
    }
    const inp = document.getElementById('typed'); const typed = cleanAns(giveUp ? '' : inp.value); inp.disabled = true;
    const cz = clozeOf(w.s[item.si]); const bases = baseForms(w);
    const exact = cz ? cleanAns(cz.ans) : null;
    const ok = !!typed && (typed === exact || bases.includes(typed));
    const note = ok && cz && typed !== exact ? '문장 속 형태는 ' + cz.ans : '';
    const marks = w.s.map((x, i) => i === item.si ? 'cur ' + (ok ? 'hit' : 'miss') : '');
    finish(ok, { marks, typed: giveUp ? '' : inp.value.trim(), cz, note, giveUp });
  }
  function tally(item, ok) {
    const k = wkey(item.d, item.w); const t = state.tally[k];
    if (t.prev === undefined) t.prev = store.wrongs[wordKey(item.w)] ? Object.assign({}, store.wrongs[wordKey(item.w)]) : null;
    t.left--; if (!ok) { t.bad++; markWrong(item.d, item.w); state.wrongTouched = true; }
    return settle(k);
  }
  function settle(k) {
    const t = state.tally[k];
    if (t.left > 0 || t.bad > 0 || t.done) return false;
    t.done = true; store.box[k] = Math.min(5, (store.box[k] || 0) + 1); if (isOpenWrong(t.w)) state.wrongTouched = true; markRight(t.w);
    return true;
  }
  function finish(ok, o) {
    const s = state; const item = s.list[s.i]; const { d, w } = item; const k = wkey(d, w);
    if (ok) s.score++; else s.wrong.push(item);
    const filled = tally(item, ok);
    if (s.kind !== 'today' && !store.tested[d]) store.tested[d] = localDate();
    save();
    let h = '<div class="reveal"><div class="verdict ' + (ok ? 'ok' : 'no') + '">' + (ok ? '정답!' + (filled ? ' □ 한 칸 채움' : '') : (o.giveUp ? '같이 외워 봐요' : '아쉬워요'));
    if (s.mode === 'choice') h += ok ? '' : ' <small>' + (o.missed ? '놓친 뜻 ' + o.missed + '개' : '틀린 보기를 골랐어요') + '</small>';
    else if (o.note) h += ' <small>' + esc(o.note) + '</small>';
    else if (!ok && o.typed) h += ' <small>쓴 답: ' + esc(o.typed) + '</small>';
    h += '</div>';
    if (s.mode === 'type' && o.cz) h += '<div class="ex answer"><div class="e">' + esc(o.cz.pre) + '<mark>' + esc(o.cz.ans) + '</mark>' + esc(o.cz.post) + spk(o.cz.pre + o.cz.ans + o.cz.post, '예문 듣기') + '</div></div>';
    h += entryHTML(d, w, { marks: o.marks, small: true });
    h += '<div class="actions">' + (!ok && s.mode !== 'choice' && !o.giveUp && o.typed ? '<button class="btn ghost" data-act="override">제가 맞았어요</button>' : '') +
      '<span class="spacer"></span><button class="btn" data-act="next" id="nextBtn">' + (s.i + 1 < s.list.length ? '다음 문제 →' : '결과 보기') + '</button></div></div>';
    const actions = $app.querySelector('.qcard > .actions'); if (actions) actions.remove();
    document.getElementById('reveal').innerHTML = h;
    $app.querySelector('.vt-box').textContent = s.score + ' / ' + s.list.length;
    const nb = document.getElementById('nextBtn'); if (nb) nb.focus({ preventScroll: true });
    const tb = $app.querySelector('.qcard > .entry-top .boxes'); if (tb) tb.outerHTML = boxesHTML(k);
    if (s.mode === 'type' && ok) speak(o.cz ? o.cz.ans : w.w);
  }
  function override() {
    const s = state; const item = s.list[s.i]; const k = wkey(item.d, item.w);
    s.wrong = s.wrong.filter(x => x !== item); s.score++;
    const t = state.tally[k]; t.bad--;
    if (t.bad <= 0) { const wk = wordKey(item.w); if (t.prev) store.wrongs[wk] = t.prev; else delete store.wrongs[wk]; }
    settle(k); save();
    toast('정답으로 바꿨어요'); next();
  }
  function next() {
    const s = state; s.i++;
    if (s.i >= s.list.length) return result();
    question();
  }
  function result(partial) {
    const s = state; const total = partial ? s.i : s.list.length; const pct = Math.round(s.score / total * 100);
    const dayNum = s.list.every(x => x.d === s.list[0].d) ? s.list[0].d : null;
    if (dayNum && s.full && !partial && s.kind !== 'today') store.best[dayNum] = Math.max(store.best[dayNum] || 0, pct);
    if (s.kind === 'today' && !partial) store.today = { date: localDate(), score: s.score, total };
    save(); pushLater(true);
    let h = headHTML().replace('width:' + (s.i / s.list.length * 100), 'width:100');
    h += '<div class="result-score"><span class="v">' + s.score + '</span><span class="t">/ ' + total + ' (' + pct + '%)</span></div>' + (partial ? '<p class="lead">중간에 그만둔 시험이라 최고 점수에는 기록되지 않아요.</p>' : '');
    h += '<p class="lead">' + (s.wrong.length ? '틀린 단어 ' + new Set(s.wrong.map(x => wkey(x.d, x.w))).size + '개(' + s.wrong.length + '문제)를 다시 보고, 한 번 더 풀어 보세요.' : '모두 맞혔어요! 다섯 칸을 다 채울 때까지 반복해 보세요.') + '</p>';
    h += '<div class="row">' + (s.wrong.length ? '<button class="btn" data-act="retry">틀린 문제 다시 풀기</button>' : '') + (dayNum || s.todayRun ? '<button class="btn ghost" data-act="again">처음부터 다시</button>' : '') + (dayNum && !s.todayRun ? '<button class="btn ghost" data-day="' + dayNum + '" data-act="day">Day ' + dayNum + '로</button>' : '') + '<button class="btn ghost" data-act="home">Day 목록</button></div>';
    h += '<div class="sync" id="syncBox"></div>';
    if (s.wrong.length) {
      // 같은 단어는 한 줄로: 틀린 뜻만 모아서 보여 준다
      const groups = [], at = {};
      s.wrong.forEach(x => { const k = wkey(x.d, x.w); if (at[k] == null) { at[k] = groups.length; groups.push({ w: x.w, si: [] }); } if (x.si != null) groups[at[k]].si.push(x.si); else groups[at[k]].all = true; });
      h += '<div class="wrong-list">' + groups.map((x, i) => {
        const m = x.all || !x.si.length ? units(x.w).map(u => u.m).join(' / ') : x.si.sort((a, b) => a - b).map(si => x.w.s[si].parts.map(p => p.m).join(', ')).join(' / ');
        return '<div class="wl"><span class="n">' + (i + 1) + '</span><span class="w say" data-say="' + esc(x.w.w) + '">' + esc(x.w.w) + '</span><span class="m">' + esc(m) + '</span></div>';
      }).join('') + '</div>';
    }
    $app.innerHTML = h;
    window.scrollTo(0, 0);
    syncResult(s, total, pct, partial, dayNum);
  }

  // 학습계획(Dayly) 자동 기록
  function syncResult(s, total, pct, partial, dayNum) {
    const box = document.getElementById('syncBox'); const P = window.PlannerSync;
    if (!box || !P || total < 1 || s.synced) return;
    if (!P.loggedIn()) {
      box.innerHTML = loginForm();
      pendingSync = () => syncResult(s, total, pct, partial, dayNum);
      return;
    }
    s.synced = true;
    box.innerHTML = '<span>학습계획에 기록하는 중…</span>';
    // 시험 줄 하나 + 전체 오답 줄 하나. 오답만 다시 푼 시험은 오답 줄만 고친다.
    const lines = [];
    const wrongOnly = s.kind === 'retry' || s.kind === 'wrong' || s.kind === 'wrongnote';
    if (!wrongOnly) lines.push({ text: (s.todayRun ? 'Today' : 'DAY' + dayNum + (s.review ? ' 복습' : '')) + ' test ' + s.score + '/' + total, partial: !!partial });
    // 오답 줄은 오답 시험(오답 단어, 오답 노트, 틀린 문제 다시 풀기)을 풀었을 때만, 그 시험에서 낸 문제 수 기준으로 적는다.
    // 예: 오답 10문제 중 7개 맞히면 "오답 test 7/10". Day 시험, Today Test는 그 시험 줄 하나만 적는다.
    if (wrongOnly) lines.push({ text: '오답 test ' + s.score + '/' + total });
    if (!lines.length) { box.innerHTML = ''; return; }
    P.record({ lines })
      .then(r => { box.className = 'sync ok'; box.innerHTML = '<span>학습계획 \'' + esc(r.space) + '\' 오늘 [영어]에 ' + r.lines.map(x => '\'' + esc(x) + '\'').join(', ') + (r.created ? ' 항목을 새로 만들어' : '') + ' 적었어요.</span> <a href="' + P.plannerUrl + '" target="_blank" rel="noopener">보러 가기</a>'; })
      .catch(e => { s.synced = false; box.className = 'sync err'; box.innerHTML = '<span>학습계획에 기록하지 못했어요: ' + esc(e.message || e) + '</span> <button class="btn ghost sm" data-act="resync">다시 시도</button>'; s._resync = () => syncResult(s, total, pct, partial, dayNum); });
  }

  function wrongNote() {
    const st = wrongStats(); const all = wrongItems(false); const open = all.filter(x => isOpenWrong(x.w));
    let h = '<div class="sec-title"><h2>오답 <span class="kr">노트</span></h2></div>';
    if (!all.length) { $app.innerHTML = h + '<p class="empty">틀린 단어가 없어요.</p>'; return; }
    h += '<div class="wrong-sum"><span class="lab">오답</span><span class="v">' + st.ok + '</span><span class="t">/ ' + st.total + '</span><span class="note">어느 시험에서 틀렸든 단어 하나로 모아요. 틀린 뒤에 다시 맞히면 맞힌 오답이 돼요.</span></div>';
    h += '<div class="study-tools row"><label class="chk" style="margin:0"><input type="checkbox" id="hideMeans">뜻 가리기</label><span class="spacer"></span>' +
      '<button class="btn sm" data-act="wrongtest" data-set="open"' + (open.length ? '' : ' disabled') + '>못 맞힌 오답 ' + open.length + '개 시험</button><button class="btn ghost sm" data-act="wrongtest" data-set="all">전체 오답 ' + all.length + '개 시험</button></div>';
    h += '<div class="study" id="studyList">' + all.map(x => '<div class="wn ' + (isOpenWrong(x.w) ? 'open' : 'done') + '"><span class="wtag">' + (isOpenWrong(x.w) ? '못 맞힘' : '맞힘') + '</span><span class="wday">Day ' + x.d + '</span></div>' + entryHTML(x.d, x.w)).join('') + '</div>';
    $app.innerHTML = h; window.scrollTo(0, 0);
  }

  // ── 이벤트 ──
  function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
  document.getElementById('homeBtn').onclick = () => go('#');
  $app.addEventListener('click', e => {
    const c = e.target.closest('.choice');
    if (c && state && !state.answered) { const i = +c.dataset.ci; if (state.sel.has(i)) state.sel.delete(i); else state.sel.add(i); c.classList.toggle('on'); return; }
    const sm = e.target.closest('#modeSeg button');
    if (sm) { store.pref.mode = sm.dataset.mode; save(); const y = window.scrollY; route(); window.scrollTo(0, y); return; }
    const sayEl = e.target.closest('[data-say]');
    if (sayEl) { speak(sayEl.dataset.say); return; }
    const hideOn = document.getElementById('studyList') && document.getElementById('studyList').classList.contains('hide-means');
    if (hideOn) { const se = e.target.closest('.sense, .drv'); if (se) { se.classList.toggle('show'); return; } }
    const b = e.target.closest('[data-act],[data-day]'); if (!b) return;
    const act = b.dataset.act, n = +b.dataset.day;
    if (!act && n) return go('#day/' + n);
    switch (act) {
      case 'day': return go('#day/' + n);
      case 'study': return go('#study/' + n);
      case 'home': return go('#');
      case 'wrongnote': return go('#wrong');
      case 'writecheck': document.querySelectorAll('#studyList .wm').forEach(gradeWrite); updateWriteScore(); return;
      case 'writereset': document.querySelectorAll('#studyList .wm').forEach(x => { x.value = ''; gradeWrite(x); }); updateWriteScore(); return;
      case 'test': {
        const d = dayOf(n); const set = b.dataset.set;
        let list = d.words.map(w => ({ d: n, w }));
        if (set === 'wrong') list = list.filter(x => isOpenWrong(x.w));
        if (set === 'notmast') list = list.filter(x => (store.box[wkey(n, x.w)] || 0) < 5);
        const review = isReview(n); location.hash = '#test/' + n; startTest(list, 'DAY ' + n + (review ? ' 복습' : '')); if (!state) return; state.full = set === 'all'; state.src = list; state.kind = set; state.review = review; return;
      }
      case 'wrongtest': {
        const list = wrongItems(b.dataset.set !== 'all');
        location.hash = '#test/wrong'; startTest(list, '오답'); state.kind = 'wrongnote'; state.src = list; return;
      }
      case 'resync': return state && state._resync && state._resync();
      case 'check': return check(false);
      case 'dunno': return check(true);
      case 'next': return next();
      case 'override': return override();
      case 'quit': if (state && state.answered) state.i++; return state && state.i > 0 ? result(true) : go(state.todayRun ? '#' : '#day/' + state.list[0].d);
      case 'retry': { const l = state.wrong.slice(), lab = state.label, td = state.todayRun, rv = state.review; startTest(l, lab); state.kind = 'retry'; state.todayRun = td; state.review = rv; return; }
      case 'again': { const l = state.src || state.list, lab = state.label, full = state.full, kind = state.kind, td = state.todayRun, rv = state.review; startTest(l, lab); state.full = full; state.src = l; state.kind = kind; state.todayRun = td; state.review = rv; return; }
      case 'today': {
        const l = todayList(); if (!l.length) return;
        location.hash = '#test/today'; startTest(l, 'TODAY'); state.kind = 'today'; state.todayRun = true; state.src = l; return;
      }
    }
  });
  $app.addEventListener('change', e => {
    if (e.target.id === 'hideMeans') { if (e.target.checked && document.getElementById('writeMeans') && document.getElementById('writeMeans').checked) { document.getElementById('writeMeans').checked = false; setWriteMode(false); } document.getElementById('studyList').classList.toggle('hide-means', e.target.checked); }
    if (e.target.id === 'writeMeans') setWriteMode(e.target.checked);
    if (e.target.id === 'optShuffle') { store.pref.order = e.target.checked ? 'shuffle' : 'book'; save(); }
  });
  document.addEventListener('keydown', e => {
    if (e.target.classList && e.target.classList.contains('wm') && e.key === 'Enter' && !e.isComposing) {
      e.preventDefault(); gradeWrite(e.target); updateWriteScore();
      const all = [...document.querySelectorAll('#studyList .wm')]; const nx = all[all.indexOf(e.target) + 1]; if (nx) nx.focus();
      return;
    }
    if (!state || !location.hash.startsWith('#test')) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      if (state.answered) { e.preventDefault(); next(); }
      else if (e.target.id === 'typed' || state.mode === 'choice') { e.preventDefault(); check(false); }
    } else if (!state.answered && state.mode === 'choice' && /^[1-9]$/.test(e.key)) {
      const btn = $app.querySelector('.choice[data-ci="' + (+e.key - 1) + '"]'); if (btn) btn.click();
    }
  });
  function route() {
    const h = location.hash.slice(1).split('/');
    if (h[0] === 'day' && dayOf(+h[1])) return dayView(+h[1]);
    if (h[0] === 'study' && dayOf(+h[1])) return study(+h[1]);
    if (h[0] === 'wrong') return wrongNote();
    if (h[0] === 'test' && state) return; // 시험 진행 중
    if (h[0] === 'test' && dayOf(+h[1])) return dayView(+h[1]);
    home();
  }
  window.addEventListener('hashchange', route);
  route();
  // 로그인되어 있으면: 계정 진도 불러오기, 예전 방식 기록 옮기기, 지워진 기록 되살리기
  function afterLogin() {
    pullProgress();
    const P = window.PlannerSync; if (!P || !P.loggedIn()) return;
    P.migrateOld().then(r => {
      const n = typeof r === 'number' ? r : r.n; const first = (r && r.first) || {}; let ch = false;
      Object.keys(first).forEach(d => { const v = firstTested(store.tested[d], first[d]); if (v !== store.tested[d]) { store.tested[d] = v; ch = true; } });
      if (ch) save();
      if (n) toast('학습계획의 단어 시험 기록 ' + n + '곳을 한 줄로 정리했어요');
      return P.restore();
    }).then(r => { if (r && r.n) toast('지워졌던 단어 시험 기록 ' + r.n + '곳을 학습계획 \'' + r.space + '\'에 되살렸어요'); })
      .catch(e => console.warn('planner migrate', e));
  }
  afterLogin();
})();
