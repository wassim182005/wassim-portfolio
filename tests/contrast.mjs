// Contrast as rendered: ride through the page, hide the letters, photograph what is really behind them, and compare.
// Light text is measured against the brightest 5 % of its background, dark text against the darkest 5 %. WCAG AA: 4.5, large type 3.
// node tests/contrast.mjs [view,view…] [tier] [base]     views: desktop tablet phone landscape small laptop      tier none = the stills
// SHIFT=0.31 rides with every stop a third of a screen further down: other pictures behind the same words
import { chromium } from 'playwright';
import sharp from 'sharp';

const VIEWS = { desktop: [1440, 900, 'high'], laptop: [1280, 720, 'mid'], tablet: [768, 1024, 'mid'], phone: [390, 844, 'mid'], small: [320, 568, 'low'], landscape: [568, 320, 'low'] };
const [views = 'desktop,tablet,phone,landscape', tier = '', base = 'http://localhost:4173/'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const LIN = Float64Array.from({ length: 256 }, (_, i) => lin(i));
const worst = new Map(); let read = 0;

/** Every run of text on screen: its box, its ink, how large it is. */
const collect = () => {
  const out = [], vw = innerWidth, top = document.querySelector('.band--top').getBoundingClientRect().bottom, low = document.querySelector('.band--bottom').getBoundingClientRect(), bot = low.height ? low.top : innerHeight;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), r = document.createRange();
  // what a row that runs on sideways shows of itself: the rest of it is not on screen, though it has a box there
  const seen = new Map(), all = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };
  const shows = e => { if (!e || e === document.body) return all; if (seen.has(e)) return seen.get(e); let s = shows(e.parentElement); const c = getComputedStyle(e); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') { const b = e.getBoundingClientRect(), x = c.overflowX !== 'visible', y = c.overflowY !== 'visible'; s = { l: x ? Math.max(s.l, b.left) : s.l, r: x ? Math.min(s.r, b.right) : s.r, t: y ? Math.max(s.t, b.top) : s.t, b: y ? Math.min(s.b, b.bottom) : s.b }; } seen.set(e, s); return s; };
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim(), el = n.parentElement;
    if (!text || !el || el.closest('script, style, noscript, .visually-hidden, .skip, [hidden], option')) continue;
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;                 // folded away: it keeps its box, but nobody sees it
    const cs = getComputedStyle(el); if (cs.visibility !== 'visible' || cs.display === 'none') continue;
    r.selectNodeContents(n);
    let alpha = 1; for (let e = el; e; e = e.parentElement) alpha *= +getComputedStyle(e).opacity;
    if (alpha < 0.05 || el.closest('.prologue__say, .proofs')?.style.opacity) continue;   // not on stage yet; or on their way out of the opening, faded by the scroll (legibility.ts, stay)
    const ink = (el.closest('svg') ? cs.fill : cs.webkitTextFillColor || cs.color).match(/[\d.]+/g)?.map(Number); if (!ink || ink.length < 3) continue;
    const size = parseFloat(cs.fontSize) * (el.closest('svg') ? el.getScreenCTM?.()?.a ?? 1 : 1), fixed = !!el.closest('.band');
    const s = shows(el);
    for (const b of r.getClientRects()) {
      const x0 = Math.max(0, b.left, s.l), x1 = Math.min(vw, b.right, s.r), cut = b.height * (el.closest('svg') ? 0.27 : 0.14), y0 = Math.max(fixed ? 0 : top, b.top + cut, s.t), y1 = Math.min(fixed ? innerHeight : bot, b.bottom - cut, s.b);   // the letters, not the line box: a drawing's frame lines run close to them
      if (x1 - x0 < 4 || y1 - y0 < Math.min(8, b.height * 0.5)) continue;
      const hit = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);           // something may lie on top
      if (hit && !fixed && !el.contains(hit) && !hit.contains(el) && !(hit.closest('[data-nd]') && el.closest('[data-nd]')) && getComputedStyle(hit).position !== 'static' && !el.closest('svg')) continue;
      out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, ink, alpha: alpha * (ink[3] ?? 1), size, large: size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700), text: text.slice(0, 40), sel: (el.closest('section, footer, header')?.id || el.closest('footer, header')?.className || '') + ' ' + el.tagName.toLowerCase() + (el.className?.baseVal ?? el.className ? '.' + String(el.className?.baseVal ?? el.className).split(' ')[0] : '') });
    }
  }
  return out;
};

