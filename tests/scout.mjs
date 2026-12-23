// Free cameras at a story time, several at once: node tests/scout.mjs <out.jpg> <p> "<x,y,z,yaw,pitch>|..." [w] [h]
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, p, cams, w = '1440', h = '900', base = 'http://localhost:4173/'] = process.argv.slice(2);
const list = cams.split('|'), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ps = p.split(',');
const shots = await Promise.all(list.map(async (c, i) => {
  const page = await (await b.newContext({ viewport: { width: +w, height: +h } })).newPage();
  page.on('pageerror', e => console.log('ERR', e.message)); page.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 600)); });
  await page.goto(`${base}?cinema&p=${ps[i] ?? ps[0]}&cam=${c}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 60000 }).catch(() => console.log('not live', c));
  await page.waitForTimeout(1400);
  return page.screenshot();
}));
const cols = shots.length > 1 ? 2 : 1, tw = shots.length > 1 ? 960 : +w, th = Math.round(tw * h / w);
const tiles = await Promise.all(shots.map(s => sharp(s).resize(tw, th).toBuffer()));
await sharp({ create: { width: cols * tw, height: Math.ceil(shots.length / cols) * th, channels: 3, background: '#111' } }).composite(tiles.map((input, i) => ({ input, left: (i % cols) * tw, top: Math.floor(i / cols) * th }))).jpeg({ quality: 90 }).toFile(out);
await b.close();
