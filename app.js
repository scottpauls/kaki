(() => {
'use strict';
const KAKI_JS = 12;
if (window.KAKI_HTML !== KAKI_JS) {   // page and script are from different versions (stale cache): wipe caches and reload once
  if (!sessionStorage.getItem('kaki_reloaded')) {
    sessionStorage.setItem('kaki_reloaded', '1');
    Promise.all([navigator.serviceWorker ? navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))) : 0, window.caches ? caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))) : 0]).finally(() => location.reload());
  }
}
const KS = window.KANA_STROKES;
const KD = window.KANJI_DATA || [];
KS.kanji = Object.fromEntries(KD.map(k => [k.ch, k.s]));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const store = { load(k, d) { try { return JSON.parse(localStorage.getItem('nh_' + k)) ?? d; } catch { return d; } }, save(k, v) { try { localStorage.setItem('nh_' + k, JSON.stringify(v)); } catch {} } };

let progress = store.load('progress', {});
let vocab = store.load('vocab', []);
let cfg = store.load('cfg', { script: 'hira', mode: 'trace', palm: true });
if (!cfg.strict) { cfg.strict = 'forgiving'; store.save('cfg', cfg); }
const saveP = () => store.save('progress', progress), saveV = () => store.save('vocab', vocab), saveC = () => store.save('cfg', cfg);

/* ---------- kana tables ---------- */
const GROUPS = [
  ['Vowels', 'あいうえお', 'a i u e o'], ['K', 'かきくけこ', 'ka ki ku ke ko'], ['S', 'さしすせそ', 'sa shi su se so'],
  ['T', 'たちつてと', 'ta chi tsu te to'], ['N', 'なにぬねの', 'na ni nu ne no'], ['H', 'はひふへほ', 'ha hi fu he ho'],
  ['M', 'まみむめも', 'ma mi mu me mo'], ['Y', 'やゆよ', 'ya yu yo'], ['R', 'らりるれろ', 'ra ri ru re ro'],
  ['W · N', 'わをん', 'wa wo n'], ['G (dakuten)', 'がぎぐげご', 'ga gi gu ge go'], ['Z', 'ざじずぜぞ', 'za ji zu ze zo'],
  ['D', 'だぢづでど', 'da ji zu de do'], ['B', 'ばびぶべぼ', 'ba bi bu be bo'], ['P (handakuten)', 'ぱぴぷぺぽ', 'pa pi pu pe po'],
  ['Small', 'ゃゅょっ', 'ya yu yo tsu'],
];
const toKata = c => String.fromCodePoint(c.codePointAt(0) + 0x60);
const kanaList = script => GROUPS.flatMap(([g, chars, rom]) => { const r = rom.split(' '); return [...chars].map((c, i) => ({ ch: script === 'kata' ? toKata(c) : c, ro: r[i], group: g })); }).filter(k => KS[script][k.ch]);
const strokesFor = ch => KS.hira[ch] || KS.kata[ch] || KS.kanji[ch];
const isKana = ch => !!(KS.hira[ch] || KS.kata[ch]);
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const kjPrimary = k => k.kun[0] || k.on[0] || '';
const kjReadings = k => [k.kun.length ? 'kun ' + k.kun.slice(0, 3).join('・') : '', k.on.length ? 'on ' + k.on.slice(0, 3).join('・') : ''].filter(Boolean).join('  ·  ');
const cleanM = k => { const m = k.m.filter(x => !/radical|^counter|^suffix|^prefix/i.test(x)); return m.length ? m : k.m; };
const kanjiList = () => KD.map(k => ({ ch: k.ch, ro: cleanM(k).slice(0, 3).map(cap).join(', '), short: cap(cleanM(k)[0]), read: kjReadings(k), say: kjPrimary(k), group: 'JLPT ' + k.lvl, kj: k }));
const charList = script => script === 'kanji' ? kanjiList() : kanaList(script);
let jaVoice = null;
const pickVoice = () => { const v = speechSynthesis.getVoices(); jaVoice = v.find(x => /^ja[-_]JP$/i.test(x.lang) && /kyoko|otoya|siri/i.test(x.name)) || v.find(x => /^ja/i.test(x.lang)) || null; };
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', pickVoice); }
const speak = (t, rate = .85) => new Promise(resolve => {
  if (!('speechSynthesis' in window)) { flash('Speech is not supported in this browser.'); return resolve(); }
  if (!jaVoice) pickVoice();
  const go = () => {
    const u = new SpeechSynthesisUtterance(t); u.lang = 'ja-JP'; u.rate = rate; u.volume = 1; if (jaVoice) u.voice = jaVoice;
    u.onend = resolve;
    u.onerror = e => { if (e.error !== 'canceled' && e.error !== 'interrupted') flash('Could not play speech (' + e.error + ').'); resolve(); };
    speechSynthesis.resume(); speechSynthesis.speak(u); setTimeout(resolve, 4000);
  };
  if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(go, 80); } else go();
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* speech recognition (Safari/Chrome); returns list of alternative transcripts */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const standalone = !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
const listen = (status = () => {}) => new Promise((resolve, reject) => {
  try { speechSynthesis.cancel(); } catch {}
  const r = new (window.KAKI_FAKE_SR || SR)(); r.lang = 'ja-JP'; r.maxAlternatives = 6; r.interimResults = false; r.continuous = false;
  let done = false, audio = false, speech = false;
  const fin = (fn, v) => { if (!done) { done = true; clearTimeout(t); fn(v); } };
  r.onaudiostart = () => { audio = true; status('Mic is on — speak now.'); };
  r.onspeechstart = () => { speech = true; status('Hearing you…'); };
  r.onresult = e => { const a = [...e.results[0]], arr = a.map(x => x.transcript); arr.conf = a.map(x => x.confidence); fin(resolve, arr); };
  r.onnomatch = () => fin(reject, 'no-match');
  r.onend = () => fin(reject, !audio ? 'no-audio' : !speech ? 'no-speech' : 'no-match');
  r.onerror = e => fin(reject, e.error || 'error');
  const t = setTimeout(() => { try { r.stop(); } catch {} }, 9000);
  try { r.start(); } catch (e) { fin(reject, 'start-failed: ' + e.message); }
});
const toHira = s => [...s.normalize('NFKC')].map(c => /[\u30a1-\u30f6]/.test(c) ? String.fromCodePoint(c.codePointAt(0) - 0x60) : c).filter(c => /[\u3041-\u3096]/.test(c)).join('');

/* ---------- stroke geometry ---------- */
const meas = (() => { const s = el('svg', { width: 0, height: 0, style: 'position:absolute' }); document.body.appendChild(s); return s; })();
function sampleRef(d, n = 32) {
  const p = el('path', { d }, meas), L = p.getTotalLength(), out = [];
  for (let i = 0; i < n; i++) { const q = p.getPointAtLength(L * i / (n - 1)); out.push([q.x, q.y]); }
  meas.removeChild(p); return out;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathLen = pts => pts.reduce((s, p, i) => i ? s + dist(p, pts[i - 1]) : 0, 0);
function resample(pts, n = 32) {
  const L = [0]; for (let i = 1; i < pts.length; i++) L[i] = L[i - 1] + dist(pts[i], pts[i - 1]);
  const total = L[L.length - 1]; if (!total) return Array.from({ length: n }, () => pts[0]);
  const out = []; let j = 1;
  for (let k = 0; k < n; k++) {
    const t = total * k / (n - 1); while (j < pts.length - 1 && L[j] < t) j++;
    const seg = L[j] - L[j - 1] || 1, f = Math.min(1, Math.max(0, (t - L[j - 1]) / seg));
    out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f]);
  }
  return out;
}
/* matching strictness: t = tolerance multiplier, c = how much of a consistent offset to forgive,
   rev = accept a stroke drawn in the opposite direction, order = require the standard stroke order when writing from memory */
const STRICT = { strict: { t: .75, c: 0, sh: 11, rev: false, order: true }, normal: { t: 1, c: .3, sh: 11, rev: false, order: true }, forgiving: { t: 1.25, c: .5, sh: 10, rev: true, order: false } };
const strictness = () => STRICT[cfg.strict] || STRICT.forgiving;
function cmpStroke(u, ref, T, c, sh) {
  const n = u.length; let ox = 0, oy = 0; for (let i = 0; i < n; i++) { ox += u[i][0] - ref[i][0]; oy += u[i][1] - ref[i][1]; }
  const ax = ox / n * c, ay = oy / n * c, adj = p => [p[0] - ax, p[1] - ay]; let s = 0;
  for (let i = 0; i < n; i++) s += dist(adj(u[i]), ref[i]);
  const avg = s / n, st = dist(adj(u[0]), ref[0]), en = dist(adj(u[n - 1]), ref[n - 1]);
  let shape = 0; for (let i = 0; i < n; i++) shape += dist([u[i][0] - ox / n, u[i][1] - oy / n], ref[i]);   // shape alone, ignoring where it was drawn
  return { avg, ok: avg < 15 * T && st < 24 * T && en < 24 * T && shape / n < sh * T };
}
function matchStroke(user, ref, tol = 1) {
  const S = strictness(), T = tol * S.t, lr = pathLen(ref), lu = pathLen(user);
  const lenOk = lr < 12 || (lu > lr * .45 / Math.sqrt(S.t) && lu < lr * 2.3 * Math.sqrt(S.t));
  const u = resample(user); let r = cmpStroke(u, ref, T, S.c, S.sh), reversed = false;
  if (lenOk && !r.ok && S.rev) { const rr = cmpStroke(u.slice().reverse(), ref, T, S.c, S.sh); if (rr.ok) { r = rr; reversed = true; } }
  return { avg: r.avg, ok: lenOk && r.ok, reversed };
}
/* match a character's drawn strokes (local coordinates) to its reference strokes; forgiving mode accepts any order */
function assignStrokes(userPts, refs) {
  const n = refs.length, used = new Set(), map = userPts.map(() => -1);
  userPts.forEach((p, j) => {
    if (j < n && !used.has(j) && matchStroke(p, refs[j], 1.2).ok) { used.add(j); map[j] = j; return; }
    if (strictness().order) return;
    let best = -1, bs = 1e9;
    refs.forEach((r, k) => { if (used.has(k)) return; const m = matchStroke(p, r, 1.2); if (m.ok && m.avg < bs) { bs = m.avg; best = k; } });
    if (best >= 0) { used.add(best); map[j] = best; }
  });
  return { map, matched: map.filter(x => x >= 0).length, inOrder: map.every((x, j) => x === j) };
}
const bbox = pts => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };

