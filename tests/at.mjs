// The page at given elements, several at once, landscape live. For judging one thing at a time at full size.
// node tests/at.mjs <out prefix> "<css selector>[@screens]|…" [w] [h] [dpr] [tier] [extra query]     → <prefix>-0.jpg … and <prefix>.jpg (sheet)
import { chromium } from 'playwright';
import sharp from 'sharp';
const [out, list, w = '1440', h = '900', dpr = '1', tier = '', extra = '', base = 'http://localhost:4173/'] = process.argv.slice(2);
const phone = +w < 600, b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const specs = list.split('|'), files = [];
const one = async (spec, i) => {
  const [sel, off = '0'] = spec.split('@'), page = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, isMobile: phone, hasTouch: phone })).newPage();
  page.on('pageerror', e => console.log('ERR', sel, e.message)); page.on('console', m => { if (m.type() === 'error') console.log('ERR', sel, m.text().slice(0, 500)); });
  const q = [tier && `tier=${tier}`, extra].filter(Boolean).join('&');
  await page.goto(`${base}${q ? '?' + q : ''}`, { waitUntil: 'load' });
  const go = () => page.evaluate(([s, o]) => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - (innerWidth < 900 ? 52 : 56) - 18 + innerHeight * o, behavior: 'instant' }); }, [sel, +off]);
  await go(); await page.waitForFunction(() => document.documentElement.dataset.world === 'fallback' || document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 45000 }).catch(() => console.log('not live', sel));
  await go(); await page.waitForTimeout(2300);
  files[i] = `${out}-${i}.jpg`; await page.screenshot({ path: files[i], type: 'jpeg', quality: 90 }); await page.context().close();
};
const queue = specs.map((s, i) => [s, i]);
await Promise.all(Array.from({ length: 5 }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await one(...j); }));
await b.close();
const C = +w < +h ? Math.min(4, specs.length) : Math.min(2, specs.length), tw = Math.round(1960 / C), th = Math.round(tw * h / w);
const tiles = await Promise.all(files.map(f => sharp(f).resize(tw, th).toBuffer()));
await sharp({ create: { width: C * tw, height: Math.ceil(files.length / C) * th, channels: 3, background: '#111' } }).composite(tiles.map((input, i) => ({ input, left: (i % C) * tw, top: Math.floor(i / C) * th }))).jpeg({ quality: 90 }).toFile(`${out}.jpg`);
