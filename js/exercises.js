// The six exercises. Each run(stage, ctx) draws into `stage`, calls ctx.done(summary)
// when the goal is reached, and registers teardown with ctx.onCleanup.
import { openMic, listen, chime, playTone, audio } from './mic.js';
import { cents, foldCents, noteName, median } from './pitch.js';
import * as store from './store.js';

function loop(ctx, fn) {
  let id, stopped = false, last = performance.now();
  const tick = (now) => {
    if (stopped) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (fn(dt) === false) { stopped = true; return; }
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  const stop = () => { stopped = true; cancelAnimationFrame(id); };
  ctx.onCleanup(stop);
  return stop;
}

// Asks for the microphone on a tap (browsers require a user gesture), then continues.
export function withMic(stage, ctx, then) {
  stage.innerHTML = `
    <p class="cue">This exercise listens to your voice to give you feedback.</p>
    <p class="note">Sound is analysed on this device only. Nothing is recorded or sent anywhere.</p>
    <button class="primary" id="mic">Turn on microphone</button>
    <p class="error" id="micerr" hidden></p>`;
  stage.querySelector('#mic').onclick = async () => {
    try { await openMic(); then(); }
    catch {
      const e = stage.querySelector('#micerr');
      e.hidden = false;
      e.textContent = 'The microphone is blocked. Allow it for this site in your browser settings, then tap the button again.';
    }
  };
}

// ---------- Voice: pitch matching ----------

function findHomeNote(stage, ctx, then) {
  const need = ctx.fast ? 1 : 3;
  stage.innerHTML = `
    <p class="cue">First, find your note. Hum any low, easy note and hold it.</p>
    <div class="bar"><i id="fill"></i></div>
    <p class="note" id="heard">Listening…</p>`;
  const fill = stage.querySelector('#fill'), heard = stage.querySelector('#heard');
  const samples = [];
  let t = 0;
  loop(ctx, (dt) => {
    const r = listen();
    if (r.voiced) { samples.push(r.freq); t += dt; heard.textContent = `Hearing ${noteName(r.freq)}`; }
    fill.style.width = `${Math.min(100, (t / need) * 100)}%`;
    if (t >= need) {
      store.set('home', median(samples));
      chime('lock');
      then();
      return false;
    }
  });
}

function pitchExercise({ moving }) {
  return (stage, ctx) => withMic(stage, ctx, function start() {
    if (!store.get('home')) return findHomeNote(stage, ctx, start);
    const home = store.get('home');
    const goal = ctx.fast ? 4 : moving ? 45 : 40;
    const window_ = moving ? 60 : 40; // cents either side that count as in tune
    stage.innerHTML = `
      <div class="tuner">
        <div class="vial" id="vial"><i class="band"></i><i class="bubble"></i></div>
        <div class="readout">
          <p class="cue" id="cue">Hum to begin</p>
          <p class="note" id="sub">${moving ? 'The note drifts slowly up and down. Follow it with your voice.' : `Your note is ${noteName(home)}. Keep the bubble between the lines.`}</p>
          <div class="bar"><i id="fill"></i></div>
          <p class="note"><span id="held">0</span> of ${goal} seconds in tune</p>
        </div>
      </div>
      <div class="row">
        <button id="hear">Play the note</button>
        <button id="again">Find my note again</button>
      </div>`;
    const $ = (s) => stage.querySelector(s);
    const vial = $('#vial'), cue = $('#cue'), fill = $('#fill'), heldEl = $('#held');
    let held = 0, run = 0, smooth = 0, clock = 0, quiet = 1, target = home;
    $('#hear').onclick = () => playTone(target);
    $('#again').onclick = () => { stop(); store.set('home', null); start(); };

    const stop = loop(ctx, (dt) => {
      clock += dt;
      const lift = moving ? 4 * Math.sin((2 * Math.PI * clock) / 20) : 0; // ± 4 semitones
      target = home * 2 ** (lift / 12);
      const r = listen();
      let tuned = false;
      if (r.voiced) {
        const c = foldCents(cents(r.freq, target));
        smooth = quiet > 0.3 ? c : smooth + (c - smooth) * 0.25;
        quiet = 0;
        tuned = Math.abs(smooth) < window_;
        vial.style.setProperty('--pos', Math.max(-1, Math.min(1, smooth / 200)));
        cue.textContent = tuned ? 'In tune. Hold it.' : smooth < 0 ? 'Too low. Slide up.' : 'Too high. Ease down.';
      } else if ((quiet += dt) > 0.4) {
        cue.textContent = held ? 'Breathe in, then hum again' : 'Hum to begin';
      }
      vial.classList.toggle('voiced', quiet < 0.4);
      vial.classList.toggle('tuned', tuned);
      if (tuned) {
        held += dt;
        if (run < 1.5 && run + dt >= 1.5) chime('lock');
        run += dt;
      } else if (quiet > 0.4 || r.voiced) run = 0;
      fill.style.width = `${Math.min(100, (held / goal) * 100)}%`;
      heldEl.textContent = Math.floor(held);
      if (held >= goal) {
        chime('done');
        ctx.done(`${goal} seconds in tune`);
        return false;
      }
    });
  });
}

// ---------- Voice: long hum ----------

// Times hums on single out-breaths. Used by the exercise and by the check-in measurement.
export function timeHums(stage, ctx, { count, onDone }) {
  const best = store.get('bestHum') || 0;
  let goal = Math.max(8, Math.min(30, Math.round(best * 0.8)));
  stage.innerHTML = `
    <p class="cue" id="cue">Breathe in through your nose, then hum for as long as is comfortable</p>
    <div class="bar tall"><i id="fill"></i></div>
    <p class="note"><span id="secs">0.0</span> s <span id="goal">· aim for ${goal} s</span></p>
    <ol class="hums" id="hums"></ol>`;
  const $ = (s) => stage.querySelector(s);
  const fill = $('#fill'), secs = $('#secs'), list = $('#hums'), cue = $('#cue');
  const done = [];
  let cur = 0, gap = 0, rang = false;
  const minHum = ctx.fast ? 0.5 : 2;
  loop(ctx, (dt) => {
    const r = listen();
    const on = r.freq !== null && r.clarity > 0.8 && r.rms > 0.008;
    if (on) { cur += dt + (cur ? gap : 0); gap = 0; }
    else if (cur) gap += dt;
    if (cur >= goal && !rang) { rang = true; chime('lock'); }
    fill.style.width = `${Math.min(100, (cur / goal) * 100)}%`;
    fill.classList.toggle('reached', cur >= goal);
    secs.textContent = cur.toFixed(1);
    if (cur && gap > 0.6) {
      if (cur >= minHum) {
        done.push(cur);
        list.insertAdjacentHTML('beforeend', `<li style="--w:${Math.min(100, (cur / 30) * 100)}%"><span>${cur.toFixed(1)} s</span></li>`);
        cue.textContent = done.length < count ? 'Rest for a breath, then hum again' : 'Done';
        goal = Math.max(8, Math.min(30, Math.round(Math.max(...done))));
        stage.querySelector('#goal').textContent = `· aim for ${goal} s`;
      }
      cur = 0; gap = 0; rang = false;
      if (done.length >= count) {
        const longest = Math.max(...done);
        if (longest > best) store.set('bestHum', longest);
        chime('done');
        onDone({ longest, average: done.reduce((a, b) => a + b, 0) / done.length });
        return false;
      }
    }
  });
}

const longHum = (stage, ctx) => withMic(stage, ctx, () =>
  timeHums(stage, ctx, {
    count: ctx.fast ? 2 : 6,
    onDone: ({ longest, average }) => ctx.done(`Longest hum ${longest.toFixed(1)} s, average ${average.toFixed(1)} s`),
  }));

// ---------- Breath pacers ----------

// phases: [{ say, secs, to (orb size 0–1), inhale }]
function pacer({ phases, rounds, touch }) {
  return (stage, ctx) => {
    const total = ctx.fast ? 1 : rounds;
    stage.innerHTML = `
      <button class="orb" id="orb" aria-label="Breathing guide${touch ? '. Hold while you breathe in' : ''}"><i></i></button>
      <p class="cue" id="cue">Tap start when you're ready</p>
      <p class="note" id="sub">${touch ? 'Optional: press and hold the circle (or the space bar) while you breathe in, let go as you breathe out. It shows how closely you follow the pace.' : 'Follow the circle. Breathe in through your nose, out through your mouth.'}</p>
      <button class="primary" id="go">Start</button>`;
    const $ = (s) => stage.querySelector(s);
    const orb = $('#orb'), cue = $('#cue'), sub = $('#sub');
    let pressed = false, touched = 0, matched = 0;
    if (touch) {
      const down = () => { pressed = true; orb.classList.add('pressed'); };
      const up = () => { pressed = false; orb.classList.remove('pressed'); };
      orb.onpointerdown = down; orb.onpointerup = up; orb.onpointerleave = up;
      const key = (e) => { if (e.code === 'Space') { e.preventDefault(); e.type === 'keydown' ? down() : up(); } };
      addEventListener('keydown', key); addEventListener('keyup', key);
      ctx.onCleanup(() => { removeEventListener('keydown', key); removeEventListener('keyup', key); });
    }
    $('#go').onclick = () => {
      audio();
      $('#go').remove();
      let i = -1, left = 0, round = 0, size = phases.at(-1).to, from = size, everTouched = false;
      loop(ctx, (dt) => {
        left -= dt;
        if (left <= 0) {
          i = (i + 1) % phases.length;
          if (i === 0 && ++round > total) {
            chime('done');
            ctx.done(everTouched ? `In step with the pace ${Math.round((matched / touched) * 100)}% of the time` : `${total} slow breaths`);
            return false;
          }
          from = size; left = phases[i].secs;
          cue.textContent = phases[i].say;
          if (phases[i].inhale != null) chime(phases[i].inhale ? 'in' : 'out');
        }
        const p = phases[i], k = 1 - left / p.secs;
        size = from + (p.to - from) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, k)));
        orb.style.setProperty('--size', size);
        if (touch) {
          if (pressed) everTouched = true;
          if (everTouched) {
            touched += dt;
            const ok = pressed === !!p.inhale;
            if (ok) matched += dt;
            orb.classList.toggle('synced', ok);
            sub.textContent = `In step ${Math.round((matched / touched) * 100)}% · breath ${round} of ${total}`;
          } else sub.textContent = `Breath ${round} of ${total}`;
        } else sub.textContent = `Breath ${round} of ${total}`;
      });
    };
  };
}

