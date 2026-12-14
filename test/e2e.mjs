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
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
await page.addInitScript(() => {
  const ch = new EventTarget();
  ch.startNotifications = async () => {
    setInterval(() => {
      ch.value = new DataView(Uint8Array.from([0x10, 70, 0x6d, 0x03]).buffer);
      ch.dispatchEvent(new Event('characteristicvaluechanged'));
    }, 200);
  };
  const device = new EventTarget();
  device.name = 'Test Watch';
  device.gatt = {
    connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => ch }) }),
    disconnect() {},
  };
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => device }, configurable: true });
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = async (name) => shots && page.screenshot({ path: join(shots, name + '.png') });

try {
  await page.goto(`${base}/?fast`);
  await page.getByText('See where your nervous system is right now').waitFor();
  await shot('home-empty');

  // Help now: on every screen, with crisis lines, saved contacts and the fastest tools
  await page.getByRole('link', { name: 'Help now' }).click();
  await page.getByText("You don't have to carry this alone").waitFor();
  assert.equal(await page.locator('a[href="tel:988"]').count(), 1);
  await page.getByText('Add your own crisis line and a person to reach').click();
  await page.getByLabel('A person you trust').fill('Sam');
  await page.getByLabel('Their number').fill('+1 555 0100');
  await page.getByRole('button', { name: 'Save on this device' }).click();
  await page.locator('.help-mine a[href="tel:+15550100"]').waitFor();
  await shot('help');
  assert.equal(await page.locator('.help-now').isVisible(), false);
  await page.goto(`${base}/?fast#/x/sigh`);
  assert.equal(await page.locator('.help-now').isVisible(), true);

  // A very low check-in offers Help now beside the exercises
  await page.goto(`${base}/?fast#/checkin`);
  for (const q of ['#q1', '#q2', '#q3', '#q4']) await page.locator(q).fill('10');
  await page.getByRole('button', { name: 'See my level' }).click();
  await page.locator('.help-card').waitFor();
  await page.goto(`${base}/?fast#/`);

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

  // Straw breath: times each burst of sound
  await page.goto(`${base}/?fast#/x/exhale`);
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await page.getByText(/Longest breath out 3\.\d s/).waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'Save' }).click();

  // Side-to-side tapping with the arrow keys
  await page.goto(`${base}/?fast#/x/tap`);
  await page.getByText('Full, 3 min').click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  for (let i = 0; i < 12; i++) {
    const lit = await page.locator('.pads .lit').getAttribute('id').catch(() => null);
    if (lit) await page.keyboard.press(lit === 'L' ? 'ArrowLeft' : 'ArrowRight');
    if (i === 3) await shot('tap');
    await page.waitForTimeout(300);
  }
  await page.getByText(/In rhythm on \d+% of taps/).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: 'Save' }).click();

  // Five senses: 15 taps
  await page.goto(`${base}/?fast#/x/ground`);
  await page.getByRole('button', { name: 'Begin' }).click();
  for (let i = 0; i < 15; i++) await page.getByRole('button', { name: /Found one|Done/ }).click();
  await page.getByText('How wound up do you feel now?').waitFor();
  await page.getByRole('button', { name: 'Save' }).click();

  // A routine runs its steps back to back with one rating
  await page.goto(`${base}/?fast#/`);
  await page.locator('a[href="#/r/down"]').click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByText('Step 1 of 2: Double-breath sigh').waitFor();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByText('Step 2 of 2: Paced breathing').waitFor({ timeout: 20000 });
  await shot('routine');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByText('Calm down now finished').waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'Save' }).click();

  // The guided-timer exercises run to the end
  for (const id of ['sigh', 'cold', 'box', 'release']) {
    await page.goto(`${base}/?fast#/x/${id}`);
    await page.getByRole('button', { name: 'Begin' }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await page.getByText('How wound up do you feel now?').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Save' }).click();
  }

  // Heart rate sensor (a fake one that sends 70 bpm with beat intervals)
  await page.goto(`${base}/?fast#/`);
  await page.getByText('Live heart rate from a watch or chest strap').click();
  await page.getByRole('button', { name: 'Connect heart rate' }).click();
  await page.getByText('live from Test Watch').waitFor();
  await page.locator('[data-pulse]').filter({ hasText: '70 bpm' }).waitFor();
  await shot('home-heart');
  await page.locator('a[href="#/x/cold"]').click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('[data-pulse]').filter({ hasText: '70 bpm' }).waitFor();
  await page.getByRole('button', { name: /^Start/ }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Heart rate went from 70 to 70 bpm.').waitFor();
  await page.locator('a[href="#/"]').first().click();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByText('Live heart rate from a watch or chest strap').waitFor();

  await page.goto(`${base}/?fast#/progress`);
  await page.getByText('What works for you').waitFor();
  await shot('progress');
  await page.goto(`${base}/?fast#/`);
  await shot('home');
  await shot('home-top');
  await page.screenshot({ path: shots ? join(shots, 'home-full.png') : undefined, fullPage: true });

  // Installed copy opens with no network
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('link', { name: 'Check in' }).waitFor();
  await page.goto(`${base}/?fast#/x/sigh`);
  await page.getByRole('button', { name: 'Begin' }).waitFor();
  await page.context().setOffline(false);
  assert.deepEqual(errors, []);
  console.log('e2e ok');
} finally {
  await browser.close();
  server.close();
}
