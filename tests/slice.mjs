// Tall screenshots of whole chapters with the interface, landscape live, for judging layout and art.
// node tests/slice.mjs <out dir> "<chapter>[:first screen[:screens]],…" [w] [h] [dpr] [tier]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [dir, list, w = '1440', h = '900', dpr = '1', tier = '', base = 'http://localhost:4173/'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const phone = +w < 600, b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(list.split(',').map(async spec => {
  const [id, from = '0', n = '3'] = spec.split(':');
  const page = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr, isMobile: phone, hasTouch: phone })).newPage();
  page.on('pageerror', e => console.log('ERR', id, e.message)); page.on('console', m => { if (m.type() === 'error') console.log('ERR', id, m.text().slice(0, 500)); });
  await page.goto(`${base}${tier ? `?tier=${tier}` : ''}#${id}`, { waitUntil: 'load' });
  await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 45000 }).catch(() => console.log('not live', id));
  for (let i = 0; i < +n; i++) {
    await page.evaluate(k => { const s = document.querySelector('html'); window.scrollTo({ top: window.__y0 ?? (window.__y0 = scrollY), behavior: 'instant' }); window.scrollTo({ top: window.__y0 + innerHeight * k * 0.86, behavior: 'instant' }); }, +from + i);
    await page.waitForTimeout(i ? 2100 : 2600);
    await page.screenshot({ path: `${dir}/${id}-${+from + i}.jpg`, type: 'jpeg', quality: 88 });
  }
}));
await b.close();
