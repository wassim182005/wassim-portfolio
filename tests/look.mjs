// Quick look at the world: several story times in one browser, optional free camera, one contact sheet.
// Usage: node tests/look.mjs <out.jpg> <p1,p2,...> [w=1440] [h=900] [cam=x,y,z,yaw,pitch] [dpr=1] [base]
// With crops=x:y:w:h|... (env CROPS) it writes 100% details instead, one per story time.
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, list, w = '1440', h = '900', cam = '', dpr = '1', base = 'http://localhost:4173/'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errs = [];
const shots = await Promise.all(list.split(',').map(async p => {
  const page = await (await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr })).newPage();
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' || /unavailable|WebGL/.test(m.text())) errs.push(m.text().slice(0, 1500)); });
  await page.goto(`${base}?cinema&p=${p}${cam ? `&cam=${cam}` : ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live'), null, { timeout: 60000 }).catch(() => errs.push('never live at p=' + p));
  await page.waitForFunction(() => ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 20000 }).catch(() => errs.push('scans never settled at p=' + p));
  await page.waitForTimeout(1500);
  return page.screenshot();
}));
if (errs.length) console.log([...new Set(errs)].join('\n').slice(0, 4000));
const CROPS = process.env.CROPS?.split('|').map(c => c.split(':').map(Number));
if (CROPS) {
  const parts = [];
  for (let i = 0; i < CROPS.length; i++) { const [k, left, top, cw, ch] = CROPS[i]; parts.push({ buf: await sharp(shots[k]).extract({ left, top, width: cw, height: ch }).toBuffer(), w: cw, h: ch }); }
  const cols = 2, W = Math.max(...parts.map(q => q.w)), H = Math.max(...parts.map(q => q.h));
  await sharp({ create: { width: cols * W + 8, height: Math.ceil(parts.length / cols) * (H + 8), channels: 3, background: '#111' } }).composite(parts.map((q, i) => ({ input: q.buf, left: (i % cols) * (W + 8), top: Math.floor(i / cols) * (H + 8) }))).jpeg({ quality: 93 }).toFile(out);
} else if (shots.length === 1) await sharp(shots[0]).jpeg({ quality: 92 }).toFile(out);
else {
  const cols = 2, tw = 960, th = Math.round(tw * h / w), rows = Math.ceil(shots.length / cols);
  const tiles = await Promise.all(shots.map(s => sharp(s).resize(tw, th).toBuffer()));
  await sharp({ create: { width: cols * tw, height: rows * th, channels: 3, background: '#111' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * tw, top: Math.floor(i / cols) * th }))).jpeg({ quality: 90 }).toFile(out);
}
await browser.close();
