// The standing things as the page would frame them, without the interface:
// node tests/stand.mjs <out.jpg> "<stand>:<p>[:x,y,h]|..." [w] [h] [dpr] [tier] [wait ms]
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, spec, w = '1440', h = '900', dpr = '1', tier = '', wait = '5200', base = 'http://localhost:4173/'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const list = spec.split('|');
const shots = await Promise.all(list.map(async s => {
  const [stand, p, at = ''] = s.split(':');
  const page = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr })).newPage();
  page.on('pageerror', e => console.log('ERR', e.message)); page.on('console', m => { if (m.type() === 'error' || /unavailable/.test(m.text())) console.log('ERR', m.text().slice(0, 1500)); });
  await page.goto(`${base}?cinema&p=${p}${stand ? `&stand=${stand}` : ''}${at ? `&at=${at}` : ''}${tier ? `&tier=${tier}` : ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 60000 }).catch(() => console.log('not live', s));
  await page.waitForTimeout(+wait);
  return page.screenshot();
}));
const cols = shots.length > 1 ? (+w < +h ? Math.min(4, shots.length) : 2) : 1, tw = shots.length > 1 ? Math.round(1920 / cols) : +w * +dpr, th = Math.round(tw * h / w);
const tiles = await Promise.all(shots.map(s => sharp(s).resize(tw, th).toBuffer()));
await sharp({ create: { width: cols * tw, height: Math.ceil(shots.length / cols) * th, channels: 3, background: '#111' } }).composite(tiles.map((input, i) => ({ input, left: (i % cols) * tw, top: Math.floor(i / cols) * th }))).jpeg({ quality: 91 }).toFile(out);
await b.close();
