import { saved, isOld, download } from './source.js';

const $ = id => document.getElementById(id);
const MAX_FRIENDS = 5;
const SVG = new Set(['svg', 'path', 'line', 'circle', 'text', 'g', 'rect']);
// Names come from a public form, so everything goes in as text, never as HTML.
function h(tag, props = {}, ...kids) {
  const el = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false));
  return el;
}

// ---------- saved choices ----------
const state = { me: null, friends: [], place: 'all', group: 'active', rookies: false, unit: 'pct', cells: 'rank' };
try { Object.assign(state, JSON.parse(localStorage.getItem('racegow') || '{}')); } catch { /* start fresh */ }
const board = { sort: 'overall', query: '', all: false };
const save = () => { try { localStorage.setItem('racegow', JSON.stringify(state)); } catch { /* private mode */ } };
function set(patch) { Object.assign(state, patch); save(); render(); }

// ---------- data ----------
let db, byReg, active;
function load(d) {
  db = d;
  byReg = new Map(d.pilots.map(p => [p.reg, p]));
  active = d.pilots.filter(p => p.score != null);
  if (!byReg.has(state.me)) state.me = null;
  state.friends = state.friends.filter(f => byReg.has(f.reg));
}
const me = () => byReg.get(state.me);
// Standing after each track, using the official rule on the tracks flown so far:
// best three positions added up, 10000 for a missing track, ties split by the sum of all.
// "Same tracks as me" counts only the tracks I flew, so nobody gains from extra ones.
const myTracks = () => tracks().filter(i => me()?.tracks[i]);
const counted = () => state.group === 'same' ? myTracks() : tracks();
function computeStandings() {
  for (const p of db.pilots) { p.standing = []; p.best = null; }
  for (const k of tracks()) {
    const use = counted().filter(i => i <= k);
    const list = active.filter(p => use.some(i => p.tracks[i])).map(p => {
      const r = use.map(i => p.tracks[i]?.rank ?? 10000).sort((a, b) => a - b);
      while (r.length < 3) r.push(10000);
      const sum = a => a.reduce((x, y) => x + y, 0);
      return { p, s: sum(r.slice(0, 3)), all: sum(r) };
    }).sort((a, b) => a.s - b.s || a.all - b.all || a.p.rank - b.p.rank);
    list.forEach((x, i) => { x.p.standing[k] = i + 1; x.p.best = x.s; });
  }
}
const inPlace = p => state.place === 'all' || p.country === state.place.slice(2);
// First-timers said in the pilot list that they have no earlier GOWs.
const isRookie = p => p.past?.length === 0;
const matches = (p, group) => group === 'all' || (group === 'same' ? myTracks().every(i => p.tracks[i]) : p.score != null);
const inGroup = p => matches(p, state.group) && (!state.rookies || isRookie(p));
const noun = () => state.rookies ? 'first-time pilots' : 'pilots';
const included = p => inPlace(p) && inGroup(p);
const who = () => ({ all: `all registered ${noun()}`, active: `${noun()} with a track flown`, same: `${noun()} who flew your tracks` })[state.group]
  + (state.place === 'all' ? '' : ` from ${placeName()}`);