// ---------- Cold ----------

function cold(stage, ctx) {
  const secs = ctx.fast ? 3 : 30;
  stage.innerHTML = `
    <ol class="steps">
      <li>Get something cold: a wet cloth, a cold pack wrapped in a towel, or cold water in your hands.</li>
      <li>Hold it over your cheeks, eyes and forehead.</li>
      <li>Breathe out slowly while the timer runs.</li>
    </ol>
    <p class="note">Skip this one if you have a heart condition or have been told to avoid cold exposure.</p>
    <div class="bar tall"><i id="fill"></i></div>
    <p class="cue" id="cue">${secs} seconds</p>
    <button class="primary" id="go">Start the timer</button>`;
  const $ = (s) => stage.querySelector(s);
  $('#go').onclick = () => {
    audio();
    $('#go').remove();
    let t = 0;
    loop(ctx, (dt) => {
      t += dt;
      $('#fill').style.width = `${Math.min(100, (t / secs) * 100)}%`;
      $('#cue').textContent = `${Math.max(0, Math.ceil(secs - t))} seconds`;
      if (t >= secs) { chime('done'); ctx.done(`${secs} seconds of cold on your face`); return false; }
    });
  };
}

// `for` says which states the exercise suits: 'hot' (very activated), 'mid', 'settled'.
export const EXERCISES = [
  {
    id: 'sigh', name: 'Double-breath sigh', sense: 'Follow the circle', time: '1 min', for: ['hot', 'mid'],
    blurb: 'Two breaths in, one long breath out. The fastest way down when you feel overwhelmed.',
    why: 'A 2023 Stanford trial found five minutes a day of this exhale-heavy sighing lowered breathing rate and improved mood more than mindfulness meditation.',
    run: pacer({ rounds: 5, phases: [
      { say: 'Breathe in through your nose', secs: 2.5, to: 0.82, inhale: true },
      { say: 'Sip in a little more', secs: 1, to: 1 },
      { say: 'Long, slow breath out through your mouth', secs: 7, to: 0.4, inhale: false },
      { say: 'Rest', secs: 1.5, to: 0.4 },
    ] }),
  },
  {
    id: 'cold', name: 'Cold face reset', sense: 'Timer', time: '30 sec', for: ['hot'],
    blurb: 'Cold on your face triggers the dive reflex, which slows your heart within seconds.',
    why: 'The dive reflex is well-established physiology: cold on the skin around the eyes and cheeks slows the heart through the vagus nerve.',
    run: cold,
  },
  {
    id: 'pace', name: 'Paced breathing', sense: 'Touch feedback', time: '3 min', for: ['hot', 'mid', 'settled'],
    blurb: 'Six breaths a minute with a longer out-breath. Hold the circle as you breathe in to see how closely you follow.',
    why: 'Breathing at about six breaths a minute produces the largest swings in heart rate variability, the standard measure of vagal activity. This is the best-supported exercise here.',
    run: pacer({ rounds: 18, touch: true, phases: [
      { say: 'Breathe in', secs: 4, to: 1, inhale: true },
      { say: 'Breathe out', secs: 6, to: 0.4, inhale: false },
    ] }),
  },
  {
    id: 'hum', name: 'Long hum', sense: 'Listens to your voice', time: '2 min', for: ['mid', 'settled'],
    blurb: 'Hum on each out-breath for as long as is comfortable. The bar grows with every second you sustain.',
    why: 'Humming stretches the out-breath and vibrates the throat, where the vagus nerve runs the voice box. Small studies of humming breath show heart rate variability rising during practice.',
    run: longHum,
  },
  {
    id: 'tuner', name: 'Hum tuner', sense: 'Listens to your voice', time: '2 min', for: ['mid', 'settled'],
    blurb: 'Hold your own comfortable note. The bubble rises when you go high and sinks when you go low. Keep it between the lines.',
    why: 'Works like the long hum, with a target that holds your attention. Matching pitch has not been studied on its own; the benefit comes from the steady voiced out-breath.',
    run: pitchExercise({ moving: false }),
  },
  {
    id: 'siren', name: 'Siren glide', sense: 'Listens to your voice', time: '3 min', for: ['settled'],
    blurb: 'The target note drifts slowly up and down. Follow it with your voice and keep the bubble centred.',
    why: 'Gliding works the muscles of the voice box through their range. Treat it as training for calm days. It asks too much when you are overwhelmed.',
    run: pitchExercise({ moving: true }),
  },
];
