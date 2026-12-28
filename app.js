// Banglalingo: static app. Content is in course.json; progress stays in this browser.
const V = new URL(import.meta.url).search;
const get = f => fetch(f + V).then(r => r.json());
const [course, manifest] = await Promise.all([get('course.json'), get('audio/manifest.json').catch(() => ({}))]);
const app = document.getElementById('app');
const KEY = 'banglalingo-v1';
const fresh = () => ({ done: {}, cards: {}, days: [], show: 'both', sound: true, review: {} });
let st = fresh();
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };

/* ---------- helpers ---------- */
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return e;
};
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const bnNum = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const strip = s => s.replace(/[।?,!.]/g, '').replace(/\s+/g, ' ').trim();
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAY = 864e5;

/* ---------- items ---------- */
const mk = (kind, unit) => ([bn, ro, en, alts = []]) => ({ kind, unit, bn, ro, en, alts, id: kind[0] + ':' + bn });
const units = course.units.map((u, i) => {
  const words = u.words.map(mk('word', i)), sents = u.sentences.map(mk('sentence', i));
  const lessons = [];
  const n = Math.ceil(words.length / 5), size = Math.ceil(words.length / n);
  for (let k = 0; k < n; k++) lessons.push({ id: `${u.id}-w${k + 1}`, name: `Words ${k + 1}`, items: words.slice(k * size, (k + 1) * size) });
  const half = Math.ceil(sents.length / 2);
  lessons.push({ id: `${u.id}-s1`, name: 'Sentences 1', items: sents.slice(0, half) }, { id: `${u.id}-s2`, name: 'Sentences 2', items: sents.slice(half) });
  return { ...u, words, sents, lessons };
});
const groups = course.script.map(g => ({ ...g, items: g.letters.map(([bn, ro]) => ({ kind: 'letter', bn, ro, en: ro, alts: [], id: 'l:' + bn })) }));
const all = new Map();
for (const u of units) for (const it of [...u.words, ...u.sents]) all.set(it.id, it);
for (const g of groups) for (const it of g.items) all.set(it.id, it);
const allWords = units.flatMap(u => u.words), allSents = units.flatMap(u => u.sents), letters = groups.flatMap(g => g.items);

/* ---------- audio: recorded clip first, then the device's own Bengali voice ---------- */
let voice = null;
const synth = window.speechSynthesis;
const pickVoice = () => {
  const v = (synth?.getVoices() || []).filter(v => /^bn([-_]|$)/i.test(v.lang));
  voice = v.find(x => /IN/i.test(x.lang)) || v[0] || null;
};
pickVoice();
synth?.addEventListener?.('voiceschanged', () => { const had = voice; pickVoice(); if (!had && voice && !location.hash) home(); });
const canSay = it => it.kind !== 'letter' && !!(manifest[it.bn] || voice);
let playing;
const deviceSay = it => {
  if (!voice) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(it.bn);
  u.voice = voice; u.lang = voice.lang; u.rate = .85; synth.speak(u);
};
const say = it => {
  playing?.pause();
  if (manifest[it.bn]) { playing = new Audio('audio/' + manifest[it.bn]); playing.play().catch(() => deviceSay(it)); }
  else deviceSay(it);
};
let later;
const sayLater = (it, ms) => { clearTimeout(later); later = setTimeout(() => say(it), ms); };

/* ---------- answer sound: a small bell made in the browser, no audio file ---------- */
let ctx;
const pling = (notes = [[880, 0], [1318.5, .09]]) => {
  if (!st.sound) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();
    for (const [f, at] of notes) for (const [mult, vol] of [[1, .22], [2, .07], [3, .025]]) {
      const t = ctx.currentTime + at + .01, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + .5 / mult + .1);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .65);
    }
  } catch {}
};
const sayBtn = (it, label = 'Listen') => canSay(it) && h('button', { class: 'say', onclick: e => { e.stopPropagation(); say(it); } }, label);