const narrowed = () => state.place !== 'all' || state.group === 'same' || state.rookies;
const placeName = () => state.place === 'all' ? 'all pilots' : state.place.slice(2);
const where = p => p.region ? `${p.region}, ${p.country === 'United States' ? 'US' : 'UK'}` : p.country;
// Position of p among the chosen pilots. Works for someone outside the group too ("would be").
function position(p, value) {
  const mine = value(p);
  if (mine == null || mine === Infinity) return null;
  const group = db.pilots.filter(x => value(x) != null && (included(x) || x === p));
  const pos = 1 + group.filter(x => value(x) < mine).length;
  return { pos, total: group.length, pct: pos / group.length * 100 };
}
// Registered pilots without a time share last place, and only count when the group is "all registered".
const last = () => state.group === 'all' ? Infinity : null;
const overall = p => p.score == null ? last() : state.group === 'same' ? p.standing[db.trackCount - 1] : p.rank;
const onTrack = i => p => p.tracks[i]?.rank;
const after = i => p => p.standing[i] ?? last();
const leaderTime = i => Math.min(...active.map(p => p.tracks[i]?.time ?? Infinity));
const ratio = (p, i) => p.tracks[i]?.time ? p.tracks[i].time / leaderTime(i) : null;
const fmtPct = x => x < 10 ? (Math.ceil(x * 10) / 10).toFixed(1) + '%' : Math.ceil(x) + '%';
const sec = t => t == null ? 'No time' : t.toFixed(3) + ' s';
const tracks = () => Array.from({ length: db.trackCount }, (_, i) => i);
const people = () => [
  ...(me() ? [{ p: me(), color: 'var(--c0)', mine: true }] : []),
  ...state.friends.map(f => ({ p: byReg.get(f.reg), color: `var(--c${f.slot})` })),
];
function addFriend(reg) {
  if (reg === state.me || state.friends.some(f => f.reg === reg) || state.friends.length >= MAX_FRIENDS) return;
  const slot = [1, 2, 3, 4, 5].find(s => !state.friends.some(f => f.slot === s));
  set({ friends: [...state.friends, { reg, slot }] });
}
const dropFriend = reg => set({ friends: state.friends.filter(f => f.reg !== reg) });
const dot = c => h('span', { class: 'dot', style: `background:${c}` });

// ---------- tooltip ----------
function tip(x, y, title, rows) {
  const t = $('tip');
  t.replaceChildren(h('b', {}, title), ...rows.map(r => r instanceof Node ? r :
    h('div', {}, r.color && h('i', { style: `background:${r.color}` }), h('b', {}, r.value), h('span', { class: 'soft' }, r.label || ''))));
  t.hidden = false;
  const b = t.getBoundingClientRect();
  t.style.left = Math.max(8, x + 14 + b.width > innerWidth - 8 ? x - b.width - 14 : x + 14) + 'px';
  t.style.top = Math.max(8, Math.min(y + 14, innerHeight - b.height - 8)) + 'px';
}
const untip = () => { $('tip').hidden = true; };
addEventListener('scroll', untip, { capture: true, passive: true });
function pilotName(p) {
  const row = (label, value) => h('p', {}, h('span', { class: 'soft' }, label), value);
  const show = e => {
    const b = e.currentTarget.getBoundingClientRect();
    tip(b.left, b.bottom - 8, p.name, [
      row('Full name', p.person || 'Not listed'),
      row('Past GOWs', !p.past ? 'Not listed' : p.past.length ? p.past.join(', ') : 'None, this is the first'),
      row(p.build ? `Drone on Track ${p.build.track}` : 'Drone', p.build ? p.build.text : p.score == null ? 'No runs yet' : 'Not described'),
    ]);
  };
  return h('b', { class: 'pilot', tabindex: 0, 'aria-describedby': 'tip', onpointerenter: show, onpointerleave: untip, onfocus: show, onblur: untip, onclick: show }, p.name);
}

// ---------- pilot picker ----------
function combo(box, id, placeholder, pick, skip) {
  let items = [], at = 0;
  const list = h('ul', { role: 'listbox', id: id + '-list', hidden: true });
  const input = h('input', { id, type: 'text', autocomplete: 'off', spellcheck: 'false', role: 'combobox',
    'aria-expanded': 'false', 'aria-controls': id + '-list', placeholder });
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const choose = p => { input.value = ''; close(); pick(p); };
  const draw = () => {
    list.replaceChildren(...(items.length ? items.map((p, i) => h('li', { role: 'option', id: `${id}-${i}`,
      'aria-selected': String(i === at), onmousedown: e => { e.preventDefault(); choose(p); } },
      h('span', {}, p.name), h('span', {}, `${where(p)} · reg ${p.reg} · ${p.score == null ? 'no times yet' : '#' + p.rank}`)))
      : [h('li', {}, 'No pilot by that name')]));
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-activedescendant', `${id}-${at}`);
    list.children[at]?.scrollIntoView({ block: 'nearest' });
  };
  const search = () => {
    if (!db) return;
    const q = input.value.trim().toLowerCase();
    if (!q) return close();
    const score = p => { const n = p.name.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 : 2; };
    items = db.pilots.filter(p => !skip(p) && (p.name.toLowerCase().includes(q) || p.reg === q))
      .sort((a, b) => score(a) - score(b) || a.rank - b.rank).slice(0, 30);
    at = 0; draw();
  };
  input.addEventListener('input', search);
  input.addEventListener('focus', search);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && items[at]) choose(items[at]);
    else if (items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw();
    } else return;
    e.preventDefault();
  });
  box.append(input, list);
  return input;
}
const meInput = combo($('me-combo'), 'me', 'Type your pilot name', p =>
  set({ me: p.reg, friends: state.friends.filter(f => f.reg !== p.reg) }), () => false);