/* ---------- ink: thin, pressure-sensitive ---------- */
/* Apple Pencil reports pressure 0..1 (light writing is ~0.1-0.5), so it is amplified; touch/mouse get a fixed mid width. */
const smoothP = (e, prev) => { const p = e.pointerType === 'pen' && e.pressure > 0 ? Math.min(1, e.pressure * 1.8) : .4; return prev == null ? p : prev * .5 + p * .5; };
const inkW = p => .5 + 3.4 * Math.pow(p, .8);
function renderInk(g, pts, pr) {
  g.innerHTML = '';
  for (let i = 1; i < pts.length; i++) el('line', { x1: pts[i - 1][0].toFixed(2), y1: pts[i - 1][1].toFixed(2), x2: pts[i][0].toFixed(2), y2: pts[i][1].toFixed(2), 'stroke-width': inkW(((pr[i - 1] ?? .4) + (pr[i] ?? .4)) / 2).toFixed(2) }, g);
}

/* ---------- writing pad ---------- */
class Pad {
  constructor(svg, cb = {}) {
    this.svg = svg; this.cb = cb; this.penSeen = false; this.token = 0;
    svg.innerHTML = '';
    el('rect', { x: 1, y: 1, width: 107, height: 107, class: 'frame' }, svg);
    el('path', { d: 'M54.5 1V108M1 54.5H108', class: 'grid' }, svg);
    this.gGuide = el('g', { class: 'guide' }, svg); this.gRef = el('g', { class: 'ref' }, svg);
    this.gDone = el('g', { class: 'done' }, svg); this.gWatch = el('g', { class: 'watch' }, svg);
    this.gHint = el('g', { class: 'hint' }, svg); this.gInk = el('g', {}, svg); this.gDot = el('g', {}, svg);
    svg.addEventListener('pointerdown', e => this.down(e)); svg.addEventListener('pointermove', e => this.move(e));
    svg.addEventListener('pointerup', e => this.up(e)); svg.addEventListener('pointercancel', e => this.up(e));
  }
  load(ch, mode) {
    this.ch = ch; this.strokes = strokesFor(ch) || []; this.ref = this.strokes.map(d => sampleRef(d)); this.mode = mode; this.reset();
  }
  reset() {
    this.token++;
    for (const g of [this.gGuide, this.gRef, this.gDone, this.gWatch, this.gHint, this.gInk, this.gDot]) g.innerHTML = '';
    this.idx = 0; this.misses = 0; this.user = []; this.finished = false; this.perfect = true; this.cur = null; this.peeking = false;
    if (this.mode === 'trace') { this.strokes.forEach(d => el('path', { d }, this.gGuide)); this.dot(); }
  }
  dot() {
    this.gDot.innerHTML = ''; if (this.mode !== 'trace' || this.idx >= this.strokes.length) return;
    const [x, y] = this.ref[this.idx][0]; el('circle', { cx: x, cy: y, r: 4.2, class: 'dot' }, this.gDot);
    const t = el('text', { x, y: y + 1.6, class: 'dotn' }, this.gDot); t.textContent = this.idx + 1;
  }
  peek(on) { this.gGuide.innerHTML = ''; if (on) this.strokes.forEach(d => el('path', { d }, this.gGuide)); }
  pt(e) { const m = this.svg.getScreenCTM().inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [p.x, p.y]; }
  accept(e) {
    if (this.finished && this.mode === 'trace') return false;
    if (e.pointerType === 'pen') { this.penSeen = true; return true; }
    if (e.pointerType === 'touch' && this.penSeen && cfg.palm) return false; return true;
  }
  down(e) {
    if (!this.accept(e) || this.cur) return; e.preventDefault(); try { this.svg.setPointerCapture(e.pointerId); } catch {}
    this.token++; this.gWatch.innerHTML = ''; this.gHint.innerHTML = '';
    this.cur = { id: e.pointerId, pts: [this.pt(e)], pr: [smoothP(e, null)], el: el('g', { class: 'ink' }, this.gInk) };
  }
  move(e) {
    if (!this.cur || e.pointerId !== this.cur.id) return; e.preventDefault();
    const c = this.cur, evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const p = this.pt(ev), last = c.pts[c.pts.length - 1]; if (dist(p, last) < .25) continue;
      const pr = smoothP(ev, c.pr[c.pr.length - 1]); c.pts.push(p); c.pr.push(pr);
      el('line', { x1: last[0].toFixed(2), y1: last[1].toFixed(2), x2: p[0].toFixed(2), y2: p[1].toFixed(2), 'stroke-width': inkW((c.pr[c.pr.length - 2] + pr) / 2).toFixed(2) }, c.el);
    }
  }
  up(e) {
    if (!this.cur || e.pointerId !== this.cur.id) return; const { pts, pr, el: ink } = this.cur; this.cur = null;
    if (pathLen(pts) < 4) { ink.remove(); return; }
    if (this.mode === 'trace') this.evalTrace(pts, ink); else this.user.push({ pts, pr, el: ink });
    this.cb.onChange && this.cb.onChange(this);
  }
  evalTrace(pts, ink) {
    const n = this.strokes.length, m = matchStroke(pts, this.ref[this.idx]);
    if (m.ok) {
      ink.remove(); el('path', { d: this.strokes[this.idx] }, this.gDone); this.idx++; this.misses = 0; this.gHint.innerHTML = ''; this.dot();
      if (this.idx >= n) { this.finished = true; this.cb.onDone && this.cb.onDone({ mode: 'trace', pass: true, perfect: this.perfect }); }
      else this.cb.onMsg && this.cb.onMsg(m.reversed ? 'Right shape — but that stroke normally goes the other way.' : '');
      return;
    }
    this.perfect = false; this.misses++; ink.classList.add('bad'); setTimeout(() => ink.remove(), 380);
    let msg = 'Not quite — start at the red dot and follow the guide.';
    for (let j = this.idx + 1; j < n; j++) if (matchStroke(pts, this.ref[j]).ok) { msg = `That looks like stroke ${j + 1}. Stroke order matters — go with stroke ${this.idx + 1}.`; break; }
    this.cb.onMsg && this.cb.onMsg(msg, 'no');
    if (this.misses >= 2) { this.gHint.innerHTML = ''; el('path', { d: this.strokes[this.idx] }, this.gHint); }
  }
  undo() {
    if (this.mode === 'trace') { if (this.idx > 0 && !this.finished) { this.gDone.lastChild.remove(); this.idx--; this.dot(); } }
    else { const u = this.user.pop(); if (u) u.el.remove(); this.gRef.innerHTML = ''; this.finished = false; }
  }
  check() {
    if (this.mode !== 'free' || !this.user.length) return null;
    const refAll = this.ref.flat(), rb = bbox(refAll), ub = bbox(this.user.flatMap(u => u.pts));
    const s = Math.max(rb.w, rb.h) / Math.max(ub.w, ub.h, 8);
    const tf = ([x, y]) => [(x - (ub.x0 + ub.w / 2)) * s + rb.x0 + rb.w / 2, (y - (ub.y0 + ub.h / 2)) * s + rb.y0 + rb.h / 2];
    const n = this.ref.length;
    this.user.forEach(u => { u.pts = u.pts.map(tf); renderInk(u.el, u.pts, u.pr); });
    const as = assignStrokes(this.user.map(u => u.pts), this.ref), matched = as.matched;
    this.user.forEach((u, i) => u.el.classList.add(as.map[i] >= 0 ? 'good' : 'bad'));
    this.gRef.innerHTML = ''; this.strokes.forEach(d => el('path', { d }, this.gRef));
    this.finished = true;
    const pass = matched === n && this.user.length === n;
    return { mode: 'free', pass, matched, n, u: this.user.length, orderWarn: pass && !as.inOrder };
  }
  async watch() {
    this.reset(); this.peek(false); const tk = this.token;
    for (let i = 0; i < this.strokes.length; i++) {
      if (tk !== this.token) return;
      const p = el('path', { d: this.strokes[i] }, this.gWatch), L = p.getTotalLength();
      p.style.strokeDasharray = L; await p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 250 + L * 11, fill: 'forwards', easing: 'ease-in-out' }).finished.catch(() => {});
      await new Promise(r => setTimeout(r, 120));
    }
    if (tk === this.token) { await new Promise(r => setTimeout(r, 700)); if (tk === this.token) this.reset(); }
  }
}

/* ---------- navigation ---------- */
function show(v) {
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  if (v === 'words') renderWords(); if (v === 'quiz') quizSetup(); if (v === 'progress') renderProgress();
}
$$('nav button').forEach(b => b.onclick = () => show(b.dataset.v));

