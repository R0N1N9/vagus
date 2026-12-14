import * as store from './store.js';
import { EXERCISES, GROUPS, ROUTINES, withMic, timeHums } from './exercises.js';
import { closeMic } from './mic.js';
import { heart, connect, disconnect, onChange, bpmNow, hrvNow } from './heart.js';
import * as help from './help.js';

const app = document.getElementById('app');
const fast = new URLSearchParams(location.search).has('fast'); // short goals, for testing
let cleanups = [];
const ctxBase = () => ({ fast, onCleanup: (fn) => cleanups.push(fn) });
const byId = (id) => EXERCISES.find((e) => e.id === id) ?? ROUTINES.find((r) => r.id === id);

const zone = (calm) => (calm < 35 ? 'hot' : calm <= 65 ? 'mid' : 'settled');
const ZONE = {
  hot: { name: 'Running hot', advice: 'Start with the simplest things. No skill needed, just follow along.' },
  mid: { name: 'Unsettled', advice: 'Slow your breath first, then add your voice.' },
  settled: { name: 'Settled', advice: 'A good time to train. These build capacity for harder days.' },
};

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

const ICONS = {
  mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/>',
  touch: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8.5" stroke-dasharray="2 3.3"/>',
  guide: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
};
const iconFor = (x) => (x.sense.startsWith('Listens') ? 'mic' : /Touch|Tap/.test(x.sense) ? 'touch' : 'guide');

// The reading: big numeral, state, and a track with a bead of light at the level.
function reading(calm, label) {
  document.body.dataset.zone = zone(calm);
  return `
    <p class="reading"><span class="num">${calm}</span><span class="of"><b>${ZONE[zone(calm)].name}</b>${label}</span></p>
    <div class="track ${zone(calm)}" style="--at:${calm}%" role="img" aria-label="Calm level ${calm} out of 100"><i></i></div>`;
}

const slider = (id, q, lo = 'calm', hi = 'overwhelmed') => `
  <label class="dial">
    <span>${q}</span>
    <input type="range" id="${id}" min="0" max="10" value="5">
    <span class="ends"><span>${lo}</span><span>${hi}</span></span>
  </label>`;

const tile = (r) => `
  <a class="tile ${r.id === 'down' ? 'urgent' : ''}" href="#/r/${r.id}">
    <strong>${r.name}</strong>
    <small>${r.steps.length} exercises, ${r.time}</small>
  </a>`;

const card = (x) => (x.steps ? tile(x) : `
  <a class="exercise" href="#/x/${x.id}">
    <span class="ico" title="${x.sense}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[iconFor(x)]}</svg></span>
    <span class="body"><strong>${x.name}</strong><span>${x.blurb}</span></span>
    <small>${x.times[0]}</small>
  </a>`);

// Recommendations mix routines (tiles) and exercises (rows).
const cards = (xs) => `
  ${xs.some((x) => x.steps) ? `<div class="tiles">${xs.filter((x) => x.steps).map(tile).join('')}</div>` : ''}
  <div class="list">${xs.filter((x) => !x.steps).map(card).join('')}</div>`;

// Live heart rate chip. Every element with data-pulse is kept up to date while a sensor is connected.
const pulse = () => (heart.connected ? `<span class="pulse" data-pulse>${bpmNow() ?? '–'} bpm</span>` : '');
let wasConnected = false;
onChange(() => {
  document.querySelectorAll('[data-pulse]').forEach((el) => { el.textContent = `${bpmNow() ?? '–'} bpm`; });
  if (heart.connected !== wasConnected) {
    wasConnected = heart.connected;
    if (!location.hash || location.hash === '#/') home();
  }
});