async function ride(view, from, to) {
  const [w, h, t] = VIEWS[view], phone = w < 700;
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone })).newPage();
  page.on('pageerror', e => console.log('ERR', view, e.message));
  await page.goto(`${base}?tier=${tier || t}`, { waitUntil: 'load' });
  if (phone) await page.evaluate(() => dispatchEvent(new Event('scroll')));
  await page.waitForFunction(() => document.documentElement.dataset.world === 'fallback' || (document.querySelector('canvas.world')?.classList.contains('is-live') && ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans)), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: 'html.probe * { -webkit-text-fill-color: transparent !important; caret-color: transparent !important; } html.probe svg text, html.probe svg tspan { fill: transparent !important; transition: none !important; } html.probe * { text-decoration-color: transparent !important; } html.probe .beat__sign * { text-shadow: none !important; }' });
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), step = h * 0.62;
  for (let y = Math.min(total, from * total + h * (+process.env.SHIFT || 0)); y <= to * total + 1; y += step) {
    await page.evaluate(v => scrollTo({ top: v, behavior: 'instant' }), y); await page.waitForTimeout(950);
    await page.waitForFunction(() => !document.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running'), null, { timeout: 1500 }).catch(() => {});
    const items = await page.evaluate(collect); if (!items.length) continue;
    await page.evaluate(() => new Promise(r => { document.documentElement.classList.add('probe'); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40))); }));   // until the letters are really gone from the picture
    const { data, info } = await sharp(await page.screenshot({ type: 'png' })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    await page.evaluate(() => document.documentElement.classList.remove('probe'));
    for (const it of items) {
      const L = [], sx = Math.max(1, Math.floor(it.w / 60)), sy = Math.max(1, Math.floor(it.h / 14));
      for (let yy = Math.floor(it.y); yy < it.y + it.h; yy += sy) for (let xx = Math.floor(it.x); xx < it.x + it.w; xx += sx) { const k = (yy * info.width + xx) * 3; L.push([0.2126 * LIN[data[k]] + 0.7152 * LIN[data[k + 1]] + 0.0722 * LIN[data[k + 2]], k]); }
      if (L.length < 8) continue;
      L.sort((a, b) => a[0] - b[0]);
      const mid = L[L.length >> 1][0], ink = lum(...it.ink), light = ink > mid, [bg, at] = L[Math.floor((L.length - 1) * (light ? 0.95 : 0.05))];
      const a = it.alpha, on = a < 0.999 ? lum(...[0, 1, 2].map(c => it.ink[c] * a + data[at + c] * (1 - a))) : ink;
      const ratio = (Math.max(on, bg) + 0.05) / (Math.min(on, bg) + 0.05), key = `${view}|${it.sel}|${it.text}`; read++;
      const need = it.large ? 3 : 4.5, margin = ratio / need, was = worst.get(key);
      if (!was || margin < was.margin) worst.set(key, { margin, ratio, need, y: Math.round(y), size: Math.round(it.size * 10) / 10, view, sel: it.sel, text: it.text });
    }
  }
  await page.context().close();
}
const t0 = Date.now(), jobs = views.split(',').flatMap(v => (VIEWS[v][1] < 700 ? [0, 1, 2, 3] : [0, 1, 2]).map((k, _, all) => [v, k / all.length, (k + 1) / all.length]));
await Promise.all(Array.from({ length: 6 }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await ride(...j).catch(e => console.log('ERR', j[0], e.message.split('\n')[0])); }));
await browser.close();
const bad = [...worst.values()].filter(v => v.margin < 1).sort((a, b) => a.margin - b.margin);
console.log(`${worst.size} texts, ${read} measurements in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${bad.length} below WCAG AA`);
for (const v of bad.slice(0, 70)) console.log(`${v.ratio.toFixed(2)} (needs ${v.need})  ${v.view}  y ${v.y}  ${v.size}px  ${v.sel}  "${v.text}"`);
process.exit(bad.length ? 1 : 0);
