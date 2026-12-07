// Microphone input and feedback sounds. Audio is analysed on the device and never recorded or sent.
import { detectPitch } from './pitch.js';

let ctx, analyser, stream, buf, last = { freq: null, clarity: 0, rms: 0, voiced: false };
let deafUntil = 0; // ignore the mic briefly while our own chime is playing

export function audio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export async function openMic() {
  if (analyser) return;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const c = audio();
  analyser = c.createAnalyser();
  analyser.fftSize = 2048;
  c.createMediaStreamSource(stream).connect(analyser);
  buf = new Float32Array(analyser.fftSize);
}

export function closeMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = analyser = null;
}

export function listen() {
  if (!analyser) return last;
  if (performance.now() < deafUntil) return last;
  analyser.getFloatTimeDomainData(buf);
  const r = detectPitch(buf, ctx.sampleRate);
  r.voiced = r.freq !== null && r.clarity > 0.85 && r.rms > 0.008;
  return (last = r);
}

function ping(freq, at, secs, gain, pan = 0) {
  const c = audio(), o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + secs);
  if (pan && c.createStereoPanner) {
    const sp = c.createStereoPanner();
    sp.pan.value = pan;
    o.connect(g).connect(sp).connect(c.destination);
  } else o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + secs + 0.05);
}

export function chime(kind = 'lock') {
  const t = audio().currentTime;
  if (kind === 'lock') { ping(784, t, 0.35, 0.12); deafUntil = performance.now() + 400; }
  if (kind === 'done') { [523, 659, 784].forEach((f, i) => ping(f, t + i * 0.14, 0.7, 0.14)); deafUntil = performance.now() + 1000; }
  if (kind === 'in') ping(220, t, 0.3, 0.05);
  if (kind === 'out') ping(165, t, 0.4, 0.05);
}

export function playTone(freq, secs = 1.5) {
  const f = freq < 180 ? freq * 2 : freq; // small speakers can't play very low notes
  ping(f, audio().currentTime, secs, 0.2);
  deafUntil = performance.now() + secs * 1000 + 150;
}

// Soft tick in the left (-1) or right (1) ear, for alternating-side tapping.
export const tick = (side) => ping(side < 0 ? 196 : 247, audio().currentTime, 0.25, 0.08, side * 0.9);