/* ---------- WRITE view ---------- */
const wpad = new Pad($('#w-pad'), {
  onMsg: (t, c) => setMsg(t, c),
  onDone: r => { markProgress(wCur.ch, r); setMsg(r.perfect ? 'Perfect! ✓' : 'Nice work ✓', 'ok'); renderList(); },
});
let wCur = null;
const key = (s, ch) => s + ch;
function setMsg(t, c = '') { const m = $('#w-msg'); m.textContent = t; m.className = 'msg ' + c; }
function level(s, ch) { const p = progress[key(s, ch)]; return !p ? 0 : (p.f ? 2 : p.t ? 1 : 0); }
function markProgress(ch, r) {
  const k = key(cfg.script, ch); const p = progress[k] || (progress[k] = { t: 0, f: 0 });
  if (r.mode === 'trace') p.t++; else { if (r.pass) p.f++; srsGrade(cfg.script === 'kanji' ? idKanji(ch) : idKana(cfg.script, ch), r.pass); } saveP();
}
let chartOpen = false;
function applyLayout() {
  const free = cfg.mode === 'free';
  $('.writegrid').classList.toggle('nochart', free && !chartOpen);
  $('#w-chart').style.display = free ? '' : 'none'; $('#w-chart').textContent = chartOpen ? '☰ Hide chart' : '☰ Show chart';
}
function selectKana(k) {
  wCur = k; $('#w-char').textContent = k.ch; $('#w-ro').textContent = k.ro; $('#w-read').textContent = k.read || ''; loadPad(); renderList();
}
function loadPad() {
  if (!wCur) return; wpad.load(wCur.ch, cfg.mode); setMsg(cfg.mode === 'trace' ? 'Follow the red dot, stroke by stroke.' : `Write “${wCur.ro}” from memory, then press Check.`);
  $$('#w-mode button').forEach(b => b.classList.toggle('on', b.dataset.m === cfg.mode));
  $('#w-check').style.display = cfg.mode === 'free' ? '' : 'none'; $('#w-peek').style.display = cfg.mode === 'free' ? '' : 'none';
  $('#w-char').style.visibility = cfg.mode === 'free' ? 'hidden' : 'visible';
  applyLayout();
}
function renderList() {
  const list = charList(cfg.script), box = $('#w-list'); box.innerHTML = '';
  let g = null, grid;
  for (const k of list) {
    if (k.group !== g) { g = k.group; const h = document.createElement('h4'); h.textContent = g; box.appendChild(h); grid = document.createElement('div'); grid.className = 'chips'; box.appendChild(grid); }
    const b = document.createElement('button'); b.className = 'chip' + (wCur && wCur.ch === k.ch ? ' sel' : '');
    b.innerHTML = `<i class="l${level(cfg.script, k.ch)}"></i><span class="c jp">${k.ch}</span><span class="r">${k.short || k.ro}</span>`;
    b.onclick = () => { if (cfg.mode === 'free') chartOpen = false; selectKana(k); }; grid.appendChild(b);
  }
}
$$('#w-script button').forEach(b => b.onclick = () => {
  cfg.script = b.dataset.s; saveC(); $$('#w-script button').forEach(x => x.classList.toggle('on', x === b));
  const l = charList(cfg.script); selectKana(l[0]);
});
$$('#w-mode button').forEach(b => b.onclick = () => { cfg.mode = b.dataset.m; chartOpen = false; saveC(); loadPad(); });
$('#w-chart').onclick = () => { chartOpen = !chartOpen; applyLayout(); };
$('#w-watch').onclick = () => { if (wCur) { $('#w-char').style.visibility = 'visible'; wpad.mode = wpad.mode; wpad.watch(); } };
$('#w-undo').onclick = () => wpad.undo();
$('#w-clear').onclick = () => { loadPad(); };
$('#w-peek').onclick = () => { wpad.peek(true); setTimeout(() => wpad.mode === 'free' && !wpad.finished && wpad.peek(false), 1600); };
$('#w-check').onclick = () => {
  const r = wpad.check(); if (!r) { setMsg('Draw the character first.', 'no'); return; }
  markProgress(wCur.ch, r); renderList();
  if (r.pass) setMsg(r.orderWarn ? 'All strokes match ✓ — the stroke order differs from the standard one, though.' : 'Great — all strokes match ✓', 'ok');
  else if (r.u !== r.n) setMsg(`This one has ${r.n} strokes; you drew ${r.u}. Green shows the reference.`, 'no');
  else setMsg(`${r.matched} of ${r.n} strokes matched (shape and order). Red ones need work.`, 'no');
};
$('#w-next').onclick = () => { const l = charList(cfg.script), i = l.findIndex(k => k.ch === wCur.ch); selectKana(l[(i + 1) % l.length]); };
$('#w-spk').onclick = () => wCur && speak(wCur.say || wCur.ch);
$('#w-strict').value = cfg.strict; $('#w-strict').onchange = e => { cfg.strict = e.target.value; saveC(); setMsg('Matching set to ' + cfg.strict + '.'); };
$('#w-palm').checked = cfg.palm; $('#w-palm').onchange = e => { cfg.palm = e.target.checked; saveC(); };

