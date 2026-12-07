// Live heart rate from a watch or chest strap over Bluetooth (the standard Heart Rate service).
// Works where the browser has Web Bluetooth: Chrome on Android and on computers.

// Decodes one Heart Rate Measurement packet. rr holds beat-to-beat intervals in seconds, if sent.
export function parseHeartRate(dv) {
  const flags = dv.getUint8(0);
  let i = 1, bpm;
  if (flags & 1) { bpm = dv.getUint16(i, true); i += 2; } else { bpm = dv.getUint8(i); i += 1; }
  if (flags & 8) i += 2; // energy expended, unused
  const rr = [];
  if (flags & 16) for (; i + 1 < dv.byteLength; i += 2) rr.push(dv.getUint16(i, true) / 1024);
  return { bpm, rr };
}

// RMSSD in milliseconds: the usual short-term measure of vagal influence on the heart.
// Skips implausible intervals and jumps over 20%, which are almost always missed beats.
export function rmssd(rr) {
  let sum = 0, n = 0;
  for (let i = 1; i < rr.length; i++) {
    const a = rr[i - 1], b = rr[i];
    if (a < 0.3 || a > 2 || b < 0.3 || b > 2 || Math.abs(b - a) / a > 0.2) continue;
    sum += ((b - a) * 1000) ** 2;
    n++;
  }
  return n >= 20 ? Math.sqrt(sum / n) : null;
}

export const heart = { supported: typeof navigator !== 'undefined' && 'bluetooth' in navigator, connected: false, name: '' };
let device, samples = [], beats = [];
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// Heart rate averaged over the last five seconds, or null if nothing recent.
export function bpmNow() {
  const cut = Date.now() - 5000, xs = samples.filter((s) => s.t >= cut);
  return xs.length ? Math.round(xs.reduce((a, s) => a + s.bpm, 0) / xs.length) : null;
}

// HRV over the last minute, or null if the device does not send beat-to-beat intervals.
export function hrvNow() {
  const cut = Date.now() - 60000, v = rmssd(beats.filter((b) => b.t >= cut).map((b) => b.rr));
  return v == null ? null : Math.round(v);
}

export async function connect() {
  device = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] });
  device.addEventListener('gattserverdisconnected', () => { heart.connected = false; emit(); });
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService('heart_rate');
  const ch = await service.getCharacteristic('heart_rate_measurement');
  ch.addEventListener('characteristicvaluechanged', (e) => {
    const { bpm, rr } = parseHeartRate(e.target.value), t = Date.now();
    if (bpm > 0) samples.push({ t, bpm });
    rr.forEach((x) => beats.push({ t, rr: x }));
    samples = samples.filter((s) => s.t > t - 15000);
    beats = beats.filter((b) => b.t > t - 90000);
    emit();
  });
  await ch.startNotifications();
  heart.connected = true;
  heart.name = device.name || 'heart rate sensor';
  emit();
}

export function disconnect() {
  device?.gatt?.disconnect();
  heart.connected = false;
  samples = []; beats = [];
  emit();
}
