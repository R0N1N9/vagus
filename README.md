# Vagus

A practice tool for calming a dysregulated nervous system, built around live feedback:
the app listens or watches while you do an exercise and shows you, moment by moment, whether you are on target.

It is a plain web app with no build step and no dependencies. Everything runs and is stored on your device.

## Run it

```bash
npm start
```

Then open http://localhost:8080. The microphone only works on `localhost` or over HTTPS, so to use it on a phone
the folder has to be hosted somewhere with HTTPS (GitHub Pages works).

```bash
npm test
```

```bash
npm run test:e2e
```

The second one needs Playwright and drives the whole app with a synthetic hum as the microphone.

## What is in version 1

**Check-in.** Four quick sliders (heart, breath, muscles, mind) and an optional measured hum on one breath give a
calm level from 0 to 100. The check-in then recommends exercises for that state: simple, no-skill ones when you
are running hot, and voice training when you are settled.

**Exercises**

| Exercise | Feedback | Best when |
| --- | --- | --- |
| Double-breath sigh | Follow the circle | Overwhelmed |
| Cold face reset | Timer | Overwhelmed |
| Paced breathing (6 a minute) | Hold the circle as you breathe in; shows how closely you follow | Any time |
| Long hum | Microphone times each hum against your own best | Unsettled or settled |
| Hum tuner | Microphone; bubble rises when you go high, sinks when low; chime when you lock on | Unsettled or settled |
| Siren glide | Same tuner with a slowly moving target | Settled |

Every exercise asks how wound up you feel before and after, so the app learns which ones actually move you.

**Progress.** Your starting level for each of the last 14 days, this week against last week, a streak,
and a ranking of exercises by how much each one changes your level.

## What the calm level is and is not

Nothing in a phone can read the vagus nerve directly. Version 1 uses your own ratings plus how long you can
sustain an out-breath. That is a fair picture of how activated you feel, and it is honest about being one.
The accepted physiological proxy for vagal activity is heart rate variability (HRV), which is the main item on the
roadmap.

The evidence behind the exercises varies. Slow paced breathing and the dive reflex are well supported.
Exhale-weighted sighing has one good trial. Humming has small studies. Matching a pitch has not been studied on
its own; it is here because a target makes a long voiced out-breath easier to sustain. Each exercise says which it is.

This is not a medical device and does not replace care for anxiety, trauma, or heart conditions.

## Roadmap

1. **Heart rate variability.** Connect a Bluetooth chest strap (Web Bluetooth, Android and desktop Chrome) and,
   as a fallback, read the pulse from a fingertip over the phone camera. This makes the check-in a real measurement
   and lets paced breathing show your heart rhythm following your breath.
2. **Find your own breathing pace.** With HRV available, test 4.5 to 7 breaths a minute and keep the pace that
   produces the largest swing.
3. **Install and offline.** Home-screen icon and offline use; reminders.
4. **More exercises.** Gargling (detected by microphone), "voo" chest tone, guided muscle release, slow-exhale
   counting, and a longer calm-down sequence that chains exercises by state.
5. **Smarter recommendations.** Use the per-exercise history, time of day, and starting level to pick the first
   exercise for you.

## Layout

- `js/pitch.js` pitch detection (McLeod method) and note maths
- `js/mic.js` microphone input and feedback sounds
- `js/exercises.js` the six exercises
- `js/app.js` screens: home, check-in, exercise flow, progress
- `js/store.js` local storage, streaks, trends
