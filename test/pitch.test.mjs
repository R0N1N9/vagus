import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch, cents, foldCents, noteName } from '../js/pitch.js';

const SR = 48000;
// A voice-like tone: fundamental plus harmonics, optionally with a weak fundamental.
function tone(freq, { n = 2048, harmonics = [1, 0.6, 0.4, 0.2], noise = 0 } = {}) {
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((a, h) => { v += a * Math.sin((2 * Math.PI * freq * (h + 1) * i) / SR); });
    buf[i] = 0.2 * v + noise * (Math.random() * 2 - 1);
  }
  return buf;
}

for (const f of [82.4, 110, 130.8, 196, 261.6, 440, 660]) {
  test(`detects ${f} Hz within 10 cents`, () => {
    const r = detectPitch(tone(f), SR);
    assert.ok(Math.abs(cents(r.freq, f)) < 10, `got ${r.freq}`);
    assert.ok(r.clarity > 0.9);
  });
}

test('weak fundamental does not jump an octave', () => {
  const r = detectPitch(tone(120, { harmonics: [0.3, 1, 0.8, 0.5] }), SR);
  assert.ok(Math.abs(cents(r.freq, 120)) < 15, `got ${r.freq}`);
});

test('tolerates background noise', () => {
  const r = detectPitch(tone(150, { noise: 0.03 }), SR);
  assert.ok(Math.abs(cents(r.freq, 150)) < 15, `got ${r.freq}`);
});

test('silence and noise give no confident pitch', () => {
  assert.equal(detectPitch(new Float32Array(2048), SR).freq, null);
  const r = detectPitch(tone(0, { harmonics: [0], noise: 0.2 }), SR);
  assert.ok(r.freq === null || r.clarity < 0.85);
});

test('note maths', () => {
  assert.equal(noteName(440), 'A4');
  assert.equal(noteName(130.81), 'C3');
  assert.equal(Math.round(foldCents(1200)), 0);
  assert.equal(Math.round(foldCents(1150)), -50);
  assert.equal(Math.round(foldCents(-1250)), -50);
});

import { parseHeartRate, rmssd } from '../js/heart.js';

test('heart rate packets', () => {
  const dv = (...b) => new DataView(Uint8Array.from(b).buffer);
  assert.deepEqual(parseHeartRate(dv(0x00, 72)), { bpm: 72, rr: [] });
  assert.deepEqual(parseHeartRate(dv(0x01, 0x2c, 0x01)), { bpm: 300, rr: [] });
  // 8-bit rate, energy field skipped, two intervals of 1024/1024 s and 512/1024 s
  assert.deepEqual(parseHeartRate(dv(0x18, 60, 9, 9, 0x00, 0x04, 0x00, 0x02)), { bpm: 60, rr: [1, 0.5] });
});

test('rmssd', () => {
  const rr = Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.82 : 0.8));
  assert.ok(Math.abs(rmssd(rr) - 20) < 0.01);
  assert.equal(rmssd([0.8, 0.82]), null); // too few beats
  rr[10] = 1.6; // a missed beat is ignored
  assert.ok(Math.abs(rmssd(rr) - 20) < 0.01);
});
