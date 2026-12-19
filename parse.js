// Turns the sheet's CSV tabs into one compact list of pilots.
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Track tabs repeat headers for the side tables (EMAX, Velocidrone); the first one is the main table.
function table(text, required) {
  const [head, ...rows] = parseCsv(text);
  const col = {};
  (head || []).forEach((h, i) => { col[h.trim()] ??= i; });
  for (const r of required) if (!(r in col)) throw new Error(`The sheet's layout changed: column "${r}" is missing`);
  return rows.map(r => name => (r[col[name]] ?? '').trim());
}

const STATES = new Set(`Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming,Puerto Rico,US Virgin Islands,District of Columbia`.split(','));
const FIX = { Lousiana: 'Louisiana', Isreal: 'Israel', 'Россия': 'Russia', 'US VIrgin Islands': 'US Virgin Islands',
  UAE: 'United Arab Emirates', US: 'United States', USA: 'United States', UK: 'United Kingdom' };
const UK = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland']);

function place(raw) {
  const loc = FIX[raw] || raw;
  if (STATES.has(loc)) return { country: 'United States', region: loc };
  if (UK.has(loc)) return { country: 'United Kingdom', region: loc };
  return { country: loc || 'Unknown', region: null };
}
const regKey = s => s.replace(/^0+(?=.)/, '');
const num = (s, missing) => { const n = parseFloat(s); return Number.isFinite(n) && n < missing ? n : null; };

// The build is free text. Blank, "n/a" and "same as before" say nothing, so those fall back to an earlier track.
const tidy = s => s.replace(/\s+/g, ' ').trim();
const saysNothing = s => !/[\p{L}\p{N}]/u.test(s) || /^(n\s*[/.]?\s*a|none|no)\.?$/i.test(s) || (/^same\b/i.test(s) && s.length < 40);
function lastBuild(builds, reg) {
  for (let i = builds.length - 1; i >= 0; i--) {
    const text = tidy(builds[i].get(reg) || '');
    if (!saysNothing(text)) return { text: text.length > 240 ? text.slice(0, 239) + '…' : text, track: i + 1 };
  }
  return null;
}

// The separate pilot list: full name, proper country and earlier GOWs.
export function parsePilotList(csv) {
  return new Map(table(csv, ['Reg#', 'Name', 'Country', 'US State', 'Past GOWs']).filter(r => r('Reg#')).map(r => {
    const country = r('Country'), state = r('US State'), past = tidy(r('Past GOWs'));
    return [regKey(r('Reg#')), {
      person: tidy(r('Name')),
      // A few pilots ticked "my first time" and earlier GOWs as well: the named GOWs win.
      past: past.replace(/^no\b[^.]*\.?/i, '').split(/\s*,\s*/).filter(Boolean),
      country: UK.has(country) ? 'United Kingdom' : FIX[country] || country || null,
      region: country === 'United States' && state && state !== 'Not US' ? FIX[state] || state : null,
    }];
  }));
}

export function buildData(rankCsv, timeCsv, trackCsvs, list = new Map()) {
  const T = trackCsvs.map((_, i) => `Track${i + 1}`);
  const ranks = table(rankCsv, ['Rank', 'Pilot Name', 'Offical Score', 'Reg #', 'Location', ...T]);
  const times = new Map(table(timeCsv, ['Reg #', ...T]).map(r => [regKey(r('Reg #')), r]));
  const runs = trackCsvs.map(csv => table(csv, ['Reg#', 'Video Link', 'Build']).filter(r => r('Reg#')));
  const column = name => runs.map(rows => new Map(rows.map(r => [regKey(r('Reg#')), r(name)])));
  const videos = column('Video Link'), builds = column('Build');

  const pilots = ranks.filter(r => r('Pilot Name') && r('Reg #')).map(r => {
    const reg = regKey(r('Reg #')), time = times.get(reg);
    const tracks = T.map((t, i) => {
      const rank = num(r(t), 10000);
      if (rank == null) return null;
      const v = videos[i].get(reg) || '';
      return { rank, time: time ? num(time(t), 1000) : null, video: /^https?:\/\//i.test(v) ? v : null };
    });
    const info = list.get(reg), from = place(r('Location'));
    if (info?.country && info.country !== from.country) Object.assign(from, { country: info.country, region: info.region });
    return { reg, name: r('Pilot Name'), ...from, person: info?.person || null, past: info?.past || null,
      build: lastBuild(builds, reg), rank: Number(r('Rank')),
      score: num(r('Offical Score'), 30000), tracks };
  });
  if (pilots.length < 10) throw new Error('The sheet came back almost empty');
  const trackCount = Math.max(0, ...pilots.map(p => p.tracks.findLastIndex(Boolean) + 1));
  for (const p of pilots) p.tracks.length = trackCount;
  return { trackCount, pilots };
}
