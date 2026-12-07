import * as store from './store.js';
import { EXERCISES, GROUPS, ROUTINES, withMic, timeHums } from './exercises.js';
import { closeMic } from './mic.js';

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

const level = (calm) => `
  <div class="level ${zone(calm)}" role="img" aria-label="Calm level ${calm} out of 100">
    <i style="width:${calm}%"></i>
  </div>`;

const slider = (id, q, lo = 'calm', hi = 'overwhelmed') => `
  <label class="dial">
    <span>${q}</span>
    <input type="range" id="${id}" min="0" max="10" value="5">
    <span class="ends"><span>${lo}</span><span>${hi}</span></span>
  </label>`;

const card = (x) => `
  <a class="exercise" href="#/${x.steps ? 'r' : 'x'}/${x.id}">
    <strong>${x.name}</strong>
    <span>${x.blurb}</span>
    <small>${x.steps ? `${x.steps.length} exercises in a row, ${x.time}` : `${x.sense}, ${x.times.join(' or ')}`}</small>
  </a>`;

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
    <section class="status">
      ${r ? `
        <p class="big">${r.calm}<span> calm level, ${ZONE[zone(r.calm)].name.toLowerCase()}</span></p>
        ${level(r.calm)}
        <p class="note">Read ${ago(r.t)}</p>`
      : `
        <p class="cue">No reading yet</p>
        ${level(0)}
        <p class="note">Check in to see where your nervous system is right now and what will help most.</p>`}
      <div class="row">
        <a class="button primary" href="#/checkin">Check in</a>
        <a class="button urgent" href="#/r/down">Calm down now</a>
      </div>
    </section>
    <section>
      <h2>Routines</h2>
      <div class="list">${ROUTINES.map(card).join('')}</div>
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
}

// ---------- Check-in ----------

function checkin() {
  app.innerHTML = `
    <header class="top"><a href="#/">Back</a></header>
    <h2>How is your body right now?</h2>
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
      <section class="status">
        <p class="big">${calm}<span> calm level, ${ZONE[z].name.toLowerCase()}</span></p>
        ${level(calm)}
        <p class="cue">${ZONE[z].advice}</p>
      </section>
      <h2>Best for you right now</h2>
      <div class="list">${recommend(z).map(card).join('')}</div>`;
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
  const shell = (body, sub = '') => {
    app.innerHTML = `<header class="top"><a href="#/">Back</a><h2>${def.name}</h2></header>${sub}${body}`;
  };

  const pre = () => {
    shell(`
      <p class="cue">${def.blurb}</p>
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
    shell(`<div id="stage" class="stage"></div><button class="quiet" id="end">Finish early</button>`,
      steps.length > 1 ? `<p class="note">Step ${i + 1} of ${steps.length}: ${x.name}</p>` : '');
    const stage = app.querySelector('#stage');
    let finished = false;
    const finish = (summary, all) => {
      if (finished) return;
      finished = true;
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
      store.addSession({ id: def.id, before, after, summary });
      const d = after - before;
      shell(`
        <section class="status">
          <p class="big">${after}<span> calm level</span></p>
          ${level(after)}
          <p class="cue">${d > 0 ? `Up ${d} points from when you started.` : d === 0 ? 'No change this time. That happens, and the practice still counts.' : `Down ${-d} points. If this one doesn't suit you today, try a simpler exercise.`}</p>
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
  app.innerHTML = `
    <header class="top"><a href="#/">Back</a><h2>Progress</h2></header>
    ${!have.length ? `<p class="cue">Nothing to show yet</p><p class="note">Check in or finish an exercise and your starting level for each day will appear here.</p><a class="button primary" href="#/checkin">Check in</a>` : `
    <section class="status">
      <p class="big">${thisWeek ?? '–'}<span> average starting level this week${lastWeek != null && thisWeek != null ? `, ${thisWeek >= lastWeek ? 'up' : 'down'} ${Math.abs(thisWeek - lastWeek)} on last week` : ''}</span></p>
      <div class="chart" role="img" aria-label="Starting calm level for each of the last 14 days">
        ${days.map((d) => `<i style="height:${d ?? 0}%" class="${d == null ? 'none' : zone(d)}" title="${d == null ? 'No reading' : Math.round(d)}"></i>`).join('')}
      </div>
      <p class="note">Last 14 days. Each bar is where you started that day, before any exercise.</p>
    </section>
    <section class="facts">
      <p><strong>${store.streak()}</strong> day${store.streak() === 1 ? '' : 's'} in a row</p>
      <p><strong>${sessions.length}</strong> exercise${sessions.length === 1 ? '' : 's'} finished</p>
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
  if (a === 'checkin') checkin();
  else if (a === 'progress') progress();
  else if (a === 'x') flow(EXERCISES.find((e) => e.id === b));
  else if (a === 'r') flow(ROUTINES.find((r) => r.id === b));
  else home();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();

// Offline support once installed. Needs HTTPS (or localhost), as the microphone does.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js');
