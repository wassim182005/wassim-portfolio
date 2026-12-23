// Stills of the ride, one per chapter, for wide windows, tablets held upright and phones. They hold the first frame while the 3D world loads,
// and stand in for it when WebGL is not available. Taken from the running site, so they never drift from it.
// And the two results as they stand in the landscape (second, first), for pages without the live one: the sign's centre
// and height in the picture are known, so the page can lay the picture exactly under its own words (table.css, .beat__pic).
// Usage: npx vite build && npx vite preview --port 4173, then: node tools/stills.mjs [base] [all|hours|signs|wide|mid|tall]
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4173/', what = process.argv[3] ?? 'all';
export const TIMES = [0, 0.152, 0.3, 0.45, 0.59, 0.761, 0.88, 1];
const FORMATS = { wide: [1600, 900, 1.2, 1600], mid: [768, 1024, 1.6, 1152], tall: [390, 845, 2, 780] };
// [name, time, width, height, dpr, output width, centre x, centre y, height of the sign], the last three as shares of the picture
const SIGNS = [
  ['second-wide', 0.604, 1600, 900, 1.25, 2000, 0.3, 0.48, 0.36], ['second-tall', 0.604, 576, 900, 1.75, 1008, 0.5, 0.307, 0.22],
  ['first-wide', 0.774, 1600, 900, 1.25, 2000, 0.5, 0.4, 0.36], ['first-tall', 0.774, 576, 900, 1.75, 1008, 0.5, 0.33, 0.235],
];
mkdirSync('src/assets/stills', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const jobs = [
  ...(what === 'signs' ? [] : Object.entries(FORMATS).filter(([name]) => !(what in FORMATS) || name === what).flatMap(([name, f]) => TIMES.map((p, i) => ({ name, f, p, i })))),
  ...(what === 'hours' || what in FORMATS ? [] : SIGNS.map(([sign, p, w, h, dpr, out, x, y, s]) => ({ name: sign, f: [w, h, dpr, out], p, stand: `&stand=${sign.split('-')[0]}&at=${x},${y},${s}` }))),
];
const sky = [];
async function worker() {
  for (let job; (job = jobs.shift());) {
    const { name, f: [w, h, dpr, out], p, i, stand = '' } = job;
    const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })).newPage();
    await page.goto(`${base}?cinema&tier=high&post=-grain&p=${p}${stand}`, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 60000 });
    // the hours are backdrops for every chapter: the two results have pictures of their own
    if (!stand) await page.evaluate(() => window.__world.scene.traverse(o => { if (o.name === 'sign') o.visible = false; }));
    await page.waitForTimeout(1600);
    if (stand) { await page.evaluate(() => { const w = window.__world; for (let i = 0; i < 40; i++) w.update(0.08); w.render(); }); await page.waitForTimeout(500); }          // the lit sign's lamps come on one after another
    const shot = await page.screenshot(), file = `src/assets/stills/${name}${stand ? '' : `-${i}`}`, kB = f => (statSync(f).size / 1024).toFixed(0) + ' kB';
    await sharp(shot).resize(out).avif({ quality: name === 'wide' ? 50 : 48, effort: 6 }).toFile(`${file}.avif`);
    await sharp(shot).resize(out).webp({ quality: 74, effort: 6, smartSubsample: true }).toFile(`${file}.webp`);        // for browsers without AVIF
    console.log(file, 'avif', kB(`${file}.avif`), 'webp', kB(`${file}.webp`));
    if (name === 'wide') {
      const { data, info } = await sharp(shot).resize(16, 90, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const row = (a, b) => '#' + [0, 1, 2].map(c => { let s = 0, n = 0; for (let y = a; y < b; y++) for (let x = 0; x < info.width; x++) { s += data[(y * info.width + x) * 3 + c]; n++; } return Math.round(s / n).toString(16).padStart(2, '0'); }).join('');
      sky[i] = `  [${p}, '${row(0, 6)}', '${row(20, 28)}', '${row(40, 46)}', '${row(48, 56)}'],`;
    }
    await page.close();
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
if (sky.length) console.log('Average colours by height (top, middle, low, ground), for the HOURS table in src/ui/stills.ts:\n' + sky.join('\n'));
