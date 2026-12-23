// Matched pictures of the whole journey at every requested window size: each scene at its entrance, its middle and its end,
// and the landscape alone at the same story times. Two builds photographed with the same command can be compared picture by picture.
// The quality level follows the measured speed, and here that is this computer's at every size, so the touch sizes ask for the middle level.
// Usage: node tests/capture.mjs <baseUrl> <outDir> [sizes=all] [modes=scenes,env] [tier=as listed|low|mid|high|none] [motion=full|reduced]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base = 'http://localhost:4173/', out = 'tests/out/capture', which = 'all', modes = 'scenes,env', tier = '', motion = 'full'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const phone = (width, height, dpr = 3) => ({ width, height, dpr, mobile: true, tier: 'mid' });
export const VIEWPORTS = {
  '1920x1080': { width: 1920, height: 1080 }, '1440x900': { width: 1440, height: 900 }, '1366x768': { width: 1366, height: 768 },
  '1280x720': { width: 1280, height: 720 }, '1024x768': { width: 1024, height: 768 }, '768x1024': { width: 768, height: 1024, dpr: 2, touch: true, tier: 'mid' },
  '430x932': phone(430, 932), '390x844': phone(390, 844), '375x812': phone(375, 812), '360x800': phone(360, 800), '320x568': phone(320, 568, 2), '568x320': phone(568, 320, 2),
};
/** The ten sizes of the final review. */
const ALL = ['1920x1080', '1440x900', '1366x768', '1024x768', '768x1024', '430x932', '390x844', '360x800', '320x568', '568x320'];
const names = which === 'all' ? ALL : which.split(',');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors = [];
async function shoot(n) {
  const v = VIEWPORTS[n], level = tier || v.tier, q = (o) => { const p = new URLSearchParams(o); if (level) p.set('tier', level); const s = p.toString(); return s ? `?${s}` : ''; };
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.dpr || 1, isMobile: !!v.mobile, hasTouch: !!(v.touch || v.mobile), reducedMotion: motion === 'reduced' ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), shot = name => page.screenshot({ path: `${out}/${n}-${name}.jpg`, type: 'jpeg', quality: 84, scale: v.width > 700 ? 'css' : 'device' });
  page.on('pageerror', e => errors.push(`${n} pageerror ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${n} console ${m.text()}`); });
  // live, or without a landscape at all; with every material there; and the camera at rest where it was going
  const live = async () => { await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live') || document.documentElement.dataset.world === 'fallback', null, { timeout: 90000 }); await page.waitForFunction(() => document.documentElement.dataset.world === 'fallback' || ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 20000 }).catch(() => {}); };
  const settled = () => page.waitForFunction(() => { const w = window.__world; return !w || typeof w.target !== 'number' || Math.abs(w.target - w.progress) < 3e-5; }, null, { timeout: 7000 }).catch(() => {});
  if (modes.includes('scenes')) {
    await page.goto(base + q({}), { waitUntil: 'load' });
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
    await live(); await page.waitForTimeout(1500);
    const secs = await page.evaluate(() => [...document.querySelectorAll('main > section')].map(s => s.id));
    fs.writeFileSync(`${out}/${n}-heights.json`, JSON.stringify(await page.evaluate(() => ({ page: document.documentElement.scrollHeight, sections: Object.fromEntries([...document.querySelectorAll('main > section')].map(s => [s.id, s.offsetHeight])) }))));
    for (const id of secs) for (const [k, state] of ['a-entrance', 'b-middle', 'c-final'].entries()) {
      await page.evaluate(([id, k]) => {
        const el = document.getElementById(id), top = el.getBoundingClientRect().top + scrollY, h = el.offsetHeight, vh = innerHeight;
        window.scrollTo({ top: Math.max(0, k === 0 ? top - vh * 0.22 : k === 1 ? top + h / 2 - vh / 2 : top + h - vh * 0.92), behavior: 'instant' });
      }, [id, k]);
      await page.waitForTimeout(k === 0 ? 1300 : 1000); await settled(); await page.waitForTimeout(500); await shot(`${id}-${state}`);
    }
  }
  if (modes.includes('env')) for (const t of [0, 0.16, 0.3, 0.45, 0.6, 0.75, 0.88, 1]) {
    await page.goto(base + q({ cinema: '', p: t }), { waitUntil: 'load' }); await live(); await settled(); await page.waitForTimeout(1200);
    await shot(`env-${String(t).replace('.', '_')}`);
  }
  console.log('captured', n); await ctx.close();
}
const queue = [...names]; await Promise.all([0, 1, 2].map(async () => { while (queue.length) await shoot(queue.shift()); }));
fs.writeFileSync(`${out}/errors.txt`, errors.join('\n'));
console.log(errors.length ? `${errors.length} errors, see errors.txt` : 'no page errors');
await browser.close();
