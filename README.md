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

| Group | Exercise | Feedback | Best when |
| --- | --- | --- | --- |
| Fast relief | Double-breath sigh | Follow the circle | Overwhelmed |
| Fast relief | Cold face reset | Timer | Overwhelmed |
| Fast relief | Five senses | Tap as you notice each thing | Overwhelmed, spiralling |
| Breath | Paced breathing | Hold the circle as you breathe in; scores how closely you follow. Pace is adjustable from 4.5 to 7 breaths a minute | Any time |
| Breath | Straw breath | Microphone times each breath out against your best | Any time |
| Breath | Box breathing | Follow the circle | Unsettled or settled |
| Voice | Long hum | Microphone times each hum against your best | Unsettled or settled |
| Voice | Hum tuner | Bubble rises when you go high, sinks when low; chime when you lock on; coaches longer hums | Unsettled or settled |
| Voice | Siren glide | Same tuner with a slowly moving target | Settled |
| Body | Side-to-side tapping | Tap the lit side; rhythm slows from 70 to 46 a minute; tones alternate between ears | Overwhelmed |
| Body | Tense and release | Guided timer through six muscle groups | Unsettled or settled |

Most exercises have a quick and a full length. Two routines chain exercises with a single before-and-after
rating: **Calm down now** (sigh, then paced breathing) and **Full reset** (sigh, paced breathing, hum, release).

Every exercise asks how wound up you feel before and after, so the app learns which ones actually move you,
and the check-in puts your best ones first.

## How the exercises are tuned

"Efficient" here means matching the settings that research found most effective, and then adapting to you:

- Out-breaths are always longer than in-breaths, because the heart slows on the out-breath.
- Paced breathing defaults to six breaths a minute, where heart rate variability peaks for most people, and lets
  you pick your own pace since the best one varies by person.
- The full sigh length is five minutes, the dose used in the Stanford trial.
- Voice exercises ask for low notes and coach hum length as well as pitch, since the long out-breath does the work.
- The check-in steers you to no-skill exercises when you are overwhelmed and saves precision tasks for calmer states.
- Recommendations are re-ranked by your own before-and-after history.

The one thing that would tune these properly to your body is a heart rate variability reading, which is next.

## Install on a phone

Host the folder over HTTPS (see below), open the address on your phone, then:

- iPhone: Safari, Share, Add to Home Screen.
- Android: Chrome, menu, Add to Home screen (or Install app).

It then opens full-screen and works offline.

**Progress.** Your starting level for each of the last 14 days, this week against last week, a streak,
and a ranking of exercises by how much each one changes your level.

## Help now

Every screen has **Help now** in its top bar. It opens crisis lines (988 in the US and Canada, Samaritans in the UK
and Ireland, Lifeline in Australia, and a link to find one anywhere else), your own crisis line and a person you
trust if you add them, and the two fastest calming tools. When a check-in or an exercise ends at a very low calm
level, the app offers it gently beside the exercises. It works offline, and what you save stays on the device.

## Live heart rate

In Chrome on Android or a computer, the home screen can connect to any Bluetooth heart rate sensor. The app then
shows live heart rate during exercises and records how far it moved in each session. A Garmin watch needs
Broadcast Heart Rate turned on first. Chest straps also send beat-to-beat intervals, from which the app computes
heart rate variability (RMSSD); most wrist watches send heart rate only. iPhone browsers cannot use Bluetooth.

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
3. **Reminders** and a wrapped native app if Bluetooth on iPhone or store listing is wanted.
4. **More exercises.** Gargling (detected by microphone), singing along to a slow melody, soft-gaze visuals.
5. **Smarter recommendations.** Use the per-exercise history, time of day, and starting level to pick the first
   exercise for you.

## Layout

- `js/pitch.js` pitch detection (McLeod method) and note maths
- `js/mic.js` microphone input and feedback sounds
- `js/exercises.js` the exercises and routines
- `sw.js`, `manifest.webmanifest`, `icons/` home-screen install and offline use
- `fonts/` Cormorant and Figtree, bundled so the app looks the same offline (SIL Open Font License)
- `js/app.js` screens: home, check-in, exercise flow, progress
- `js/heart.js` Bluetooth heart rate sensors
- `js/store.js` local storage, streaks, trends
- `js/help.js` Help now: crisis lines, your saved contacts, fastest calming tools