const friendInput = combo($('friend-combo'), 'friend', 'Add a friend', p => addFriend(p.reg),
  p => p.reg === state.me || state.friends.some(f => f.reg === p.reg));

function seg(box, options, value, change) {
  box.replaceChildren(...options.map(([v, label]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => change(v) }, label)));
  return box;
}

// ---------- controls ----------
function renderControls() {
  meInput.placeholder = me() ? `${me().name} (type to change)` : 'Type your pilot name';
  friendInput.disabled = state.friends.length >= MAX_FRIENDS;
  friendInput.placeholder = friendInput.disabled ? `${MAX_FRIENDS} friends is the limit` : 'Add a friend';
  $('chips').replaceChildren(...people().map(({ p, color, mine }) => h('span', { class: 'chip' }, dot(color), mine ? `${p.name} (you)` : p.name,
    !mine && h('button', { type: 'button', 'aria-label': `Remove ${p.name}`, onclick: () => dropFriend(p.reg) }, '✕'))));
  const flown = myTracks().length;
  const here = db.pilots.filter(p => inPlace(p) && (!state.rookies || isRookie(p))), n = group => here.filter(p => matches(p, group)).length;
  $('group').replaceChildren(...[
    ['all', `All registered (${n('all')})`],
    ['active', `At least one track flown (${n('active')})`],
    ['same', flown ? `Flew the same tracks as me (${n('same')})` : 'Flew the same tracks as me'],
  ].map(([v, label]) => h('option', { value: v, selected: v === state.group, disabled: v === 'same' && !flown }, label)));
  $('rookies').checked = state.rookies;
  $('rookies').disabled = !db.pilots.some(isRookie);
  $('rookies-count').textContent = db.pilots.filter(p => inPlace(p) && matches(p, state.group) && isRookie(p)).length;
  const opt = (v, label) => h('option', { value: v, selected: v === state.place }, label);
  const totals = new Map();
  for (const p of db.pilots) totals.set(p.country, (totals.get(p.country) || 0) + inGroup(p));
  const mine = me()?.country;
  // Countries with nobody in the group are hidden, unless one is the current choice.
  const countries = [...totals].filter(([c, n]) => c !== mine && (n || state.place === 'c:' + c)).sort((a, b) => a[0].localeCompare(b[0]));
  $('place').replaceChildren(
    opt('all', `All countries (${db.pilots.filter(inGroup).length})`),
    ...(mine ? [opt('c:' + mine, `My country: ${mine} (${totals.get(mine)})`)] : []),
    ...countries.map(([c, n]) => opt('c:' + c, `${c} (${n})`)));
}
$('place').addEventListener('change', e => set({ place: e.target.value }));
$('group').addEventListener('change', e => set({ group: e.target.value }));
$('rookies').addEventListener('change', e => set({ rookies: e.target.checked }));

// ---------- you ----------
function change(p) {
  const prev = db.history.at(-2);
  if (!prev || prev.ranks[p.reg] == null || p.score == null) return null;
  const d = prev.ranks[p.reg] - p.rank;
  return { d, date: prev.date };
}
const arrow = d => h('span', { class: d > 0 ? 'up' : 'down' }, `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}`);
const day = s => new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

function hero(p) {
  const o = position(p, overall), guest = !included(p);
  const stat = (big, label) => h('div', { class: 'stat' }, h('b', {}, big), h('span', {}, label));
  const c = change(p);
  const flown = p.tracks.filter(Boolean).length;
  return h('section', { class: 'hero' },
    h('div', { class: 'who' }, h('b', {}, p.name), h('span', { class: 'soft' }, `${where(p)} · reg ${p.reg} · ${flown} of ${db.trackCount} tracks flown`)),
    o && [
      stat([`#${o.pos}`, h('small', {}, ` / ${o.total}`)], `${guest ? 'would be, among' : 'among'} ${who()}`),
      stat(`Top ${fmtPct(o.pct)}`, 'of that group'),
      narrowed() && stat(`#${p.rank}`, 'official position'),
      flown >= 3 ? stat(String(p.score), 'score: best 3 positions added up')
        : stat(`${flown} / 3`, 'tracks needed for a full score'),
      c && c.d !== 0 && stat(arrow(c.d), `places since ${day(c.date)}`),
    ]);
}

