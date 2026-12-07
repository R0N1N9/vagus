// Drives the app in Chromium with a synthetic 130 Hz hum as the microphone.
// Run: npm run test:e2e   (needs Playwright; serves the app itself)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  try {
    const body = await readFile(join(root, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/html' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;

// 10 s as 16-bit mono WAV: a hum-like tone in bursts of 3.5 s with 1.5 s of silence between.
const sr = 48000, n = sr * 10, wav = Buffer.alloc(44 + n * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
for (let i = 0; i < n; i++) {
  const t = (2 * Math.PI * 130 * i) / sr;
  const on = (i / sr) % 5 < 3.5;
  wav.writeInt16LE(!on ? 0 : Math.round(9000 * (Math.sin(t) + 0.5 * Math.sin(2 * t) + 0.3 * Math.sin(3 * t))), 44 + i * 2);
}
const dir = await mkdtemp(join(tmpdir(), 'vagus-'));
await writeFile(join(dir, 'hum.wav'), wav);

const browser = await chromium.launch({ args: [
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${join(dir, 'hum.wav')}`,
] });
const shots = process.env.SHOTS;
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = async (name) => shots && page.screenshot({ path: join(shots, name + '.png') });

try {
  await page.goto(`${base}/?fast`);
  await page.getByText('No reading yet').waitFor();
  await shot('home-empty');

  // Check-in, with the hum measurement
  await page.getByRole('link', { name: 'Check in' }).click();
  await page.locator('#q1').fill('8');
  await page.getByRole('button', { name: 'Add a breath measurement' }).click();
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await shot('checkin');
  await page.getByText(/Hum measured: 3\.\d seconds/).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'See my level' }).click();
  await page.getByText('Best for you right now').waitFor();
  await shot('checkin-result');

  // Hum tuner: finds the note, then locks on
  await page.goto(`${base}/?fast#/x/tuner`);
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await page.getByText('In tune. Hold it.').waitFor({ timeout: 10000 });
  await shot('tuner');
  assert.match(await page.locator('#sub').innerText(), /Your note is C3/);
  await page.getByText('How wound up do you feel now?').waitFor({ timeout: 15000 });
  await page.locator('#post').fill('2');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText(/Up \d+ points/).waitFor();
  await shot('result');

  // Long hum: times each burst
  await page.goto(`${base}/?fast#/x/hum`);
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await page.getByText(/Longest hum 3\.\d s/).waitFor({ timeout: 20000 });
  await shot('hum');
  await page.getByRole('button', { name: 'Save' }).click();

  // Siren: target moves, a fixed hum drifts in and out of tune
  await page.goto(`${base}/?fast#/x/siren`);
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await page.getByText(/Too (low|high)/).waitFor({ timeout: 15000 });

  // Paced breathing, with the space bar held through the in-breath
  await page.goto(`${base}/?fast#/x/pace`);
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.keyboard.down('Space');
  await page.waitForTimeout(2000);
  await shot('pace');
  await page.waitForTimeout(2000);
  await page.keyboard.up('Space');
  await page.getByText(/In step with the pace \d+%/).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Save' }).click();

  // Sigh and cold run to the end
  for (const id of ['sigh', 'cold']) {
    await page.goto(`${base}/?fast#/x/${id}`);
    await page.getByRole('button', { name: 'Begin' }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await page.getByText('How wound up do you feel now?').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Save' }).click();
  }

  await page.goto(`${base}/?fast#/progress`);
  await page.getByText('What works for you').waitFor();
  await shot('progress');
  await page.goto(`${base}/?fast#/`);
  await shot('home');
  assert.deepEqual(errors, []);
  console.log('e2e ok');
} finally {
  await browser.close();
  server.close();
}
