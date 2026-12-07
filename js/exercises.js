// The exercises. Each run(stage, ctx) draws into `stage`, calls ctx.done(summary)
// when the goal is reached, and registers teardown with ctx.onCleanup.
// ctx.long is true when the person chose the full length; ctx.fast shortens everything for tests.
import { openMic, listen, chime, playTone, tick, audio } from './mic.js';
import { cents, foldCents, noteName, median } from './pitch.js';
import * as store from './store.js';

function loop(ctx, fn) {
  let id, stopped = false, last = performance.now();
  const step = (now) => {
    if (stopped) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (fn(dt) === false) { stopped = true; return; }
    id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  const stop = () => { stopped = true; cancelAnimationFrame(id); };
  ctx.onCleanup(stop);
  return stop;
}

// Asks for the microphone on a tap (browsers require a user gesture), then continues.
export function withMic(stage, ctx, then) {
  stage.innerHTML = `
    <p class="cue">This exercise listens to your voice or breath to give you feedback.</p>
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
    <p class="cue">First, find your note. Hum a low, easy note with your lips closed and hold it.</p>
    <p class="note">Low notes work best. You should feel the buzz in your chest and face.</p>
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
    const goal = ctx.fast ? 4 : (moving ? 45 : 40) * (ctx.long ? 2 : 1);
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
    let held = 0, run = 0, smooth = 0, clock = 0, quiet = 1, target = home, humLen = 0, lastHum = 0;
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
        humLen += dt;
        tuned = Math.abs(smooth) < window_;
        vial.style.setProperty('--pos', Math.max(-1, Math.min(1, smooth / 200)));
        cue.textContent = tuned ? 'In tune. Hold it.' : smooth < 0 ? 'Too low. Slide up.' : 'Too high. Ease down.';
      } else if ((quiet += dt) > 0.4) {
        if (humLen) { lastHum = humLen; humLen = 0; }
        // Long hums are what slow the breath, so coach length as well as pitch.
        cue.textContent = !held ? 'Hum to begin'
          : lastHum < 6 && !ctx.fast ? 'Breathe in slowly through your nose. Make the next hum longer.'
          : 'Breathe in slowly through your nose, then hum again';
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

// ---------- Voice and breath: timed out-breaths ----------

// Times hums (or, with breath: true, audible out-breaths) one at a time.
// Used by the exercises and by the check-in measurement.
export function timeHums(stage, ctx, { count, onDone, breath = false }) {
  const key = breath ? 'bestBreath' : 'bestHum';
  const best = store.get(key) || 0;
  let goal = Math.max(8, Math.min(30, Math.round(best * 0.8)));
  stage.innerHTML = `
    <p class="cue" id="cue">${breath
      ? 'Breathe in through your nose. Then blow out slowly through pursed lips, as if through a straw, close to the phone.'
      : 'Breathe in through your nose, then hum low with your lips closed for as long as is comfortable'}</p>
    <div class="bar tall"><i id="fill"></i></div>
    <p class="note"><span id="secs">0.0</span> s <span id="goal">· aim for ${goal} s</span></p>
    <ol class="hums" id="hums"></ol>`;
  const $ = (s) => stage.querySelector(s);
  const fill = $('#fill'), secs = $('#secs'), list = $('#hums'), cue = $('#cue');
  const done = [];
  let cur = 0, gap = 0, rang = false, floor = Infinity, level = 0;
  const minLen = ctx.fast ? 0.5 : 2;
  loop(ctx, (dt) => {
    const r = listen();
    let on;
    if (breath) {
      // Airflow has no pitch, so detect it as sound well above the quietest the room has been.
      level += (r.rms - level) * 0.3;
      floor = Math.min(floor, level);
      on = level > Math.max(0.02, floor * 4);
    } else on = r.freq !== null && r.clarity > 0.8 && r.rms > 0.008;
    if (on) { cur += dt + (cur ? gap : 0); gap = 0; }
    else if (cur) gap += dt;
    if (cur >= goal && !rang) { rang = true; chime('lock'); }
    fill.style.width = `${Math.min(100, (cur / goal) * 100)}%`;
    fill.classList.toggle('reached', cur >= goal);
    secs.textContent = cur.toFixed(1);
    if (cur && gap > 0.6) {
      if (cur >= minLen) {
        done.push(cur);
        list.insertAdjacentHTML('beforeend', `<li style="--w:${Math.min(100, (cur / 30) * 100)}%"><span>${cur.toFixed(1)} s</span></li>`);
        cue.textContent = done.length < count ? 'Breathe in slowly through your nose, then go again' : 'Done';
        goal = Math.max(8, Math.min(30, Math.round(Math.max(...done))));
        stage.querySelector('#goal').textContent = `· aim for ${goal} s`;
      }
      cur = 0; gap = 0; rang = false;
      if (done.length >= count) {
        const longest = Math.max(...done);
        if (longest > best) store.set(key, longest);
        chime('done');
        onDone({ longest, average: done.reduce((a, b) => a + b, 0) / done.length });
        return false;
      }
    }
  });
}

const timed = (breath) => (stage, ctx) => withMic(stage, ctx, () =>
  timeHums(stage, ctx, {
    breath,
    count: ctx.fast ? 2 : ctx.long ? 12 : 6,
    onDone: ({ longest, average }) =>
      ctx.done(`Longest ${breath ? 'breath out' : 'hum'} ${longest.toFixed(1)} s, average ${average.toFixed(1)} s`),
  }));

// ---------- Breath pacers ----------

// phases: [{ say, secs, to (circle size 0–1), inhale }] or a function of breaths-per-minute.
// rounds(ctx, bpm) gives the number of breaths. paces lists the breaths-per-minute choices, if any.
function pacer({ phases, rounds, touch, paces }) {
  return (stage, ctx) => {
    const saved = store.get('bpm') || 6;
    stage.innerHTML = `
      <button class="orb" id="orb" aria-label="Breathing guide${touch ? '. Hold while you breathe in' : ''}"><i></i></button>
      <p class="cue" id="cue">Tap start when you're ready</p>
      <p class="note" id="sub">${touch ? 'Optional: press and hold the circle (or the space bar) while you breathe in, let go as you breathe out. It shows how closely you follow the pace.' : 'Follow the circle. Breathe in through your nose. You can close your eyes and follow the tones.'}</p>
      ${paces ? `<label class="pick" id="pace">Pace
        <select id="bpm">${paces.map((p) => `<option value="${p}" ${p === saved ? 'selected' : ''}>${p} breaths a minute</option>`).join('')}</select>
        <span class="note">Six suits most people; taller people often prefer slower. Choose the slowest pace that still feels easy.</span>
      </label>` : ''}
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
      const bpm = paces ? +$('#bpm').value : 0;
      if (paces) { store.set('bpm', bpm); $('#pace').remove(); }
      const ph = typeof phases === 'function' ? phases(bpm) : phases;
      const total = ctx.fast ? 1 : Math.round(rounds(ctx, bpm));
      $('#go').remove();
      let i = -1, left = 0, round = 0, size = ph.at(-1).to, from = size, everTouched = false;
      loop(ctx, (dt) => {
        left -= dt;
        if (left <= 0) {
          i = (i + 1) % ph.length;
          if (i === 0 && ++round > total) {
            chime('done');
            ctx.done(everTouched ? `In step with the pace ${Math.round((matched / touched) * 100)}% of the time` : `${total} slow breaths`);
            return false;
          }
          from = size; left = ph[i].secs;
          cue.textContent = ph[i].say;
          if (ph[i].inhale != null) chime(ph[i].inhale ? 'in' : 'out');
        }
        const p = ph[i], k = 1 - left / p.secs;
        size = from + (p.to - from) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, k)));
        orb.style.setProperty('--size', size);
        if (touch && pressed) everTouched = true;
        if (everTouched) {
          touched += dt;
          const ok = pressed === !!p.inhale;
          if (ok) matched += dt;
          orb.classList.toggle('synced', ok);
          sub.textContent = `In step ${Math.round((matched / touched) * 100)}% · breath ${round} of ${total}`;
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
      <li>Hold it over your cheeks, eyes and forehead. Lean forward a little.</li>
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

// ---------- Body: alternating taps ----------

function tap(stage, ctx) {
  const secs = ctx.fast ? 4 : ctx.long ? 180 : 60;
  stage.innerHTML = `
    <p class="cue" id="cue">Tap the side that lights up, one hand for each side</p>
    <div class="pads"><button id="L" aria-label="Left"></button><button id="R" aria-label="Right"></button></div>
    <p class="note" id="sub">The rhythm slows as you go. Let your breathing slow with it. Headphones put the tones in each ear.</p>
    <button class="primary" id="go">Start</button>`;
  const $ = (s) => stage.querySelector(s);
  const pads = [$('#L'), $('#R')];
  let side = 1, beatAt = 0, nextAt = 0, t = 0, hits = 0, beats = 0, hitThis = false, early = false, going = false;
  const gap = () => 0.85 + 0.45 * Math.min(1, t / secs); // eases from 70 to 46 taps a minute
  const press = (s) => {
    if (!going) return;
    if (s === side && !hitThis && t - beatAt < 0.6 * gap()) { hits++; hitThis = true; pads[s].classList.add('hit'); }
    else if (s !== side && nextAt - t < 0.3 * gap()) early = true; // a touch ahead of the beat still counts
  };
  pads.forEach((p, s) => { p.onpointerdown = () => press(s); });
  const key = (e) => { if (e.code === 'ArrowLeft' || e.code === 'KeyF') press(0); if (e.code === 'ArrowRight' || e.code === 'KeyJ') press(1); };
  addEventListener('keydown', key);
  ctx.onCleanup(() => removeEventListener('keydown', key));
  $('#go').onclick = () => {
    audio();
    $('#go').remove();
    going = true;
    loop(ctx, (dt) => {
      t += dt;
      if (t >= nextAt) {
        if (t >= secs) {
          chime('done');
          ctx.done(hits ? `In rhythm on ${Math.round((hits / beats) * 100)}% of taps` : 'Followed the slowing rhythm');
          return false;
        }
        side = 1 - side; beatAt = nextAt; nextAt += gap(); beats++;
        hitThis = early; if (early) hits++; early = false;
        pads.forEach((p, s) => { p.classList.toggle('lit', s === side); p.classList.toggle('hit', s === side && hitThis); });
        tick(side ? 1 : -1);
        if (beats > 3) $('#sub').textContent = `In rhythm ${Math.round((hits / beats) * 100)}%`;
      }
    });
  };
}

// ---------- Body: tense and release ----------

const MUSCLES = [
  ['Hands', 'Make tight fists'],
  ['Arms', 'Bend your elbows and tense your upper arms'],
  ['Shoulders', 'Lift your shoulders up to your ears'],
  ['Face', 'Scrunch your eyes and clench your jaw'],
  ['Belly', 'Pull your stomach in tight'],
  ['Legs', 'Press your feet into the floor and tense your thighs'],
];

function release(stage, ctx) {
  const groups = ctx.fast ? MUSCLES.slice(0, 2) : MUSCLES;
  const tense = ctx.fast ? 0.4 : 5, rest = ctx.fast ? 0.6 : 14;
  stage.innerHTML = `
    <p class="note" id="where">Sit or lie down. You will tense one area at a time, then let it go.</p>
    <p class="cue" id="cue">Tap start when you're ready</p>
    <div class="bar tall"><i id="fill"></i></div>
    <p class="note" id="sub"></p>
    <button class="primary" id="go">Start</button>`;
  const $ = (s) => stage.querySelector(s);
  $('#go').onclick = () => {
    audio();
    $('#go').remove();
    let g = -1, tensing = false, left = 0;
    loop(ctx, (dt) => {
      left -= dt;
      if (left <= 0) {
        if (!tensing) {
          if (++g >= groups.length) { chime('done'); ctx.done(`${groups.length} muscle groups released`); return false; }
          tensing = true; left = tense; chime('in');
          $('#where').textContent = `${groups[g][0]}, ${g + 1} of ${groups.length}`;
          $('#cue').textContent = groups[g][1];
          $('#sub').textContent = 'Hold it tight, about three-quarters of full strength. Keep breathing.';
        } else {
          tensing = false; left = rest; chime('out');
          $('#cue').textContent = 'Let go all at once';
          $('#sub').textContent = 'Breathe out slowly. Notice the difference between tight and loose.';
        }
        $('#fill').classList.toggle('tense', tensing);
      }
      $('#fill').style.width = `${tensing ? (1 - left / tense) * 100 : (left / rest) * 100}%`;
    });
  };
}

// ---------- Attention: grounding ----------

function ground(stage, ctx) {
  const steps = [[5, 'things you can see'], [4, 'things you can touch'], [3, 'things you can hear'], [2, 'things you can smell'], [1, 'slow breath, all the way out']];
  let i = 0, n = 0;
  const draw = () => {
    const [need, what] = steps[i];
    stage.innerHTML = `
      <p class="cue">Find ${need} ${what}</p>
      <p class="note">Look around slowly. Let your eyes rest on each one for a moment, then tap.</p>
      <div class="dots">${Array.from({ length: need }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}</div>
      <button class="primary" id="found">${i === 4 ? 'Done' : 'Found one'}</button>`;
    stage.querySelector('#found').onclick = () => {
      audio(); chime('in');
      if (++n >= need) { n = 0; if (++i >= steps.length) { chime('done'); return ctx.done('Fifteen things noticed. You are here.'); } }
      draw();
    };
  };
  draw();
}

// `for` says which states the exercise suits: 'hot' (very activated), 'mid', 'settled'.
// `times` is [quick, full] where a longer version exists.
export const GROUPS = ['Fast relief', 'Breath', 'Voice', 'Body'];
export const EXERCISES = [
  {
    id: 'sigh', group: 'Fast relief', name: 'Double-breath sigh', sense: 'Follow the circle', times: ['1 min', '5 min'], for: ['hot', 'mid'],
    blurb: 'Two breaths in, one long breath out. The fastest way down when you feel overwhelmed.',
    why: 'A 2023 Stanford trial found five minutes a day of this exhale-heavy sighing lowered breathing rate and improved mood more than mindfulness meditation. The full length matches that trial.',
    run: pacer({ rounds: (ctx) => (ctx.long ? 25 : 5), phases: [
      { say: 'Breathe in through your nose', secs: 2.5, to: 0.82, inhale: true },
      { say: 'Sip in a little more', secs: 1, to: 1 },
      { say: 'Long, slow breath out through your mouth', secs: 7, to: 0.4, inhale: false },
      { say: 'Rest', secs: 1.5, to: 0.4 },
    ] }),
  },
  {
    id: 'cold', group: 'Fast relief', name: 'Cold face reset', sense: 'Timer', times: ['30 sec'], for: ['hot'],
    blurb: 'Cold on your face triggers the dive reflex, which slows your heart within seconds.',
    why: 'The dive reflex is well-established physiology: cold on the skin around the eyes and cheeks slows the heart through the vagus nerve. Breathing out slowly at the same time strengthens it.',
    run: cold,
  },
  {
    id: 'ground', group: 'Fast relief', name: 'Five senses', sense: 'Tap as you go', times: ['2 min'], for: ['hot', 'mid'],
    blurb: 'Name what you can see, touch, hear and smell. Brings you back into the room when your mind is spiralling.',
    why: 'Slowly looking around and naming what is there tells the brain the surroundings are safe. Therapists use it widely for panic and flashbacks, though it has had little direct testing.',
    run: ground,
  },
  {
    id: 'pace', group: 'Breath', name: 'Paced breathing', sense: 'Touch feedback', times: ['3 min', '10 min'], for: ['hot', 'mid', 'settled'],
    blurb: 'About six breaths a minute with a longer out-breath. Hold the circle as you breathe in to see how closely you follow.',
    why: 'Breathing at about six breaths a minute produces the largest swings in heart rate variability, the standard measure of vagal activity. This is the best-supported exercise here. The exact best pace differs a little between people, so you can choose yours.',
    run: pacer({
      touch: true, paces: [7, 6.5, 6, 5.5, 5, 4.5],
      rounds: (ctx, bpm) => (ctx.long ? 10 : 3) * bpm,
      phases: (bpm) => [
        { say: 'Breathe in', secs: (60 / bpm) * 0.4, to: 1, inhale: true },
        { say: 'Breathe out', secs: (60 / bpm) * 0.6, to: 0.4, inhale: false },
      ],
    }),
  },
  {
    id: 'exhale', group: 'Breath', name: 'Straw breath', sense: 'Listens to your breath', times: ['2 min', '4 min'], for: ['hot', 'mid', 'settled'],
    blurb: 'Blow out slowly through pursed lips. The microphone times each breath out against your own best.',
    why: 'The out-breath is when the vagus nerve slows the heart, and pursed lips make it longer without effort. A quiet room helps the microphone hear you.',
    run: timed(true),
  },
  {
    id: 'box', group: 'Breath', name: 'Box breathing', sense: 'Follow the circle', times: ['2 min', '5 min'], for: ['mid', 'settled'],
    blurb: 'In for four, hold for four, out for four, hold for four. Steadying when you need focus more than sleepiness.',
    why: 'A slow, even rhythm with short holds. In the Stanford trial it helped mood, though less than sighing. Skip it if holding your breath feels bad right now.',
    run: pacer({ rounds: (ctx) => (ctx.long ? 19 : 8), phases: [
      { say: 'Breathe in', secs: 4, to: 1, inhale: true },
      { say: 'Hold', secs: 4, to: 1 },
      { say: 'Breathe out', secs: 4, to: 0.4, inhale: false },
      { say: 'Hold', secs: 4, to: 0.4 },
    ] }),
  },
  {
    id: 'hum', group: 'Voice', name: 'Long hum', sense: 'Listens to your voice', times: ['2 min', '4 min'], for: ['mid', 'settled'],
    blurb: 'Hum low on each out-breath for as long as is comfortable. The bar grows with every second you sustain.',
    why: 'Humming stretches the out-breath and vibrates the throat, where the vagus nerve runs the voice box. Small studies of humming breath show heart rate variability rising during practice.',
    run: timed(false),
  },
  {
    id: 'tuner', group: 'Voice', name: 'Hum tuner', sense: 'Listens to your voice', times: ['2 min', '4 min'], for: ['mid', 'settled'],
    blurb: 'Hold your own comfortable note. The bubble rises when you go high and sinks when you go low. Keep it between the lines.',
    why: 'Works like the long hum, with a target that holds your attention. Matching pitch has not been studied on its own; the benefit comes from the long, steady, voiced out-breath, so the app coaches you toward longer hums.',
    run: pitchExercise({ moving: false }),
  },
  {
    id: 'siren', group: 'Voice', name: 'Siren glide', sense: 'Listens to your voice', times: ['3 min', '5 min'], for: ['settled'],
    blurb: 'The target note drifts slowly up and down. Follow it with your voice and keep the bubble centred.',
    why: 'Gliding works the muscles of the voice box through their range. Treat it as training for calm days. It asks too much when you are overwhelmed.',
    run: pitchExercise({ moving: true }),
  },
  {
    id: 'tap', group: 'Body', name: 'Side-to-side tapping', sense: 'Touch feedback', times: ['1 min', '3 min'], for: ['hot', 'mid'],
    blurb: 'Tap left and right in a rhythm that gradually slows. Something steady to do with your hands when you cannot think.',
    why: 'Slow alternating taps are used in trauma therapy to settle the body. The evidence is moderate and the mechanism is debated. Here the rhythm slows from 70 to 46 a minute so your body can follow it down.',
    run: tap,
  },
  {
    id: 'release', group: 'Body', name: 'Tense and release', sense: 'Guided timer', times: ['2 min'], for: ['mid', 'settled'],
    blurb: 'Tighten one muscle group, then let it go, from hands to legs. Clears the bracing you may not notice you are holding.',
    why: 'Progressive muscle relaxation has decades of trials behind it for anxiety and sleep. Releasing on a slow out-breath pairs it with the breath work.',
    run: release,
  },
];

// Sequences of exercises run back to back, with one before-and-after rating.
export const ROUTINES = [
  {
    id: 'down', name: 'Calm down now', time: '4 min', steps: ['sigh', 'pace'],
    blurb: 'Sighing to bring the peak down, then slow breathing to keep it down. Nothing to learn, just follow the circle.',
  },
  {
    id: 'reset', name: 'Full reset', time: '8 min', steps: ['sigh', 'pace', 'hum', 'release'],
    blurb: 'Sighing, slow breathing, humming, then releasing your muscles. Simplest first, so each step makes the next one easier.',
  },
];