// One linear axis in seconds, shared by every track. It ends where 97% of the runs on each
// track fit; the few slower ones share the last bar.
const LEFT = 8;
function scale(w) {
  const times = tracks().map(i => active.map(p => p.tracks[i]?.time).filter(Boolean).sort((a, b) => a - b)).filter(t => t.length);
  const from = Math.floor(Math.min(...times.map(t => t[0])) / 10) * 10;
  const to = Math.max(from + 10, Math.ceil(Math.max(...times.map(t => t[Math.floor((t.length - 1) * .97)])) / 10) * 10);
  const step = [1, 2, 5, 10].find(s => (w - 16) / ((to - from) / s + 1) >= 7) || 10;
  const n = (to - from) / step + 1, bw = (w - 16) / n;
  return { from, to, step, n, bw, bin: t => Math.min(n - 1, Math.floor((t - from) / step)),
    x: t => LEFT + (t >= to ? n - .5 : (t - from) / step) * bw, edge: t => LEFT + (t - from) / step * bw };
}
function strip(i, w) {
  const H = 72, BASE = 58, ax = scale(w), { n, bw } = ax; // bars stand on BASE, markers sit on it
  const field = active.filter(p => included(p) && p.tracks[i]?.time);
  const shown = people().filter(x => x.p.tracks[i]?.time);
  const bins = Array(n).fill(0);
  for (const p of field) bins[ax.bin(p.tracks[i].time)]++;
  const peak = Math.max(1, ...bins), X = p => ax.x(p.tracks[i].time);
  const mine = shown.find(x => x.mine), myX = mine ? X(mine.p) : w;
  // Bars are split at my own time: faster pilots solid, slower ones faded.
  const bar = (b, c) => {
    const x0 = LEFT + b * bw + 1, x1 = LEFT + (b + 1) * bw - 1, y = BASE - Math.max(2, c / peak * (BASE - 6));
    const cut = Math.min(x1, Math.max(x0, myX));
    return [[x0, cut, 'fast'], [cut, x1, 'slow']].map(([a, z, cls]) =>
      z - a > .3 && h('rect', { x: a, width: z - a, y, height: BASE - y, class: cls }));
  };
  const svg = h('svg', { viewBox: `0 0 ${w} ${H}`, height: H, role: 'img',
    'aria-label': `Track ${i + 1}, times of ${field.length} pilots. ${shown.map(x => `${x.p.name} ${sec(x.p.tracks[i].time)}`).join(', ') || 'No times from you or friends'}` },
    h('line', { x1: LEFT, x2: w - LEFT, y1: BASE, y2: BASE, stroke: 'var(--line)' }),
    bins.map((c, b) => c > 0 && bar(b, c)),
    mine && h('line', { x1: myX, x2: myX, y1: 2, y2: BASE, stroke: mine.color, 'stroke-width': 2 }),
    [...shown].reverse().map(({ p, color, mine }) =>
      h('circle', { cx: X(p), cy: BASE, r: mine ? 7 : 5.5, fill: color, stroke: 'var(--card)', 'stroke-width': 2 })));
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * w;
    const d = s => Math.abs(X(s.p) - x);
    const near = shown.filter(s => d(s) < 8).sort((a, b) => d(a) - d(b));
    const b = Math.max(0, Math.min(n - 1, Math.floor((x - LEFT) / bw)));
    const at = k => ax.from + k * ax.step;
    tip(e.clientX, e.clientY, b === n - 1 ? `${at(b)} s or slower` : `${at(b)}–${at(b + 1)} s`, [
      { value: bins[b], label: bins[b] === 1 ? 'pilot' : 'pilots' },
      ...near.map(({ p, color }) => ({ color, value: sec(p.tracks[i].time), label: `${p.name}, ${(p.tracks[i].time - leaderTime(i)).toFixed(1)} s off the fastest` }))]);
  });
  svg.addEventListener('pointerleave', untip);
  return svg;
}
function trackRows(p, w) {
  const best = tracks().filter(i => p.tracks[i]).sort((a, b) => p.tracks[a].rank - p.tracks[b].rank).slice(0, 3);
  const ax = scale(w);
  const axis = h('svg', { viewBox: `0 0 ${w} 18`, height: 18, 'aria-hidden': 'true' },
Array.from({ length: (ax.to - ax.from) / 10 + 1 }, (_, k) => ax.from + k * 10).map(t =>
      h('text', { x: ax.edge(t), y: 13, 'text-anchor': t === ax.from ? 'start' : 'middle' }, t === ax.to ? `${t}+` : t === ax.from ? `${t} s` : t)));
  return h('section', {},
    h('div', { class: 'head' }, h('div', {}, h('h2', {}, 'Where you are on each track'),
      h('p', {}, `The higher the bar, the more pilots flew that time. The scale is in seconds, so further left is faster, and the last bar holds everyone slower. Solid bars are faster than you, faded ones slower. Positions count only ${state.group === 'same' ? who() : `${noun()}${state.place === 'all' ? '' : ` from ${placeName()}`} who flew that track`}.`))),
    h('div', { class: 'panel rows' },
      h('div', { class: 'row axis' }, h('div'), h('div', { class: 'strip' }, axis), h('div', {}, 'Time'), h('div', {}, 'Position'), h('div', {}, 'Top')),
      tracks().map(i => {
        const pos = position(p, onTrack(i)), t = p.tracks[i];
        const time = t && (t.time ? t.time.toFixed(3) : '–');
        return h('div', { class: 'row' },
          h('div', { class: 'tname' }, `Track ${i + 1}`, best.includes(i) && h('small', {}, 'in your score')),
          h('div', { class: 'strip' }, strip(i, w)),
          h('div', { class: 'big' }, t ? (t.video ? h('a', { href: t.video, target: '_blank', rel: 'noreferrer', title: 'Watch the run' }, time) : time) : '–'),
          h('div', { class: 'big' }, pos ? [`#${pos.pos}`, h('small', {}, ` / ${pos.total}`)] : h('small', {}, 'Not flown')),
          h('div', { class: 'big' }, pos ? fmtPct(pos.pct) : ''));
      })));
}

