// Everything is kept in this browser's localStorage. Nothing leaves the device.
const KEY = 'vagus.v1';
const DAY = 86400000;

let state;
try { state = JSON.parse(localStorage.getItem(KEY)); } catch { /* start fresh */ }
state = Object.assign({ readings: [], sessions: [], settings: {} }, state);
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

// A reading is a calm level 0–100. kind: 'checkin' | 'before' | 'after'
export function addReading(calm, kind) {
  state.readings.push({ t: Date.now(), calm: Math.round(calm), kind });
  save();
}
export const lastReading = () => state.readings.at(-1);
export function addSession(s) { state.sessions.push({ t: Date.now(), ...s }); save(); }
export const sessions = () => state.sessions;
export const get = (k) => state.settings[k];
export function set(k, v) { state.settings[k] = v; save(); }
export function reset() { localStorage.removeItem(KEY); location.reload(); }

const dayOf = (t) => Math.floor((t - new Date().getTimezoneOffset() * 60000) / DAY);

// Days in a row with at least one exercise, counting today or yesterday as the end.
export function streak() {
  const days = new Set(state.sessions.map((s) => dayOf(s.t)));
  let d = dayOf(Date.now());
  if (!days.has(d)) d--;
  let n = 0;
  while (days.has(d - n)) n++;
  return n;
}

// Average starting level per day (readings taken after an exercise are left out,
// so the trend shows where you begin, not where the exercises leave you).
export function daily(nDays = 14) {
  const today = dayOf(Date.now());
  return Array.from({ length: nDays }, (_, i) => {
    const d = today - (nDays - 1 - i);
    const xs = state.readings.filter((r) => r.kind !== 'after' && dayOf(r.t) === d);
    return xs.length ? xs.reduce((a, r) => a + r.calm, 0) / xs.length : null;
  });
}

// Mean change in calm level for each exercise, best first.
export function shifts() {
  const by = {};
  for (const s of state.sessions) {
    if (s.before == null || s.after == null) continue;
    (by[s.id] ??= []).push(s.after - s.before);
  }
  return Object.entries(by)
    .map(([id, xs]) => ({ id, n: xs.length, mean: xs.reduce((a, b) => a + b, 0) / xs.length }))
    .sort((a, b) => b.mean - a.mean);
}
