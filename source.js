// Reads the RaceGOW sheet straight from Google and keeps a copy in this browser.
import { buildData, parsePilotList } from './parse.js';

const SHEET = '1NlHUmlZBcdx-xbylgw_E51gP1FyMtYXIHR79ptQF9iA';
const PILOTS = '152orGNZClpFnAY-tUZgHHl_BhbXsAaBa9wAys3-OvQw', PILOTS_TAB = 296083799;
const FORMAT = 3; // raise when the saved copy's fields change, so older copies are refreshed
const RANK = 85053538, TIME = 2038323958;
const TRACKS = [0, 1509258521, 1635764331, 1229585651, 993422436, 113390168, 1876684995];
const MAX_AGE = 24 * 3600 * 1000; // re-check the sheet at most once a day
const COPY = 'racegow-copy', HISTORY = 'racegow-history';

const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked: still works, just not saved */ } };

async function fetchTab(gid, sheet = SHEET) {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheet}/export?format=csv&gid=${gid}`,
    { signal: AbortSignal.timeout(45000), credentials: 'omit', cache: 'no-store' });
  if (!res.ok || !(res.headers.get('content-type') || '').includes('csv')) throw new Error(`Google Sheets answered ${res.status}`);
  return res.text();
}
const pack = (copy, history) => ({ checkedAt: copy.checkedAt, format: copy.format, history, ...copy.data });

// The copy saved in this browser, or null on a first visit.
export function saved() {
  const copy = read(COPY);
  return copy?.data?.pilots ? pack(copy, read(HISTORY) || []) : null;
}
export const isOld = d => d.format !== FORMAT || !(Date.now() - Date.parse(d.checkedAt) < MAX_AGE);

export async function download() {
  const [list, rank, time, ...tracks] = await Promise.all([
    // Only adds details, so the standings still load without it, using the details saved last time.
    fetchTab(PILOTS_TAB, PILOTS).then(parsePilotList).catch(e => {
      console.warn('Pilot list not loaded:', e.message);
      return new Map((read(COPY)?.data?.pilots || []).filter(p => p.person).map(p => [p.reg, p]));
    }),
    ...[RANK, TIME, ...TRACKS].map(gid => fetchTab(gid)),
  ]);
  const data = buildData(rank, time, tracks, list);
  const now = new Date().toISOString(), date = now.slice(0, 10);
  let history = read(HISTORY) || [];
  const ranks = Object.fromEntries(data.pilots.filter(p => p.score != null).map(p => [p.reg, p.rank]));
  // Each new set of positions becomes one dated snapshot: that is the week-by-week history.
  if (JSON.stringify(history.at(-1)?.ranks) !== JSON.stringify(ranks)) {
    history = [...history.filter(s => s.date !== date), { date, ranks }];
    write(HISTORY, history);
  }
  const copy = { checkedAt: now, format: FORMAT, data };
  write(COPY, copy);
  return pack(copy, history);
}