// ---------- trends (up is always better) ----------
function niceTicks(lo, hi, whole) {
  const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw);
  if (whole) step = Math.max(1, step);
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}
function lineChart({ title, note, labels, series, fmt, axisFmt = fmt, floor }, w) {
  const H = 230, L = 46, R = 104, T = 12, B = 26;
  const vals = series.flatMap(s => s.values).filter(v => v != null);
  const panel = h('div', { class: 'panel' }, h('h3', {}, title), h('p', {}, note));
  if (!vals.length) { panel.append(h('p', {}, 'No times to plot yet.')); return panel; }
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * .12, hi * .03, .5);
  lo = Math.max(floor, lo - pad); hi += pad;
  const X = i => labels.length < 2 ? (L + w - R) / 2 : L + 8 + i * (w - L - R - 16) / (labels.length - 1);
  const Y = v => T + (v - lo) / (hi - lo) * (H - T - B);
  const ends = series.map(s => { const i = s.values.findLastIndex(v => v != null); return i < 0 ? null : { s, y: Y(s.values[i]) }; })
    .filter(Boolean).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 15); });
  const over = ends.length ? ends.at(-1).y - (H - B) : 0;
  if (over > 0) { ends.at(-1).y -= over; for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 15); }
  const hair = h('line', { y1: T, y2: H - B, stroke: 'var(--tick)', visibility: 'hidden' });
  const clip = s => s.length > 13 ? s.slice(0, 12) + '…' : s;
  const every = Math.ceil(labels.length / Math.max(2, Math.floor((w - L - R) / (labels[0].length > 3 ? 52 : 24))));
  const svg = h('svg', { viewBox: `0 0 ${w} ${H}`, height: H, role: 'img', tabindex: 0, 'aria-label': `${title}. Use the arrow keys to read values.` },
    niceTicks(lo, hi, true).map(v => [
      h('line', { x1: L, x2: w - R, y1: Y(v), y2: Y(v), stroke: 'var(--line)' }),
      h('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axisFmt(v))]),
    labels.map((l, i) => i % every === 0 && h('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, l)), hair,
    [...series].reverse().map(s => {
      let d = '', on = false;
      s.values.forEach((v, i) => { if (v == null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i)} ${Y(v)}`; on = true; });
      return h('g', {}, h('path', { d, fill: 'none', stroke: s.color, 'stroke-width': s.mine ? 3 : 2, 'stroke-linejoin': 'round' }),
        s.values.map((v, i) => v != null && h('circle', { cx: X(i), cy: Y(v), r: 4.5, fill: s.color, stroke: 'var(--card)', 'stroke-width': 2 })));
    }),
    ends.map(({ s, y }) => h('g', {}, h('circle', { cx: w - R + 8, cy: y, r: 3.5, fill: s.color }),
      h('text', { x: w - R + 16, y: y + 4, style: s.mine ? 'fill:var(--ink);font-weight:600' : '' }, clip(s.name)))));
  let cur = -1;
  const show = (i, x, y) => {
    cur = i; hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i)); hair.setAttribute('visibility', 'visible');
    tip(x, y, labels[i], series.map(s => ({ color: s.color, value: s.values[i] == null ? '–' : fmt(s.values[i]), label: s.name })));
  };
  const hide = () => { hair.setAttribute('visibility', 'hidden'); untip(); };
  svg.addEventListener('pointermove', e => {
    const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * w;
    show(labels.reduce((a, _, i) => Math.abs(X(i) - x) < Math.abs(X(a) - x) ? i : a, 0), e.clientX, e.clientY);
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = Math.max(0, Math.min(labels.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))), b = svg.getBoundingClientRect();
    show(i, b.left + X(i) / w * b.width, b.top + 20);
  });
  panel.append(svg, h('details', {}, h('summary', {}, 'Show as table'), h('div', { style: 'overflow-x:auto' }, h('table', {},
    h('tr', {}, h('th', { class: 'l' }, 'Pilot'), labels.map(l => h('th', {}, l))),
    series.map(s => h('tr', {}, h('td', { class: 'l' }, s.name), s.values.map(v => h('td', {}, v == null ? '–' : fmt(v)))))))));
  return panel;
}
function trends(width) {
  const cols = width >= 1060 && db.history.length < 2 ? 3 : width >= 676 ? 2 : 1;
  const w = Math.floor((width - 16 * (cols - 1)) / cols - 34);
  const labels = tracks().map(i => `T${i + 1}`), pct = state.unit === 'pct';
  const fmt = pct ? v => `top ${fmtPct(v)}` : v => `#${Math.round(v * 10) / 10}`;
  const axisFmt = pct ? v => `${v}%` : v => `#${v}`;
  const line = f => people().map(x => ({ name: x.p.name, color: x.color, mine: x.mine, values: tracks().map(i => f(x.p, i)) }));
  const place = value => (p, i) => position(p, value(i))?.[pct ? 'pct' : 'pos'] ?? null;
  const among = narrowed() ? ` among ${who()}` : '';
  const charts = [
    lineChart({ title: 'Pace', note: 'How much slower than the fastest pilot on that track.', labels, series: line((p, i) => { const r = ratio(p, i); return r && (r - 1) * 100; }),
      fmt: v => `+${v.toFixed(1)}%`, axisFmt: v => `+${v}%`, floor: 0 }, w),
    lineChart({ title: 'Track results', note: `Where you finished${among} on each track.`, labels, series: line((p, i) => p.tracks[i]?.time ? place(onTrack)(p, i) : null), fmt, axisFmt, floor: pct ? 0 : 1 }, w),
    lineChart({ title: 'Season standing', note: `Overall place${among} after each track.`, labels, series: line(place(after)), fmt, axisFmt, floor: pct ? 0 : 1 }, w),
  ];
  if (db.history.length > 1) charts.push(lineChart({ title: 'Week by week', note: 'Official worldwide position each time the sheet changed.',
    labels: db.history.map(s => day(s.date)), floor: 1, fmt: v => `#${v}`,
    series: people().map(x => ({ name: x.p.name, color: x.color, mine: x.mine, values: db.history.map(s => s.ranks[x.p.reg] ?? null) })) }, w));
  return h('section', {}, h('div', { class: 'head' },
    h('div', {}, h('h2', {}, 'Trends'), h('p', {}, 'Higher on the chart is better. Fewer pilots fly the later tracks, so pace is the fairest sign of progress.')),
    seg(h('div', { class: 'seg', role: 'group', 'aria-label': 'Show places as' }), [['pct', 'Top %'], ['pos', 'Position']], state.unit, unit => set({ unit }))),
    h('div', { class: 'charts', style: `grid-template-columns:repeat(${cols},minmax(0,1fr))` }, charts));
}

// ---------- friends ----------
function duel() {
  const m = me();
  const rows = people();
  const both = p => tracks().filter(i => m.tracks[i]?.time && p.tracks[i]?.time);
  return h('section', {}, h('div', { class: 'head' }, h('div', {}, h('h2', {}, 'You and your friends'),
    h('p', {}, 'The smaller number shows how far each friend is from your time. Times link to the video.'))),
    h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { class: 'l' }, 'Pilot'), h('th', {}, 'Overall'), h('th', {}, 'You vs them'), tracks().map(i => h('th', {}, `Track ${i + 1}`)))),
      h('tbody', {}, rows.map(({ p, color, mine }) => {
        const shared = both(p), wins = shared.filter(i => m.tracks[i].time < p.tracks[i].time).length;
        const losses = shared.filter(i => m.tracks[i].time > p.tracks[i].time).length, o = position(p, overall);
        return h('tr', { class: mine && 'mine' },
          h('td', { class: 'l' }, dot(color), ' ', p.name, h('small', {}, where(p))),
          h('td', {}, o ? `#${o.pos}` : '–', o && h('small', {}, `top ${fmtPct(o.pct)}`)),
          h('td', {}, mine ? '' : shared.length ? `${wins}–${losses}` : '–'),
          tracks().map(i => {
            const t = p.tracks[i];
            if (!t) return h('td', { class: 'soft' }, '–');
            const gap = !mine && t.time && m.tracks[i]?.time ? t.time - m.tracks[i].time : null;
            return h('td', {}, t.video && t.time ? h('a', { href: t.video, target: '_blank', rel: 'noreferrer' }, sec(t.time)) : sec(t.time),
              gap == null ? h('small', {}, `#${t.rank}`) : h('small', { class: gap < 0 ? 'down' : 'up' }, `${gap < 0 ? '−' : '+'}${Math.abs(gap).toFixed(3)} ${gap < 0 ? 'faster' : 'slower'}`));
          }));
      })))));
}

// ---------- standings ----------
function renderBoard() {
  const filtered = narrowed();
  const key = board.sort === 'overall' ? overall : onTrack(board.sort);
  const pool = db.pilots.filter(p => included(p) && key(p) != null).sort((a, b) => key(a) - key(b) || a.rank - b.rank);
  const pos = new Map(); pool.forEach((p, i) => pos.set(p, i && key(pool[i - 1]) === key(p) ? pos.get(pool[i - 1]) : i + 1));
  const q = board.query.toLowerCase();
  const hits = pool.filter(p => p.name.toLowerCase().includes(q));
  const rows = board.all ? hits : hits.slice(0, 50);
  const sortable = (v, label) => h('th', { 'aria-sort': board.sort === v && 'ascending' },
    h('button', { type: 'button', onclick: () => { board.sort = v; renderBoard(); } }, label + (board.sort === v ? ' ▾' : '')));
  const moved = p => { const c = change(p); return c && c.d ? h('small', {}, arrow(c.d)) : null; };
  $('table').replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, '#'), filtered && h('th', {}, 'Worldwide'), h('th', { class: 'l' }, 'Pilot'), h('th', { class: 'l' }, 'From'), h('th', {}, 'Top'),
      sortable('overall', 'Score'), tracks().map(i => sortable(i, `Track ${i + 1}`)), h('th', {}, 'Compare'))),
    h('tbody', {}, rows.length ? rows.map(p => {
      const friend = state.friends.some(f => f.reg === p.reg), mine = p.reg === state.me;
      return h('tr', { class: mine && 'mine', id: mine && 'my-row' },
        h('td', {}, key(p) === Infinity ? '–' : pos.get(p), board.sort === 'overall' && !filtered && moved(p)), filtered && h('td', { class: 'soft' }, board.sort === 'overall' ? p.rank : key(p)), h('td', { class: 'l' }, pilotName(p)), h('td', { class: 'l soft' }, where(p)),
        h('td', {}, key(p) === Infinity ? '–' : fmtPct(pos.get(p) / pool.length * 100)),
        h('td', {}, p.best != null && p.best < 10000 ? p.best : h('span', { class: 'soft' }, `${counted().filter(i => p.tracks[i]).length} of 3`)),
        tracks().map(i => { const t = p.tracks[i]; return h('td', { class: !t && 'soft' }, !t ? '–' : state.cells === 'rank' ? t.rank : t.time?.toFixed(3) ?? 'No time'); }),
        h('td', {}, mine ? 'You' : h('button', { type: 'button', disabled: !friend && state.friends.length >= MAX_FRIENDS,
          'aria-label': `${friend ? 'Remove' : 'Add'} ${p.name}`, onclick: () => friend ? dropFriend(p.reg) : addFriend(p.reg) }, friend ? 'Remove' : 'Add')));
    }) : h('tr', {}, h('td', { colspan: 20, class: 'l soft' }, 'No pilot matches. Try another name or a wider area.'))));
  $('more').hidden = rows.length === hits.length;
  $('more').textContent = `Show all ${hits.length}`;
  $('jump').hidden = !me() || !pool.includes(me());
  seg($('cells'), [['rank', 'Positions'], ['time', 'Times']], state.cells, cells => { state.cells = cells; save(); renderBoard(); });
}
$('search').addEventListener('input', e => { board.query = e.target.value.trim(); renderBoard(); });
$('more').addEventListener('click', () => { board.all = true; renderBoard(); });
$('jump').addEventListener('click', () => {
  board.query = $('search').value = ''; board.all = true; renderBoard();
  $('my-row')?.scrollIntoView({ block: 'center' });
});