/* ---------- romaji <-> kana ---------- */
const kataToHira = s => [...s].map(c => /[\u30a1-\u30f6]/.test(c) ? String.fromCodePoint(c.codePointAt(0) - 0x60) : c).join('');
const R2K = (() => {
  const t = {}, add = (k, rs) => rs.split(' ').forEach(r => { t[r] = k; });
  'あいうえお'.split('').forEach((k, i) => { t['aiueo'[i]] = k; });
  const rows = { k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも', r: 'らりるれろ', g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ' };
  for (const [c, ks] of Object.entries(rows)) [...ks].forEach((k, i) => { t[c + 'aiueo'[i]] = k; });
  add('や', 'ya'); add('ゆ', 'yu'); add('よ', 'yo'); add('わ', 'wa'); add('を', 'wo');
  add('し', 'shi'); add('ち', 'chi'); add('つ', 'tsu'); add('ふ', 'fu'); add('じ', 'ji');
  const dg = { ky: 'き', gy: 'ぎ', sh: 'し', sy: 'し', j: 'じ', jy: 'じ', zy: 'じ', ch: 'ち', ty: 'ち', ny: 'に', hy: 'ひ', by: 'び', py: 'ぴ', my: 'み', ry: 'り', dy: 'ぢ' };
  for (const [p, k] of Object.entries(dg)) for (const [v, sm] of [['a', 'ゃ'], ['u', 'ゅ'], ['o', 'ょ']]) t[p + (p.endsWith('y') || p === 'sh' || p === 'ch' || p === 'j' ? '' : 'y') + v] = k + sm;
  add('しぇ', 'she'); add('ちぇ', 'che'); add('じぇ', 'je'); add('ふぁ', 'fa'); add('ふぃ', 'fi'); add('ふぇ', 'fe'); add('ふぉ', 'fo');
  return t;
})();
/* romaji (Hepburn/Kunrei, macrons, long vowels, sokuon, n') -> hiragana, or null if it isn't valid romaji */
function romajiToKana(str) {
  let s = String(str).toLowerCase().normalize('NFKC').replace(/ā/g, 'aa').replace(/ī/g, 'ii').replace(/ū/g, 'uu').replace(/ē/g, 'ee').replace(/ō/g, 'ou');
  s = s.replace(/[\s\-.]/g, ''); if (!s || !/^[a-z']+$/.test(s)) return null;
  let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "'") { i++; continue; }
    if (c === 'n' && s[i + 1] === "'") { out += 'ん'; i += 2; continue; }
    if (i + 1 < s.length && c === s[i + 1] && /[kstpcgzdbfhjmrwy]/.test(c)) { out += 'っ'; i++; continue; }
    if (c === 't' && s[i + 1] === 'c') { out += 'っ'; i++; continue; }
    let m = null; for (const len of [3, 2, 1]) { const sub = s.substr(i, len); if (R2K[sub]) { m = sub; break; } }
    if (m) { out += R2K[m]; i += m.length; continue; }
    if (c === 'n') { out += 'ん'; i++; continue; }
    return null;
  }
  return out;
}
/* hiragana/katakana -> Hepburn romaji */
function kanaToRomaji(str) {
  const s = kataToHira(String(str)).replace(/^(こんにち|こんばん)は$/, '$1わ'); let out = '', i = 0, dbl = false;
  while (i < s.length) {
    const c = s[i], n = s[i + 1]; let r = null, len = 1;
    if (c === 'っ') { dbl = true; i++; continue; }
    if (n && 'ゃゅょ'.includes(n) && HRO[c]) { const b = HRO[c], v = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o' }[n]; r = b === 'shi' ? 'sh' + v : b === 'chi' ? 'ch' + v : b === 'ji' ? 'j' + v : b.slice(0, -1) + 'y' + v; len = 2; }
    else if (c === 'ー') { const l = out.slice(-1); r = /[aiueo]/.test(l) ? l : ''; }
    else if (c === 'ん') r = n && 'あいうえおやゆよ'.includes(n) ? "n'" : 'n';
    else r = HRO[c] || c;
    if (dbl && r) { r = (r.startsWith('ch') ? 't' : r[0]) + r; dbl = false; }
    out += r; i += len;
  }
  return out;
}
/* do two kana strings sound the same (ignoring お/う and え/い long-vowel spelling, katakana, を/お)? */
const normSound = k => kataToHira(k).replace(/ー/g, '').replace(/([おこそとのほもよろごぞどぼぽょ])う/g, '$1お').replace(/([えけせてねへめれげぜでべぺ])い/g, '$1え').replace(/を/g, 'お').replace(/ぢ/g, 'じ').replace(/づ/g, 'ず').replace(/は/g, 'わ').replace(/へ/g, 'え');
const sameSound = (a, b) => normSound(a) === normSound(b);
const romajiOf = w => w.rom || (w.rd ? kanaToRomaji(w.rd) : '');
/* older imports kept romaji inside the English text ("neko, cat"): split it out once */
function migrateWords() {
  let changed = false;
  for (const w of vocab) {
    if (w.rom || !w.en) continue;
    const toks = w.en.split(/\s*,\s*/); if (toks.length < 2) continue;
    const k = romajiToKana(toks[0]); if (!k || !(w.rd ? sameSound(k, w.rd) : true)) continue;
    w.rom = toks[0]; if (!w.rd) w.rd = k; w.en = toks.slice(1).join(', '); changed = true;
  }
  if (changed) saveV();
}

/* ---------- vocab ---------- */
const JP = /[\u3040-\u30ff\u4e00-\u9fff\u3400-\u4dbf]/, KANJI = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const kanaOnly = s => [...s].every(c => /[\u3040-\u30ffー]/.test(c));
function parseVocab(text) {
  const out = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    line = line.replace(/[（(]([^)）]*)[)）]/g, (m, a) => JP.test(a) ? ',' + a + ',' : ' ' + a + ' ');
    let toks = line.includes('\t') ? line.split('\t') : line.split(/\s*[,;、，|]\s*|\s+[-–—:=]\s+/);
    toks = toks.map(t => t.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    let jp = toks.filter(t => JP.test(t)), lat = toks.filter(t => !JP.test(t));
    if (!jp.length) continue;
    if (!lat.length) { const m = jp[jp.length - 1].match(/^([\u3040-\u30ff\u4e00-\u9fffー・\s]+?)\s+([A-Za-z].*)$/); if (m) { jp = [m[1].trim()]; lat = [m[2]]; } }
    if (!jp.length || !lat.length) continue;
    let word = jp.find(t => KANJI.test(t)) || jp[0], rd = jp.find(t => t !== word && kanaOnly(t)) || (kanaOnly(word) ? word : '');
    word = word.replace(/\s+/g, ''); rd = rd.replace(/\s+/g, '');
    /* a Latin token that spells the kana reading is the romaji; with no kana reading, a leading valid-romaji token followed by the meaning is */
    let rom = '', ri = -1;
    if (lat.length > 1) ri = rd ? lat.findIndex(t => { const k = romajiToKana(t); return k && sameSound(k, rd); }) : (romajiToKana(lat[0]) ? 0 : -1);
    if (ri < 0 && rd && lat.length === 1 && /\s/.test(lat[0])) {   // "mizu water" with no separator: romaji is the leading word(s)
      const parts = lat[0].split(/\s+/);
      for (let k = 1; k < parts.length; k++) { const pre = parts.slice(0, k).join(' '), kk = romajiToKana(pre); if (kk && sameSound(kk, rd)) { rom = pre; lat = [parts.slice(k).join(' ')]; break; } }
    }
    if (ri >= 0) { rom = lat[ri]; lat = lat.filter((_, i) => i !== ri); if (!rd) rd = romajiToKana(rom); }
    out.push({ jp: word, rd, rom, en: lat.join(', ').trim() });
  }
  return out;
}
function addWords(list) {
  let added = 0;
  for (const w of list) { if (vocab.some(v => v.jp === w.jp && v.en.toLowerCase() === w.en.toLowerCase())) continue; vocab.push({ id: Date.now() + '' + Math.random().toString(36).slice(2, 6), ...w, box: 0, seen: 0 }); added++; }
  saveV(); return added;
}
const STARTER = `こんにちは, こんにちは, hello
ありがとう, ありがとう, thank you
はい, はい, yes
いいえ, いいえ, no
水, みず, water
猫, ねこ, cat
犬, いぬ, dog
食べる, たべる, to eat
飲む, のむ, to drink
見る, みる, to see / to watch
本, ほん, book
学校, がっこう, school
先生, せんせい, teacher
学生, がくせい, student
友達, ともだち, friend
お茶, おちゃ, tea
りんご, りんご, apple
駅, えき, station
今日, きょう, today
明日, あした, tomorrow
大きい, おおきい, big
小さい, ちいさい, small
おいしい, おいしい, delicious
さくら, さくら, cherry blossom
ごはん, ごはん, rice / meal
あめ, あめ, rain
いえ, いえ, house
くるま, くるま, car
さかな, さかな, fish
ほし, ほし, star`;
let editingId = null;
const WORD_LVL = ['New', 'Learning', 'Familiar', 'Mastered'];
function renderWords() {
  $('#wl-title').textContent = `Your words (${vocab.length})`;
  const box = $('#wl'); box.innerHTML = '';
  if (!vocab.length) { box.innerHTML = '<div style="padding:22px;color:var(--mute)">No words yet — paste some on the left, or add the starter set.</div>'; return; }
  for (const w of vocab) {
    const r = document.createElement('div');
    if (w.id === editingId) {
      r.className = 'wedit';
      r.innerHTML = `<label>Word<input class="e-jp" autocapitalize="off" autocomplete="off"></label><label>Reading (kana)<input class="e-rd" autocapitalize="off" autocomplete="off"></label><label>Romaji<input class="e-rom" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false"></label><label>Meaning<input class="e-en" autocomplete="off"></label>
        <div class="row" style="grid-column:1/-1;margin:2px 0 0"><button class="btn pri e-save">Save</button><button class="btn e-cancel">Cancel</button><button class="btn e-del" style="margin-left:auto">Delete word</button></div><div class="e-msg" style="grid-column:1/-1"></div>`;
      const q = s => r.querySelector(s);
      q('.e-jp').value = w.jp; q('.e-rd').value = w.rd || ''; q('.e-rom').value = w.rom || ''; q('.e-en').value = w.en;
      const bad = t => { q('.e-msg').textContent = t; };
      q('.e-cancel').onclick = () => { editingId = null; renderWords(); };
      q('.e-del').onclick = () => { if (confirm(`Delete “${w.jp}”?`)) { vocab = vocab.filter(v => v.id !== w.id); saveV(); editingId = null; renderWords(); } };
      q('.e-save').onclick = () => {
        const jp = q('.e-jp').value.trim(), rom = q('.e-rom').value.trim(), en = q('.e-en').value.trim();
        let rd = q('.e-rd').value.replace(/\s+/g, '');
        if (!jp || !en) return bad('A word and a meaning are required.');
        if (!rd && kanaOnly(jp)) rd = jp;
        if (!rd && rom) rd = romajiToKana(rom) || '';
        if (rd && !kanaOnly(rd)) return bad('The reading must be in kana. Leave it blank to fill it in from the romaji.');
        if (rom && !romajiToKana(rom)) return bad('That romaji isn’t valid — use letters like “neko” or “ohayō”.');
        if (rom && rd && !sameSound(romajiToKana(rom), rd) && !confirm('The romaji doesn’t match the kana reading. Save anyway?')) return;
        Object.assign(w, { jp, rd, rom, en }); saveV(); editingId = null; renderWords(); flash('Saved.');
      };
      box.appendChild(r); setTimeout(() => q('.e-en').focus(), 0); continue;
    }
    r.className = 'wrow tap'; r.title = 'Tap to edit';
    r.innerHTML = `<div class="jp"></div><div class="jp" style="font-size:16px;color:var(--mute)"></div><div></div><div class="pill">${WORD_LVL[stage(idWord(w))]}</div><button class="x" title="Edit">✎</button><button class="x" title="Remove">×</button>`;
    r.children[0].textContent = w.jp; r.children[1].textContent = w.rd && w.rd !== w.jp ? w.rd : '';
    const rmj = romajiOf(w); if (rmj) { const sm = document.createElement('small'); sm.style.cssText = 'display:block;font-family:inherit'; sm.textContent = rmj; r.children[1].appendChild(sm); }
    r.children[2].textContent = w.en;
    r.onclick = () => { editingId = w.id; renderWords(); };
    r.children[5].onclick = e => { e.stopPropagation(); if (confirm(`Remove “${w.jp}”?`)) { vocab = vocab.filter(v => v.id !== w.id); saveV(); renderWords(); } };
    box.appendChild(r);
  }
}
$('#imp-go').onclick = () => { const t = $('#imp').value, p = parseVocab(t), n = addWords(p); $('#imp').value = ''; renderWords(); flash(`Added ${n} word${n === 1 ? '' : 's'}${p.length < t.split('\n').filter(x => x.trim()).length ? ' (some lines were skipped — each needs Japanese + English)' : ''}.`); };
$('#imp-starter').onclick = () => { const n = addWords(parseVocab(STARTER)); renderWords(); flash(`Added ${n} starter words.`); };
$('#imp-file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const n = addWords(parseVocab(await f.text())); e.target.value = ''; renderWords(); flash(`Imported ${n} words from ${f.name}.`); };
$('#wl-export').onclick = () => { const t = vocab.map(w => [w.jp, w.rd, romajiOf(w), w.en].join(', ')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = 'kaki-words.csv'; a.click(); };
$('#wl-clear').onclick = () => { if (confirm('Remove all words?')) { vocab = []; saveV(); renderWords(); } };
function flash(t) { const n = document.createElement('div'); n.textContent = t; n.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#1d1b19;color:#fff;padding:12px 20px;border-radius:99px;z-index:20;font-weight:600;max-width:90vw'; document.body.appendChild(n); setTimeout(() => n.remove(), 2800); }

/* ---------- quiz ---------- */
const MODES = [
  { id: 'review', t: 'Daily review', d: '', review: true },
  { id: 'kread', t: 'Read the kana', d: 'See a character, pick its sound', kana: true },
  { id: 'kpick', t: 'Pick the kana', d: 'See a sound, pick the character', kana: true },
  { id: 'vj2e', t: 'Japanese → English', d: 'Choose the meaning of a word', vocab: 2 },
  { id: 've2j', t: 'English → Japanese', d: 'Choose the Japanese for a meaning', vocab: 2 },
  { id: 'vwrite', t: 'Write the word', d: 'Write a word’s reading in kana with your pencil', vocab: 1, write: true },
  { id: 'kjmean', t: 'Kanji meaning', d: 'See a kanji, pick its meaning (JLPT N5 + N4)', kanji: true },
  { id: 'kjread', t: 'Kanji reading', d: 'See a kanji, pick a reading', kanji: true },
  { id: 'kjwrite', t: 'Write the kanji', d: 'Read a meaning, write the kanji from memory', kanji: true },
  { id: 'ksay', t: 'Say the sequence', d: 'Read out a string of kana you’ve mastered — Kaki listens and checks', learned: 3 },
  { id: 'kdict', t: 'Dictation', d: 'Hear a string of kana you’ve mastered and write it by hand', learned: 3 },
];
/* kana the user has written correctly from memory, grouped by script (only scripts with 3+) */
function learnedSets() {
  return ['hira', 'kata'].map(script => {
    const ro = Object.fromEntries(kanaList(script).map(k => [k.ch, k.ro]));
    return { script, list: Object.keys(ro).filter(ch => (progress[key(script, ch)] || {}).f > 0).map(ch => ({ ch, ro: ro[ch] })) };
  }).filter(s => s.list.length >= 3);
}
function buildSeqQs(m) {
  const sets = learnedSets(), qs = [];
  for (let i = 0; i < 5; i++) {
    const s = sets[Math.random() * sets.length | 0], len = s.list.length >= 8 && Math.random() < .5 ? 4 : 3;
    const seq = shuffle(s.list).slice(0, len), text = seq.map(k => k.ch).join('');
    qs.push(m.id === 'ksay'
      ? { kind: 'say', seq, text, script: s.script, big: seq.map(k => k.ch).join(' '), sub: 'Say these characters out loud, in order.', speakSeq: seq }
      : { kind: 'dictate', seq, text, script: s.script, chars: seq.map(k => k.ch), speakSeq: seq, big: 'Listen, then write', sub: s.script === 'hira' ? 'in ひらがな' : 'in カタカナ' });
  }
  return qs;
}
let Q = null, qpad = null;
function quizSetup() {
  $('#q-setup').style.display = ''; $('#q-run').style.display = 'none'; const box = $('#q-modes'); box.innerHTML = '';
  let lv = $('#q-level');
  if (!lv) { lv = document.createElement('div'); lv.id = 'q-level'; lv.className = 'note'; lv.style.margin = '10px 0'; box.parentNode.insertBefore(lv, box); }
  const pool0 = eligibleWords(), minS = cfg.minStage ?? 1;
  lv.innerHTML = `<b>Word quizzes</b> use words whose kana are all at level <select id="q-minstage">${STAGE.map((s, i) => `<option value="${i}" ${i === minS ? 'selected' : ''}>${i === 0 ? 'any (Not started)' : s}</option>`).join('')}</select> or higher — <b>${pool0.length}</b> of ${vocab.length} words qualify.${vocab.some(w => !w.rd) && minS > 0 ? ` ${vocab.filter(w => !w.rd).length} word${vocab.filter(w => !w.rd).length === 1 ? ' has' : 's have'} no kana reading and ${vocab.filter(w => !w.rd).length === 1 ? 'is' : 'are'} skipped.` : ''}${pool0.length < 2 && vocab.length ? ' Practise more kana in the Write tab to unlock words.' : ''}`;
  $('#q-minstage').onchange = e => { cfg.minStage = +e.target.value; saveC(); quizSetup(); };
  for (const m of MODES) {
    const usable = m.write ? pool0.filter(wordWritable).length : pool0.length;
    let ok = m.learned ? learnedSets().length > 0 : (!m.vocab || usable >= m.vocab + (m.write ? 0 : 1));
    let why = m.learned ? ' — write at least 3 kana correctly “From memory” first' : vocab.length ? ' — not enough words made of kana you’ve practised yet' : ' — add some words first';
    let d = m.d;
    if (m.review) { const c = reviewQueue().count; ok = c > 0; d = ok ? `${c} item${c === 1 ? '' : 's'} due — kana, kanji and words, scheduled just before you’d forget them` : 'Nothing due right now. Practice some kana, kanji or add words and come back.'; why = ''; }
    const b = document.createElement('button'); b.className = 'mode'; b.style.opacity = ok ? 1 : .5; if (m.review) b.style.borderColor = 'var(--red)';
    b.innerHTML = `<b>${m.t}</b><span>${d}${ok ? '' : why}</span>`;
    b.onclick = () => ok ? startQuiz(m) : m.review ? flash('Nothing is due yet.') : m.learned ? (show('write'), flash('Pass 3+ kana in “From memory” mode to unlock this.')) : (show('words'), flash(vocab.length ? 'Not enough words yet — practise more kana in the Write tab, or lower the level on the Quiz page.' : 'Add some words to unlock this mode.')); box.appendChild(b);
  }
}
/* ---------- spaced repetition ---------- */
let srs = store.load('srs', {}), days = store.load('days', {});
const DAY = 864e5, NEW_PER_DAY = 8, SESSION = 12;
const dkey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/* simple SM-2: correct -> 1d, 3d, then ivl*ease; wrong -> back to learning, due again in 10 min */
function srsGrade(id, good) {
  const now = Date.now(), s = srs[id] || (srs[id] = { ease: 2.4, ivl: 0, reps: 0, lapses: 0, due: now, first: now });
  if (good) { s.reps++; s.ivl = s.reps === 1 ? 1 : s.reps === 2 ? 3 : Math.round(s.ivl * s.ease); s.ease = Math.min(2.8, s.ease + .05); s.due = now + s.ivl * DAY; }
  else { s.lapses++; s.reps = 0; s.ivl = 0; s.ease = Math.max(1.3, s.ease - .2); s.due = now + 10 * 60e3; }
  s.last = now; store.save('srs', srs);
  const d = days[dkey()] || (days[dkey()] = { n: 0, ok: 0 }); d.n++; if (good) d.ok++; store.save('days', days);
}
const idKana = (script, ch) => 'k:' + script + ':' + ch;
const idKanji = ch => 'j:' + ch;
const idWord = w => 'w:' + w.id;
const wordWritable = w => w.rd && [...w.rd].every(isKana);
/* word quizzes only use words whose reading is made of kana at or above the chosen learning level */
/* a kana counts as Learning once it has been traced, written, or answered in a quiz */
const kanaStage = ch => {
  const sc = KS.hira[ch] ? 'hira' : KS.kata[ch] ? 'kata' : null; if (!sc) return 9;   // ー etc. don't gate anything
  let s = stage(idKana(sc, ch));
  if (s === 0) { const p = progress[key(sc, ch)]; if (p && (p.t > 0 || p.f > 0)) s = 1; }
  return s;
};
const wordKanaOk = w => { const min = cfg.minStage ?? 1; if (min <= 0) return true; return !!w.rd && [...w.rd].every(c => kanaStage(c) >= min); };
const eligibleWords = () => vocab.filter(wordKanaOk);
const distractWords = () => { const e = eligibleWords(); return e.length >= 4 ? e : vocab; };
function reviewQueue() {
  const now = Date.now(), items = [];
  for (const script of ['hira', 'kata']) for (const k of kanaList(script)) if (progress[key(script, k.ch)] || srs[idKana(script, k.ch)]) items.push({ id: idKana(script, k.ch), type: 'kana', script, k });
  for (const k of KD) if (progress[key('kanji', k.ch)] || srs[idKanji(k.ch)]) items.push({ id: idKanji(k.ch), type: 'kanji', kj: k });
  if (vocab.length >= 2) for (const w of eligibleWords()) items.push({ id: idWord(w), type: 'vocab', w });
  const overdue = items.filter(e => srs[e.id] && srs[e.id].due <= now).sort((a, b) => srs[a.id].due - srs[b.id].due);
  const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
  const newToday = Object.values(srs).filter(s => s.first >= startToday.getTime()).length;
  const fresh = shuffle(items.filter(e => !srs[e.id])).slice(0, Math.max(0, NEW_PER_DAY - newToday));
  return { overdue, fresh, count: overdue.length + fresh.length, all: items };
}

/* ---------- question builders ---------- */
function qKana(k, ks, read) {
  const all = kanaList(ks), pool = shuffle(all.filter(x => x.ro !== k.ro)), uniq = [];
  for (const x of pool) { if (!uniq.some(u => u.ro === x.ro) && uniq.length < 3) uniq.push(x); }
  return { kind: 'choice', big: read ? k.ch : k.ro, sub: read ? '' : 'Which character?', speak: k.ch, kana: k, script: ks, opts: shuffle([k, ...uniq]).map(o => ({ label: read ? o.ro : o.ch, jp: !read, ok: o.ro === k.ro })) };
}
function qKanji(k, mean) {
  const info = `${k.ch} = ${cleanM(k).slice(0, 3).join(', ')} · ${kjReadings(k)}`, val = x => mean ? cap(cleanM(x)[0]) : kjPrimary(x);
  const uniq = []; for (const x of shuffle(KD)) { if (x !== k && val(x) && val(x) !== val(k) && !uniq.some(u => val(u) === val(x)) && uniq.length < 3) uniq.push(x); }
  return { kind: 'choice', kj: k, info, big: k.ch, sub: mean ? 'What does it mean?' : 'Pick a reading', speak: kjPrimary(k), opts: shuffle([k, ...uniq]).map(o => ({ label: val(o), jp: !mean, ok: o === k })) };
}
function qVocab(w, j2e) {
  const others = shuffle(distractWords().filter(v => v.id !== w.id && (j2e ? v.en : v.jp) !== (j2e ? w.en : w.jp))).slice(0, 3);
  return { kind: 'choice', w, big: j2e ? w.jp : w.en, sub: '', bigSm: j2e ? w.jp.length > 4 : w.en.length > 14, speak: w.rd || w.jp, hintRom: j2e ? romajiOf(w) : '',
    opts: shuffle([w, ...others]).map(o => ({ label: j2e ? o.en : o.jp, sub: j2e ? '' : [o.rd && o.rd !== o.jp ? o.rd : '', romajiOf(o)].filter(Boolean).join(' · '), jp: !j2e, ok: o.id === w.id })) };
}
function startQuiz(m) {
  const N = 10; let qs = [];
  if (m.review) {
    const rq = reviewQueue(), picks = [...rq.overdue, ...rq.fresh].slice(0, SESSION);
    qs = shuffle(picks).map(e => e.type === 'kana' ? qKana(e.k, e.script, Math.random() < .5) : e.type === 'kanji' ? qKanji(e.kj, Math.random() < .5) : qVocab(e.w, Math.random() < .5));
  } else if (m.learned) qs = buildSeqQs(m);
  else if (m.kanji) {
    const weight = k => { const p = progress['qkanji' + k.ch]; return Math.random() * (1 + (p ? p.ok - p.bad : 0) * .4); };
    qs = [...KD].sort((a, b) => weight(a) - weight(b)).slice(0, N).map(k => {
      if (m.id === 'kjwrite') return { kind: 'write', kj: k, chars: [k.ch], big: cap(cleanM(k)[0]), sub: cleanM(k).slice(1, 3).join(', '), speak: kjPrimary(k), info: `${k.ch} = ${cleanM(k).slice(0, 3).join(', ')} · ${kjReadings(k)}` };
      return qKanji(k, m.id === 'kjmean');
    });
  } else if (m.kana) {
    const ks = cfg.script === 'kanji' ? 'hira' : cfg.script, l = kanaList(ks);
    const weight = k => { const p = progress['q' + ks + k.ch]; return Math.random() * (1 + (p ? p.ok - p.bad : 0) * .4); };
    qs = [...l].sort((a, b) => weight(a) - weight(b)).slice(0, N).map(k => qKana(k, ks, m.id === 'kread'));
  } else {
    const pool = m.write ? eligibleWords().filter(wordWritable) : eligibleWords();
    const picks = [...pool].sort((a, b) => (a.box + Math.random() * 1.8) - (b.box + Math.random() * 1.8)).slice(0, N);
    qs = picks.map(w => m.write ? { kind: 'write', w, big: w.en, sub: KANJI.test(w.jp) ? w.jp : '', speak: w.rd } : qVocab(w, m.id === 'vj2e'));
  }
  if (!qs.length) { flash('Nothing to practice yet.'); return; }
  Q = { m, qs, i: 0, score: 0, skips: 0 }; $('#q-setup').style.display = 'none'; $('#q-run').style.display = ''; nextQ();
}

function qHead() { return `<div class="qhead"><button class="btn" id="q-quit">✕</button><div class="bar"><i style="width:${Q.i / Q.qs.length * 100}%"></i></div><b>${Q.i + 1}/${Q.qs.length}</b><button class="btn" id="q-skip" title="Skip this question — it won’t count either way">Skip ⏭</button></div>`; }
const hideSkip = () => { const s = $('#q-skip'); if (s) s.style.display = 'none'; };
function nextQ() {
  const run = $('#q-run');
  if (Q.i >= Q.qs.length) {
    const answered = Q.qs.length - (Q.skips || 0), pct = answered ? Math.round(Q.score / answered * 100) : 0;
    run.innerHTML = `<div class="result"><div class="n">${Q.score}/${answered}</div><div style="font-size:20px;margin:6px 0 20px">${!answered ? 'You skipped everything — nothing was counted.' : pct >= 90 ? 'Excellent! すごい！' : pct >= 60 ? 'Good progress — keep going.' : 'Keep practicing — it sticks with repetition.'}${Q.skips ? `<div style="font-size:15px;color:var(--mute);margin-top:6px">${Q.skips} skipped (not counted)</div>` : ''}</div><div class="row" style="justify-content:center"><button class="btn pri" id="q-again">Again</button><button class="btn" id="q-menu">Menu</button></div></div>`;
    $('#q-again').onclick = () => startQuiz(Q.m); $('#q-menu').onclick = quizSetup; return;
  }
  const q = Q.qs[Q.i]; q.done = false;
  const head = qHead();
  if (q.kind === 'choice') {
    run.innerHTML = `${head}<div class="prompt"><div class="q ${q.bigSm ? 'sm' : ''} ${/[\u3040-\u9fff]/.test(q.big) ? 'jp' : ''}">${q.big}</div><div class="sub">${q.sub || '&nbsp;'}</div></div><div class="opts"></div><div class="fb" id="q-fb"></div><div class="row" style="justify-content:center"><button class="spk" id="q-spk">🔊</button><button class="btn" id="q-hintrom" style="display:none">💡 Romaji</button><button class="btn pri" id="q-next" style="visibility:hidden">Next →</button></div>`;
    const box = $('.opts', run);
    if (q.hintRom) { const hb = $('#q-hintrom'); hb.style.display = ''; hb.onclick = () => { $('.sub', run).textContent = q.hintRom; hb.style.display = 'none'; }; }
    q.opts.forEach(o => { const b = document.createElement('button'); b.className = 'opt' + (o.jp ? ' jp jpo' : ''); b.innerHTML = o.label + (o.sub ? `<small>${o.sub}</small>` : ''); b.onclick = () => answer(q, o, b, box); box.appendChild(b); });
  } else if (q.kind === 'say') {
    renderSay(q, head);
  } else {
    const dict = q.kind === 'dictate';
    run.innerHTML = `${head}<div class="prompt"><div class="q sm">${q.big}</div><div class="sub jp" style="font-size:26px">${q.sub || '&nbsp;'}</div><div class="sub jp" id="q-built" style="font-size:40px;letter-spacing:.08em;min-height:52px;color:var(--ink)"></div></div>
      <svg id="q-pad" class="pad" viewBox="0 0 109 109"></svg><div class="msg" id="q-msg"></div>
      <div class="row" style="justify-content:center"><button class="spk" id="q-spk" title="${dict ? 'Play again' : 'Hear it'}">🔊</button><button class="btn" id="q-undo">↶ Undo</button><button class="btn" id="q-clear">Clear</button><button class="btn" id="q-hint">${dict || q.w ? 'Show romaji' : 'Show reading'}</button><button class="btn red" id="q-check">Check</button><button class="btn pri" id="q-cont" style="display:none">Next →</button></div>`;
    writeStep(q);
    if (dict) playSeq(q);
  }
  $('#q-quit').onclick = () => { if (Q) Q.qs.forEach(x => x.tok = -1); quizSetup(); };
  $('#q-skip').onclick = () => { q.tok = -1; try { speechSynthesis.cancel(); } catch {} Q.skips++; Q.i++; nextQ(); };
  const sp = $('#q-spk'); if (sp) sp.onclick = () => q.speakSeq ? playSeq(q) : speak(q.speak);
}
async function playSeq(q) {
  const tok = q.tok = (q.tok > 0 ? q.tok : 0) + 1;
  for (const k of q.speakSeq) { if (q.tok !== tok || !Q || Q.qs[Q.i] !== q) return; await speak(k.ch); await sleep(350); }
}
/* ---------- pronunciation analysis ---------- */
const HRO = Object.fromEntries(kanaList('hira').map(k => [k.ch, k.ro]));
const roma = c => HRO[toHira(c)] || c;
/* Recognizers often return kanji or words instead of kana. Expand a transcript into possible kana readings
   (imported words first, then JLPT N5/N4 kanji readings) so a correct pronunciation isn't marked wrong. */
function kanaCandidates(text) {
  text = text.normalize('NFKC');
  const words = vocab.filter(w => w.rd && w.jp !== w.rd).sort((a, b) => b.jp.length - a.jp.length);
  let cands = [''], i = 0;
  while (i < text.length) {
    let opts = null;
    for (const w of words) if (text.startsWith(w.jp, i)) { opts = [w.rd]; i += w.jp.length; break; }
    if (!opts) { const ch = text[i++], k = KD.find(x => x.ch === ch); opts = k ? [...new Set([...k.kun, ...k.on])].slice(0, 6) : [ch]; }
    const next = []; for (const c of cands) for (const o of opts) { if (next.length < 60) next.push(c + o); } cands = next;
  }
  return [...new Set(cands.map(toHira))];
}
/* edit-distance alignment of heard kana H against target kana T: per target position -> ok / sub (what was heard) / del */
function alignKana(H, T) {
  const n = H.length, m = T.length, d = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i; for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (H[i - 1] === T[j - 1] ? 0 : 1));
  const res = Array(m); let i = n, j = m, ins = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (H[i - 1] === T[j - 1] ? 0 : 1)) { res[j - 1] = H[i - 1] === T[j - 1] ? { st: 'ok' } : { st: 'sub', h: H[i - 1] }; i--; j--; }
    else if (j > 0 && d[i][j] === d[i][j - 1] + 1) { res[j - 1] = { st: 'del' }; j--; }
    else { ins++; i--; }
  }
  return { res, ins, dist: d[n][m] };
}
function evaluateSpeech(q, alts) {
  const T = [...toHira(q.text)]; let best = null;
  alts.forEach((a, ai) => { for (const cand of kanaCandidates(a)) {
    const al = alignKana([...cand], T), score = al.dist + ai * .01;
    if (!best || score < best.score) best = { ...al, score, said: a, cand, conf: alts.conf ? alts.conf[ai] : null };
  } });
  if (!best) best = { ...alignKana([], T), score: T.length, said: alts[0] || '', cand: '', conf: null };
  best.exact = best.dist === 0 || (best.res.every(r => r.st === 'ok') && best.ins <= 2); /* tolerate a trailing particle like です */ return best;
}
const VOICE_PAIRS = [['k', 'g'], ['s', 'z'], ['sh', 'j'], ['t', 'd'], ['ch', 'j'], ['h', 'b'], ['h', 'p'], ['b', 'p'], ['ts', 'z'], ['f', 'b'], ['f', 'p'], ['h', 'f']];
function tipFor(rt, rh) {
  const cons = r => r.replace(/[aiueo]$/, ''), vow = r => (r.match(/[aiueo]$/) || [''])[0], ct = cons(rt), ch = cons(rh);
  if ((rt === 'shi' && rh === 'su') || (rt === 'su' && rh === 'shi')) return 'し is “shi” (lips spread, like “she”); す is “su” (relaxed lips, short “oo”).';
  if ((rt === 'chi' && rh === 'tsu') || (rt === 'tsu' && rh === 'chi')) return 'ち is “chi”; つ starts with a “ts” sound, like the end of “cats”.';
  if (ct === ch && vow(rt) !== vow(rh)) return 'Same consonant, different vowel. Keep vowels short and pure: a “ah”, i “ee”, u “oo” (lips relaxed), e “eh”, o “oh”.';
  if (VOICE_PAIRS.some(([a, b]) => (ct === a && ch === b) || (ct === b && ch === a))) return 'Voicing: が・ざ・だ・ば make your throat vibrate (touch your throat to feel it); か・さ・た・は don’t. ぱ is an unvoiced puff of air.';
  if (ct === 'r' || ch === 'r') return 'ら行 is one quick tap of the tongue tip behind the upper teeth, between English “r”, “l” and “d”.';
  return '';
}
function speechFeedback(q, ev) {
  const lines = [], tips = new Set();
  ev.res.forEach((r, i) => {
    const t = q.seq[i]; if (r.st === 'ok') return;
    if (r.st === 'sub') { lines.push(`${t.ch} (${t.ro}) sounded like ${r.h} (${roma(r.h)}).`); { const tp = tipFor(t.ro, roma(r.h)); if (tp) tips.add(tp); } }
    else lines.push(`${t.ch} (${t.ro}) was missing.`);
  });
  if (ev.ins) lines.push(`${ev.ins} extra sound${ev.ins > 1 ? 's' : ''} — say only the ${q.seq.length} characters.`);
  if (!ev.cand) lines.unshift('I couldn’t make out any kana in that.');
  return [...lines, ...tips];
}
window.KAKI_TEST = { STRICT, matchStroke: (...a) => matchStroke(...a), setStrict: s => { cfg.strict = s; }, sampleRef: (...a) => sampleRef(...a), resample: (...a) => resample(...a), parseVocab: (...a) => parseVocab(...a), romajiToKana: (...a) => romajiToKana(...a), kanaToRomaji: (...a) => kanaToRomaji(...a), sameSound: (...a) => sameSound(...a), evaluateSpeech, kanaCandidates, tipFor, speechFeedback, alignKana };
/* spoken correction: say the right sequence (mistakes repeated slowly), then contrast each confusion: what you said, then the right sound */
async function correctSeq(q, wrong, subs = []) {
  const tok = q.tok = (q.tok > 0 ? q.tok : 0) + 1, live = () => q.tok === tok && Q && Q.qs[Q.i] === q;
  for (let i = 0; i < q.seq.length; i++) {
    if (!live()) return;
    await speak(q.seq[i].ch); await sleep(250);
    if (wrong.includes(i)) { await speak(q.seq[i].ch, .55); await sleep(250); }
    await sleep(250);
  }
  for (const [i, h] of subs) { if (!live()) return; await sleep(300); await speak(h); await sleep(350); await speak(q.seq[i].ch); await sleep(300); }
}
function markWrong(wrong) { const d = $('#q-run .q'); if (d) d.innerHTML = [...d.textContent.replace(/\s/g, '')].map((c, i) => wrong.length && wrong.length < d.textContent.replace(/\s/g, '').length && wrong.includes(i) ? `<span style="color:var(--red)">${c}</span>` : c).join(' '); }
/* "say the sequence": listen with speech recognition, or self-check where unavailable */
function renderSay(q, head) {
  const run = $('#q-run'); q.done = false; q.tries = 0; q.rec = false; q.result = false; let selfMode = !SR;
  const ro = q.seq.map(k => k.ro).join(' ');
  run.innerHTML = `${head}<div class="prompt"><div class="q jp" style="letter-spacing:.2em">${q.big}</div><div class="sub">${q.sub}</div></div>
    <div class="row" style="justify-content:center"><button class="btn red" id="q-mic" style="min-width:230px;font-size:18px"></button></div>
    <div class="fb" id="q-fb"></div>
    <div class="row" style="justify-content:center"><button class="btn" id="q-ovr" style="display:none">I said it right — count it</button><button class="btn" id="q-self-ok" style="display:none">✓ I said it right</button><button class="btn" id="q-self-no" style="display:none">✗ I missed it</button></div>
    <div class="row" style="justify-content:center"><button class="spk" id="q-spk" style="display:none" title="Hear it">🔊</button><button class="btn pri" id="q-next" style="visibility:hidden">Next →</button></div>`;
  const mic = $('#q-mic'), fb = $('#q-fb'), nx = $('#q-next'), ovr = $('#q-ovr'), sok = $('#q-self-ok'), sno = $('#q-self-no');
  fb.style.whiteSpace = 'pre-line'; fb.style.lineHeight = '1.5';
  const setFb = (t, c) => { fb.textContent = t; fb.style.color = c || 'var(--mute)'; };
  const adv = () => { if (!q.rec) { q.rec = true; record(q, q.result); } Q.i++; nextQ(); };
  const finish = (ok, auto) => {
    q.done = true; hideSkip(); q.result = ok; mic.style.display = 'none'; sok.style.display = sno.style.display = 'none';
    $('#q-spk').style.display = ''; nx.style.visibility = 'visible'; nx.onclick = adv;
    if (!ok) ovr.style.display = ''; if (ok && auto) setTimeout(() => { if (Q && Q.qs[Q.i] === q && nx.isConnected && !q.rec) adv(); }, 1300);
  };
  ovr.onclick = () => { q.result = true; q.res = null; ovr.style.display = 'none'; setFb('Counted as correct ✓', 'var(--green)'); };
  const selfCheck = () => {
    selfMode = true; mic.style.display = 'none'; setFb(`${ro}  — say it, then tap how you did`); playSeq(q);
    sok.style.display = sno.style.display = ''; sok.onclick = () => { setFb('Nice ✓', 'var(--green)'); finish(true, true); }; sno.onclick = () => { setFb(`It was: ${ro}`, 'var(--red)'); finish(false); };
  };
  if (selfMode) { mic.textContent = '🔊 Reveal & self-check'; mic.onclick = selfCheck; setFb('Speech recognition isn’t available in this browser, so you’ll check yourself.'); }
  else {
    mic.textContent = '🎤 Tap and speak';
    mic.onclick = async () => {
      mic.disabled = true; mic.textContent = '🎙 Listening…'; setFb('Say all the characters, in order.');
      let alts; try { alts = await listen(t => setFb(t)); }
      catch (err) {
        mic.disabled = false; const where = standalone ? ' (running as a Home Screen app)' : ' (running in the browser)';
        if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'no-audio') {
          setFb(`The mic never started [${err}]${where}. ${standalone ? 'iPadOS blocks speech recognition in Home Screen apps — open Kaki in Safari instead. ' : 'Check Settings → Safari → Microphone, Settings → Siri → Dictation/Siri enabled, and the site’s mic permission. '}Switching to self-check.`, 'var(--red)');
          mic.textContent = '🔊 Reveal & self-check'; mic.onclick = selfCheck; return;
        }
        mic.textContent = '🎤 Try again';
        setFb(err === 'no-speech' ? 'The mic was on but heard no speech — speak right after the beep/“Mic is on”, a bit louder. Tap to retry.' : err === 'no-match' ? 'I heard something but couldn’t make it out. Tap to retry.' : `Speech recognition error [${err}]${where}. Tap to retry.`, 'var(--red)'); return;
      }
      mic.disabled = false;
      if (!alts.length) { mic.textContent = '🎤 Try again'; setFb('I didn’t catch anything — tap and try again.', 'var(--red)'); return; }
      q.tries++;
      const ev = evaluateSpeech(q, alts);
      if (ev.exact) { q.res = q.seq.map(() => true); setFb(`Heard “${alts[0]}” — correct!`, 'var(--green)'); finish(true, true); return; }
      q.res = ev.res.map(r => r.st === 'ok');
      const wrong = ev.res.map((r, i) => r.st === 'ok' ? -1 : i).filter(i => i >= 0), subs = ev.res.map((r, i) => r.st === 'sub' ? [i, r.h] : null).filter(Boolean);
      markWrong(wrong);
      const low = ev.conf != null && ev.conf < .4, said = toHira(ev.said);
      const body = `Heard “${ev.said}”${ev.cand && ev.cand !== said ? ` (read as ${ev.cand})` : ''}.\n` + speechFeedback(q, ev).join('\n') + (low ? '\n(The recognizer wasn’t very sure — if you said it right, use the override button.)' : '');
      if (q.tries >= 2) { setFb(body + `\nIt was ${q.text} (${ro}).`, 'var(--red)'); finish(false); correctSeq(q, wrong, subs); }
      else {
        mic.disabled = true; setFb(body + '\nListen to the right sound…', 'var(--red)');
        await correctSeq(q, wrong, subs); mic.disabled = false; mic.textContent = '🎤 Try once more'; setFb(body + '\nNow try once more.', 'var(--red)');
      }
    };
  }
}
function answer(q, o, btn, box) {
  if (q.done) return; q.done = true; hideSkip(); const ok = o.ok; $$('.opt', box).forEach((b, i) => { if (q.opts[i].ok) b.classList.add('right'); });
  if (!ok) btn.classList.add('wrong'); const fb = $('#q-fb');
  fb.textContent = ok ? 'Correct!' : 'Not quite' + (q.info ? ' — ' + q.info : q.w ?` — ${q.w.jp}${q.w.rd && q.w.rd !== q.w.jp ? ' (' + q.w.rd + ')' : ''} = ${q.w.en}` : ''); fb.style.color = ok ? 'var(--green)' : 'var(--red)';
  record(q, ok); const nx = $('#q-next'); nx.style.visibility = 'visible'; nx.onclick = () => { Q.i++; nextQ(); }; nx.focus();
  if (ok) setTimeout(() => { if (Q && Q.qs[Q.i] === q && nx.isConnected) { Q.i++; nextQ(); } }, 900);
}
function record(q, ok) {
  if (ok) Q.score++;
  if (q.kana) { const k = 'q' + (q.script || cfg.script) + q.kana.ch, p = progress[k] || (progress[k] = { ok: 0, bad: 0 }); ok ? p.ok++ : p.bad++; saveP(); srsGrade(idKana(q.script || cfg.script, q.kana.ch), ok); }
  if (q.kj) { const k = 'qkanji' + q.kj.ch, p = progress[k] || (progress[k] = { ok: 0, bad: 0 }); ok ? p.ok++ : p.bad++; saveP(); srsGrade(idKanji(q.kj.ch), ok); }
  if (q.w) { const w = vocab.find(v => v.id === q.w.id); if (w) { w.box = Math.max(0, Math.min(5, w.box + (ok ? 1 : -1))); w.seen++; saveV(); srsGrade(idWord(w), ok); } }
  if (q.seq) {
    q.seq.forEach((c, i) => { const good = q.res ? !!q.res[i] : ok, kk = 'q' + q.script + c.ch, p = progress[kk] || (progress[kk] = { ok: 0, bad: 0 }); good ? p.ok++ : p.bad++; srsGrade(idKana(q.script, c.ch), good); });
    saveP();
  }
}
function writeStep(q) {
  const chars = q.chars || [...q.w.rd], n = chars.length; q.res = []; q.misses = 0;
  $('#q-built').textContent = '';
  qpad = new SeqPad($('#q-pad'), chars); qpad.penSeen = wpad.penSeen;
  const msg = $('#q-msg'); msg.className = 'msg';
  msg.textContent = n > 1 ? `Write all ${n} characters, left to right, then press Check.` : 'Write the character, then press Check.';
  $('#q-hint').onclick = () => { q.hinted = true; msg.className = 'msg'; msg.textContent = q.seq ? `Romaji: ${q.seq.map(c => c.ro).join(' ')}` : q.kj ? kjReadings(q.kj) : `Romaji: ${romajiOf(q.w)}`; };
  $('#q-undo').onclick = () => qpad.undo(); $('#q-clear').onclick = () => qpad.clear();
  $('#q-check').style.display = ''; $('#q-cont').style.display = 'none';
  $('#q-check').onclick = () => {
    const r = qpad.check(); if (!r) { msg.textContent = 'Write something first.'; msg.className = 'msg no'; return; }
    hideSkip();
    q.res = r.results.map(x => x.pass); q.misses = q.res.filter(x => !x).length;
    msg.className = 'msg ' + (r.pass ? 'ok' : 'no');
    msg.textContent = r.pass ? (r.results.some(x => x.orderWarn) ? 'All correct ✓ — stroke order differs on ' + r.results.filter(x => x.orderWarn).map(x => x.ch).join(' ') : 'All correct ✓') : r.results.map(x => x.pass ? `${x.ch} ✓` : `${x.ch} ✗ ${x.u !== x.n ? `(${x.n} strokes needed, you drew ${x.u})` : `(${x.matched}/${x.n} strokes)`}`).join('   ') + '  — green shows the correct shapes.';
    $('#q-built').textContent = chars.join('');
    $('#q-check').style.display = 'none'; const c = $('#q-cont'); c.style.display = '';
    c.onclick = () => { record(q, q.misses === 0 && !q.hinted); Q.i++; nextQ(); };
  };
}
/* a row of writing boxes, one per character, so a whole sequence can be written at once */
class SeqPad {
  constructor(svg, chars) {
    this.svg = svg; this.chars = chars; this.cb = {}; this.mode = 'free'; this.penSeen = false; this.token = 0; this.cur = null; this.user = []; this.finished = false;
    const n = chars.length, GAP = 8; this.step = 109 + GAP; this.W = n * 109 + (n - 1) * GAP;
    svg.setAttribute('viewBox', `0 0 ${this.W} 109`); svg.style.maxWidth = Math.min(980, n * 240) + 'px'; svg.style.aspectRatio = `${this.W} / 109`;
    svg.innerHTML = '';
    chars.forEach((c, i) => { const x = i * this.step; el('rect', { x: x + 1, y: 1, width: 107, height: 107, class: 'frame' }, svg); el('path', { d: `M${x + 54.5} 1V108M${x + 1} 54.5H${x + 108}`, class: 'grid' }, svg); });
    this.gRef = el('g', { class: 'ref' }, svg); this.gInk = el('g', {}, svg); this.gWatch = el('g', {}, svg); this.gHint = el('g', {}, svg);
    this.strokes = chars.map(c => strokesFor(c) || []); this.refs = this.strokes.map(ss => ss.map(d => sampleRef(d)));
    svg.onpointerdown = e => this.down(e); svg.onpointermove = e => this.move(e); svg.onpointerup = e => this.up(e); svg.onpointercancel = e => this.up(e);
  }
  undo() { const u = this.user.pop(); if (u) u.el.remove(); this.gRef.innerHTML = ''; this.finished = false; }
  clear() { this.user = []; this.gInk.innerHTML = ''; this.gRef.innerHTML = ''; this.finished = false; }
  check() {
    if (!this.user.length) return null;
    const n = this.chars.length, cells = Array.from({ length: n }, () => []);
    for (const u of this.user) { const cx = u.pts.reduce((s, p) => s + p[0], 0) / u.pts.length; cells[Math.max(0, Math.min(n - 1, Math.floor((cx + 4) / this.step)))].push(u); }
    const results = []; this.gRef.innerHTML = '';
    cells.forEach((us, i) => {
      const ox = i * this.step, ref = this.refs[i], nS = ref.length; let matched = 0, orderWarn = false;
      if (us.length) {
        const rb = bbox(ref.flat()), ub = bbox(us.flatMap(u => u.pts.map(p => [p[0] - ox, p[1]])));
        const s = Math.max(rb.w, rb.h) / Math.max(ub.w, ub.h, 8);
        const tf = ([x, y]) => [(x - ox - (ub.x0 + ub.w / 2)) * s + rb.x0 + rb.w / 2 + ox, (y - (ub.y0 + ub.h / 2)) * s + rb.y0 + rb.h / 2];
        us.forEach(u => { u.pts = u.pts.map(tf); renderInk(u.el, u.pts, u.pr); });
        const as = assignStrokes(us.map(u => u.pts.map(p => [p[0] - ox, p[1]])), ref); matched = as.matched; orderWarn = matched === nS && us.length === nS && !as.inOrder;
        us.forEach((u, j) => u.el.classList.add(as.map[j] >= 0 ? 'good' : 'bad'));
      }
      const g = el('g', { transform: `translate(${ox} 0)` }, this.gRef); this.strokes[i].forEach(d => el('path', { d }, g));
      results.push({ ch: this.chars[i], pass: matched === nS && us.length === nS, matched, n: nS, u: us.length, orderWarn });
    });
    this.finished = true; return { results, pass: results.every(r => r.pass) };
  }
}
SeqPad.prototype.pt = Pad.prototype.pt; SeqPad.prototype.accept = Pad.prototype.accept;
SeqPad.prototype.down = Pad.prototype.down; SeqPad.prototype.move = Pad.prototype.move; SeqPad.prototype.up = Pad.prototype.up;