/* ---------- answer checking ---------- */
// Accepts plain-keyboard spellings: no dots or accents, ae for æ, s for sh, single for double letters.
const loose = s => strip(s.toLowerCase()).replace(/\(.*?\)/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/æ/g, 'e').replace(/ae/g, 'e').replace(/sh/g, 's').replace(/chh/g, 'ch').replace(/w/g, 'b').replace(/ph|f/g, 'p').replace(/v/g, 'bh').replace(/z/g, 'j')
  .replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1').replace(/[^a-z\u0980-\u09ff]/g, '');
const dist = (a, b) => {
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
  return p[b.length];
};
const typedOk = (typed, it) => {
  if (strip(typed.normalize('NFC')) === strip(it.bn.normalize('NFC'))) return 'exact';
  const a = loose(typed), b = loose(it.ro);
  if (!a) return false;
  if (a === b) return 'exact';
  // A near miss passes only if it isn't itself another word in the course.
  if (b.length >= 5 && dist(a, b) === 1 && !allWords.some(w => loose(w.ro) === a)) return 'close';
  return false;
};

/* ---------- spaced repetition ---------- */
const GAPS = [0, 1, 3, 7, 16, 35, 80];
const grade = (it, ok) => {
  const c = st.cards[it.id] || { box: 0 };
  c.box = ok ? Math.min(c.box + 1, GAPS.length - 1) : Math.min(c.box, 1);
  c.due = Date.now() + (ok ? GAPS[c.box] * DAY - DAY / 4 : 0);
  st.cards[it.id] = c;
};
const due = () => Object.entries(st.cards).filter(([id, c]) => all.has(id) && c.due <= Date.now()).sort((a, b) => a[1].due - b[1].due).map(([id]) => all.get(id));
const streak = () => {
  const s = new Set(st.days), d = new Date(); let n = 0;
  if (!s.has(today(d))) d.setDate(d.getDate() - 1);
  while (s.has(today(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
};

/* ---------- text display ---------- */
const bnText = t => h('span', { lang: 'bn' }, t);
const face = (it, small) => {
  const s = it.kind === 'sentence' ? 'b s' : 'b', out = [];
  if (st.show !== 'roman' || it.kind === 'letter') out.push(h(small ? 'b' : 'div', { class: small ? null : s, lang: 'bn' }, it.bn));
  if (it.kind !== 'letter' && st.show !== 'script') out.push(h(small && st.show !== 'roman' ? 'small' : small ? 'b' : 'div', { class: small ? null : st.show === 'roman' ? s : 'r' }, it.ro));
  return out;
};

/* ---------- exercises: each returns { node, check() -> {ok, note}, instant } ---------- */
const distract = (it, field, n) => {
  const pool = it.kind === 'letter' ? letters : it.kind === 'word' ? allWords : allSents;
  const key = x => field === 'en' ? x.en.replace(/ \(long\)/, '') : x.bn, sound = x => x.ro.replace(/ \(long\)/, '');
  const used = new Set([key(it)]), out = [];
  const near = x => it.kind === 'letter' ? groups.find(g => g.items.includes(it)).items.includes(x) : x.unit === it.unit;
  const far = x => it.kind === 'letter' || x.unit <= it.unit;
  for (const x of [...shuffle(pool.filter(near)), ...shuffle(pool.filter(x => !near(x) && far(x))), ...shuffle(pool)]) {
    if (out.length === n) break;
    if (used.has(key(x)) || sound(x) === sound(it) || x.en === it.en) continue;
    used.add(key(x)); out.push(x);
  }
  return out;
};
const choice = (it, dir, ready) => {
  let sel = null;
  const field = dir === 'bn' ? 'bn' : 'en';
  const opts = shuffle([it, ...distract(it, field, 3)]);
  const btns = opts.map(o => h('button', { class: 'opt', onclick: () => {
    if (sel === 'locked') return;
    sel = o; btns.forEach(b => b.classList.remove('sel')); btns[opts.indexOf(o)].classList.add('sel'); ready(true);
    if (dir === 'bn') say(o);
  } }, field === 'en' ? o.en : face(o, true)));
  const L = it.kind === 'letter';
  const ask = dir === 'listen' ? 'What do you hear?' : dir === 'bn' ? (L ? 'Which letter makes this sound?' : 'Choose the Bengali') : (L ? 'What sound is this?' : 'What does this mean?');
  const top = h('div', { class: 'big' }, dir === 'listen' ? sayBtn(it, 'Play again') : dir === 'bn' ? h('div', { class: 'e' }, it.en) : [...face(it), sayBtn(it)]);
  if (dir !== 'bn') setTimeout(() => say(it), 150);
  return {
    node: h('div', {}, h('h2', { class: 'ask' }, ask), top, h('div', { class: 'opts' + (it.kind !== 'sentence' && (dir === 'bn' || L) ? ' two' : '') }, btns)),
    check: () => { const ok = sel === it; btns[opts.indexOf(it)].classList.add('good'); if (!ok) btns[opts.indexOf(sel)].classList.add('bad'); sel = 'locked'; return { ok }; }
  };
};
const build = (it, ready) => {
  const pair = x => { const r = strip(x.ro).split(' '); return strip(x.bn).split(' ').map((b, i) => ({ b, r: r[i] })); };
  const need = pair(it), have = new Set(need.map(t => t.b)), extra = [];
  const pool = shuffle(allSents.filter(s => s !== it && s.unit <= Math.max(it.unit, 1))).flatMap(pair);
  for (const t of pool) { if (extra.length === 3) break; if (!have.has(t.b)) { have.add(t.b); extra.push(t); } }
  const tiles = shuffle([...need, ...extra]), picked = [];
  let locked = false;
  const label = t => [st.show !== 'roman' && h('b', { lang: 'bn' }, t.b), st.show !== 'script' && h(st.show === 'roman' ? 'b' : 'small', {}, t.r)];
  const slot = h('div', { class: 'slot', 'aria-label': 'Your sentence' });
  const bank = tiles.map(t => h('button', { class: 'tile', onclick: () => { if (!locked) { picked.push(t); draw(); } } }, label(t)));
  const draw = () => {
    slot.replaceChildren(...picked.map((t, i) => h('button', { class: 'tile', onclick: () => { if (!locked) { picked.splice(i, 1); draw(); } } }, label(t))));
    bank.forEach((b, i) => b.classList.toggle('used', picked.includes(tiles[i])));
    ready(picked.length > 0);
  };
  return {
    node: h('div', {}, h('h2', { class: 'ask' }, 'Say this in Bengali'), h('div', { class: 'big' }, h('div', { class: 'e' }, it.en)), slot, h('div', { class: 'bank' }, bank)),
    check: () => {
      locked = true;
      const got = picked.map(t => t.b).join(' '), sorted = s => s.split(' ').sort().join(' ');
      const ok = [it.bn, ...it.alts].some(a => strip(a) === got);
      return { ok, note: !ok && sorted(got) === sorted(strip(it.bn)) ? 'Right words, but the usual order is:' : null };
    }
  };
};
const type = (it, ready) => {
  const box = h('input', { class: 'type', type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Your answer', placeholder: 'Latin letters or বাংলা', oninput: () => ready(!!box.value.trim()) });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && box.value.trim()) { e.preventDefault(); e.stopPropagation(); document.getElementById('go').click(); } });
  return {
    node: h('div', {}, h('h2', { class: 'ask' }, 'Type this in Bengali'), h('div', { class: 'big' }, h('div', { class: 'e' }, it.en)), box, h('p', { style: 'color:var(--soft);margin-top:8px' }, 'Skip the dots and accents.')),
    check: () => { const r = typedOk(box.value, it); box.disabled = true; return { ok: !!r, note: r === 'close' ? 'Accepted. Check the spelling:' : null }; }
  };
};
const pairs = (items, ready, finish) => {
  let a = null, left = items.length; const missed = new Set();
  const tap = (btn, it, side) => {
    if (btn.classList.contains('gone')) return;
    if (side === 'bn') say(it);
    if (!a || a.side === side) { a?.btn.classList.remove('sel'); a = { btn, it, side }; btn.classList.add('sel'); return; }
    const first = a; a = null; first.btn.classList.remove('sel');
    if (first.it === it) { if (left > 1) pling([[880, 0]]); else pling(); [btn, first.btn].forEach(b => { b.classList.add('gone'); b.disabled = true; }); if (!--left) finish(items.map(i => [i, !missed.has(i)])); }
    else { missed.add(it); missed.add(first.it); [btn, first.btn].forEach(b => { b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 500); }); }
  };
  const L = shuffle(items), R = shuffle(items), cells = [];
  L.forEach((x, i) => {
    const l = h('button', { class: 'opt', onclick: () => tap(l, x, 'bn') }, face(x, true));
    const r = h('button', { class: 'opt', onclick: () => tap(r, R[i], 'en') }, R[i].en);
    cells.push(l, r);
  });
  return { node: h('div', {}, h('h2', { class: 'ask' }, 'Match the pairs'), h('div', { class: 'opts two' }, cells)) };
};
const intro = it => {
  setTimeout(() => say(it), 150);
  return { node: h('div', {}, h('h2', { class: 'ask' }, it.kind === 'letter' ? 'New letter' : it.kind === 'word' ? 'New word' : 'New sentence'),
    h('div', { class: 'big' }, h('div', { class: it.kind === 'sentence' ? 'b s' : 'b', lang: 'bn' }, it.bn), h('div', { class: 'r' }, it.ro), it.kind !== 'letter' && h('div', { class: 'e' }, it.en), sayBtn(it))) };
};

/* ---------- lesson runner ---------- */
const plan = (items, isNew) => {
  const q = [];
  const kind = items[0].kind;
  if (!isNew) {
    for (const it of items) {
      const box = st.cards[it.id]?.box || 0;
      const o = it.kind === 'sentence' ? ['build'] : it.kind === 'letter' ? ['en', 'bn'] : box >= 3 ? ['type', 'bn'] : ['en', 'bn', 'type'];
      if (canSay(it)) o.push('listen');
      q.push([o[Math.random() * o.length | 0], it]);
    }
    return shuffle(q);
  }
  for (let i = 0; i < items.length; i += 2) {
    const two = items.slice(i, i + 2);
    two.forEach(it => q.push(['intro', it]));
    shuffle(two).forEach(it => q.push(['en', it]));
  }
  if (kind === 'sentence') shuffle(items).forEach(it => q.push(['build', it]));
  else {
    shuffle(items).forEach(it => q.push([canSay(it) && Math.random() < .5 ? 'listen' : 'bn', it]));
    const uniq = items.filter((x, i) => items.findIndex(y => y.en === x.en) === i).slice(0, 5);
    q.push(['pairs', uniq]);
    if (kind === 'word') shuffle(items).slice(0, 3).forEach(it => q.push(['type', it]));
  }
  return q;
};
const run = (title, items, isNew, done) => {
  const q = plan(items, isNew); let i = 0, right = 0, asked = 0; const graded = new Set();
  const fill = h('i'), body = h('div', { class: 'pad' }), foot = h('div', { class: 'foot' });
  app.replaceChildren(h('div', { class: 'bar' }, h('button', { class: 'x', 'aria-label': 'Leave lesson', onclick: () => { clearTimeout(later); save(); done(null); } }, '×'), h('div', { class: 'track' }, fill)), body, foot);
  const mark = (it, ok) => { if (!graded.has(it.id)) { graded.add(it.id); asked++; if (ok) right++; grade(it, ok); } };
  const next = () => { clearTimeout(later); i++; i < q.length ? step() : end(); };
  const step = () => {
    window.scrollTo(0, 0);
    fill.style.width = i / q.length * 100 + '%';
    const [kind, it] = q[i];
    const go = h('button', { class: 'btn', id: 'go' }, kind === 'intro' ? 'Next' : 'Check');
    const ready = v => { go.disabled = !v; };
    const cont = () => { const b = h('button', { class: 'btn', onclick: next }, 'Continue'); foot.append(b); b.focus({ preventScroll: true }); };
    let ex;
    if (kind === 'intro') ex = intro(it);
    else if (kind === 'pairs') ex = pairs(it, ready, res => { res.forEach(([x, ok]) => { if (!ok) q.push(['bn', x]); }); foot.replaceChildren(h('div', { class: 'fb good', role: 'status' }, h('b', {}, 'All matched'))); cont(); });
    else ex = kind === 'build' ? build(it, ready) : kind === 'type' ? type(it, ready) : choice(it, kind, ready);
    body.replaceChildren(ex.node);
    if (kind === 'pairs') { foot.replaceChildren(); return; }
    if (kind === 'intro') go.onclick = next;
    else {
      go.disabled = true;
      go.onclick = () => {
        const r = ex.check(); mark(it, r.ok);
        if (r.ok) pling();
        if (!r.ok) q.push([kind, it]);
        if (kind !== 'en' && kind !== 'listen') sayLater(it, r.ok && st.sound ? 500 : 0);
        foot.replaceChildren(h('div', { class: 'fb ' + (r.ok ? 'good' : 'bad'), role: 'status' }, h('b', {}, r.ok ? 'Correct' : 'Not quite'), r.note && h('p', {}, r.note),
          h('p', {}, bnText(it.bn), it.kind === 'letter' ? ` = ${it.ro}` : ` ${it.ro}`), it.kind !== 'letter' && h('p', {}, it.en)));
        cont();
      };
    }
    foot.replaceChildren(go);
  };
  const end = () => {
    if (!st.days.includes(today())) st.days.push(today());
    st.days = st.days.slice(-400);
    done(true); save(); window.scrollTo(0, 0);
    const n = streak();
    app.replaceChildren(h('div', { class: 'mast' }, h('h1', {}, title), h('p', {}, 'Finished')), h('div', { class: 'pad' },
      h('div', { class: 'big' }, h('div', { class: 'b' }, `${right} of ${asked}`), h('div', { class: 'r' }, 'right first time'), h('div', { class: 'e' }, n === 1 ? '1 day in a row' : `${n} days in a row`)),
      h('button', { class: 'btn', onclick: () => done('back') }, 'Continue')));
  };
  step();
};

/* ---------- screens ---------- */
const top = (title, sub) => h('header', { class: 'mast' }, h('h1', {}, title), sub && h('p', {}, sub));
const show = (...n) => { app.replaceChildren(...n.flat().filter(Boolean)); window.scrollTo(0, 0); };
const back = (to = home, label = 'All units') => h('button', { class: 'link', onclick: to }, '← ' + label);
const dots = ls => h('span', { class: 'dots', 'aria-hidden': 'true' }, ls.map(l => h('i', { class: st.done[l.id] ? 'on' : null })));

function home() {
  if (location.hash) history.replaceState(null, '', location.pathname);
  const d = due(), known = Object.keys(st.cards).filter(k => k[0] === 'w' && all.has(k)).length, s = streak();
  const nextUnit = units.find(u => u.lessons.some(l => !st.done[l.id]));
  const nextLesson = nextUnit?.lessons.find(l => !st.done[l.id]);
  const seg = [['both', 'Both'], ['script', 'বাংলা only'], ['roman', 'Latin only']];
  show(top('Banglalingo', `${known} of ${allWords.length} words started${s ? `, ${s} ${s === 1 ? 'day' : 'days'} in a row` : ''}`), h('div', { class: 'pad' },
    nextLesson && h('button', { class: 'btn', onclick: () => startLesson(nextUnit, nextLesson) }, `${known ? 'Continue' : 'Start'}: ${nextUnit.title}, ${nextLesson.name.toLowerCase()}`),
    d.length > 0 && h('button', { class: 'btn alt', style: 'margin-top:10px', onclick: () => run('Review', d.slice(0, 15), false, r => r !== true && home()) }, `Review ${Math.min(d.length, 15)} due`),
    !voice && !Object.keys(manifest).length && h('p', { class: 'note' }, 'This device has no Bengali voice, so lessons are silent. On iPhone, add one under Settings, Accessibility, Read & Speak (Spoken Content on older versions), Voices, then reopen this page.'),
    h('h2', { class: 'sect' }, 'Units'),
    units.map((u, i) => h('button', { class: 'unit c' + i % 5, onclick: () => unit(u, i) }, h('span', { class: 'n', lang: 'bn' }, bnNum(i + 1)), h('span', {}, h('b', {}, u.title), h('small', { lang: 'bn' }, u.bn)), dots(u.lessons))),
    h('h2', { class: 'sect' }, 'The script'),
    groups.map((g, i) => h('button', { class: 'unit c' + (i + 1) % 5, onclick: () => script(g) }, h('span', { class: 'n', lang: 'bn' }, g.letters[0][0]), h('span', {}, h('b', {}, g.title), h('small', { lang: 'bn' }, g.letters.map(l => l[0]).join(' '))), dots([g]))),
    h('h2', { class: 'sect' }, 'Show Bengali in'),
    h('div', { class: 'seg' }, seg.map(([k, t]) => h('button', { 'aria-pressed': String(st.show === k), onclick: () => { st.show = k; save(); const y = scrollY; home(); scrollTo(0, y); } }, t))),
    h('h2', { class: 'sect' }, 'Sound when correct'),
    h('div', { class: 'seg' }, [[true, 'On'], [false, 'Off']].map(([k, t]) => h('button', { 'aria-pressed': String(st.sound === k), onclick: () => { st.sound = k; save(); pling(); const y = scrollY; home(); scrollTo(0, y); } }, t))),
    h('h2', { class: 'sect' }, 'More'),
    h('button', { class: 'les', onclick: review }, h('span', {}, 'Check the Bengali'), h('span', {}, 'for native speakers')),
    h('button', { class: 'les', onclick: backup }, h('span', {}, 'Back up progress'), h('span', {}, 'move to another device'))));
}
function startLesson(u, l) { const idx = units.indexOf(u); run(`${u.title}: ${l.name.toLowerCase()}`, l.items, true, r => { if (r === true) st.done[l.id] = 1; else unit(u, idx); }); }
const listItems = items => items.map(it => h('div', { class: 'row' }, h('div', { class: 'top' }, h('div', {}, h('b', { lang: 'bn' }, it.bn), ' ', it.ro, h('div', { class: 'en' }, it.en)), h('div', { class: 'acts' }, canSay(it) && h('button', { onclick: () => say(it) }, 'Listen')))));
function unit(u, i) {
  const allDone = u.lessons.every(l => st.done[l.id]);
  show(top(u.title, u.bn), h('div', { class: 'pad' }, back(), h('p', { class: 'note' }, u.tip),
    u.lessons.map(l => h('button', { class: 'les', onclick: () => startLesson(u, l) }, h('span', {}, l.name), h('span', {}, st.done[l.id] ? 'Done' : `${l.items.length} new`))),
    h('button', { class: 'link', onclick: () => {
      u.lessons.forEach(l => { if (allDone) delete st.done[l.id]; else { st.done[l.id] = 1; l.items.forEach(it => { st.cards[it.id] ??= { box: 2, due: Date.now() + 3 * DAY }; }); } });
      save(); unit(u, i);
    } }, allDone ? 'Mark unit as not done' : 'I know this already: mark as done'),
    h('h2', { class: 'sect' }, 'Words'), listItems(u.words), h('h2', { class: 'sect' }, 'Sentences'), listItems(u.sents)));
}
function script(g) {
  show(top(g.title, g.letters.map(l => l[0]).join(' ')), h('div', { class: 'pad' }, back(), h('p', { class: 'note' }, g.note),
    h('button', { class: 'btn', onclick: () => run(g.title, g.items, true, r => { if (r === true) st.done[g.id] = 1; else script(g); }) }, st.done[g.id] ? 'Practise again' : 'Learn these letters'),
    h('div', { class: 'opts two', style: 'margin-top:18px' }, g.items.map(it => h('div', { class: 'opt', style: 'text-align:center' }, h('b', { lang: 'bn', style: 'font-size:36px' }, it.bn), it.ro)))));
}
function review() {
  history.replaceState(null, '', '#check');
  const notes = () => [...all.values()].filter(it => st.review[it.id]?.s === 'fix').map(it => `- ${it.bn} | ${it.ro} | ${it.en}\n  Note: ${st.review[it.id].t || '(needs fixing)'}`).join('\n');
  const status = h('p', { role: 'status', style: 'margin-top:8px' });
  const count = () => { const v = Object.values(st.review); status.textContent = `${v.filter(x => x.s === 'ok').length} fine, ${v.filter(x => x.s === 'fix').length} to fix, of ${allWords.length + allSents.length}.`; };
  const row = it => {
    const r = () => st.review[it.id];
    const ta = h('textarea', { 'aria-label': 'What should it be?', placeholder: 'What should it be?', oninput: () => { st.review[it.id].t = ta.value; save(); } });
    ta.value = r()?.t || '';
    const set = s => { if (r()?.s === s) delete st.review[it.id]; else st.review[it.id] = { s, t: ta.value }; save(); draw(); };
    const ok = h('button', { onclick: () => set('ok') }, 'Fine'), fix = h('button', { onclick: () => set('fix') }, 'Fix');
    const draw = () => { ok.setAttribute('aria-pressed', String(r()?.s === 'ok')); fix.setAttribute('aria-pressed', String(r()?.s === 'fix')); ta.hidden = r()?.s !== 'fix'; count(); };
    draw();
    return h('div', { class: 'row' }, h('div', { class: 'top' }, h('div', {}, h('b', { lang: 'bn' }, it.bn), h('div', {}, it.ro), h('div', { class: 'en' }, it.en)), h('div', { class: 'acts' }, ok, fix)), ta);
  };
  const out = h('textarea', { class: 'type', readonly: true, hidden: true, rows: 6, 'aria-label': 'Corrections' });
  show(top('Check the Bengali', 'বাংলা ঠিক আছে?'), h('div', { class: 'pad' }, back(home, 'Home'),
    h('p', { class: 'note' }, 'Does each line sound natural in Kolkata? Tap Fix on anything that is wrong, stiff or old-fashioned, and write what you would say. Answers stay on this phone until you copy them.'),
    h('button', { class: 'btn', onclick: async () => {
      const t = notes(); if (!t) { status.textContent = 'Nothing is marked Fix yet.'; return; }
      try { await navigator.clipboard.writeText(t); status.textContent = 'Corrections copied.'; } catch { out.hidden = false; out.value = t; out.select(); status.textContent = 'Select and copy the text below.'; }
    } }, 'Copy corrections'), status, out,
    units.map(u => [h('h2', { class: 'sect' }, u.title), h('p', { class: 'note' }, u.tip), [...u.words, ...u.sents].map(row)])));
  count();
}
function backup() {
  const status = h('p', { role: 'status', style: 'margin-top:10px' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'Backup file', onchange: async () => {
    try {
      const d = JSON.parse(await file.files[0].text()), obj = x => x && typeof x === 'object' && !Array.isArray(x);
      if (!obj(d) || !obj(d.cards) || !obj(d.done) || !Array.isArray(d.days)) throw 0;
      st = { ...fresh(), ...d }; save(); status.textContent = 'Progress restored.';
    } catch { status.textContent = 'That file is not a Banglalingo backup. Nothing was changed.'; }
  } });
  show(top('Back up progress'), h('div', { class: 'pad' }, back(home, 'Home'), h('p', { class: 'note' }, 'Progress is kept in this browser only. Save a file here and open it on another device to carry on there.'),
    h('button', { class: 'btn', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(st)], { type: 'application/json' })), download: `banglalingo-${today()}.json` }); a.click(); } }, 'Save backup file'),
    h('h2', { class: 'sect' }, 'Restore from a file'), h('p', {}, 'This replaces the progress on this device.'), file, status));
}
location.hash === '#check' ? review() : home();
addEventListener('hashchange', () => { if (location.hash === '#check') review(); });
