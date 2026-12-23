// Accessibility: axe-core (WCAG 2.0 to 2.2 A and AA, best practice) on both pages and three screens, then what axe cannot see:
// the whole page by keyboard, focus rings, touch targets, 200 % text, reflow at 320 px and high-contrast mode. Contrast as rendered is in contrast.mjs.
// Usage: node tests/a11y.mjs [baseUrl]
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import sharp from 'sharp';

const base = process.argv[2] || 'http://localhost:4173/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const VIEW = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, landscape: { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true } };
let failed = 0; const lines = [];
const ok = (cond, name, detail = '') => { if (!cond) failed++; lines.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n        ${detail}` : ''}`); };
const open = async (view, path = '', extra = {}) => { const ctx = await browser.newContext({ ...view, ...extra }); const page = await ctx.newPage(); await page.goto(base + path, { waitUntil: 'load' }); await page.waitForTimeout(1200); return page; };

/** Ride through once, so that everything which arrives on sight has arrived. */
const through = page => page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 70)); } scrollTo({ top: 0, behavior: 'instant' }); await new Promise(r => setTimeout(r, 900)); });

const axe = (name, path) => async () => {
  const page = await open(VIEW[name], path);
  if (!path) await through(page);
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  ok(!res.violations.length, `axe, ${name}, /${path}: ${res.passes.length} rules passed, ${res.violations.length} violated`, res.violations.map(v => `${v.id} (${v.impact}): ${v.help}: ${v.nodes.slice(0, 4).map(n => n.target.join(' ')).join(' ; ')}`).join('\n        '));
  const open_ = res.incomplete.filter(v => v.id !== 'color-contrast'); if (open_.length) lines.push(`        to judge by eye: ${open_.map(v => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' ; ')}`).join(' | ')}`);
  await page.context().close();
};

const keyboard = async () => {
  const page = await open(VIEW.desktop, '?tier=none'); const bad = [], seen = []; let end = false;
  await through(page);
  await page.keyboard.press('Tab'); await page.waitForFunction(() => document.activeElement.getBoundingClientRect().top >= 0, null, { timeout: 3000 }).catch(() => {});
  const first = await page.evaluate(() => ({ text: document.activeElement.textContent, top: document.activeElement.getBoundingClientRect().top }));
  ok(/skip/i.test(first.text) && first.top >= 0, 'the first Tab brings the skip link into view', JSON.stringify(first));
  for (let i = 0; i < 200 && !end; i++) {
    await page.keyboard.press('Tab'); await page.waitForTimeout(25);
    const f = await page.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const r = e.getBoundingClientRect(), top = document.querySelector('.band--top').getBoundingClientRect().bottom, bot = document.querySelector('.band--bottom').getBoundingClientRect().top, band = !!e.closest('.band');
      return { name: (e.getAttribute('aria-label') || e.textContent || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 34), tag: e.tagName, clip: { x: Math.max(0, r.left - 12), y: Math.max(0, r.top - 12), width: Math.min(innerWidth, r.right + 12) - Math.max(0, r.left - 12), height: Math.min(innerHeight, r.bottom + 12) - Math.max(0, r.top - 12) }, seen: band || (r.bottom > top + 2 && r.top < bot - 2 && r.height > 0), whole: band || r.height > bot - top || (r.top >= top - 1 && r.bottom <= bot + 1), y: Math.round(r.top) };
    });
    if (!f) { end = true; break; }
    // the ring as the eye gets it: the same patch of screen with and without focus
    f.ring = 0;
    if (f.clip.width > 2 && f.clip.height > 2) {
      await page.waitForTimeout(160);
      const shot = async () => sharp(await page.screenshot({ clip: f.clip })).removeAlpha().raw().toBuffer(), on = await shot();
      await page.evaluate(() => { window.__f = document.activeElement; window.__f.blur(); }); await page.waitForTimeout(160);
      const off = await shot(); await page.evaluate(() => window.__f.focus({ preventScroll: true }));
      for (let k = 0; k < Math.min(on.length, off.length); k += 3) if (Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]) > 90) f.ring++;
    }
    seen.push(f.name); if (f.ring < 60 || !f.seen || !f.whole) bad.push(`${f.tag} "${f.name}" ring ${f.ring} px, in view ${f.seen}/${f.whole} (y ${f.y})`);
  }
  ok(end && seen.length > 40, `Tab walks the whole page (${seen.length} stops) and leaves it again`);
  ok(!bad.length, 'every stop is in view, clear of the bands, with a visible ring', bad.slice(0, 12).join('\n        '));
  await page.context().close();
};

const targets = async () => {
  const page = await open(VIEW.phone, '?tier=none');
  const t = await page.evaluate(() => [...document.querySelectorAll('a, button, input, textarea, [role=tab]')].filter(e => e.offsetParent && !e.closest('.skip, .visually-hidden') && getComputedStyle(e).visibility === 'visible').map(e => {
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), grow = a.content !== 'none' && a.position === 'absolute' ? 16 : 0, p = e.parentElement, inline = getComputedStyle(e).display === 'inline' && p.textContent.trim().length > e.textContent.trim().length + 12;
    return { name: (e.getAttribute('aria-label') || e.textContent || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 30), cls: e.className || e.tagName, w: Math.round(r.width), h: Math.round(r.height + grow), inline };
  }));
  const small = t.filter(e => !e.inline && (e.w < 24 || e.h < 24)), tight = t.filter(e => !e.inline && !small.includes(e) && (e.h < 40 || e.w < 40));
  ok(!small.length, `touch targets: all ${t.length} at least 24 px (WCAG 2.2)`, small.map(e => `${e.cls} "${e.name}" ${e.w}×${e.h}`).join(' ; '));
  lines.push(`        under 40 px: ${tight.length ? tight.map(e => `${e.cls} "${e.name}" ${e.w}×${e.h}`).slice(0, 14).join(' ; ') : 'none'}`);
  await page.context().close();
};

const reflow = async () => {
  const page = await open({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }, '?tier=none');
  await through(page);
  const over = () => page.evaluate(() => { const walked = e => { let k = e; while (k && k !== document.body && !/auto|scroll/.test(getComputedStyle(k).overflowX)) k = k.parentElement; return k && k !== document.body && (k.tabIndex === 0 || !!k.querySelector('[tabindex="0"], a, button')) && e.getBoundingClientRect().width <= k.clientWidth; };          // a strip that is walked along sideways, by keyboard too, with its pieces no wider than itself
    return { wide: document.documentElement.scrollWidth - innerWidth, who: [...document.querySelectorAll('main *, footer *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest('svg, .backdrop, [aria-hidden=true], .line, .rope') && !walked(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); }).slice(0, 6).map(e => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 24)}"`) }; });
  let o = await over(); ok(o.wide <= 0 && !o.who.length, 'reflow: nothing is cut at 320 px (1280 px at 400 %)', JSON.stringify(o));
  await page.context().close();
  const big = await open(VIEW.desktop, '?tier=none');
  await big.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await big.waitForTimeout(500);
  // every line of text against every box around it that cuts off what does not fit, and against the window
  const z = await big.evaluate(() => {
    const cut = new Set(), r = document.createRange();
    for (const w = document.createTreeWalker(document.body, 4); w.nextNode();) {
      const n = w.currentNode, el = n.parentElement; if (!n.data.trim() || !el.checkVisibility({ visibilityProperty: true }) || el.closest('script, style, noscript, svg, .visually-hidden, [aria-hidden=true], .skip, .chapters__t')) continue;
      const boxes = []; let strip = false;
      for (let k = el; k && k !== document.body; k = k.parentElement) { const s = getComputedStyle(k); if (/auto|scroll/.test(s.overflowX + s.overflowY)) { strip = true; break; } if (/hidden|clip/.test(s.overflowX + s.overflowY)) boxes.push(k); }
      r.selectNodeContents(n);
      for (const b of r.getClientRects()) {
        const over = boxes.find(k => { const q = k.getBoundingClientRect(), slack = 3 + b.height * 0.2; return b.left < q.left - 3 || b.right > q.right + 3 || b.top < q.top - slack || b.bottom > q.bottom + slack; }) ?? (!strip && (b.right > innerWidth + 1 || b.left < -1) ? document.documentElement : null);
        if (over) cut.add(`"${n.data.trim().slice(0, 26)}" in ${over.className || over.tagName}`);
      }
    }
    return { wide: document.documentElement.scrollWidth - innerWidth, cut: [...cut].slice(0, 12), skip: document.querySelector('.skip').getBoundingClientRect().bottom };
  });
  ok(z.wide <= 0 && !z.cut.length && z.skip <= 0, 'text at 200 %: no sideways scrolling, nothing cut, the skip link stays out of sight', JSON.stringify(z));
  const spaced = await open(VIEW.phone, '?tier=none');
  await spaced.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }' }); await spaced.waitForTimeout(500);
  const s = await spaced.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(s <= 0, 'text spacing (WCAG 1.4.12): no sideways scrolling', `${s}px`);
  await big.context().close(); await spaced.context().close();
};

const forced = async () => {
  const page = await open({ ...VIEW.desktop, forcedColors: 'active' }, '?tier=none');
  const c = await page.evaluate(() => ({ paper: [...document.querySelectorAll('.fig, .art--quiz, .art--swarm')].every(e => getComputedStyle(e).backgroundColor === 'rgb(239, 227, 196)'), chosen: [...document.querySelectorAll('.card[aria-selected="true"] .card__face')].every(e => getComputedStyle(e).outlineStyle === 'solid') }));
  ok(c.paper && c.chosen, 'high-contrast mode: drawings keep their paper, the chosen card is marked', JSON.stringify(c));
  await page.context().close();
};

const jobs = [axe('desktop', ''), axe('phone', ''), axe('landscape', ''), axe('desktop', 'ledger.html'), axe('phone', 'ledger.html'), keyboard, targets, reflow, forced];
await Promise.all(jobs.map(j => j().catch(e => ok(false, 'a check broke', e.message.split('\n')[0]))));
await browser.close();
console.log(lines.join('\n') + `\n\n${failed ? `${failed} failed` : 'all passed'}`);
process.exit(failed ? 1 : 0);
