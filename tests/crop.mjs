// 100% (or magnified) details of the page: node tests/crop.mjs <out.jpg> "<hash-or-query>:<x>:<y>:<w>:<h>|..." [zoom=2] [w=1440] [h=900] [dpr=1] [base]
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, spec, zoom = '2', w = '1440', h = '900', dpr = '1', base = 'http://localhost:4173/'] = process.argv.slice(2);
const items = spec.split('|').map(s => { const m = /^(.*):(\d+):(\d+):(\d+):(\d+)$/.exec(s); return { u: m[1], b: m.slice(2).map(Number) }; });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const urls = [...new Set(items.map(i => i.u))], shot = {};
await Promise.all(urls.map(async u => {
  const [path, off = '0'] = u.split('+'), p = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr })).newPage();
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 400)); });
  await p.goto(base + path, { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 45000 });
  if (+off) await p.evaluate(k => window.scrollBy(0, innerHeight * k), +off);
  await p.waitForTimeout(2600); shot[u] = await p.screenshot();
}));
const parts = await Promise.all(items.map(async i => ({ i: await sharp(shot[i.u]).extract({ left: i.b[0], top: i.b[1], width: i.b[2], height: i.b[3] }).resize(Math.round(i.b[2] * zoom), Math.round(i.b[3] * zoom), { kernel: 'nearest' }).toBuffer(), w: Math.round(i.b[2] * zoom), h: Math.round(i.b[3] * zoom) })));
const cols = parts.length > 1 ? 2 : 1, W = Math.max(...parts.map(q => q.w)), H = Math.max(...parts.map(q => q.h));
await sharp({ create: { width: cols * W + 8 * (cols - 1), height: Math.ceil(parts.length / cols) * (H + 8), channels: 3, background: '#111' } }).composite(parts.map((q, k) => ({ input: q.i, left: (k % cols) * (W + 8), top: Math.floor(k / cols) * (H + 8) }))).jpeg({ quality: 92 }).toFile(out);
await b.close();