// Exercises suited to a state, with the ones that have worked best for this person first.
function recommend(z) {
  const mine = Object.fromEntries(store.shifts().filter((s) => s.n >= 2).map((s) => [s.id, s.mean]));
  const fits = EXERCISES.filter((x) => x.for.includes(z));
  const ranked = fits
    .map((x, i) => ({ x, score: (mine[x.id] ?? 0) + (x.for[0] === z ? 5 : 0) - i * 0.01 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((r) => r.x);
  return z === 'hot' ? [ROUTINES[0], ...ranked] : z === 'mid' ? [...ranked, ROUTINES[1]] : ranked;
}

// ---------- Home ----------

function home() {
  const r = store.lastReading();
  app.innerHTML = `
    <header class="top">
      <h1>Vagus</h1>
      <a href="#/progress">Progress</a>
    </header>
    <section class="hero">
      ${r ? reading(r.calm, `calm level, read ${ago(r.t)}`) : `
        <p class="cue">See where your nervous system is right now</p>
        <p class="note">A one-minute check-in gives you a calm level and picks the exercises that will help most.</p>`}
      <a class="button primary" href="#/checkin">Check in</a>
    </section>
    <section>
      <div class="tiles">${ROUTINES.map(tile).join('')}</div>
    </section>
    <section class="sensor">
      ${heart.connected ? `
      <p>${pulse()} <span class="note">live from ${heart.name}</span></p>
      <button class="quiet" id="hr-off">Disconnect</button>` : `
      <details>
        <summary>Live heart rate from a watch or chest strap</summary>
        ${heart.supported ? `
        <p class="note">See your heart rate during every exercise and how far it drops. On a Garmin watch, turn on
          Broadcast Heart Rate first (hold Menu, then Sensors &amp; Accessories, Wrist Heart Rate, Broadcast Heart Rate).
          Chest straps connect as they are and also give heart rate variability.</p>
        <button id="hr">Connect heart rate</button>
        <p class="error" id="hr-err" hidden></p>` : `
        <p class="note">This browser cannot reach Bluetooth sensors. It works in Chrome on Android or on a computer.
          iPhone browsers do not allow it.</p>`}
      </details>`}
    </section>
    ${GROUPS.map((g) => `
    <section>
      <h2>${g}</h2>
      <div class="list">${EXERCISES.filter((x) => x.group === g).map(card).join('')}</div>
    </section>`).join('')}
    <footer class="note">
      Vagus is a practice tool, not a medical device. The calm level comes from your own answers and breath, not a direct
      measurement of the nerve. Stop any exercise that makes you dizzy or short of breath.
    </footer>`;
  const on = app.querySelector('#hr'), off = app.querySelector('#hr-off');
  if (off) off.onclick = disconnect;
  if (on) on.onclick = async () => {
    try { await connect(); }
    catch (e) {
      if (e.name === 'NotFoundError') return; // picker closed without choosing
      const err = app.querySelector('#hr-err');
      err.hidden = false;
      err.textContent = 'Could not connect. Check the watch is broadcasting and not connected to another app, then try again.';
    }
  };
}

// ---------- Check-in ----------

function checkin() {
  app.innerHTML = `
    <header class="top"><a href="#/">Back</a></header>
    <h1 class="title">How is your body right now?</h1>
    <p class="note">Answer quickly. Your first sense is the accurate one.</p>
    ${slider('q1', 'Heart', 'slow and steady', 'pounding')}
    ${slider('q2', 'Breath', 'low and easy', 'tight or fast')}
    ${slider('q3', 'Muscles, jaw, shoulders', 'loose', 'braced')}
    ${slider('q4', 'Mind', 'quiet', 'racing')}
    <div id="extra">
      <button id="measure">Add a breath measurement (optional)</button>
      <p class="note">One long hum on a single breath. How long you can sustain it reflects how settled your breathing is.</p>
    </div>
    <button class="primary" id="done">See my level</button>`;
  let hum = null;
  const extra = app.querySelector('#extra');
  app.querySelector('#measure').onclick = () => {
    const ctx = ctxBase();
    withMic(extra, ctx, () => timeHums(extra, ctx, {
      count: 1,
      onDone: ({ longest }) => {
        hum = longest;
        extra.innerHTML = `<p class="cue">Hum measured: ${longest.toFixed(1)} seconds</p>`;
        closeMic();
      },
    }));
  };
  app.querySelector('#done').onclick = () => {
    const avg = [1, 2, 3, 4].reduce((a, i) => a + +app.querySelector('#q' + i).value, 0) / 4;
    let calm = 100 - avg * 10;
    if (hum != null) calm = 0.75 * calm + 0.25 * Math.max(0, Math.min(100, ((hum - 4) / 16) * 100));
    calm = Math.round(calm);
    store.addReading(calm, 'checkin');
    const z = zone(calm);
    teardown();
    app.innerHTML = `
      <header class="top"><a href="#/">Home</a></header>
      <section class="hero">
        ${reading(calm, 'calm level')}
        <p class="note">${ZONE[z].advice}</p>
        ${calm < help.LOW ? help.lowCard() : ''}
        ${heart.connected ? `<p>${pulse()}${hrvNow() != null ? ` <span class="note">heart rate variability ${hrvNow()} ms over the last minute</span>` : ''}</p>` : ''}
      </section>
      <section>
        <h2>Best for you right now</h2>
        ${cards(recommend(z))}
      </section>`;
    scrollTo(0, 0);
  };
}

// ---------- One exercise or routine: before → practice → after → result ----------

function flow(def) {
  if (!def) return home();
  const steps = def.steps ? def.steps.map(byId) : [def];
  const hasLengths = !def.steps && def.times.length > 1;
  const recent = store.lastReading();
  let before = recent && Date.now() - recent.t < 5 * 60000 ? recent.calm : null;
  let long = hasLengths && !!store.get('long:' + def.id);
  let hr0 = null, hr1 = null;
  const shell = (body, sub = '') => {
    app.innerHTML = `<header class="top"><a href="#/">Back</a></header><h1 class="title">${def.name}</h1>${sub}${body}`;
  };

  const pre = () => {
    shell(`
      <p>${def.blurb}</p>
      ${def.why ? `<details><summary>Why this works</summary><p class="note">${def.why}</p></details>` : `
      <ol class="steps">${steps.map((s) => `<li>${s.name}, ${s.times[0]}</li>`).join('')}</ol>`}
      ${hasLengths ? `
      <fieldset class="lengths">
        <legend>Length</legend>
        ${def.times.map((t, i) => `<label><input type="radio" name="len" value="${i}" ${+long === i ? 'checked' : ''}><span>${i ? 'Full' : 'Quick'}, ${t}</span></label>`).join('')}
      </fieldset>` : ''}
      ${before == null ? slider('pre', 'How wound up do you feel right now?') : ''}
      <button class="primary" id="start">Begin</button>`);
    app.querySelector('#start').onclick = () => {
      if (hasLengths) {
        long = app.querySelector('[name=len]:checked').value === '1';
        store.set('long:' + def.id, long);
      }
      if (before == null) {
        before = 100 - app.querySelector('#pre').value * 10;
        store.addReading(before, 'before');
      }
      practise(0);
    };
  };

  const practise = (i) => {
    const x = steps[i];
    if (i === 0) hr0 = heart.connected ? bpmNow() : null;
    shell(`<div id="stage" class="stage"></div><button class="quiet" id="end">Finish early</button>`,
      `${steps.length > 1 ? `<p class="note">Step ${i + 1} of ${steps.length}: ${x.name}</p>` : ''}${heart.connected ? `<p>${pulse()}</p>` : ''}`);
    const stage = app.querySelector('#stage');
    let finished = false;
    const finish = (summary, all) => {
      if (finished) return;
      finished = true;
      hr1 = heart.connected ? bpmNow() : null;
      teardown();
      const next = !all && i + 1 < steps.length;
      setTimeout(() => (next ? practise(i + 1) : post(steps.length > 1 && summary ? `${def.name} finished` : summary)), summary ? 900 : 0);
    };
    app.querySelector('#end').onclick = () => finish(null, true);
    x.run(stage, { ...ctxBase(), long, done: finish });
  };

  const post = (summary) => {
    shell(`
      ${summary ? `<p class="cue">${summary}</p>` : ''}
      ${slider('post', 'How wound up do you feel now?')}
      <button class="primary" id="save">Save</button>`);
    app.querySelector('#save').onclick = () => {
      const after = 100 - app.querySelector('#post').value * 10;
      store.addReading(after, 'after');
      store.addSession({ id: def.id, before, after, summary, hr0, hr1 });
      const d = after - before;
      shell(`
        <section class="hero">
          ${reading(after, 'calm level')}
          <p class="cue">${d > 0 ? `Up ${d} points from when you started.` : d === 0 ? 'No change this time. That happens, and the practice still counts.' : `Down ${-d} points. If this one doesn't suit you today, try a simpler exercise.`}</p>
          ${hr0 && hr1 ? `<p class="note">Heart rate went from ${hr0} to ${hr1} bpm.</p>` : ''}
          ${after < help.LOW ? help.lowCard() : ''}
        </section>
        <div class="row">
          <a class="button primary" href="#/">Done</a>
          <button id="more">Go again</button>
        </div>`);
      app.querySelector('#more').onclick = () => { before = after; practise(0); };
    };
  };

  pre();
}

// ---------- Progress ----------

function progress() {
  const days = store.daily(14), sessions = store.sessions(), shifts = store.shifts();
  const have = days.filter((d) => d != null);
  const mean = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const thisWeek = mean(days.slice(7).filter((d) => d != null));
  const lastWeek = mean(days.slice(0, 7).filter((d) => d != null));
  const hrDrop = mean(sessions.filter((x) => x.hr0 && x.hr1).map((x) => x.hr0 - x.hr1));
  app.innerHTML = `
    <header class="top"><a href="#/">Back</a></header><h1 class="title">Progress</h1>
    ${!have.length ? `<p class="cue">Nothing to show yet</p><p class="note">Check in or finish an exercise and your starting level for each day will appear here.</p><a class="button primary" href="#/checkin">Check in</a>` : `
    <section class="hero">
      <p class="reading"><span class="num">${thisWeek ?? '–'}</span><span class="of"><b>${lastWeek != null && thisWeek != null ? `${thisWeek >= lastWeek ? 'Up' : 'Down'} ${Math.abs(thisWeek - lastWeek)} on last week` : 'This week'}</b>average starting level</span></p>
      <div class="chart" role="img" aria-label="Starting calm level for each of the last 14 days">
        ${days.map((d) => `<i style="height:${d ?? 0}%" class="${d == null ? 'none' : zone(d)}" title="${d == null ? 'No reading' : Math.round(d)}"></i>`).join('')}
      </div>
      <p class="note">Last 14 days. Each bar is where you started that day, before any exercise.</p>
    </section>
    <section class="facts">
      <p><strong>${store.streak()}</strong> day${store.streak() === 1 ? '' : 's'} in a row</p>
      <p><strong>${sessions.length}</strong> exercise${sessions.length === 1 ? '' : 's'} finished</p>
      ${hrDrop != null ? `<p><strong>${hrDrop > 0 ? '−' : hrDrop < 0 ? '+' : ''}${Math.abs(hrDrop)}</strong> bpm average heart rate change per exercise</p>` : ''}
      ${store.get('bestHum') ? `<p><strong>${store.get('bestHum').toFixed(1)} s</strong> longest hum</p>` : ''}
      ${store.get('bestBreath') ? `<p><strong>${store.get('bestBreath').toFixed(1)} s</strong> longest breath out</p>` : ''}
    </section>
    ${shifts.length ? `
    <section>
      <h2>What works for you</h2>
      <p class="note">Average change in your calm level after each one. Check-in recommendations put your best ones first.</p>
      <ul class="shifts">${shifts.map((s) => `<li><span>${byId(s.id)?.name ?? s.id}</span><strong>${Math.round(s.mean) > 0 ? '+' : ''}${Math.round(s.mean)}</strong><small>${s.n} time${s.n === 1 ? '' : 's'}</small></li>`).join('')}</ul>
    </section>` : ''}`}
    <button class="quiet" id="reset">Erase all my data</button>`;
  app.querySelector('#reset').onclick = () => { if (confirm('Erase every reading and session stored on this device?')) store.reset(); };
}

// ---------- Router ----------

function teardown() {
  cleanups.forEach((fn) => fn());
  cleanups = [];
  closeMic();
}

function route() {
  teardown();
  const [, a, b] = location.hash.split('/');
  document.body.dataset.route = a || 'home';
  if (a === 'help') help.render(app);
  else if (a === 'checkin') checkin();
  else if (a === 'progress') progress();
  else if (a === 'x') flow(EXERCISES.find((e) => e.id === b));
  else if (a === 'r') flow(ROUTINES.find((r) => r.id === b));
  else home();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

// Help now sits in the top bar of every screen (except Help itself), however the screen was drawn.
new MutationObserver(() => {
  const top = app.querySelector('.top');
  if (top && !top.querySelector('.help-now') && document.body.dataset.route !== 'help') {
    top.insertAdjacentHTML('beforeend', '<a class="help-now" href="#/help">Help now</a>');
  }
}).observe(app, { childList: true });
route();

// Offline support once installed. Needs HTTPS (or localhost), as the microphone does.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js');