/* ---------- progress dashboard ---------- */
const STAGE = ['Not started', 'Learning', 'Familiar', 'Mastered'];
const stage = id => { const s = srs[id]; return !s ? 0 : s.ivl >= 21 ? 3 : s.ivl >= 3 ? 2 : 1; };
const nextWhen = id => { const s = srs[id]; if (!s) return 'not started yet'; const d = (s.due - Date.now()) / DAY; return d <= 0 ? 'due now' : d < 1 ? 'due later today' : `next review in ${Math.round(d)} day${Math.round(d) === 1 ? '' : 's'}`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function itemInfo(id) {
  const [t, a, b] = id.split(':');
  if (t === 'k') { const k = kanaList(a).find(x => x.ch === b); return { ch: b, label: k ? k.ro : '' }; }
  if (t === 'j') { const k = KMAP_get(a); return { ch: a, label: k ? cleanM(k)[0] : '' }; }
  const w = vocab.find(v => v.id === a); return w ? { ch: w.jp, label: w.en } : null;
}
const KMAP_get = ch => KD.find(k => k.ch === ch);
function streakInfo() {
  let n = 0, t = Date.now(); const has = tt => (days[dkey(tt)] || {}).n > 0;
  if (!has(t)) t -= DAY; while (has(t)) { n++; t -= DAY; } return n;
}
function renderProgress() {
  const root = $('#pg'), goal = cfg.goal || 20, todayN = (days[dkey()] || {}).n || 0, due = reviewQueue().count, streak = streakInfo();
  const last = Array.from({ length: 14 }, (_, i) => { const t = Date.now() - (13 - i) * DAY, d = days[dkey(t)] || { n: 0, ok: 0 }; return { t, n: d.n, ok: d.ok, label: new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }; });
  const total14 = last.reduce((s, d) => s + d.n, 0), ok14 = last.reduce((s, d) => s + d.ok, 0);
  /* bar chart: one series (answers per day), thin bars with rounded tops, hairline grid */
  const W = 700, H = 170, pl = 34, pb = 26, pt = 10, bw = 26, step = (W - pl) / 14, max = Math.max(5, ...last.map(d => d.n)), nice = Math.max(10, Math.ceil(max / 10) * 10), y = v => pt + (H - pt - pb) * (1 - v / nice);
  let svg = `<svg id="pg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Answers per day, last 14 days. Total ${total14}.">`;
  for (const v of [0, nice / 2, nice]) svg += `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#c2c2c2' : '#e7e7e7'}" stroke-width="1"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#666">${Math.round(v)}</text>`;
  last.forEach((d, i) => {
    const x = pl + i * step + (step - bw) / 2, h = (H - pt - pb) - (y(d.n) - pt), r = Math.min(4, h / 2);
    if (d.n > 0) svg += `<path d="M${x} ${H - pb}V${y(d.n) + r}Q${x} ${y(d.n)} ${x + r} ${y(d.n)}H${x + bw - r}Q${x + bw} ${y(d.n)} ${x + bw} ${y(d.n) + r}V${H - pb}Z" fill="#257de0"/>`;
    if (i % 2 === 1 || i === 13) svg += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#666">${esc(d.label)}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${pl + i * step}" y="${pt}" width="${step}" height="${H - pt - pb}" fill="transparent"/>`;
  });
  svg += '</svg>';
  const tiles = (ids, cls, textOf) => ids.map(id => `<span class="tile t${stage(id)} ${cls}" title="${esc(textOf(id))}">${esc(itemInfo(id) ? itemInfo(id).ch : '')}</span>`).join('');
  const setHtml = (title, ids, cls) => { const learned = ids.filter(id => stage(id) > 0).length, mastered = ids.filter(id => stage(id) === 3).length;
    return `<div class="pgset"><div class="pgsh"><b>${title}</b><span>${learned} started · ${mastered} mastered · ${ids.length} total</span></div><div class="tiles">${tiles(ids, cls, id => { const i = itemInfo(id); return `${i.ch} · ${i.label} — ${STAGE[stage(id)]}, ${nextWhen(id)}`; })}</div></div>`; };
  const weak = Object.entries(srs).filter(([id, s]) => s.lapses > 0 && itemInfo(id)).sort((a, b) => b[1].lapses - a[1].lapses || a[1].ease - b[1].ease).slice(0, 8);
  root.innerHTML = `
  <div class="pgtop">
    <div class="card pgcard"><div class="pgbig">${due}</div><div class="pgl">due for review</div><button class="btn red" id="pg-review" ${due ? '' : 'disabled'} style="margin-top:12px">Start review</button></div>
    <div class="card pgcard"><div class="pgbig">${streak}</div><div class="pgl">day streak${streak ? ' 🔥' : ''}</div><div class="hint2" style="margin:12px 0 0">Answer anything today to keep it going.</div></div>
    <div class="card pgcard"><div class="pgbig">${todayN}<span style="font-size:20px;color:var(--mute)"> / ${goal}</span></div><div class="pgl">answers today</div>
      <div class="bar" style="margin-top:14px"><i style="width:${Math.min(100, todayN / goal * 100)}%"></i></div>
      <label class="hint2" style="display:block;margin:10px 0 0">Daily goal <select id="pg-goal">${[10, 20, 40, 60].map(g => `<option ${g === goal ? 'selected' : ''}>${g}</option>`).join('')}</select></label></div>
  </div>
  <div class="card" style="margin-top:18px"><div class="pgsh"><b>Answers per day</b><span>last 14 days · ${total14 ? Math.round(ok14 / total14 * 100) + '% correct' : 'no answers yet'}</span></div>
    <div style="position:relative">${svg}<div id="pg-tip" class="tip"></div></div>
    <details><summary>View as table</summary><table class="tbl"><tr><th>Day</th><th>Answers</th><th>Correct</th></tr>${last.map(d => `<tr><td>${esc(d.label)}</td><td>${d.n}</td><td>${d.ok}</td></tr>`).join('')}</table></details></div>
  <div class="card" style="margin-top:18px"><div class="pgsh"><b>Mastery</b><span class="legend">${STAGE.map((s, i) => `<span class="sw t${i}"></span>${s}`).join(' &nbsp; ')}</span></div>
    ${setHtml('ひらがな', kanaList('hira').map(k => idKana('hira', k.ch)), 'kana')}${setHtml('カタカナ', kanaList('kata').map(k => idKana('kata', k.ch)), 'kana')}${setHtml('漢字 (JLPT N5–N4)', KD.map(k => idKanji(k.ch)), 'kj')}${vocab.length ? setHtml('Words', vocab.map(idWord), 'wd') : ''}
    <div class="hint2">Hover or tap a tile for details. Stages follow the review interval: under 3 days, 3–20 days, 21+ days.</div></div>
  <div class="card" style="margin-top:18px"><div class="pgsh"><b>Needs work</b><span>most-missed items</span></div>
    ${weak.length ? `<div class="weak">${weak.map(([id, s]) => { const i = itemInfo(id); return `<div class="wk"><span class="jp wkc">${esc(i.ch)}</span><span>${esc(i.label)}</span><small>missed ${s.lapses}×</small></div>`; }).join('')}</div>` : '<div class="hint2">Nothing yet — misses will show up here.</div>'}</div>
  <div class="card" style="margin-top:18px"><div class="pgsh"><b>Backup</b><span>everything is stored on this device only</span></div>
    <div class="row"><button class="btn" id="pg-export">Export backup</button><label class="btn" style="cursor:pointer">Restore from backup<input type="file" id="pg-import" accept=".json,application/json" hidden></label></div></div>`;
  $('#pg-review').onclick = () => { show('quiz'); startQuiz(MODES[0]); };
  $('#pg-goal').onchange = e => { cfg.goal = +e.target.value; saveC(); renderProgress(); };
  const tip = $('#pg-tip'), chart = $('#pg-chart');
  const showTip = e => { const d = last[+e.target.dataset.i]; if (!d) return; const r = chart.getBoundingClientRect(), rr = e.target.getBoundingClientRect(); tip.innerHTML = `<b>${esc(d.label)}</b><br>${d.n} answer${d.n === 1 ? '' : 's'}${d.n ? ` · ${d.ok} correct` : ''}`; tip.style.display = 'block'; tip.style.left = Math.min(r.width - 120, Math.max(0, rr.left - r.left + rr.width / 2 - 50)) + 'px'; tip.style.top = '0px'; };
  $$('#pg-chart .hit').forEach(h => { h.addEventListener('pointerenter', showTip); h.addEventListener('pointerdown', showTip); h.addEventListener('pointerleave', () => tip.style.display = 'none'); });
  $('#pg-export').onclick = () => {
    const data = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('nh_')) data[k] = localStorage.getItem(k); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kaki: 1, saved: new Date().toISOString(), data })], { type: 'application/json' })); a.download = `kaki-backup-${dkey()}.json`; a.click();
  };
  $('#pg-import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (!j.kaki || !j.data) throw 0; if (!confirm('Replace everything on this device with the backup?')) return; Object.entries(j.data).forEach(([k, v]) => k.startsWith('nh_') && localStorage.setItem(k, v)); location.reload(); }
    catch { flash('That file is not a Kaki backup.'); }
  };
}

/* ---------- init ---------- */
migrateWords();
$$('#w-script button').forEach(b => b.classList.toggle('on', b.dataset.s === cfg.script));
renderList(); selectKana(charList(cfg.script)[0]);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