// ---------- page ----------
let lastWidth = 0;
function render() {
  if (!db) return;
  untip();
  if (!['all', 'active', 'same'].includes(state.group) || (state.group === 'same' && !myTracks().length)) state.group = 'active';
  if (state.place !== 'all' && !db.pilots.some(inPlace)) state.place = 'all';
  if (state.rookies && !db.pilots.some(isRookie)) state.rookies = false;
  computeStandings();
  renderControls();
  const p = me(), view = $('view'), width = lastWidth = view.clientWidth;
  // Track rows: five columns on wide screens, strip on its own line on narrow ones.
  const stripW = matchMedia('(max-width:860px)').matches ? width - 38 : width - 38 - 320 - 72;
  const some = p?.tracks.some(Boolean);
  view.replaceChildren(...[
    !p && h('section', { class: 'panel empty' }, h('h2', {}, 'Who are you on the leaderboard?'),
      h('p', {}, 'Type your pilot name above. Your position, trends and friends show up here, and this browser remembers your choice.')),
    p && hero(p),
    p && !some && h('section', { class: 'panel empty' }, h('h2', {}, 'No times yet'), h('p', {}, 'You are registered, but the sheet has no run from you this season. Your stats appear after your first one.')),
    some && trackRows(p, stripW),
    (some || state.friends.length > 0) && trends(width),
    some && state.friends.length > 0 && duel(),
  ].filter(Boolean));
  $('board').hidden = false;
  renderBoard();
}
function status() {
  const f = s => new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  $('status').textContent = db.error ? `Couldn't update from the sheet (${db.error}). Showing the copy from ${f(db.checkedAt)}.`
    : `Saved copy, last checked ${f(db.checkedAt)}`;
}
async function update() {
  const btn = $('refresh');
  btn.disabled = true;
  $('status').textContent = db ? 'Checking the sheet…' : 'Downloading the standings…';
  try {
    load(await download()); status(); render();
  } catch (e) {
    console.error(e);
    if (db) { db.error = e.message; status(); }
    else $('status').textContent = `Couldn't load the standings: ${e.message}. Check your connection, then press "Check for updates".`;
  } finally { btn.disabled = false; }
}
$('refresh').addEventListener('click', update);
new ResizeObserver(() => { if (db && Math.abs($('view').clientWidth - lastWidth) > 2) render(); }).observe($('view'));
const copy = saved();
if (copy) { load(copy); status(); render(); }
if (!copy || isOld(copy)) update();
