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
  store.box = store.box || {}; store.wrong = store.wrong || {}; store.best = store.best || {}; store.pref = store.pref || { mode: 'choice', order: 'shuffle' };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} };
  const wkey = (d, w) => d + '|' + w.w;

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
  function markWord(text, w) {
    // 예문 속 표제어(변화형 포함)를 분홍색으로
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
    if (s.e || s.k) h += '<div class="ex">' + (s.e ? '<div class="e">' + markWord(s.e, w) + '</div>' : '') + (s.k ? '<div class="k">' + esc(s.k) + '</div>' : '') + '</div>';
    return h + '</div>';
  }
  function entryHTML(d, w, opts) {
    opts = opts || {};
    const k = wkey(d, w);
    let h = '<article class="entry">';
    h += '<div class="entry-top">' + (w.f ? '<span class="fbadge">f: ' + esc(w.f) + '</span>' : '') + '<span class="leader"></span>' + boxesHTML(k) + '</div>';
    h += '<div class="hw ' + (opts.small ? 'sm' : '') + '">' + esc(w.w) + '</div>';
    h += '<div class="senses">' + w.s.map((s, si) => senseHTML(w, s, si, opts.marks ? opts.marks[si] : '')).join('') + '</div>';
    if (w.d && w.d.length) {
      let c = 0, cf = 0;
      h += '<div class="derivs">' + w.d.map(x => {
        const lab = x.cf ? 'cf' + (++cf) : String(++c);
        return '<div class="drv"><span class="dnum ' + (x.cf ? 'cf' : '') + '">' + lab + '</span><span><span class="de">' + esc(x.e) + '</span> <span class="dk">' + esc(x.k) + '</span></span></div>';
      }).join('') + '</div>';
    }
    (w.t || []).forEach(t => { h += '<div class="tip"><b>센티</b><span>' + esc(t) + '</span></div>'; });
    return h + '</article>';
  }

  // ── 홈 ──
  function home() {
    state = null;
    const total = DAYS.reduce((a, d) => a + d.words.length, 0);
    const wrongN = Object.keys(store.wrong).length;
    let h = '<div class="sec-title"><h1>VOCA TEST<span class="dot"></span></h1></div>';
    h += '<p class="lead">Day를 골라 <b>단어의 모든 뜻</b>을 맞혀 보세요. 답을 내면 책처럼 모든 뜻과 기출 예문, 파생어가 펼쳐지고, 맞힐 때마다 단어 옆 <b>□□□□□</b> 다섯 칸이 하나씩 채워집니다. 총 ' + DAYS.length + ' Days, ' + total + '단어</p>';
    const P = window.PlannerSync;
    h += '<div class="home-tools"><button class="btn ghost sm" data-act="wrongnote"' + (wrongN ? '' : ' disabled') + '>오답 노트 ' + wrongN + '</button>' +
      (P ? '<span class="sync-pill ' + (P.loggedIn() ? 'on' : '') + '">' + (P.loggedIn() ? '학습계획 연동 중' + (P.email() ? ' (' + esc(P.email()) + ')' : '') : '<a href="' + P.plannerUrl + '" target="_blank" rel="noopener">학습계획에 로그인하면 결과가 자동 기록돼요</a>') + '</span>' : '') + '</div>';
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
    h += '</div><p class="foot">학습 기록은 이 기기의 브라우저에만 저장됩니다.</p>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ── Day 화면 ──
  function dayView(n) {
    const d = dayOf(n);
    const wrongIn = d.words.filter(w => store.wrong[wkey(n, w)]).length;
    const notMast = d.words.filter(w => (store.box[wkey(n, w)] || 0) < 5).length;
    const p = store.pref;
    let h = '<div class="day-hero"><span class="big">Day ' + n + '</span><span class="big-o">Day ' + n + '</span></div>';
    h += '<div class="panel"><h3>단어 공부</h3><p>책 순서대로 단어를 훑어봅니다. 뜻 가리기를 켜면 분홍색 뜻이 가려지고, 누르면 하나씩 보입니다.</p><button class="btn ghost" data-act="study" data-day="' + n + '">Day ' + n + ' 단어장 보기</button></div>';
    h += '<div class="panel"><h3>VOCA TEST</h3><p>객관식은 보기 중 <b>맞는 뜻을 모두</b> 고르고, 주관식은 아는 뜻을 모두 씁니다. 뜻을 하나라도 놓치면 오답입니다.</p>';
    h += '<div class="seg" id="modeSeg"><button data-mode="choice" class="' + (p.mode === 'choice' ? 'on' : '') + '">객관식 (모든 뜻 고르기)</button><button data-mode="type" class="' + (p.mode === 'type' ? 'on' : '') + '">주관식 (뜻 쓰기)</button></div>';
    h += '<label class="chk"><input type="checkbox" id="optShuffle" ' + (p.order === 'shuffle' ? 'checked' : '') + '>순서 섞기</label>';
    h += '<div class="row"><button class="btn" data-act="test" data-day="' + n + '" data-set="all">전체 ' + d.words.length + '문제 시작</button>';
    h += '<button class="btn ghost" data-act="test" data-day="' + n + '" data-set="notmast"' + (notMast && notMast < d.words.length ? '' : ' disabled') + '>□ 다 못 채운 단어 ' + notMast + '</button>';
    h += '<button class="btn ghost" data-act="test" data-day="' + n + '" data-set="wrong"' + (wrongIn ? '' : ' disabled') + '>틀린 단어 ' + wrongIn + '</button></div></div>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ── 단어장 ──
  function study(n) {
    const d = dayOf(n);
    let h = '<div class="sec-title"><h2>Day ' + n + ' <span class="kr">단어장</span></h2></div>';
    h += '<div class="study-tools row"><label class="chk" style="margin:0"><input type="checkbox" id="hideMeans">뜻 가리기</label><span class="spacer"></span><button class="btn sm" data-act="test" data-day="' + n + '" data-set="all">이 Day 시험 보기</button></div>';
    h += '<div class="study" id="studyList">' + d.words.map(w => entryHTML(n, w)).join('') + '</div>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ── 시험 ──
  let state = null;
  function startTest(list, label) {
    if (!list.length) { toast('풀 문제가 없어요'); return; }
    const p = store.pref;
    state = { list: p.order === 'shuffle' ? shuffle(list) : list.slice(), i: 0, score: 0, wrong: [], label, mode: p.mode, answered: false };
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
  function question() {
    const s = state; s.answered = false;
    const item = s.list[s.i]; const { d, w } = item;
    const nU = units(w).length;
    let h = headHTML();
    h += '<div class="q-instr"><span class="n">' + (s.i + 1) + '</span>' + (s.mode === 'choice' ? '다음 영어 단어의 우리말 뜻을 <u>모두</u> 고르시오.' : '다음 영어 단어에 해당하는 우리말 뜻을 모두 쓰시오.') + '</div>';
    h += '<div class="qcard"><span class="tab">Day ' + d + '</span><div class="entry-top" style="margin-right:26px">' + (w.f ? '<span class="fbadge">f: ' + esc(w.f) + '</span>' : '') + '<span class="leader"></span>' + boxesHTML(wkey(d, w)) + '</div>';
    h += '<div class="hw">' + esc(w.w) + '</div>';
    h += '<div class="hint">뜻 <b>' + nU + '개</b>' + (w.s.length > 1 ? ', 품사/의미 ' + w.s.length + '갈래' : '') + '</div>';
    if (s.mode === 'choice') {
      s.choices = buildChoices(item); s.sel = new Set();
      h += '<div class="choices">' + s.choices.map((c, i) => '<button class="choice" data-ci="' + i + '"><span class="ck"></span>' + (c.p ? '<span class="pos">' + esc(c.p) + '</span>' : '') + '<span>' + esc(c.m) + '</span></button>').join('') + '</div>';
    } else {
      h += '<textarea class="typebox" id="typed" placeholder="예) 의미하다, 의도하다, 비열한, 평균 — 쉼표로 구분해서 아는 뜻을 모두 쓰세요"></textarea>';
    }
    h += '<div class="actions"><button class="btn" data-act="check">정답 확인</button><button class="btn ghost" data-act="dunno">모르겠어요</button><span class="spacer"></span><button class="btn ghost sm" data-act="quit">그만하기</button></div>';
    h += '<div id="reveal"></div></div>';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
    const ta = document.getElementById('typed'); if (ta) ta.focus();
  }

  // 주관식 채점: 뜻 갈래마다 쉼표로 나눈 표현 중 하나라도 맞으면 그 뜻은 맞힌 것으로
  function norm(t) {
    return String(t).replace(/\(.*?\)|\[.*?\]/g, m => m.length < 6 ? '' : m).replace(/[~\-·…'"‘’“”]/g, '').replace(/^\s*(을|를|에|에게|와|과|의|이|가|으로|로)\s+/, '').replace(/\s+/g, '').replace(/[\/;]/g, ',').toLowerCase();
  }
  function variants(m) {
    const out = new Set();
    String(m).replace(/\([^)]*\)/g, ' ').replace(/[↔].*$/, '').split(/[,\/;]/).forEach(x => {
      x = x.trim(); if (!x) return;
      // 괄호 선택어: 의도[작정]이다 -> 의도이다, 작정이다 / (문서에) 명시하다 -> 명시하다
      const br = x.match(/^(.*?)\[(.+?)\](.*)$/);
      if (br) { out.add(br[1] + br[3]); out.add(br[1].replace(/\S+$/, '') + br[2] + br[3]); }
      out.add(x.replace(/\(.*?\)/g, '')); out.add(x.replace(/[()]/g, ''));
    });
    return [...out].map(v => v.replace(/[~\-·…'"‘’“”]/g, '').replace(/^(을|를|에|에게|와|과|의|이|가|으로|로|에서)\s+/, '').replace(/\s+/g, '')).filter(v => v.length);
  }
  const stripEnd = v => v.replace(/(하다|되다|이다|하는|한|적인|적|의|다|게|히|이|스러운|스럽다)$/, '');
  function matchUnit(answers, m) {
    const vs = variants(m);
    return answers.some(a => vs.some(v => {
      if (!a) return false;
      if (a === v) return true;
      const A = stripEnd(a), V = stripEnd(v);
      if (A.length >= 1 && A === V) return true;
      if (V.length >= 2 && A.length >= 2 && (a.includes(V) || v.includes(A))) return true;
      return false;
    }));
  }

  function check(giveUp) {
    const s = state; if (s.answered) return; s.answered = true;
    const item = s.list[s.i]; const { d, w } = item; const k = wkey(d, w);
    const U = units(w);
    const hitSense = w.s.map(() => true);
    let ok;
    if (s.mode === 'choice') {
      const btns = $app.querySelectorAll('.choice');
      let allRight = !giveUp;
      s.choices.forEach((c, i) => {
        const on = s.sel.has(i); const b = btns[i];
        if (c.ok && on) b.classList.add('right');
        else if (c.ok && !on) { b.classList.add('missed'); allRight = false; hitSense[c.si] = false; }
        else if (!c.ok && on) { b.classList.add('wrong'); allRight = false; }
        b.disabled = true;
      });
      ok = allRight;
    } else {
      const raw = (document.getElementById('typed') || {}).value || '';
      const answers = giveUp ? [] : raw.split(/[,\/\n;]+|\s{2,}/).map(x => x.trim()).filter(Boolean).flatMap(x => [x, ...x.split(/\s+/)]).map(x => x.replace(/[~\-·…'"‘’“”]/g, '').replace(/\s+/g, ''));
      U.forEach(u => { if (!matchUnit(answers, u.m)) hitSense[u.si] = false; });
      ok = !giveUp && hitSense.every(Boolean);
      document.getElementById('typed').disabled = true;
    }
    finish(ok, hitSense, giveUp);
  }
  function finish(ok, hitSense, giveUp) {
    const s = state; const item = s.list[s.i]; const { d, w } = item; const k = wkey(d, w);
    if (ok) { s.score++; store.box[k] = Math.min(5, (store.box[k] || 0) + 1); delete store.wrong[k]; }
    else { s.wrong.push(item); store.wrong[k] = Date.now(); }
    save();
    const missed = hitSense.filter(x => !x).length;
    let h = '<div class="reveal"><div class="verdict ' + (ok ? 'ok' : 'no') + '">' + (ok ? '정답! □ 한 칸 채움' : (giveUp ? '같이 외워 봐요' : '아쉬워요')) +
      (ok ? '' : ' <small>' + (missed ? '놓친 뜻 ' + missed + '개' : '틀린 보기를 골랐어요') + '</small>') + '</div>';
    const marks = hitSense.map(x => x ? 'hit' : 'miss');
    h += entryHTML(d, w, { marks: ok ? null : marks, small: true });
    h += '<div class="actions">' + (!ok && s.mode === 'type' && !giveUp ? '<button class="btn ghost" data-act="override">제가 맞았어요</button>' : '') +
      '<span class="spacer"></span><button class="btn" data-act="next" id="nextBtn">' + (s.i + 1 < s.list.length ? '다음 단어 →' : '결과 보기') + '</button></div></div>';
    const actions = $app.querySelector('.qcard > .actions'); if (actions) actions.remove();
    document.getElementById('reveal').innerHTML = h;
    $app.querySelector('.vt-box').textContent = s.score + ' / ' + s.list.length;
    const nb = document.getElementById('nextBtn'); if (nb) nb.focus({ preventScroll: true });
    // 체크박스 갱신
    const tb = $app.querySelector('.qcard > .entry-top .boxes'); if (tb) tb.outerHTML = boxesHTML(k);
  }
  function override() {
    const s = state; const item = s.list[s.i]; const k = wkey(item.d, item.w);
    s.wrong = s.wrong.filter(x => x !== item); s.score++;
    store.box[k] = Math.min(5, (store.box[k] || 0) + 1); delete store.wrong[k]; save();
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
    if (dayNum && s.full && !partial) store.best[dayNum] = Math.max(store.best[dayNum] || 0, pct);
    save();
    let h = headHTML().replace('width:' + (s.i / s.list.length * 100), 'width:100');
    h += '<div class="result-score"><span class="v">' + s.score + '</span><span class="t">/ ' + total + ' (' + pct + '%)</span></div>' + (partial ? '<p class="lead">중간에 그만둔 시험이라 최고 점수에는 기록되지 않아요.</p>' : '');
    h += '<p class="lead">' + (s.wrong.length ? '틀린 단어 ' + s.wrong.length + '개를 다시 보고, 한 번 더 풀어 보세요.' : '모두 맞혔어요! 다섯 칸을 다 채울 때까지 반복해 보세요.') + '</p>';
    h += '<div class="row">' + (s.wrong.length ? '<button class="btn" data-act="retry">틀린 단어 다시 풀기</button>' : '') + (dayNum ? '<button class="btn ghost" data-act="again">처음부터 다시</button><button class="btn ghost" data-day="' + dayNum + '" data-act="day">Day ' + dayNum + '로</button>' : '') + '<button class="btn ghost" data-act="home">Day 목록</button></div>';
    h += '<div class="sync" id="syncBox"></div>';
    if (s.wrong.length) {
      h += '<div class="wrong-list">' + s.wrong.map((x, i) => '<div class="wl"><span class="n">' + (i + 1) + '</span><span class="w">' + esc(x.w.w) + '</span><span class="m">' + esc(units(x.w).map(u => u.m).join(' / ')) + '</span></div>').join('') + '</div>';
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
      box.innerHTML = '<span>학습계획에 로그인해 두면 시험 결과가 자동으로 기록돼요.</span> <a href="' + P.plannerUrl + '" target="_blank" rel="noopener">학습계획 열기</a>';
      return;
    }
    s.synced = true;
    const suffix = { retry: '(오답 재시험)', wrong: '(틀린 단어)', notmast: '(남은 단어)' }[s.kind] || '';
    const label = dayNum ? 'DAY' + dayNum + suffix : '오답노트';
    box.innerHTML = '<span>학습계획에 기록하는 중…</span>';
    P.record({ label, score: s.score, total, pct, partial: !!partial, mode: s.mode === 'type' ? '주관식' : '객관식', wrong: s.wrong.map(x => x.w.w) })
      .then(r => { box.className = 'sync ok'; box.innerHTML = '<span>학습계획 \'' + esc(r.space) + '\' 오늘 [영어]에 \'' + esc(r.line) + '\'' + (r.created ? ' 항목을 새로 만들어' : '') + ' 적었어요.</span> <a href="' + P.plannerUrl + '" target="_blank" rel="noopener">보러 가기</a>'; })
      .catch(e => { s.synced = false; box.className = 'sync err'; box.innerHTML = '<span>학습계획에 기록하지 못했어요: ' + esc(e.message || e) + '</span> <button class="btn ghost sm" data-act="resync">다시 시도</button>'; s._resync = () => syncResult(s, total, pct, partial, dayNum); });
  }

  function wrongNote() {
    const list = [];
    DAYS.forEach(d => d.words.forEach(w => { if (store.wrong[wkey(d.day, w)]) list.push({ d: d.day, w }); }));
    let h = '<div class="sec-title"><h2>오답 <span class="kr">노트</span></h2></div>';
    if (!list.length) { $app.innerHTML = h + '<p class="empty">틀린 단어가 없어요.</p>'; return; }
    h += '<div class="study-tools row"><label class="chk" style="margin:0"><input type="checkbox" id="hideMeans">뜻 가리기</label><span class="spacer"></span><button class="btn sm" data-act="wrongtest">오답 ' + list.length + '개 시험</button></div>';
    h += '<div class="study" id="studyList">' + list.map(x => entryHTML(x.d, x.w)).join('') + '</div>';
    $app.innerHTML = h; window.scrollTo(0, 0);
  }

  // ── 이벤트 ──
  function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
  document.getElementById('homeBtn').onclick = () => go('#');
  $app.addEventListener('click', e => {
    const c = e.target.closest('.choice');
    if (c && state && !state.answered) { const i = +c.dataset.ci; if (state.sel.has(i)) state.sel.delete(i); else state.sel.add(i); c.classList.toggle('on'); return; }
    const sm = e.target.closest('#modeSeg button');
    if (sm) { store.pref.mode = sm.dataset.mode; save(); sm.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === sm)); return; }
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
      case 'test': {
        const d = dayOf(n); const set = b.dataset.set;
        let list = d.words.map(w => ({ d: n, w }));
        if (set === 'wrong') list = list.filter(x => store.wrong[wkey(n, x.w)]);
        if (set === 'notmast') list = list.filter(x => (store.box[wkey(n, x.w)] || 0) < 5);
        location.hash = '#test/' + n; startTest(list, 'DAY ' + n); state.full = set === 'all'; state.src = list; state.kind = set; return;
      }
      case 'wrongtest': {
        const list = []; DAYS.forEach(d => d.words.forEach(w => { if (store.wrong[wkey(d.day, w)]) list.push({ d: d.day, w }); }));
        location.hash = '#test/wrong'; startTest(list, '오답'); return;
      }
      case 'resync': return state && state._resync && state._resync();
      case 'check': return check(false);
      case 'dunno': return check(true);
      case 'next': return next();
      case 'override': return override();
      case 'quit': if (state && state.answered) state.i++; return state && state.i > 0 ? result(true) : go('#day/' + state.list[0].d);
      case 'retry': { const l = state.wrong.slice(), lab = state.label; startTest(l, lab); state.kind = 'retry'; return; }
      case 'again': { const l = state.src || state.list, lab = state.label, full = state.full, kind = state.kind; startTest(l, lab); state.full = full; state.src = l; state.kind = kind; return; }
    }
  });
  $app.addEventListener('change', e => {
    if (e.target.id === 'hideMeans') document.getElementById('studyList').classList.toggle('hide-means', e.target.checked);
    if (e.target.id === 'optShuffle') { store.pref.order = e.target.checked ? 'shuffle' : 'book'; save(); }
  });
  document.addEventListener('keydown', e => {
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
  // 예전 방식으로 학습계획에 적힌 기록이 있으면 한 번 새 방식으로 옮긴다.
  if (window.PlannerSync && window.PlannerSync.loggedIn()) {
    window.PlannerSync.migrateOld().then(n => { if (n) toast('예전 기록 ' + n + '개를 [영어] 아래로 옮겼어요'); }).catch(e => console.warn('planner migrate', e));
  }
})();
