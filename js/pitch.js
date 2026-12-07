// Pitch detection (McLeod pitch method) and note maths. Pure functions, no DOM.

export function detectPitch(buf, sampleRate, { minHz = 60, maxHz = 1000 } = {}) {
  const n = buf.length;
  let power = 0;
  for (let i = 0; i < n; i++) power += buf[i] * buf[i];
  const rms = Math.sqrt(power / n);
  if (rms < 0.004) return { freq: null, clarity: 0, rms };

  const maxTau = Math.min(Math.floor(sampleRate / minHz), n >> 1);
  const minTau = Math.max(2, Math.floor(sampleRate / maxHz));
  const nsdf = new Float32Array(maxTau + 2);
  for (let tau = 0; tau <= maxTau + 1; tau++) {
    let acf = 0, m = 0;
    for (let i = 0; i < n - tau; i++) {
      const a = buf[i], b = buf[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Highest point of each positive lobe after the first dip below zero.
  const peaks = [];
  let tau = 1;
  while (tau <= maxTau && nsdf[tau] > 0) tau++;
  while (tau <= maxTau) {
    while (tau <= maxTau && nsdf[tau] <= 0) tau++;
    let best = -1;
    while (tau <= maxTau && nsdf[tau] > 0) {
      if (best < 0 || nsdf[tau] > nsdf[best]) best = tau;
      tau++;
    }
    if (best >= minTau && best < maxTau) peaks.push(best);
  }
  if (!peaks.length) return { freq: null, clarity: 0, rms };

  const top = Math.max(...peaks.map((p) => nsdf[p]));
  const pick = peaks.find((p) => nsdf[p] >= 0.9 * top);
  const a = nsdf[pick - 1], b = nsdf[pick], c = nsdf[pick + 1];
  const denom = a - 2 * b + c;
  const shift = denom ? (0.5 * (a - c)) / denom : 0;
  return { freq: sampleRate / (pick + shift), clarity: b, rms };
}

export const cents = (freq, ref) => 1200 * Math.log2(freq / ref);

// Distance to the target in any octave, so humming an octave off still counts.
export const foldCents = (c) => ((((c + 600) % 1200) + 1200) % 1200) - 600;

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export function noteName(freq) {
  const midi = Math.round(69 + 12 * Math.log2(freq / 440));
  return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};
