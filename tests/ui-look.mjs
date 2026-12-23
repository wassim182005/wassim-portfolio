// The page with its interface at several chapters, in parallel, as one sheet.
// Usage: node tests/ui-look.mjs <out.jpg> <section[+screens],...> [w] [h] [dpr] [cols] [base]   e.g. chapter-5+1.2 is 1.2 screens below its landing
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, list, w = '1440', h = '900', dpr = '1', cols = '2', base = 'http://localhost:4173/'] = process.argv.slice(2);
const phone = +w < 600;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errs = [];
const shots = await Promise.all(list.split(',').map(async spec => {
  const [id, off = '0'] = spec.split('+');
  const page = await (await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, isMobile: phone, hasTouch: phone })).newPage();
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 600)); });
  await page.goto(`${base}${id === 'credits' ? '' : '#' + id}`, { waitUntil: 'load' });
  if (id === 'credits') await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 45000 }).catch(() => errs.push('not live: ' + spec));
  if (+off) await page.evaluate(k => window.scrollBy(0, innerHeight * k), +off);
  await page.waitForTimeout(2600);
  return page.screenshot();
}));
if (errs.length) console.log([...new Set(errs)].join('\n').slice(0, 3000));
const C = +cols, tw = Math.round(1920 / C), th = Math.round(tw * h / w), rows = Math.ceil(shots.length / C);
const tiles = await Promise.all(shots.map(s => sharp(s).resize(tw, th).toBuffer()));
await sharp({ create: { width: C * tw, height: rows * th, channels: 3, background: '#111' } }).composite(tiles.map((input, i) => ({ input, left: (i % C) * tw, top: Math.floor(i / C) * th }))).jpeg({ quality: 90 }).toFile(out);
await browser.close();
