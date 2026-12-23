// Behavioural regression suite for the audited defects: navigation geometry, history, dynamic layout, contact,
// Instagram, sound races, failed bundles, short screens, reduced motion and missing WebGL.
// Groups run independently, so several copies can run side by side (npm run test:regression does that).
// Usage: node tests/regression.mjs [baseUrl] [groups=nav (or nav-desktop,nav-phone,nav-landscape,nav-tablet),history,focus,names,closeup,steady,results,sizes,walk,hover,band,starts,layout,filter,contact,instagram,sound,failure,type,slow,nojs,lost,menu,cards (or cards-desktop,cards-phone),links,works,motion,rest,samples,budget,engine]
// ENGINE=firefox or ENGINE=webkit runs them in that engine (once: npx playwright install firefox webkit)
import * as playwright from 'playwright';
import fs from 'node:fs';

const base = process.argv[2] || 'http://localhost:4173/';
const groups = new Set((process.argv[3] || 'nav,history,focus,names,closeup,steady,glide,results,sizes,walk,hover,band,starts,layout,filter,contact,instagram,sound,failure,type,slow,nojs,lost,menu,cards,links,works,motion,rest,leave,stills,rescue,samples,bars,budget,engine').split(','));
const engine = process.env.ENGINE || 'chrome';
// Safari's Tab key goes from button to button and leaves links out, unless its owner chose otherwise. Its test build cannot be told to:
// there, the checks that ask for the next link are content with everything else.
const LINKS = engine !== 'webkit';
// The test builds of Firefox and Safari's engine paint with the processor: they get more patience, never a laxer result. What depends on the
// speed of a graphics card (pictures a second, calls to it, the size the governor settles on) is asked of Chrome alone.
const CHROME = engine === 'chrome', PATIENT = CHROME ? 60000 : 150000, pause = ms => CHROME ? ms : ms * 2.5;
const browser = engine === 'chrome' ? await playwright.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }) : await playwright[engine].launch({ proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost,127.0.0.1' } });      // nothing beyond this machine can be reached
let pass = 0; const fails = [];
const ok = (cond, name, detail = '') => { if (cond) { pass++; console.log('PASS  ' + name); } else { fails.push(name); console.log('FAIL  ' + name + (detail ? `  (${detail})` : '')); } };

const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 834, height: 1112 }, hasTouch: true },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  landscape: { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
if (engine === 'firefox') for (const s of Object.values(SIZES)) delete s.isMobile;          // Firefox has no phone emulation, only the size and touch
const open = async (size, extra = {}, url = base) => {
  const ctx = await browser.newContext({ ...SIZES[size], ...extra });
  if (extra.init) await ctx.addInitScript(extra.init);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  if (extra.route) await extra.route(page);
  await page.goto(url, { waitUntil: 'load' });
  if (extra.javaScriptEnabled !== false) await page.waitForFunction(() => document.documentElement.matches('.is-laid-out, :not(.js)'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
  return { ctx, page };
};
// the landscape is there; and when it does not come, what the page says about it
const alive = async (page, timeout = PATIENT) => { try { await page.waitForFunction(() => document.documentElement.classList.contains('world-live'), null, { timeout }); } catch { throw new Error(`the landscape did not come: ${JSON.stringify(await page.evaluate(() => ({ ...document.documentElement.dataset, after: Math.round(performance.now()) })))}`); } };
const settle = async page => {
  let last = -1, same = 0;
  for (let i = 0; i < 120 && same < 6; i++) { const y = await page.evaluate(() => Math.round(scrollY)); same = y === last ? same + 1 : 0; last = y; await page.waitForTimeout(60); }
  await page.waitForTimeout(120);
};
const geometry = (page, id) => page.evaluate(id => {
  const sec = document.getElementById(id);
  const h = document.getElementById(sec.getAttribute('aria-labelledby')) || sec.querySelector('h1,h2');
  const r = h.getBoundingClientRect();
  const band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--band'));
  const bb = document.querySelector('.band--bottom'); const bottom = bb && getComputedStyle(bb).display !== 'none' ? innerHeight - band : innerHeight;
  const cur = document.querySelector('.chapters__list a[aria-current]');
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), band, viewBottom: bottom, y: Math.round(scrollY), focus: document.activeElement === h, current: cur?.getAttribute('href') || null };
}, id);
// the last half second of a glide moves less than a pixel: wait for the landing itself (the heading takes focus), not only for stillness
const arrive = async (page, id) => {
  await settle(page);
  await page.waitForFunction(id => { const s = document.getElementById(id), h = document.getElementById(s.getAttribute('aria-labelledby')) || s.querySelector('h1,h2'); return document.activeElement === h; }, id, { timeout: 2500 }).catch(() => {});
};
const landed = g => g.top >= g.band - 1 && g.bottom <= g.viewBottom + 1;
const IDS = ['chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5', 'chapter-6', 'epilogue'];
const clickChapter = async (page, id) => {
  const toggle = page.locator('.chapters__toggle');
  if (await toggle.isVisible()) await toggle.click();
  await page.locator(`.chapters__list a[href="#${id}"]`).click();
};
const jumpTo = async (page, id) => { await page.evaluate(id => window.scrollTo(0, document.getElementById(id).offsetTop + 300), id); await settle(page); };

if ([...groups].some(g => g.startsWith('nav'))) {
  for (const size of ['desktop', 'phone', 'landscape', 'tablet'].filter(s => groups.has('nav') || [...groups].some(g => g.startsWith(`nav-${s}`)))) {
    const whole = groups.has('nav') || groups.has(`nav-${size}`), part = i => whole || groups.has(`nav-${size}-${i}`);      // nav-desktop-1: only the second starting point
    // the geometry is the page's own; the landscape and tablet runs leave the 3D world out so that more can run side by side
    const { ctx, page } = await open(size, {}, size === 'landscape' || size === 'tablet' ? `${base}?tier=none` : base);
    const starts = size === 'desktop' || size === 'phone' ? ['prologue', 'chapter-3', 'epilogue'] : ['prologue', 'chapter-5'];
    for (const from of starts.filter((_, i) => part(i))) {
      const bad = [];
      for (const id of IDS) {
        await jumpTo(page, from);
        await clickChapter(page, id); await arrive(page, id);
        const g = await geometry(page, id);
        if (!landed(g) || !g.focus || g.current !== `#${id}`) bad.push(`${id}: heading ${g.top}..${g.bottom} in ${g.band}..${g.viewBottom}, focus ${g.focus}, current ${g.current}`);
      }
      ok(!bad.length, `[${size}] every chapter link from ${from} lands on its heading`, bad.join(' | '));
    }
    if (part(0)) for (const [sel, id, name] of [['a.medal[href="#chapter-5"]', 'chapter-5', 'HAICK medal'], ['a.medal[href="#chapter-4"]', 'chapter-4', 'EXAI medal'], ['a.btn[href="#chapter-1"]', 'chapter-1', 'story button']]) {
      await page.evaluate(() => window.scrollTo(0, 0)); await settle(page);
      const l = page.locator(`#prologue ${sel}, #prologue a[href="#${id}"]`).first();
      if (!(await l.count())) { ok(false, `[${size}] ${name} exists`); continue; }
      await l.click(); await arrive(page, id);
      const g = await geometry(page, id);
      ok(landed(g) && g.focus, `[${size}] ${name} lands on its heading`, JSON.stringify(g));
    }
    await ctx.close();
  }
}

if (groups.has('history')) {
  const { ctx, page } = await open('desktop');
  await clickChapter(page, 'chapter-2'); await settle(page);
  const a = await page.evaluate(() => scrollY);
  await page.evaluate(() => window.scrollBy(0, 500)); await settle(page);
  const left = await page.evaluate(() => scrollY);
  await clickChapter(page, 'chapter-5'); await settle(page);
  const b = await page.evaluate(() => scrollY);
  await page.goBack(); await settle(page); await page.waitForTimeout(500);
  const back = await page.evaluate(() => ({ y: scrollY, hash: location.hash }));
  ok(Math.abs(back.y - left) < 80 && back.hash === '#chapter-2', 'Back returns to where the visitor was', JSON.stringify({ a, left, back }));
  await page.goForward(); await settle(page); await page.waitForTimeout(500);
  const fwd = await page.evaluate(() => ({ y: scrollY, hash: location.hash }));
  ok(Math.abs(fwd.y - b) < 80 && fwd.hash === '#chapter-5', 'Forward returns to the later chapter', JSON.stringify({ b, fwd }));
  const mod = await page.evaluate(() => { const out = {}; for (const k of ['ctrlKey', 'metaKey', 'shiftKey']) { const a = document.querySelector('.chapters__list a[href="#chapter-1"]'); const e = new MouseEvent('click', { bubbles: true, cancelable: true, [k]: true }); let prevented; const stop = ev => { prevented = ev.defaultPrevented; ev.preventDefault(); }; window.addEventListener('click', stop, { once: true }); a.dispatchEvent(e); out[k] = prevented; } return out; });
  ok(!mod.ctrlKey && !mod.metaKey && !mod.shiftKey, 'modified clicks are left to the browser', JSON.stringify(mod));
  await ctx.close();
  for (const [size, id] of [['desktop', 'chapter-4'], ['phone', 'chapter-5'], ['phone', 'chapter-3'], ['landscape', 'epilogue']]) {
    const d = await open(size, {}, `${base}#${id}`);
    await settle(d.page); await d.page.waitForTimeout(700);
    const g = await geometry(d.page, id);
    ok(landed(g), `[${size}] direct link #${id} lands on its heading`, JSON.stringify(g));
    await d.ctx.close();
  }
}

if (groups.has('layout')) {
  const { ctx, page } = await open('phone');
  const before = await page.evaluate(() => { const s = document.getElementById('chapter-6'); return { top: s.offsetTop, t: window.__story?.time(s.offsetTop - innerHeight * 0.3) }; });
  await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '1400px'; d.id = 'grow'; document.getElementById('chapter-2').append(d); });
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => { const s = document.getElementById('chapter-6'); return { top: s.offsetTop, t: window.__story?.time(s.offsetTop - innerHeight * 0.3) }; });
  ok(after.top - before.top > 1300 && Math.abs((after.t ?? 0) - 0.88) < 0.004, 'story time follows chapters that change height', JSON.stringify({ before, after }));
  await ctx.close();
}

// the camera's filter behind a title must lie on its letters, also when the title was still waiting to rise as the page was measured
if (groups.has('filter')) for (const size of ['desktop', 'phone']) {
  const { ctx, page } = await open(size, {}, base + '?tier=low');
  await page.evaluate(() => dispatchEvent(new Event('scroll')));
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live'), null, { timeout: PATIENT });
  for (const id of ['chapter-3', 'chapter-5']) {
    await page.evaluate(i => { const e = document.getElementById(i); scrollTo({ top: e.offsetTop, behavior: 'instant' }); }, id); await settle(page); await page.waitForTimeout(1500);
    const d = await page.evaluate(i => {
      const r = document.querySelector(`#${i} .chapter__title`).getBoundingClientRect(), g = window.__world.film.grade, mid = r.top + r.height / 2;
      const near = g.uNd.value.filter(v => v.z > 0).map(v => ({ off: Math.round((1 - v.y) * innerHeight - mid), tall: Math.round(v.w * 2 * innerHeight) })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0];
      return { title: Math.round(r.height), ...near };
    }, id);
    ok(Math.abs(d.off) < 14 && d.tall > d.title * 0.6, `${size}: the filter lies on the title of ${id}`, JSON.stringify(d));
  }
  await ctx.close();
}

if (groups.has('contact')) {
  // WebKit's test build has no mail program to hand over to: it would follow the mail link to a web server, so nothing is sent there
  if (engine === 'webkit') console.log('SKIP  composing a message: this engine follows mail links as web addresses');
  else {
    const { ctx, page } = await open('desktop');
    await clickChapter(page, 'epilogue'); await settle(page);
    const send = async (name, msg) => { await page.fill('.telegram [name=name]', name); await page.fill('.telegram [name=message]', msg); await page.evaluate(() => { delete document.querySelector('.telegram').dataset.composed; }); await page.click('.telegram button[type=submit]'); await page.waitForTimeout(250); return page.evaluate(() => document.querySelector('.telegram').dataset.composed || ''); };
    const msg = 'Hi Wassim!\nSee https://Example.com/Path?a=1&b=2 or mail Ada.Lovelace@Example.org.\n\nIs next week OK? Yes. No!';
    const url = await send('Ada Lovelace', msg);
    const body = url ? decodeURIComponent(url.split('&body=')[1] || '').replace(/\r\n/g, '\n') : '';
    ok(body.startsWith(msg) && body.endsWith('Ada Lovelace'), 'the message is preserved exactly', JSON.stringify(body.slice(0, 160)));
    ok(!/STOP/.test(body), 'punctuation is not replaced with STOP');
    ok((await page.evaluate(() => getComputedStyle(document.querySelector('.telegram [name=message]')).textTransform)) === 'none', 'the field shows the text as it will be sent');
    ok(!(await send('   ', '   \n  ')), 'whitespace-only messages are rejected');
    const err = await page.evaluate(() => ({ invalid: [...document.querySelectorAll('.telegram [aria-invalid="true"]')].length, focus: document.activeElement?.getAttribute('name'), text: [...document.querySelectorAll('.telegram__err')].filter(e => !e.hidden).length }));
    ok(err.invalid === 2 && err.focus === 'name' && err.text === 2, 'invalid fields are announced and focused', JSON.stringify(err));
    await ctx.close();
  }
  const noClip = await open('phone', { init: () => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false; } });
  await clickChapter(noClip.page, 'epilogue'); await settle(noClip.page);
  await noClip.page.locator('.campfire__do .copy').click();
  const fb = await noClip.page.evaluate(() => { const i = document.querySelector('.campfire__do .copy__manual'); return i ? { visible: !i.hidden && i.offsetHeight > 10, value: i.value, selected: i.selectionEnd - i.selectionStart, status: document.querySelector('.campfire__do .copy__status')?.textContent } : null; });
  ok(fb && fb.visible && fb.selected === fb.value.length && /@/.test(fb.value) && fb.status.length > 5, 'without clipboard access the address is handed over, selected', JSON.stringify(fb));
  await noClip.ctx.close();
}

if (groups.has('instagram')) {
  const blocked = await open('desktop', { route: p => p.route(/instagram\.com/, r => r.abort()) });
  const link = () => blocked.page.evaluate(() => { const a = [...document.querySelectorAll('.ig a[href*="instagram.com/p/"]')].find(a => a.offsetParent); return !!a; });
  ok(await blocked.page.evaluate(() => !document.querySelector('iframe')), 'no Instagram request before the visitor asks');
  ok(await link(), 'a permanent link to the official post is visible');
  await blocked.page.locator('.ig__load').scrollIntoViewIfNeeded(); await blocked.page.locator('.ig__load').click(); await blocked.page.waitForTimeout(1500);
  const st = await blocked.page.evaluate(() => ({ state: document.querySelector('.ig').dataset.state, frame: !!document.querySelector('.ig iframe'), text: document.querySelector('.ig__status')?.textContent }));
  ok(st.state === 'failed' && !st.frame && st.text && await link(), 'a blocked embed explains itself and keeps the link', JSON.stringify(st));
  await blocked.ctx.close();
  const good = await open('desktop', { route: p => p.route(/instagram\.com/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>post</p><script>parent.postMessage(JSON.stringify({type:"MEASURE",details:{height:812}}),"*")</script>' })) });
  await good.page.locator('.ig__load').scrollIntoViewIfNeeded(); await good.page.locator('.ig__load').click(); await good.page.waitForTimeout(1500);
  const gs = await good.page.evaluate(() => ({ src: document.querySelector('.ig iframe')?.src, h: document.querySelector('.ig iframe')?.offsetHeight, link: !![...document.querySelectorAll('.ig a[href*="instagram.com/p/"]')].find(a => a.offsetParent) }));
  ok(/embed/.test(gs.src || '') && gs.link, 'the official embed loads on request and the link stays', JSON.stringify(gs));
  await good.ctx.close();
}

if (groups.has('sound') && engine === 'webkit') {
  // WebKit's test build has no Web Audio at all: a good stand-in for a browser that cannot play
  const { ctx, page } = await open('desktop');
  await page.locator('.band__tools [data-sound]').click(); await page.waitForTimeout(1500);
  const s = await page.evaluate(() => ({ label: document.querySelector('.sound .sound__label').textContent, pressed: document.querySelector('.sound').getAttribute('aria-pressed') }));
  ok(s.pressed === 'false' && /unavailable/i.test(s.label) && !page.errors.length, 'a browser without audio says so', JSON.stringify(s));
  await ctx.close();
} else if (groups.has('sound')) {
  const init = () => { window.__ctxs = []; const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ctxs.push(this); } }; };
  const delay = ms => p => p.route(/assets\/sound-[\w-]+\.js$/, async r => { await new Promise(s => setTimeout(s, ms)); await r.continue(); });
  const read = page => page.evaluate(() => ({ label: document.querySelector('.sound .sound__label').textContent, pressed: document.querySelector('.sound').getAttribute('aria-pressed'), running: window.__ctxs.filter(c => c.state === 'running').length, contexts: window.__ctxs.length }));
  const a = await open('desktop', { init, route: delay(1500) });
  const btn = a.page.locator('.band__tools [data-sound]');
  await btn.click(); await btn.click(); await a.page.waitForTimeout(3600);
  let s = await read(a.page);
  ok(s.running === 0 && /off/.test(s.label), 'on/off during a slow load ends silent and says so', JSON.stringify(s));
  await btn.click(); await btn.click(); await btn.click(); await a.page.waitForTimeout(3600);
  s = await read(a.page);
  ok(s.running === 1 && /on/.test(s.label) && s.contexts === 1, 'rapid toggling ends on, with a single audio context', JSON.stringify(s));
  await btn.click(); await a.page.waitForTimeout(300); await btn.click(); await a.page.waitForTimeout(1800);
  s = await read(a.page);
  ok(s.running === 1 && /on/.test(s.label), 'a quick off/on is not put to sleep', JSON.stringify(s));
  await a.ctx.close();
  const f = await open('desktop', { init, route: p => p.route(/assets\/sound-[\w-]+\.js$/, r => r.abort()) });
  await f.page.locator('.band__tools [data-sound]').click(); await f.page.waitForTimeout(800);
  s = await read(f.page);
  ok(s.pressed === 'false' && !/on$/.test(s.label.trim()) && !f.page.errors.length, 'a failed sound module is reported, not hidden', JSON.stringify(s));
  await f.ctx.close();
}

if (groups.has('failure')) {
  const f = await open('phone', { route: p => p.route(/assets\/main-[\w-]+\.js$/, r => r.abort()) });
  await f.page.waitForTimeout(3200);
  const s = await f.page.evaluate(() => { const l = document.querySelector('.chapters__list'); const cs = getComputedStyle(l); const n = document.querySelector('.chapter__num'); return { js: document.documentElement.classList.contains('js'), strip: cs.visibility, toggle: getComputedStyle(document.querySelector('.chapters__toggle')).display, num: getComputedStyle(n).opacity, notes: [...document.querySelectorAll('#chapter-5 .note')].filter(n => n.offsetHeight > 0).length, form: document.querySelector('.telegram')?.offsetHeight > 100 }; });
  ok(!s.js && s.strip === 'visible' && s.toggle === 'none' && s.num === '1' && s.notes >= 5 && s.form, 'a failed bundle leaves navigation, every note and the telegram form usable', JSON.stringify(s));
  await f.page.locator('.chapters__list a[href="#chapter-3"]').click(); await f.page.waitForTimeout(500);
  const g = await geometry(f.page, 'chapter-3');
  ok(landed(g), 'chapter links work without the bundle', JSON.stringify(g));
  await f.ctx.close();
  const nogl = await open('desktop', { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } });
  const seen = [];
  for (const [sel, still] of [['#prologue', 0], ['#chapter-3', 3], ['#chapter-5', 5], ['#epilogue', 7]]) {
    await nogl.page.evaluate(s => scrollTo({ top: document.querySelector(s).offsetTop, behavior: 'instant' }), sel); await nogl.page.waitForTimeout(700);
    seen.push([sel, still, await nogl.page.evaluate(() => [...document.querySelectorAll('.still')].filter(i => +getComputedStyle(i).opacity > 0.5 && i.naturalWidth > 0).map(i => +/-(\d)-/.exec(i.currentSrc.replace(/\.avif/, '-'))?.[1]).at(-1))]);
  }
  const n = await nogl.page.evaluate(() => ({ live: document.querySelector('canvas.world').classList.contains('is-live'), world: document.documentElement.dataset.world, signs: [...document.querySelectorAll('.beat__sign')].every(e => { const i = e.querySelector('.beat__pic img'), s = e.querySelector('span'); return i?.naturalWidth > 0 && getComputedStyle(i.parentElement).display !== 'none' ? +getComputedStyle(i).opacity > 0.9 : getComputedStyle(s).opacity === '1' && getComputedStyle(s).visibility === 'visible'; }), poster: +getComputedStyle(document.querySelector('.poster img')).opacity }));
  ok(!n.live && n.world === 'fallback' && n.signs && n.poster === 1 && !nogl.page.errors.length, 'without WebGL the page shows its own poster and both signs', JSON.stringify({ ...n, errors: nogl.page.errors }));
  ok(seen.every(([, want, got]) => want === got), 'without WebGL each hour has its still', JSON.stringify(seen));
  await nogl.ctx.close();
  // the wanted poster hangs there whatever fails: first the second copy of the print steps in, then the page's own flat one
  await Promise.all([[/assets\/ink-[\w-]+\.avif$/, true, 'a print the browser cannot read is replaced by its second copy'], [/assets\/ink-[\w-]+\.(avif|webp)$/, false, 'without any print for the board the page keeps its flat poster']].map(async ([file, hangs, name]) => {
    const w = await open('desktop', { route: p => p.route(file, r => r.abort()) });
    await w.page.waitForFunction(() => document.querySelector('canvas.world').classList.contains('is-live'), null, { timeout: PATIENT });
    await jumpTo(w.page, 'chapter-1'); await w.page.waitForTimeout(1500);
    if (!CHROME) await w.page.waitForFunction(v => getComputedStyle(document.querySelector('.poster img')).opacity === v, hangs ? '0' : '1', { timeout: 10000 }).catch(() => {});      // the fade itself
    const s = await w.page.evaluate(() => ({ hangs: document.documentElement.classList.contains('poster-live'), flat: +getComputedStyle(document.querySelector('.poster img')).opacity }));
    ok(s.hangs === hangs && s.flat === (hangs ? 0 : 1) && !w.page.errors.length, name, JSON.stringify(s));
    await w.ctx.close();
  }));
}

// Over a slow line the typefaces come after the words: the stand-ins (tokens.css) must take the same room. Not in WebKit's test build:
// on Windows it finds no bold or italic face by its name, so it says nothing about Apple's devices.
if (groups.has('type') && engine !== 'webkit') {
  await Promise.all([[320, 568], [390, 844], [768, 1024], [1440, 900], [1920, 1080]].map(async ([width, height]) => {
    let send = () => {}; const held = new Promise(r => { send = r; }), ctx = await browser.newContext({ viewport: { width, height } }), page = await ctx.newPage();
    await page.addInitScript(() => { window.__shift = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => { window.__shift += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch { /* only Chrome measures it */ } });
    await page.route(/\.woff2/, async r => { await held; await r.continue().catch(() => {}); });
    await page.goto(base + '?tier=none', { waitUntil: 'commit' }); await page.waitForSelector('html[data-painted="all"]', { state: 'attached', timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700);
    const read = () => page.evaluate(() => ({ real: [...document.fonts].some(f => /Newsreader/.test(f.family) && f.status === 'loaded'), at: ['.prologue__title', '.prologue__lede', '.prologue__cta', '.proofs'].flatMap(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }) }));
    const a = await read(); send(); await page.waitForFunction(() => [...document.fonts].some(f => /Newsreader/.test(f.family) && f.status === 'loaded'), null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(700);
    const b = await read(), shift = await page.evaluate(() => window.__shift);
    ok(!a.real && b.real && a.at.every((v, i) => Math.abs(v - b.at[i]) <= 3) && shift < .02, `the opening does not move when its typefaces arrive at ${width}x${height}`, JSON.stringify({ stood: a, stands: b, shift: +shift.toFixed(3) }));
    await ctx.close();
  }));
}

if (groups.has('slow')) {
  const stills = async page => {
    await page.evaluate(() => scrollTo({ top: document.getElementById('chapter-5').offsetTop, behavior: 'instant' })); await page.waitForTimeout(900);
    // its picture is only fetched now; a gradient in the same colours stands in for that long
    await page.waitForFunction(() => [...document.querySelectorAll('.still')].some(i => +getComputedStyle(i).opacity > 0.5 && i.naturalWidth > 0), null, { timeout: 15000 }).catch(() => {});
    return page.evaluate(() => ({ world: document.documentElement.dataset.world, live: document.querySelector('canvas.world').classList.contains('is-live') || document.documentElement.classList.contains('world-live'),
      still: [...document.querySelectorAll('.still')].some(i => +getComputedStyle(i).opacity > 0.5 && i.naturalWidth > 0), poster: getComputedStyle(document.querySelector('.poster img')).opacity }));
  };
  const calm = s => s.world === 'fallback' && !s.live && s.still && s.poster === '1';
  // a graphics card that takes some milliseconds longer for every object drawn
  const init = () => { window.__extra = 0; const P = WebGL2RenderingContext.prototype; for (const k of ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']) { const draw = P[k]; P[k] = function (...a) { const t = performance.now(); while (performance.now() - t < window.__extra); return draw.apply(this, a); }; } };
  let s;
  await Promise.all([(async () => {
    const { ctx, page } = await open('desktop', { init: `(${init})(); window.__extra = 2.5;` });               // a few pictures a second at best
    await page.waitForFunction(() => document.documentElement.dataset.world === 'fallback', null, { timeout: PATIENT }).catch(() => {});
    s = await stills(page);
    ok(calm(s) && !page.errors.length, 'a device that cannot keep up gets the stills, not a slide show', JSON.stringify({ ...s, errors: page.errors }));
    await ctx.close();
  })(), (async () => {
    const { ctx, page } = await open('desktop', { init });
    const live = () => page.waitForFunction(() => document.documentElement.classList.contains('world-live'), null, { timeout: PATIENT });          // Firefox, on a busy computer, takes its time
    await live(); await page.waitForFunction(() => !window.__world.stats.busy, null, { timeout: 30000 }).catch(() => {});
    const before = await page.evaluate(() => { window.__first = window.__world; window.__extra = 0.35; const s = window.__world.stats; return { tier: s.tier, fps: s.fps }; });
    for (let i = 0; i < 60; i++) { await page.evaluate(i => scrollBy({ top: i % 2 ? -60 : 60, behavior: 'instant' }), i); await page.waitForTimeout(350); if (await page.evaluate(b => document.documentElement.dataset.world === 'fallback' || window.__world.stats.tier !== b.tier || window.__world.stats.fps !== b.fps, before)) break; }
    const after = await page.evaluate(() => ({ tier: window.__first.stats.tier, fps: window.__first.stats.fps, same: window.__world === window.__first, live: document.documentElement.classList.contains('world-live'), stills: document.documentElement.dataset.world === 'fallback', canvases: document.querySelectorAll('canvas.world').length }));
    // on a computer busy with other tests even the lightest may be too much; then the stills are the right answer
    ok((after.live ? after.same && (after.tier !== before.tier || after.fps < before.fps) : after.stills) && after.canvases === 1 && !page.errors.length, 'a landscape that turns out too heavy becomes lighter in place, without starting again', JSON.stringify({ before, ...after, errors: page.errors }));
    await ctx.close();
  })()]);
  if (engine === 'chrome') {
    const soft = await playwright.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await soft.newContext(SIZES.desktop)).newPage();
    await p.goto(base, { waitUntil: 'load' }); await p.evaluate(() => dispatchEvent(new Event('scroll'))); await p.waitForFunction(() => document.documentElement.dataset.world === 'fallback', null, { timeout: 15000 }).catch(() => {});
    s = await stills(p);
    ok(calm(s), 'without a graphics card the page starts on the stills', JSON.stringify(s));
    await soft.close();
  }
}

if (groups.has('nojs')) {
  const { ctx, page } = await open('desktop', { javaScriptEnabled: false });
  const n = await page.evaluate(() => { const shown = e => !!e && e.getBoundingClientRect().height > 4 && getComputedStyle(e).visibility === 'visible' && +getComputedStyle(e).opacity > 0.9; return {
    titles: [...document.querySelectorAll('h1, .chapter__title')].filter(shown).length, notes: [...document.querySelectorAll('[role=tabpanel]')].filter(shown).length, strip: shown(document.querySelector('.chapters__list a')),
    still: document.querySelector('.still')?.naturalWidth > 0, poster: shown(document.querySelector('.poster img')), numerals: [...document.querySelectorAll('.beat__sign')].filter(e => shown(e.querySelector('span')) || shown(e.querySelector('.beat__pic img'))).length, form: document.querySelector('.telegram').getAttribute('action'), resume: shown(document.querySelector('a[href="./ledger.html"]')), dead: [...document.querySelectorAll('main button')].filter(shown).filter(b => b.type !== 'submit').map(b => b.textContent.trim().slice(0, 30)) }; });
  ok(n.titles === 8 && n.notes === 12 && n.strip && n.still && n.poster && n.numerals === 2 && n.form.startsWith('mailto:') && n.resume, 'without JavaScript the whole story is readable', JSON.stringify(n));
  ok(!n.dead.length, 'without JavaScript no button is left that does nothing', JSON.stringify(n.dead));
  await ctx.close();
}

if (groups.has('lost')) {
  const { ctx, page } = await open('desktop');
  const live = () => page.waitForFunction(() => document.documentElement.classList.contains('world-live'), null, { timeout: 30000 });
  await live(); await page.evaluate(() => scrollTo({ top: document.getElementById('chapter-3').offsetTop, behavior: 'instant' })); await page.waitForTimeout(600);
  await page.evaluate(() => { window.__old = document.querySelector('canvas.world'); window.__world.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); });
  await page.waitForTimeout(500);
  const gone = await page.evaluate(() => ({ live: document.documentElement.classList.contains('world-live'), still: [...document.querySelectorAll('.still')].filter(i => +getComputedStyle(i).opacity > 0.5).length }));
  ok(!gone.live && gone.still >= 1, 'a lost graphics context leaves the still, not a black page', JSON.stringify(gone));
  await live().catch(() => {});
  const again = await page.evaluate(() => ({ live: document.documentElement.classList.contains('world-live'), fresh: document.querySelector('canvas.world') !== window.__old, canvases: document.querySelectorAll('canvas.world').length }));
  ok(again.live && again.fresh && again.canvases === 1 && !page.errors.length, 'the landscape comes back by itself', JSON.stringify({ ...again, errors: page.errors }));
  await ctx.close();
}

if (groups.has('links')) {
  for (const size of ['desktop', 'phone']) {
    const { ctx, page } = await open(size, {}, `${base}?tier=none`), bad = [];
    const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll('main a[href^="#case-"], main a[href^="#job-"], main a[href="#brief"], main a[href="#chapter-3"]')].map(a => a.getAttribute('href')))]);
    for (const h of hrefs) {
      // a link may sit in the note of a card that is not turned over yet
      const tab = await page.evaluate(h => { const l = [...document.querySelectorAll(`main a[href="${h}"]`)]; if (l.some(a => a.offsetParent && !a.closest('[role=tabpanel]'))) return null; return l[0].closest('[role=tabpanel]')?.id ?? null; }, h);
      if (tab) { const t = page.locator(`[aria-controls="${tab}"]`); await t.scrollIntoViewIfNeeded(); await t.click(); await page.waitForTimeout(200); }
      await page.locator(tab ? `#${tab} a[href="${h}"]` : `main a[href="${h}"]:visible`).first().click(); await settle(page);
      const g = await page.evaluate(h => { const r = document.querySelector(h).getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), band: document.querySelector('.band--top').getBoundingClientRect().bottom, vh: innerHeight, hash: location.hash }; }, h);
      if (g.h < 20 || g.top < g.band - 2 && h !== '#brief' && !h.startsWith('#chapter') || g.top > g.vh * 0.7 || g.hash !== h) bad.push(`${h} ${JSON.stringify(g)}`);
    }
    ok(hrefs.length >= 8 && !bad.length, `[${size}] ${hrefs.length} story links lead to what they name`, bad.join(' '));
    await ctx.close();
  }
}

if (groups.has('works')) {
  const { ctx, page } = await open('desktop');
  await page.locator('.works__step').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  const b = page.locator('.works__step button'), n = await b.count();
  await b.nth(2).click(); await b.nth(3).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  const st = await b.evaluateAll(l => l.map(e => e.getAttribute('aria-pressed')).join());
  ok(n === 5 && st === 'false,false,false,true,false', 'the engine house: each step can be chosen, by mouse and by keyboard', JSON.stringify({ n, st }));
  // whatever step has its turn, and while it changes: every name and sign of the drawing stays readable on its paper, only the buildings step back
  let faint = 99, where = '', drawn = 1;
  for (let i = 0; i < n; i++) {
    const [low, text, back] = await page.evaluate(async i => {
      const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]), paper = [218, 203, 173];
      const alpha = e => { let a = 1; for (; e; e = e.parentElement) a *= +getComputedStyle(e).opacity; return a; };
      const lowest = () => [...document.querySelectorAll('.fig--wide text')].map(t => { const a = alpha(t), cs = getComputedStyle(t), ink = cs.fill.match(/[\d.]+/g).map(Number), need = parseFloat(cs.fontSize) * t.getScreenCTM().a >= 24 ? 3 : 4.5; return [(lum(paper) + 0.05) / (lum([0, 1, 2].map(k => ink[k] * a + paper[k] * (1 - a))) + 0.05) / need, t.textContent]; }).sort((x, y) => x[0] - y[0])[0];
      const step = document.querySelectorAll('.works__step button')[i]; if (step.getAttribute('aria-pressed') !== 'true') step.click();
      let low = lowest(); for (const t0 = performance.now(); performance.now() - t0 < 600;) { await new Promise(r => requestAnimationFrame(r)); const now = lowest(); if (now[0] < low[0]) low = now; }
      return [...low, Math.max(...[...document.querySelectorAll('.fig--wide .e-draw')].map(alpha).filter(a => a < 0.99))];
    }, i);
    if (low < faint) [faint, where] = [low, `step ${i + 1}: ${text}`]; drawn = Math.min(drawn, back);
  }
  ok(faint >= 1 && drawn < 0.6, 'the engine house: every word of the drawing stays readable, whichever step has its turn', `lowest contrast ${faint.toFixed(2)} of what AA asks for (${where}); the other buildings at ${drawn}`);
  await ctx.close();
  // the flywheel is a picture of its own on top of the engraving: it has to sit on its axle in every size, and with Windows' high contrast, which gives the drawings a margin
  const off = [];
  for (const [w, h, contrast] of [[1440, 900], [1100, 700], [390, 844], ...(CHROME ? [[1440, 900, 'active'], [390, 844, 'active']] : [])]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', ...(contrast ? { forcedColors: contrast } : {}) }), p = await c.newPage(); await p.goto(`${base}?tier=none`, { waitUntil: 'load' });
    await p.evaluate(() => document.querySelector('.works').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(500);
    off.push([w, contrast ?? '', ...await p.evaluate(() => {
      const wheel = [...document.querySelectorAll('.works .e-wheel')].find(e => e.getBoundingClientRect().width), r = wheel.getBoundingClientRect(), fig = wheel.parentElement.querySelector('.fig'), m = fig.getScreenCTM(), [x, y] = fig.matches('.fig--wide') ? [1042, 232] : [2.8 + 432 * 0.72, 286 - 152 * 0.72];
      return [r.x + r.width / 2 - (m.e + m.a * x), r.y + r.height / 2 - (m.f + m.d * y)].map(v => +v.toFixed(2));
    })]); await c.close();
  }
  ok(off.every(([, , x, y]) => Math.hypot(x, y) < 1), 'the flywheel sits on its axle at every size, and in high contrast', JSON.stringify(off));
  const m = await open('phone');
  const q = await m.page.evaluate(() => ({ buttons: document.querySelectorAll('.works__step button').length, parts: [...document.querySelectorAll('.works__part')].filter(e => e.getBoundingClientRect().height > 90).length }));
  ok(!q.buttons && q.parts === 5, 'the engine house on a phone: one drawing for each step', JSON.stringify(q));
  if (CHROME) {
    // the graphics card turns the flywheel; as a part of the engraving it had the whole drawing laid out and painted again for every picture
    const c = await m.ctx.newCDPSession(m.page), laid = async () => (await c.send('Performance.getMetrics')).metrics.find(x => x.name === 'LayoutCount').value, turned = () => m.page.evaluate(() => getComputedStyle(document.querySelector('.works__part .e-wheel')).transform); await c.send('Performance.enable');
    await m.page.evaluate(() => document.querySelector('.works__part .e-wheel').scrollIntoView({ block: 'center', behavior: 'instant' })); await m.page.waitForTimeout(1500);
    const from = await turned(), n = await laid(); await m.page.waitForTimeout(1000); const layouts = await laid() - n;
    ok(from !== await turned() && layouts < 8, 'the flywheel turns, and the page has nothing to lay out for it', `${layouts} layouts in a second`);
  }
  await m.ctx.close();
}

if (groups.has('menu')) {
  const { ctx, page } = await open('landscape');
  await page.locator('.chapters__toggle').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const inView = () => page.evaluate(() => { const l = document.querySelector('.chapters__list').getBoundingClientRect(), r = document.activeElement.getBoundingClientRect(); return { text: document.activeElement.textContent.trim().slice(0, 30), ok: r.top >= l.top - 1 && r.bottom <= l.bottom + 1 && r.bottom <= innerHeight + 1 }; });
  await page.keyboard.press('End'); let v = await inView();
  ok(v.ok, 'End brings the last menu item into view (568×320)', JSON.stringify(v));
  await page.keyboard.press('Home'); v = await inView();
  ok(v.ok, 'Home brings the first item back into view', JSON.stringify(v));
  const seen = []; for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowDown'); seen.push((await inView()).ok); }
  ok(seen.every(Boolean), 'arrow keys keep the focused item visible', JSON.stringify(seen));
  await page.keyboard.press('Escape');
  ok(await page.evaluate(() => document.activeElement?.classList.contains('chapters__toggle')), 'Escape returns focus to the Chapters button');
  await ctx.close();
}

if ([...groups].some(g => g.startsWith('cards'))) {
  for (const size of ['desktop', 'phone'].filter(s => groups.has('cards') || groups.has(`cards-${s}`))) {
    const { ctx, page } = await open(size);
    if (size === 'desktop') {
      const picked = () => page.evaluate(() => document.querySelector('#chapter-4 [role=tab][aria-selected="true"]')?.textContent.replace(/\s+/g, ' ') ?? '');
      ok(/Harvest/.test(await picked()), 'the EXAI hand opens on Harvest, a challenge he helped solve', await picked());
      const names = await page.evaluate(() => [...document.querySelectorAll('#chapter-4 [role=tab]')].map(t => t.textContent.replace(/\s+/g, ' '))), at = names.indexOf(await picked());
      await page.locator('#chapter-4 [role=tab][aria-selected="true"]').focus(); await page.keyboard.press('ArrowRight');
      ok(at >= 0 && await picked() === names[(at + 1) % names.length], 'the right arrow key moves on to the next card', await picked());
      await page.keyboard.press('Home');
      ok(await page.evaluate(() => document.querySelector('#chapter-4 [role=tab]').getAttribute('aria-selected') === 'true'), 'Home goes back to the first card');
    }
    for (const hand of ['chapter-4', 'chapter-5']) {
      const tabs = page.locator(`#${hand} [role=tab]`); const n = await tabs.count(); const bad = [], unseen = [];
      // the cards come off a pile first: while they still slide apart, what lies under the finger changes from picture to picture
      await settle(page); await tabs.first().scrollIntoViewIfNeeded(); await page.waitForFunction(h => document.querySelector(`#${h} .felt`).classList.contains('is-dealt'), hand, { timeout: 4000 }).catch(() => {});
      for (let i = 0; i < n; i++) {
        const t = tabs.nth(i); await t.scrollIntoViewIfNeeded(); if (size === 'phone') await t.tap(); else await t.click();
        await page.waitForFunction(([h, i]) => document.querySelectorAll(`#${h} [role=tab]`)[i].getAttribute('aria-selected') === 'true', [hand, i], { timeout: 2500 }).catch(() => {});      // a tap may arrive while the landscape is starting
        const r = await page.evaluate(([h, i]) => { const t = document.querySelectorAll(`#${h} [role=tab]`)[i]; const p = document.getElementById(t.getAttribute('aria-controls')); return { sel: t.getAttribute('aria-selected'), shown: p && p.offsetHeight > 20, others: [...document.querySelectorAll(`#${h} [role=tabpanel]`)].filter(x => x !== p && x.offsetHeight > 0 && getComputedStyle(x).visibility !== 'hidden').length }; }, [hand, i]);
        if (r.sel !== 'true' || !r.shown || r.others) bad.push(`${i}:${JSON.stringify(r)}`);
        // a visitor has to see at once what the card turned up: its name and the first line under it, clear of the bands, and still the card
        await settle(page);
        const v = await page.evaluate(([h, i]) => { const t = document.querySelectorAll(`#${h} [role=tab]`)[i], p = document.getElementById(t.getAttribute('aria-controls')), a = p.querySelector('.note__name').getBoundingClientRect(), b = p.querySelector('.note__brief').getBoundingClientRect(), c = t.getBoundingClientRect(), bar = document.querySelector('.band--top').getBoundingClientRect().bottom; return { name: Math.round(a.top), brief: Math.round(b.top), card: [Math.round(c.left), Math.round(c.right), Math.round(c.bottom)], ok: a.top >= bar - 1 && b.top + 20 <= innerHeight && c.bottom > bar + 24 && c.left < innerWidth - 24 && c.right > 24 }; }, [hand, i]);
        if (!v.ok) unseen.push(`${i}:${JSON.stringify(v)}`);
      }
      ok(!bad.length, `[${size}] ${hand}: all ${n} cards open their challenge`, bad.join(' '));
      ok(!unseen.length, `[${size}] ${hand}: whatever card is chosen, its challenge can be seen beside it`, unseen.join(' '));
      await tabs.first().focus(); await page.keyboard.press('End');
      ok(await page.evaluate(h => { const t = [...document.querySelectorAll(`#${h} [role=tab]`)]; return t[t.length - 1].getAttribute('aria-selected') === 'true' && document.activeElement === t[t.length - 1]; }, hand), `[${size}] ${hand}: keyboard reaches the last card`);
    }
    await ctx.close();
  }
}

if (groups.has('rest')) {
  // a page nobody looks at must not keep the computer busy; the page runs on a clock that can be put forward
  const { ctx, page } = await open('desktop', { route: p => p.clock.install() }, `${base}?tier=none`), sway = () => page.evaluate(() => [...document.querySelectorAll('.peg__sway')].map(e => e.style.transform)), wheel = () => page.evaluate(() => getComputedStyle(document.querySelector('.works__fig .e-wheel')).animationPlayState);
  // (seen several times: a sheet at the turn of its swing stands where it stood)
  const change = async () => { const a = await sway(), moved = new Set(); for (let k = 0; k < 4; k++) { await page.waitForTimeout(230); (await sway()).forEach((x, i) => { if (x !== a[i]) moved.add(i); }); } return moved.size; };
  const to = async (sel, above = 200) => { await page.evaluate(([s, above]) => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY - above, behavior: 'instant' }), [sel, above]); await page.waitForTimeout(500); };
  await to('#epilogue'); let far = [await change(), await wheel()];
  for (let i = 0; i < (CHROME ? 0 : 3) && (far[0] || far[1] !== 'paused'); i++) far = [await change(), await wheel()];      // slow engines hear later that it has left the window
  ok(far[0] === 0 && far[1] === 'paused', 'nothing moves out of sight', JSON.stringify(far));
  await to('.works__fig'); ok(await wheel() === 'running', 'the wheel of the engine house turns in view');
  await to('#job-accident', -160); const near = await change();                                 // the second row; the first has passed
  ok(near === 3, 'papers in view swing on the line, the others hang still', `${near} moving`);
  // 45 seconds without a sign of anybody
  await page.clock.fastForward(46000); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.documentElement.classList.contains('is-resting')) && await change() === 0, 'after 45 seconds without a visitor the page rests');
  await page.evaluate(() => document.querySelector('.chapters__list a[href="#chapter-5"]').click()); await page.waitForTimeout(400); await settle(page);
  const g = await geometry(page, 'chapter-5');
  ok(landed(g) && !(await page.evaluate(() => document.documentElement.classList.contains('is-resting'))), 'a click alone wakes it, and the link works', JSON.stringify(g));
  ok(!page.errors.length, 'no errors on the way', page.errors.join(' | '));
  await ctx.close();
}

// What leaves the picture leaves in time: the opening's words before the bright sky comes up behind them, the poster's button with the poster.
// And what the page holds in its place, the camera holds there too
if (groups.has('leave')) {
  const { ctx, page } = await open('desktop', {}, `${base}?tier=mid`), to = async y => { await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(300); };
  const words = () => page.evaluate(() => ['.prologue__say', '.proofs'].map(s => { const c = getComputedStyle(document.querySelector(s)); return [+c.opacity, c.pointerEvents]; }));
  // (the landscape is being raised meanwhile, and slow engines stand still for that: they may answer later, not differently)
  const come = async right => { let w = await words(); for (let i = 0; i < (CHROME ? 3 : 25) && !w.every(right); i++) { await page.waitForTimeout(100); w = await words(); } return w; };
  await to(900 * 0.2); const a = await come(x => x[0] === 1); await to(900 * 0.5); const b = await come(x => x[0] === 0 && x[1] === 'none'); await to(0); const c = await come(x => x[0] === 1 && x[1] === 'auto');
  ok(a.every(x => x[0] === 1) && b.every(x => x[0] === 0 && x[1] === 'none') && c.every(x => x[0] === 1 && x[1] === 'auto'), 'the words of the opening are gone before the sky comes up behind them, and come back', JSON.stringify([a, b, c]));
  await to(900 * 0.5); await page.evaluate(() => document.querySelector('#brief a').focus({ preventScroll: true })); if (LINKS) await page.keyboard.press('Shift+Tab'); else await page.evaluate(() => [...document.querySelectorAll('.proofs a')].at(-1).focus()); await page.waitForTimeout(400);
  const held = await page.evaluate(() => ({ on: document.activeElement.className, opacity: getComputedStyle(document.activeElement.closest('.proofs, .prologue__say') || document.body).opacity }));
  ok(/proof/.test(held.on) && held.opacity === '1', 'who walks back into them by keyboard finds them there', JSON.stringify(held));
  await page.evaluate(() => document.activeElement.blur()); await clickChapter(page, 'chapter-1'); await arrive(page, 'chapter-1'); await page.waitForFunction(() => document.documentElement.classList.contains('poster-live'), null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(600);
  const apart = []; for (const k of [0, 0.15, 0.3, 0.45, 0.6]) { await page.evaluate(k => { const c = document.getElementById('chapter-1'); scrollTo({ top: c.offsetTop + c.offsetHeight * k, behavior: 'instant' }); }, k); await page.waitForTimeout(250); apart.push(await page.evaluate(() => { const r = document.querySelector('.poster').getBoundingClientRect(), f = window.__world.focus; return { page: Math.round(r.top + r.height / 2), camera: Math.round(f.y), stand: f.stand }; })); }
  ok(apart.every(a => a.stand === 'poster' && Math.abs(a.page - a.camera) < 3) && apart.filter(a => a.page > 200).length > 2, 'the camera keeps the poster beside the case file for as long as the page does', JSON.stringify(apart));
  // the way back to the road, in small steps: where it crosses the plane of the notice board, measured from the middle of the poster (the board reaches from 0.75 m on its left to 2.3 m on its right)
  const cross = await page.evaluate(() => { const W = window.__world, s = W.stage.stands.poster, keep = W.focus, was = W.focusW, at = []; let last = null; for (let i = 0; i <= 600; i++) { const g = 1 - i / 600 * 0.3; W.focus = { ...keep, stand: 'poster', weight: g }; W.focusW = g; W.update(0); const p = W.camera.position, x = p.x - s.at.x, z = p.z - s.at.z, now = { out: x * s.normal.x + z * s.normal.z, side: x * s.normal.z - z * s.normal.x }; if (last && last.out > 0 !== now.out > 0) at.push(+((last.side + now.side) / 2).toFixed(2)); last = now; } W.focus = keep; W.focusW = was; return at; });
  ok(cross.length === 1 && (cross[0] < -0.95 || cross[0] > 2.5), 'and leaves it past the end of the notice board, not through the wood', JSON.stringify(cross));
  await page.evaluate(() => scrollTo({ top: document.getElementById('chapter-1').offsetTop, behavior: 'instant' })); await page.waitForTimeout(900);
  const look = () => page.evaluate(() => { const e = document.querySelector('.poster__look'), r = e.getBoundingClientRect(); return { opacity: +getComputedStyle(e).opacity, top: Math.round(r.top) }; }), there = await look();
  await page.evaluate(() => scrollTo({ top: document.getElementById('chapter-2').offsetTop - innerHeight * 0.22, behavior: 'instant' })); await page.waitForTimeout(900); const gone = await look();
  ok(there.opacity === 1 && gone.opacity === 0 && gone.top > 0, 'the button for a close look goes with the poster', JSON.stringify({ there, gone }));
  // with the Tab key, from whatever comes before it: only that counts as the keyboard everywhere
  await page.evaluate(() => { const all = [...document.querySelectorAll('a[href], button, input, summary, [tabindex="0"]')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible'); all[all.indexOf(document.querySelector('.poster__look')) - 1].focus({ preventScroll: true }); });
  await page.keyboard.press('Tab'); await page.waitForTimeout(pause(500)); const byKey = { ...await look(), on: await page.evaluate(() => document.activeElement.className) };
  ok(byKey.opacity === 1 && /poster__look/.test(byKey.on), 'and shows itself to the keyboard', JSON.stringify(byKey));
  ok(!page.errors.length, 'no errors on the way', page.errors.join(' | ')); await ctx.close();
  const p = await open('phone', {}, `${base}?tier=low`); await p.page.evaluate(() => scrollTo({ top: innerHeight * 0.5, behavior: 'instant' })); await p.page.waitForTimeout(300);
  ok(await p.page.evaluate(() => getComputedStyle(document.querySelector('.proofs')).opacity === '1'), 'on an upright phone they ride on');
  await p.page.evaluate(() => scrollTo({ top: document.querySelector('.poster').getBoundingClientRect().top + scrollY - 80, behavior: 'instant' })); await p.page.waitForFunction(() => document.documentElement.classList.contains('poster-live'), null, { timeout: 30000 }).catch(() => {}); await p.page.waitForTimeout(1500);
  const lone = []; let shown = 0; for (let i = 0; i < 9; i++) { const s = await p.page.evaluate(() => { const e = document.querySelector('.poster__look'), r = e.getBoundingClientRect(), W = window.__world; return { opacity: +getComputedStyle(e).opacity, top: Math.round(r.top), inside: r.bottom > 60 && r.top < innerHeight, holds: W.focus.stand === 'poster' ? +W.focusW.toFixed(3) : 0 }; }); if (s.inside && s.opacity > 0.5) { shown++; if (s.holds < 0.97) lone.push(s); } await p.page.evaluate(() => scrollBy({ top: innerHeight * 0.1, behavior: 'instant' })); await p.page.waitForTimeout(700); }
  ok(shown > 2 && !lone.length, 'wherever its button can be seen, the poster hangs above it', JSON.stringify({ shown, lone })); await p.ctx.close();
}

// Every window gets the stills framed for its shape, for the opening and for the hours after it, and new ones when it is turned
if (groups.has('stills')) await Promise.all([['desktop', 'wide'], ['tablet', 'mid'], ['phone', 'tall'], ['landscape', 'wide']].map(async ([size, kind]) => {
  const { ctx, page } = await open(size, {}, `${base}?tier=none`), src = () => page.evaluate(() => [...document.querySelectorAll('.still')].map(i => /(wide|mid|tall)-\d/.exec(i.currentSrc || i.src)?.[0]));
  await page.evaluate(() => scrollTo({ top: document.getElementById('chapter-3').offsetTop, behavior: 'instant' }));
  await page.waitForFunction(() => document.querySelectorAll('.still').length > 1, null, { timeout: PATIENT }).catch(() => {}); await page.waitForTimeout(900); const a = await src();
  ok(a.length > 1 && a.every(s => s?.startsWith(kind)), `${size}: stills framed for this window`, JSON.stringify(a));
  if (size === 'tablet') { const v = page.viewportSize(); await page.setViewportSize({ width: v.height, height: v.width }); await page.waitForTimeout(900); const b = await src(); ok(b.every(s => s?.startsWith('wide')), 'turned on its side it gets the wide ones', JSON.stringify(b)); }
  await ctx.close();
}));

// Rescue Run: every button does what it says, and a flight comes to its end (the page's clock is put forward for that)
if (groups.has('rescue')) await Promise.all(['desktop', 'phone'].map(async size => {
  const { ctx, page } = await open(size, { route: p => p.clock.install() }, `${base}?tier=none`);
  // a finger or a mouse at the middle of the button: Playwright's own tap() moves the page when a button is still springing back from the last one
  const press = async n => { const r = await page.locator(`.rescue [data-r=${n}]`).boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2]; if (size === 'phone') await page.touchscreen.tap(...at); else await page.mouse.click(...at); };
  await page.evaluate(() => scrollTo({ top: document.querySelector('.rescue canvas').getBoundingClientRect().top + scrollY - 90, behavior: 'instant' })); await page.waitForTimeout(500);
  // the map as 32 x 32 fields of mean light: a drone that moved changes some of them, a rounding of one level in a pixel none
  const read = () => page.evaluate(() => { const c = document.querySelector('.rescue canvas'), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, sum = new Float64Array(1024), n = new Float64Array(1024); for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, k = (y * 32 / h | 0) * 32 + (x * 32 / w | 0); sum[k] += d[i] + d[i + 1] + d[i + 2]; n[k]++; } const o = Object.fromEntries([...document.querySelectorAll('.rescue [data-o]')].map(e => [e.dataset.o, e.textContent])); return { ...o, map: Array.from(sum, (v, k) => v / n[k] / 3), label: document.querySelector('.rescue [data-r=play]').textContent, whole: document.querySelector('.rescue [data-r=whole]').getAttribute('aria-pressed') }; });
  await page.evaluate(() => { window.__wrote = [0, 0]; new MutationObserver(l => { for (const m of l) { window.__wrote[0]++; if (m.addedNodes[0]?.data === m.removedNodes[0]?.data) window.__wrote[1]++; } }).observe(document.querySelector('.rescue__read'), { childList: true, subtree: true }); });
  const run = ms => page.clock.runFor(ms), moved = (a, b) => Math.max(...a.map.map((v, i) => Math.abs(v - b.map[i]))), same = (a, b) => moved(a, b) < 1 && a.battery === b.battery && a.seen === b.seen, say = (...all) => JSON.stringify([...all.map(({ map, ...o }) => o), all.slice(1).map((v, i) => +moved(all[i], v).toFixed(2))]);
  await run(1500); const a = await read(); await run(1500); const b = await read();
  ok(a.label === 'Pause' && moved(a, b) > 1, `[${size}] Rescue Run flies by itself in view`, say(a, b));
  const wrote = await page.evaluate(() => window.__wrote);
  ok(wrote[0] > 1 && !wrote[1], `[${size}] a reading is written when it changes, never again as it stands`, `${wrote[0]} written, ${wrote[1]} of them for nothing`);
  await press('play'); const c = await read(); await run(2500); const d = await read();
  ok(c.label === 'Play' && same(c, d), `[${size}] Pause holds it`, say(c, d));
  await press('whole'); const e = await read(); await press('whole'); const f = await read();
  ok(e.whole === 'true' && moved(d, e) > 1 && f.whole === 'false' && same(d, f), `[${size}] Show the whole track shows all of it and hides it again`, say(d, e, f));
  await press('play'); await run(2500); const g = await read();
  ok(g.label === 'Pause' && moved(f, g) > 1, `[${size}] Play goes on from there`, say(f, g));
  await press('next'); await run(200); const h = await read();
  ok(h.label === 'Pause' && /^0 of \d/.test(h.done) && parseInt(h.battery) >= 98 && moved(g, h) > 1, `[${size}] New track begins on other ground`, say(g, h));
  let end = h; for (let i = 0; i < 16 && end.label !== 'Fly it again'; i++) { await run(10000); end = await read(); }
  const [, done, all] = /^(\d+) of (\d+)$/.exec(end.done) ?? [];
  ok(end.label === 'Fly it again' && done === all && new RegExp(`^All ${all} delivered`).test(end.said), `[${size}] the flight ends with every drop delivered, and says so`, say(end));
  await press('play'); await run(200); const again = await read();
  ok(again.label === 'Pause' && /^0 of/.test(again.done) && !again.said, `[${size}] Fly it again starts over`, say(again));
  ok(!page.errors.length, `[${size}] no errors on the way`, page.errors.join(' | ')); await ctx.close();
}));

// however fast the screen is, about sixty pictures a second are enough for a drone that moves a pixel or two in that time
if (groups.has('rescue') && CHROME) {
  const { ctx, page } = await open('desktop', { init: () => { window.__pictures = 0; const draw = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas.isConnected) window.__pictures++; return draw.apply(this, a); }; } }, `${base}?tier=none`);
  await page.evaluate(() => scrollTo({ top: document.querySelector('.rescue canvas').getBoundingClientRect().top + scrollY - 90, behavior: 'instant' })); await page.waitForTimeout(1500);
  const n = await page.evaluate(async () => { const n = window.__pictures, t = performance.now(); await new Promise(r => setTimeout(r, 2000)); return Math.round((window.__pictures - n) / (performance.now() - t) * 1000); });
  ok(n > 15 && n <= 80, 'Rescue Run draws sixty pictures a second, not all a fast screen could show', `${n} a second`); await ctx.close();
}

// The small copies the browser draws beforehand (ui/samples.ts): one of every kind they name, not while the page moves, nothing for a screen reader or the keyboard, and gone afterwards
if (groups.has('samples')) {
  const kinds = eval(/const KINDS = (\[[\s\S]*?\n\]);/.exec(fs.readFileSync(new URL('../src/ui/samples.ts', import.meta.url), 'utf8'))[1]);
  const init = () => { window.__samples = []; new MutationObserver(l => { for (const m of l) for (const a of m.addedNodes) if (a.className === 'samples') window.__samples.push({ copies: a.children.length, quiet: a.inert && a.getAttribute('aria-hidden') === 'true', ids: a.querySelectorAll('[id]').length }); }).observe(document, { childList: true, subtree: true }); };
  for (const size of ['desktop', 'phone']) {
    const { ctx, page } = await open(size, { init }, `${base}?tier=none`);
    const missing = await page.evaluate(k => k.flat().filter(s => !document.querySelector(s)), kinds);
    ok(!missing.length, `[${size}] every kind of sheet the samples name is on the page`, missing.join(' | '));
    await page.waitForFunction(n => window.__samples.length === n && !document.querySelector('.samples'), kinds.length + 1, { timeout: PATIENT }).catch(() => {});
    const s = await page.evaluate(() => ({ drawn: window.__samples, left: document.querySelectorAll('.samples').length }));
    ok(s.drawn.map(x => x.copies).join() === [...kinds.map(k => k.length), 1].join() && s.drawn.every(x => x.quiet && !x.ids) && !s.left && !page.errors.length, `[${size}] one of each is drawn, for nobody to notice, and taken away`, JSON.stringify({ ...s, errors: page.errors })); await ctx.close();
  }
  const { ctx, page } = await open('desktop', { init: `(${init})(); addEventListener('DOMContentLoaded', () => { const t0 = performance.now(), end = performance.now() + 4500; let down = 1; const step = () => { if (scrollY > 900) down = -1; else if (scrollY < 40) down = 1; scrollBy({ top: 9 * down, behavior: 'instant' }); if (performance.now() < end) requestAnimationFrame(step); else window.__still = window.__samples.length; }; requestAnimationFrame(step); });` }, `${base}?tier=none`);
  await page.waitForFunction(() => window.__still !== undefined, null, { timeout: PATIENT }); const moving = await page.evaluate(() => window.__still);
  await page.waitForFunction(n => window.__samples.length === n, kinds.length + 1, { timeout: PATIENT }).catch(() => {});
  ok(moving === 0 && await page.evaluate(() => window.__samples.length) === kinds.length + 1, 'whoever scrolls at once is not held up: the samples wait until the page stands still', `${moving} while it moved`); await ctx.close();
}

if (groups.has('motion')) {
  const { ctx, page } = await open('desktop', { reducedMotion: 'reduce' });
  await clickChapter(page, 'chapter-5'); await page.waitForTimeout(250);
  const g = await geometry(page, 'chapter-5');
  ok(landed(g) && g.focus, 'reduced motion: links jump straight to the heading', JSON.stringify(g));
  ok(await page.evaluate(() => !document.documentElement.classList.contains('lenis')), 'reduced motion: native scrolling');
  await page.waitForTimeout(1800);
  const s = await page.evaluate(() => ({ why: document.documentElement.dataset.landscape, world: performance.getEntriesByType('resource').some(e => /world-/.test(e.name)), still: [...document.querySelectorAll('.still')].some(i => +getComputedStyle(i).opacity > 0.5 && i.naturalWidth > 0) }));
  ok(s.why === 'motion' && !s.world && s.still, 'reduced motion: the stills, and the landscape is not even fetched', JSON.stringify(s));
  // who asks for the landscape all the same gets it
  await page.locator('.band__tools [data-picture]').click(); await page.locator('.picture input[value="full"]').check();
  await page.waitForFunction(() => document.documentElement.classList.contains('world-live'), null, { timeout: 40000 }).catch(() => {});
  ok(await page.evaluate(() => document.documentElement.classList.contains('world-live')) && !page.errors.length, 'reduced motion: Full cinematic is still the visitor’s to choose', page.errors.join(' | '));
  await ctx.close();
}

// Back and Forward bring back the place and the focus together: the next Tab goes on from what is on the screen
if (groups.has('focus')) for (const size of ['desktop', 'phone']) {
  const { ctx, page } = await open(size, {}, `${base}?tier=none`);
  const where = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { in: e.closest('main > section')?.id || e.closest('header, footer')?.className || e.tagName, what: (e.id || e.textContent).trim().slice(0, 40), seen: r.bottom > 0 && r.top < innerHeight, y: Math.round(scrollY) }; });
  await clickChapter(page, 'chapter-3'); await arrive(page, 'chapter-3');
  await clickChapter(page, 'chapter-4'); await arrive(page, 'chapter-4');
  await page.goBack(); await settle(page);
  const back = await where(); await page.keyboard.press('Tab'); await settle(page); const next = await where();
  ok(back.in === 'chapter-3' && back.seen && next.in === 'chapter-3' && next.seen && next.y >= back.y, `[${size}] after Back, Tab goes on inside the chapter one is back in`, JSON.stringify({ back, next }));
  await page.goForward(); await settle(page);
  const fwd = await where(); await page.keyboard.press('Tab'); await settle(page); const on = await where();
  ok(fwd.in === 'chapter-4' && fwd.seen && on.in === 'chapter-4' && on.seen && on.y >= fwd.y, `[${size}] after Forward too`, JSON.stringify({ fwd, on }));
  // a link inside the story: Back returns to the link itself
  await page.goto(`${base}?tier=none`, { waitUntil: 'load' }); await page.waitForFunction(() => document.documentElement.classList.contains('is-laid-out')); await page.waitForTimeout(200);
  const link = page.locator('#brief a[href="#chapter-3"]').first(); await link.scrollIntoViewIfNeeded(); await link.focus(); await page.keyboard.press('Enter'); await arrive(page, 'chapter-3');
  await page.goBack(); await settle(page);
  ok(await page.evaluate(() => { const e = document.activeElement; return e.matches('#brief a[href="#chapter-3"]') && e.getBoundingClientRect().top > 0 && e.getBoundingClientRect().bottom < innerHeight; }), `[${size}] Back returns to the very link that led away`, JSON.stringify(await where()));
  // who had read on past the heading comes back to that very line, not to the heading, and Tab goes on from there
  if (size === 'desktop') {
    const go = async id => { await page.locator(`.chapters__list a[href="#${id}"]`).focus(); await page.keyboard.press('Enter'); await arrive(page, id); };
    await go('chapter-2'); await page.evaluate(() => scrollBy({ top: 760, behavior: 'instant' })); await settle(page); const left = await where();
    await go('chapter-5'); await page.goBack(); await settle(page); await page.waitForTimeout(300); const back = await where();
    await page.keyboard.press('Tab'); await settle(page); const next = await where();
    ok(Math.abs(back.y - left.y) < 4 && back.in === 'chapter-2' && back.seen && (!LINKS || next.in === 'chapter-2' && next.seen && Math.abs(next.y - left.y) < 620), `[${size}] Back by keyboard keeps the line one was reading`, JSON.stringify({ left, back, next }));
    // a control without a name of its own is found again, also when headings before it have taken the focus in the meantime
    await go('chapter-6'); const last = page.locator('#chapter-6 a[href]:not([id])').last(); await last.evaluate(e => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.focus({ preventScroll: true }); }); await settle(page); await page.waitForTimeout(200);
    await go('chapter-1'); await page.evaluate(() => document.querySelectorAll('#chapter-6 :is(h3, h4)').forEach(h => h.setAttribute('tabindex', '-1'))); await page.goBack(); await settle(page); await page.waitForTimeout(300);
    ok(await last.evaluate(e => e === document.activeElement), `[${size}] and the very control one was on`, JSON.stringify(await where()));
  }
  // an interrupted jump: the visitor scrolls on, nothing pulls the page back
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await settle(page);
  if (size === 'desktop') {
    await clickChapter(page, 'chapter-2'); await page.waitForTimeout(90); await page.mouse.move(700, 450); await page.mouse.wheel(0, 700); await settle(page);
    const y = await page.evaluate(() => scrollY); await page.waitForTimeout(900);
    ok(Math.abs(await page.evaluate(() => scrollY) - y) < 2, 'a visitor who scrolls during a jump keeps the page', String(y));
  }
  // keyboard only, right after the page appears
  await page.goto('about:blank'); await page.goto(`${base}?tier=none#chapter-6`, { waitUntil: 'load' }); await settle(page); await page.waitForTimeout(400);
  const direct = await where(); await page.keyboard.press('Tab'); await settle(page); const then = await where();
  ok(direct.in === 'chapter-6' && direct.seen && (!LINKS || then.in === 'chapter-6' && then.seen), `[${size}] a direct link takes the focus along`, JSON.stringify({ direct, then }));
  // an address edited by hand is a journey of its own, with its own way back
  await page.evaluate(() => { location.hash = '#chapter-2'; }); await settle(page); const typed = await where();
  await page.goBack(); await settle(page); const before = await where();
  ok(typed.in === 'chapter-2' && before.in === then.in && Math.abs(before.y - then.y) < 80, `[${size}] so does an address edited by hand, and Back undoes it`, JSON.stringify({ typed, before }));
  await ctx.close();
}

// the results have complete names, whatever the picture shows: Chrome once offered "of 11 teams at HAICK 2026"
if (groups.has('names')) for (const [name, extra, query, live] of [['with the landscape', {}, '?tier=low', true], ['without WebGL', {}, '?tier=none', false], ['with reduced motion', { reducedMotion: 'reduce' }, '', false]]) {
  const { ctx, page } = await open('desktop', extra, base + query);
  if (live) await page.waitForFunction(() => document.documentElement.classList.contains('world-live'), null, { timeout: 40000 });
  const want = [['Second of 22 teams at EXAI 2026', 'chapter-4'], ['First of 11 teams at HAICK 2026', 'chapter-5']], got = [];
  for (const [heading, id] of want) { await jumpTo(page, id); got.push(await page.getByRole('heading', { name: heading, exact: true, level: 3 }).count()); }
  ok(got.join() === '1,1', `the result headings are complete ${name}`, got.join());
  await ctx.close();
}

// the wanted poster up close: by keyboard and by finger, and back to where one was
if (groups.has('closeup')) {
  const print = page => page.evaluate(() => performance.getEntriesByType('resource').map(e => e.name.split('/').pop()).filter(n => /^print/.test(n)));
  const state = page => page.evaluate(() => { const d = document.querySelector('dialog.viewer'), s = d?.querySelector('.viewer__sheet')?.getBoundingClientRect(), a = document.activeElement; return { open: !!d?.open, focus: a.getAttribute('aria-label') || a.textContent.trim().slice(0, 40), inside: !!a.closest('dialog.viewer'), size: d?.querySelector('.viewer__size')?.textContent, whole: !!s && s.left >= 0 && s.right <= innerWidth && s.top >= 0 && s.bottom <= innerHeight, wide: s && Math.round(s.width) }; });
  for (const size of ['desktop', 'phone', 'landscape']) {
    const { ctx, page } = await open(size, {}, `${base}?tier=none`), look = page.locator('.poster__look');
    await look.scrollIntoViewIfNeeded(); await settle(page);
    let y = await page.evaluate(() => scrollY); const r = await look.boundingBox();
    ok(r.height >= 40 && r.x >= 0 && r.x + r.width <= SIZES[size].viewport.width, `[${size}] the button to the close look is there and large enough`, JSON.stringify(r));
    if (size === 'desktop') {
      // the poster is held in the window: a button that ends inside the page's scroll margin pulled the page along by 2 px, in Safari with every focus
      const over = await page.evaluate(() => Math.round(document.querySelector('.poster__look').getBoundingClientRect().bottom - innerHeight + parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom)));
      ok(over <= 0, 'the button under the poster ends above the scroll margin', `${over} px`);
      await look.focus(); await settle(page); y = await page.evaluate(() => scrollY); await page.keyboard.press('Enter');
    } else await look.tap();          // (the browser moves a focused button clear of the bands)
    await page.waitForSelector('.viewer__sheet.is-in', { timeout: 8000 }); await page.waitForTimeout(350);
    const a = await state(page); ok(a.open && a.focus === 'Close' && a.whole && a.size === 'All of it', `[${size}] it shows the whole sheet, and Close is the first thing to press`, JSON.stringify(a));
    if (size === 'desktop') {
      const stops = []; for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); stops.push((await state(page)).inside); }
      await page.keyboard.press('+'); const b = await state(page); await page.keyboard.press('0'); const c = await state(page);
      ok(stops.filter(Boolean).length >= 5 && b.wide > a.wide * 1.3 && c.wide === a.wide, 'the keyboard stays in it, + and 0 change its size', JSON.stringify({ stops, b, c }));
      await page.keyboard.press('Escape');
    } else {
      await page.locator('.viewer__sheet').tap({ position: { x: 60, y: 90 } }); await page.waitForTimeout(250); const b = await state(page);
      ok(b.wide > a.wide * 1.3, `[${size}] a tap looks closer`, JSON.stringify(b));
      await page.getByRole('button', { name: 'Close', exact: true }).tap();
    }
    await page.waitForTimeout(250); const z = await state(page), back = await page.evaluate(() => ({ y: scrollY, button: document.activeElement.matches('.poster__look') }));
    ok(!z.open && back.button && Math.abs(back.y - y) < 2 && !page.errors.length, `[${size}] closing leads back to the button, and the page has not moved`, JSON.stringify({ z, back, y, errors: page.errors }));
    await ctx.close();
  }
  // one print is enough: with the landscape only the board's own ink is fetched, and the large print never before somebody asks for it
  const { ctx, page } = await open('desktop', {}, `${base}?tier=low`);
  await page.waitForFunction(() => document.documentElement.classList.contains('world-live') && !window.__world.stats.busy, null, { timeout: PATIENT });
  // ridden there, not cut: who arrives before the board has its print sees the flat one, and has to
  await page.evaluate(async () => { const to = document.querySelector('.poster').getBoundingClientRect().top + scrollY - 200; for (let y = scrollY; y < to; y += 40) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 40)); } });
  await page.waitForFunction(() => document.documentElement.classList.contains('poster-live'), null, { timeout: PATIENT }).catch(() => {}); await page.waitForTimeout(900);
  const got = await print(page); ok(!got.length && await page.evaluate(() => document.documentElement.classList.contains('poster-live')), 'with the landscape the flat print is not fetched as well', got.join());
  await ctx.close();
}

// whatever the page is still busy with, what somebody looks at stays where it is
if (groups.has('steady')) {
  // and before there is a first picture nothing may ask where things stand: the answer lays the whole opening out in the middle of the script (a tenth of a second on a slow computer)
  for (const size of ['desktop', 'phone']) {
    const { ctx, page } = await open(size, { init: () => {
      window.__asked = []; const note = what => { if (!document.documentElement.hasAttribute('data-painted')) window.__asked.push(`${what} ${(new Error().stack || '').split('\n').slice(2, 5).map(l => l.trim().split('/').pop()).join(' < ')}`); };
      const get = (o, k) => { for (let p = o; p; p = Object.getPrototypeOf(p)) { const d = Object.getOwnPropertyDescriptor(p, k); if (d?.get) { Object.defineProperty(p, k, { ...d, get() { note(k); return d.get.call(this); } }); return; } } };
      const call = (o, k) => { const f = o[k]; o[k] = function (...a) { note(k); return f.apply(this, a); }; };
      for (const k of ['scrollX', 'scrollY', 'pageXOffset', 'pageYOffset']) get(window, k);
      for (const k of ['clientWidth', 'clientHeight', 'clientTop', 'clientLeft', 'scrollWidth', 'scrollHeight', 'scrollTop', 'scrollLeft']) get(Element.prototype, k);
      for (const k of ['offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'offsetParent', 'innerText']) get(HTMLElement.prototype, k);
      for (const k of ['getBoundingClientRect', 'getClientRects', 'scrollIntoView', 'checkVisibility']) call(Element.prototype, k);
      call(Range.prototype, 'getBoundingClientRect'); call(Range.prototype, 'getClientRects'); call(Document.prototype, 'elementFromPoint'); call(window, 'scrollTo'); call(window, 'scrollBy');
    } });
    const asked = await page.evaluate(() => window.__asked);
    ok(!asked.length && await page.evaluate(() => document.documentElement.hasAttribute('data-painted')), `[${size}] nothing is measured before the first picture`, asked.slice(0, 4).join(' | ')); await ctx.close();
  }
  // what counts is where it stands when a picture is shown, and asking for it must not lay the page out in between: an observer is told with every picture
  const watch = (page, sel, ms) => page.evaluate(([s, ms]) => new Promise(done => {
    const e = document.querySelector(s), t0 = performance.now(), seen = [], more = top => { seen.push(Math.round(top)); return performance.now() - t0 < ms; }, end = () => done([Math.min(...seen), Math.max(...seen)]);
    const io = new IntersectionObserver(es => { io.disconnect(); if (!e.checkVisibility({ contentVisibilityAuto: true }) || more(es.at(-1).boundingClientRect.top)) { requestAnimationFrame(() => {}); io.observe(e); } else end(); }); io.observe(e);          // (a chapter that is still folded shows nothing of it)
  }), [sel, ms]);
  for (const size of ['desktop', 'phone', 'landscape']) {
    const ctx = await browser.newContext(SIZES[size]), page = await ctx.newPage(), moved = [];
    for (const [sel, wait] of [['#chapter-5 .beat', 0], ['#epilogue', 0], ['#chapter-3 .chapter__title', 120], ['#chapter-4 .chapter__title', 0]]) {
      await page.goto(`${base}?tier=none`, { waitUntil: 'load' }); await page.waitForTimeout(wait);                  // most chapters are not laid out yet
      await page.evaluate(s => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY, behavior: 'instant' }), sel);
      const [lo, hi] = await watch(page, sel, 1800); if (hi - lo > 3) moved.push(`${sel}: ${lo} to ${hi}`);
    }
    ok(!moved.length, `[${size}] a jump right after loading stays where it went while the page is laid out`, moved.join(' | '));
    await ctx.close();
  }
  // whoever loads the page again finds it where they left it
  for (const size of ['desktop', 'phone']) {
    const { ctx, page } = await open(size, {}, `${base}?tier=none`); await page.evaluate(() => scrollTo({ top: document.querySelector('#chapter-3 .chapter__title').getBoundingClientRect().top + scrollY + 700, behavior: 'instant' })); await settle(page); await page.waitForTimeout(400);
    const at = () => page.evaluate(() => { const e = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).find(e => e.closest('main > section')); return { in: e?.closest('main > section').id, top: Math.round(document.querySelector('#chapter-3 .chapter__title').getBoundingClientRect().top) }; });
    const was = await at(); await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => document.documentElement.classList.contains('is-laid-out'), null, { timeout: 8000 }).catch(() => {}); await settle(page); const now = await at();
    ok(was.in === 'chapter-3' && now.in === 'chapter-3' && Math.abs(now.top - was.top) < 4, `[${size}] loading the page again leads back to the same place`, JSON.stringify({ was, now })); await ctx.close();
  }
  // chapters above and below get shorter in one go, and the browser cuts the position off at the new end of the page: the place is found again from where the visitor was, not from the cut
  {
    const { ctx, page } = await open('landscape', {}, `${base}?tier=none`);
    const r = await page.evaluate(async () => {
      const P = window.__page, e = document.querySelector('#epilogue'), credits = document.querySelector('.credits').style, pictures = async () => { for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => setTimeout(r, 0)); }, tall = (part, h) => { const s = document.querySelector(part).style; s.height = h; s.minHeight = h && '0'; s.overflow = h && 'clip'; }, top = () => Math.round(e.getBoundingClientRect().top);
      P.settled = false; document.documentElement.classList.replace('is-laid-out', 'is-unfolding');            // as long as the page is being laid out it keeps the place itself
      scrollTo({ top: e.getBoundingClientRect().top + scrollY, behavior: 'instant' }); await pictures(); P.read(); const was = top();
      tall('#chapter-1', '300px'); tall('#chapter-6', '300px'); tall('#epilogue', '420px'); await pictures(); const shorter = top();
      tall('#epilogue', '20px'); credits.cssText = 'height: 0; min-height: 0; padding: 0; margin: 0; overflow: clip'; await pictures(); const short = { top: top(), end: Math.round(document.documentElement.scrollHeight - innerHeight - scrollY) };          // now there is not enough page left to bring it to the top
      tall('#epilogue', ''); credits.cssText = ''; await pictures(); const again = top();
      return { was, shorter, short, again };
    });
    ok(Math.abs(r.was) < 2 && Math.abs(r.shorter) < 2 && r.short.top > 20 && r.short.end < 2 && Math.abs(r.again) < 2, 'a page that gets shorter than the place somebody is at finds it again', JSON.stringify(r)); await ctx.close();
  }
  // a chapter above has changed, the page has not noticed yet, and somebody is put somewhere (by the browser's search, a focus): that place is right already. A step of their own is not: it starts from what they saw
  {
    const { ctx, page } = await open('phone', {}, `${base}?tier=none`);
    const r = await page.evaluate(async () => {
      const P = window.__page, e = document.querySelector('#chapter-3 .chapter__title'), top = () => Math.round(e.getBoundingClientRect().top), pictures = async () => { for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => setTimeout(r, 0)); };
      const style = document.querySelector('#chapter-1').style, tall = h => { style.height = h; style.minHeight = h && '0'; style.overflow = h && 'clip'; };
      P.settled = false; document.documentElement.classList.replace('is-laid-out', 'is-unfolding'); scrollTo({ top: 0, behavior: 'instant' }); await pictures(); P.read();
      tall('900px'); scrollTo({ top: e.getBoundingClientRect().top + scrollY, behavior: 'instant' }); await pictures(); const put = top();
      tall('700px'); scrollBy({ top: 40, behavior: 'instant' }); await pictures(); const step = top();
      return { put, step };
    });
    ok(Math.abs(r.put) < 3 && Math.abs(r.step + 40) < 3, 'a jump into a page that has just changed ends where it was aimed at, and a step goes on from what was seen', JSON.stringify(r)); await ctx.close();
  }
  // on a slow line the words can be read, and scrolled, before the script is there. When it comes it lays the page out, deals the cards and may switch to the held shots: under somebody's eyes
  await Promise.all([['phone', 'light'], ['desktop', 'light'], ['phone', 'auto']].map(async ([size, choice]) => {
    const moved = [], held = [];
    for (const sel of ['#chapter-3 .chapter__title', '#chapter-4 .chapter__title', '#chapter-5 .case', '#chapter-6 .chapter__title']) {
      const ctx = await browser.newContext(SIZES[size]), page = await ctx.newPage(); await ctx.addInitScript(c => localStorage.setItem('landscape', c), choice);
      let come; const late = new Promise(r => { come = r; }); await page.route(/assets\/main-[^/]*\.js$/, async r => { await late; await r.continue(); });
      await page.goto(base, { waitUntil: 'commit' }); await page.waitForFunction(() => document.querySelector('.credits') && performance.getEntriesByType('paint').length, null, { timeout: PATIENT }); await page.waitForTimeout(150);
      const top = () => page.evaluate(s => Math.round(document.querySelector(s).getBoundingClientRect().top), sel);
      await page.evaluate(s => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY - 90, behavior: 'instant' }), sel); await page.waitForTimeout(300); const was = await top();
      if (await page.evaluate(() => !!window.__page)) held.push(sel); come();
      await page.waitForFunction(() => document.documentElement.classList.contains('is-laid-out'), null, { timeout: PATIENT }); await page.waitForTimeout(400);
      const now = await top(); if (Math.abs(now - was) > 3) moved.push(`${sel}: ${was} to ${now}`); await ctx.close();
    }
    ok(!moved.length && !held.length, `[${size}, ${choice === 'auto' ? 'Automatic' : 'Lightweight'}] a script that comes late does not move what is being read`, [...moved, ...held.map(s => `${s}: the script was there already`)].join(' | '));
  }));
  // from the ride to the still pictures and back in the middle of a chapter: a held shot is longer than a still one, and the open country before it is too
  for (const places of [[['desktop', '#chapter-5 .case', 200], ['phone', '#chapter-5 .case', 120], ['desktop', '#chapter-6 .chapter__title', 200]], [['desktop', '#chapter-5 .chapter__title', 100], ['phone', '#chapter-4 .chapter__title', 24]]]) await Promise.all(places.map(async ([size, sel, above]) => {
    const { ctx, page } = await open(size, {}, `${base}?tier=low`);          // (a fixed level: three landscapes at once are too slow for Firefox, and one of them would rightly give up)
    await page.evaluate(([s, a]) => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY - a, behavior: 'instant' }), [sel, above]);
    await alive(page); await page.waitForTimeout(700);
    const at = () => page.evaluate(s => ({ top: Math.round(document.querySelector(s).getBoundingClientRect().top), page: document.documentElement.scrollHeight }), sel), pick = async v => { await page.evaluate(v => { const i = document.querySelector(`.picture input[value="${v}"]`); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); }, v); await page.waitForTimeout(700); };
    const live = await at(); await pick('light'); const still = await at(); await pick('auto'); const again = await at();
    ok(Math.abs(still.top - live.top) < 4 && Math.abs(again.top - live.top) < 4 && still.page < live.page, `[${size}] Lightweight and back keeps the place at ${sel}`, JSON.stringify({ live, still, again }));
    await ctx.close();
  }));
}

// the landscape gives up, or comes, while the page is on its way somewhere: 1,400 px appear or vanish above the visitor, and the movement ends where it would have ended
if (groups.has('glide')) {
  const { ctx, page } = await open('desktop', { init: () => localStorage.setItem('landscape', 'light') });
  const pick = v => page.evaluate(v => { const i = document.querySelector(`.picture input[value="${v}"]`); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); }, v), tall = () => page.evaluate(() => document.documentElement.scrollHeight);
  const card = '#chapter-5 [role=tab]:nth-of-type(2)', title = '#chapter-5 .chapter__title', top = s => page.evaluate(s => document.querySelector(s).getBoundingClientRect().top, s);
  const stand = async (s, at) => { await page.evaluate(([s, at]) => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY - at, behavior: 'instant' }), [s, at]); await settle(page); };
  const ways = {
    'a card that was pressed': { mark: card, at: 420, before: () => page.evaluate(() => document.querySelector('#chapter-5 [role=tab]').click()), go: () => page.evaluate(s => document.querySelector(s).click(), card) },
    'a link': { mark: title, at: -560, go: () => page.evaluate(() => document.querySelector('.chapters__list a[href="#chapter-5"]').click()) },
    'the wheel': { mark: card, at: 640, go: async () => { await page.mouse.move(700, 450); await page.mouse.wheel(0, 500); } },
  };
  for (const [name, w] of Object.entries(ways)) {
    const end = [], grown = [];
    for (const change of [false, true]) {
      await w.before?.(); await settle(page); await stand(w.mark, w.at); const from = await top(w.mark), high = await tall(); await w.go(); await page.waitForTimeout(110);
      if (change) await pick('auto'); await settle(page); await page.waitForTimeout(200); end.push([Math.round(from), Math.round(await top(w.mark))]); grown.push(await tall() - high);
    }
    const free = await page.evaluate(() => !window.__page.steered()); await pick('light'); await settle(page);
    ok(Math.abs(end[0][1] - end[1][1]) <= 4 && Math.abs(end[0][1] - end[0][0]) > 30 && grown[1] > 700 && free, `the page changes its length while ${name} moves it: it arrives where it was going`, JSON.stringify({ end, grown, free }));
  }
  ok(!page.errors.length, 'no errors on the way', page.errors.join(' | ')); await ctx.close();
}

// without a moving camera a result simply stands there: the picture of its sign, the words beside or under it, no held shot to scroll through
if (groups.has('results')) await Promise.all([['desktop', '?tier=none', {}], ['phone', '?tier=none', {}], ['landscape', '?tier=none', {}], ['tablet', '', { reducedMotion: 'reduce' }]].map(async ([size, query, extra]) => {
  const { ctx, page } = await open(size, extra, base + query), bad = [];
  for (const beat of ['.beat--second', '.beat--first']) {
    await page.evaluate(s => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY, behavior: 'instant' }), beat);
    await page.waitForFunction(s => document.querySelector(s).classList.contains('has-pic'), beat, { timeout: 6000 }).catch(() => {}); await settle(page);
    const r = await page.evaluate(s => {
      const b = document.querySelector(s), i = b.querySelector('.beat__pic img'), pic = i.getBoundingClientRect(), sign = b.querySelector('.beat__sign').getBoundingClientRect(), h = b.querySelector('h3').getBoundingClientRect();
      return { still: document.documentElement.classList.contains('is-still'), loaded: i.naturalWidth > 0, covers: pic.width > sign.width && pic.left < sign.left + sign.width / 2 && pic.right > sign.left + sign.width / 2 && pic.top < sign.top + sign.height / 2 && pic.bottom > sign.top + sign.height / 2, shown: sign.height > 60 && sign.bottom < innerHeight * 1.02, heading: Math.round(h.top), inWindow: h.top >= 0 && h.top < innerHeight * 1.05, screens: +(b.offsetHeight / innerHeight).toFixed(2), wide: document.documentElement.scrollWidth <= innerWidth + 1 };
    }, beat);
    if (!r.still || !r.loaded || !r.covers || !r.shown || !r.wide || r.screens > (size === 'landscape' ? 2.6 : 1.9)) bad.push(`${beat} ${JSON.stringify(r)}`);
  }
  ok(!bad.length && !page.errors.length, `[${size}${query ? '' : ', reduced motion'}] both results stand in a picture of their sign, without a held shot`, bad.join(' | '));
  await ctx.close();
}));

// every chapter's title can be read at once, and nothing is wider than the window
if (groups.has('sizes')) await Promise.all([[320, 568], [360, 640], [390, 844], [430, 932], [568, 320], [640, 360], [844, 390], [768, 1024], [1024, 768], [1366, 768]].map(async ([width, height]) => {
  const phone = Math.min(width, height) < 500, ctx = await browser.newContext({ viewport: { width, height }, hasTouch: phone, ...(engine === 'firefox' ? {} : { isMobile: phone }) }), page = await ctx.newPage(), bad = [];
  await page.goto(`${base}?tier=none`, { waitUntil: 'load' }); await page.waitForFunction(() => document.documentElement.classList.contains('is-laid-out'), null, { timeout: 8000 }).catch(() => {});
  for (const id of IDS) {
    const r = await page.evaluate(id => { const t = document.querySelector(`#${id} .chapter__title`), range = document.createRange(); range.selectNodeContents(t); const b = range.getBoundingClientRect(), band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--band')) || 0; return { tall: Math.round(b.height), room: Math.round(innerHeight - band * 2), left: Math.round(b.left), right: Math.round(b.right) }; }, id);
    if (r.tall > r.room || r.left < 0 || r.right > width) bad.push(`${id} ${JSON.stringify(r)}`);
  }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth); if (wide > width + 1) bad.push(`the page is ${wide} px wide`);
  // nor does a line run out of the sheet, card or plate it stands on (a model's name once ran over the rim of its plate)
  bad.push(...await page.evaluate(() => {
    const out = new Set(), boxes = '.slip, .plate, .works, .sheet > div, .felt, .note, .tally, .case, .casefile, .thing, .telegram, .paper, .pocket, .roll, .papers li, .proof, .beat__pin, .prologue__foot, .campfire, .credits';
    for (const box of document.querySelectorAll(boxes)) {
      const cs = getComputedStyle(box), r = box.getBoundingClientRect(); if (!r.width || cs.visibility === 'hidden' || /auto|scroll/.test(cs.overflowX)) continue;
      const right = r.right - parseFloat(cs.paddingRight) + 2, left = r.left + parseFloat(cs.paddingLeft) - 2, walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const n = walk.currentNode, el = n.parentElement; if (!n.textContent.trim() || el.closest(boxes) !== box || el.closest('svg, .note__index') || !el.checkVisibility({ visibilityProperty: true })) continue;
        let q = el, aside = false; while (q !== box) { const s = getComputedStyle(q); if (/auto|scroll|hidden|clip/.test(s.overflowX) || s.position === 'absolute') aside = true; q = q.parentElement; } if (aside) continue;
        const range = document.createRange(); range.selectNodeContents(n); for (const b of range.getClientRects()) if (b.width > 1 && (b.right > right || b.left < left)) { out.add(`${box.className.split(' ')[0]}: "${n.textContent.trim().slice(0, 40)}" is ${Math.round(Math.max(b.right - right, left - b.left))} px outside`); break; }
      }
    }
    return [...out];
  }));
  ok(!bad.length, `[${width}×${height}] every title fits the window, no line runs out of its sheet, and the page not out of the window`, bad.join(' | '));
  await ctx.close();
}));

// back from the sign in the pond to the road: between the palms, never through one (a trunk once passed 80 cm from the eye)
if (groups.has('walk')) await Promise.all([['1440×900', 1440, 900], ['1920×1080', 1920, 1080], ['1024×768', 1024, 768], ['768×1024', 768, 1024], ['390×844', 390, 844]].map(async ([name, width, height]) => {
  const { ctx, page } = await open('desktop', { viewport: { width, height } }, `${base}?tier=low`);
  await page.evaluate(() => dispatchEvent(new Event('scroll'))); await alive(page);
  await page.evaluate(() => scrollTo({ top: document.querySelector('.beat--first').getBoundingClientRect().top + scrollY + 60, behavior: 'instant' }));
  await page.waitForFunction(() => window.__world.stage.stands.first, null, { timeout: 30000 });
  const near = await page.evaluate(async () => {
    const W = window.__world, frame = () => new Promise(r => requestAnimationFrame(r)), palms = W.stage.palms, beat = document.querySelector('.beat--first'), top = beat.getBoundingClientRect().top + scrollY; let best = [1e9];
    for (let y = top; y < top + beat.offsetHeight + innerHeight * 1.6; y += 40) {
      scrollTo({ top: y, behavior: 'instant' }); await frame(); await frame(); W.snap(W.target); W.update(0.001); const c = W.camera.position;
      for (const [x, z] of palms) { const d = Math.hypot(c.x - x, c.z - z); if (d < best[0]) best = [+d.toFixed(2), Math.round(y - top)]; }
    }
    return { best, n: palms.length };
  });
  ok(near.n > 10 && near.best[0] > 3, `[${name}] the way back from the sign keeps clear of the palms`, JSON.stringify(near)); await ctx.close();
}));

// a button under the pointer or in focus can still be read: the résumé button once went dark red on red
if (groups.has('hover')) for (const path of ['?tier=none', 'ledger.html']) {
  const { ctx, page } = await open('desktop', {}, base + path);
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  const n = await page.evaluate(() => { const all = [...document.querySelectorAll('a, button')].filter(e => e.offsetParent && getComputedStyle(e).visibility === 'visible' && !e.closest('.skip')); all.forEach((e, i) => e.setAttribute('data-i', i)); return all.length; });
  const read = i => page.evaluate(i => {
    const e = document.querySelector(`[data-i="${i}"]`), parts = s => { const m = s.match(/[\d.]+/g).map(Number); return m.length > 3 ? m : [...m, 1]; }, lum = c => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    let worst = 99; for (const k of [e, ...e.querySelectorAll('*')].filter(k => [...k.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))) {
      let q = k, ground = null; while (q && !ground) { const c = parts(getComputedStyle(q).backgroundColor); if (c[3] > 0.85) ground = c; q = q === e ? null : q.parentElement; }
      if (ground) { const a = lum(parts(getComputedStyle(k).color)), z = lum(ground); worst = Math.min(worst, (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)); }
    }
    return { worst, name: (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40) };
  }, i), bad = []; let grounds = 0;
  for (let i = 0; i < n; i++) {
    const e = page.locator(`[data-i="${i}"]`); try { await e.scrollIntoViewIfNeeded({ timeout: 1500 }); await e.hover({ timeout: 1500, force: true }); } catch { continue; }
    const h = await read(i); if (h.worst < 99) grounds++; if (h.worst < 4.5) bad.push(`"${h.name}" under the pointer ${h.worst.toFixed(2)}`);
    await e.focus(); const f = await read(i); if (f.worst < 4.5) bad.push(`"${f.name}" in focus ${f.worst.toFixed(2)}`);
  }
  ok(grounds > (path === 'ledger.html' ? 0 : 12) && !bad.length, `[${path === 'ledger.html' ? 'résumé' : 'story'}] every button can be read under the pointer and in focus`, `${grounds} buttons; ${bad.join(' | ')}`);
  await ctx.close();
}

// the band: numerals stand still under the pointer, and every one says where it leads
if (groups.has('band')) {
  for (const width of [1440, 1239, 1024]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } }), page = await ctx.newPage();
    await page.goto(`${base}?tier=none`, { waitUntil: 'load' }); await page.waitForTimeout(700);
    const xs = () => page.evaluate(() => [...document.querySelectorAll('.chapters__list a, .band__link, .band__tools button')].filter(a => a.offsetParent).map(a => { const r = a.getBoundingClientRect(); return [r.left, r.width]; }).flat());
    const before = await xs(), moved = [], quiet = [];
    for (let i = 0; i < 7; i++) {
      const a = page.locator('.chapters__list a').nth(i), how = i % 2 ? a.focus() : a.hover(); await how; if (i % 2) await page.keyboard.press('Shift'); await page.waitForTimeout(pause(320));
      const now = await xs(); if (now.some((x, k) => Math.abs(x - before[k]) > 0.5)) moved.push(i);
      const t = await a.locator('.chapters__t').evaluate(e => { const r = e.getBoundingClientRect(); return { o: +getComputedStyle(e).opacity, in: r.left >= 0 && r.right <= innerWidth && r.top > 0, w: r.width }; });
      if (!(i % 2) && (t.o < 0.99 || !t.in || t.w < 40)) quiet.push(i);
    }
    ok(!moved.length, `[${width}] no item of the navigation moves under pointer or focus`, moved.join());
    ok(!quiet.length, `[${width}] every numeral shows its chapter's name on hover`, quiet.join());
    await ctx.close();
  }
  const { ctx, page } = await open('desktop', {}, `${base}?tier=none`);
  // the keyboard shows the same names
  await page.locator('.wordmark').focus(); await page.keyboard.press('Tab'); if (!LINKS) await page.locator('.chapters__list a').first().focus(); await page.waitForTimeout(pause(300));
  ok(await page.evaluate(() => { const t = document.activeElement.querySelector('.chapters__t'); return !!t && +getComputedStyle(t).opacity > 0.99; }), 'the keyboard shows the names too');
  // far jumps are cuts, not journeys
  const took = [9999, 9999, 9999];                                                              // the better of two rounds: other tests are running beside this one
  for (let i = 0; i < 6; i++) {
    const id = ['epilogue', 'chapter-1', 'chapter-5'][i % 3];
    took[i % 3] = Math.min(took[i % 3], await page.evaluate(id => new Promise(done => {
      const t0 = performance.now(); document.querySelector(`.chapters__list a[href="#${id}"]`).click();
      let y = -1, still = t0; const step = () => { const n = performance.now(); if (Math.abs(scrollY - y) > 0.5) { y = scrollY; still = n; } if (n - still > 220) done(Math.round(still - t0)); else requestAnimationFrame(step); }; requestAnimationFrame(step);
    }), id)); await page.waitForTimeout(150);
  }
  ok(took.every(t => t < pause(700)), 'a jump to any chapter is over within 0.7 s', took.join(' ms, ') + ' ms');
  // the landscape sheet: keyboard, Escape, the focus comes back
  const button = page.locator('.band__tools [data-picture]'); await button.focus(); await page.keyboard.press('Enter');
  const a = await page.evaluate(() => ({ open: !document.getElementById('picture').hidden, focus: document.activeElement.value, exp: document.querySelector('.band__tools [data-picture]').getAttribute('aria-expanded') }));
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  const chosen = await page.evaluate(() => ({ v: document.activeElement.value, kept: localStorage.getItem('landscape'), now: document.querySelector('.picture__now').textContent }));
  await page.keyboard.press('Escape');
  const z = await page.evaluate(() => ({ open: !document.getElementById('picture').hidden, back: document.activeElement.matches('.band__tools [data-picture]') }));
  ok(a.open && a.focus === 'auto' && a.exp === 'true' && chosen.v === 'light' && chosen.kept === 'light' && /still pictures/.test(chosen.now) && !z.open && z.back, 'the landscape sheet works from the keyboard and gives the focus back', JSON.stringify({ a, chosen, z }));
  await ctx.close();
}

// the landscape is only fetched by those who came for it
if (groups.has('starts')) {
  const watched = async (size, extra, url, act) => {
    const { ctx, page } = await open(size, extra, url); await page.waitForTimeout(400); if (act) await act(page); await page.waitForTimeout(2600);
    const r = await page.evaluate(() => ({ why: document.documentElement.dataset.landscape ?? 'waiting', got: performance.getEntriesByType('resource').some(e => /world-/.test(e.name)) })); await ctx.close(); return r;
  };
  const touch = async page => { await page.touchscreen.tap(200, 400); await page.evaluate(() => scrollBy(0, 160)); };
  const saver = () => { Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' } }); };
  const light = () => localStorage.setItem('landscape', 'light'), full = () => localStorage.setItem('landscape', 'full');
  const [tap, brief, reach, save, lite, whole, short] = await Promise.all([
    watched('phone', {}, base, touch),
    watched('phone', {}, base, p => p.locator('#prologue a[href="#brief"]').click()),
    watched('phone', {}, base, p => p.locator('#prologue a[href="#chapter-1"]').first().click()),
    watched('desktop', { init: saver }, base, p => clickChapter(p, 'chapter-2')),
    watched('desktop', { init: light }, base, p => clickChapter(p, 'chapter-2')),
    watched('phone', { init: full }, base),
    watched('desktop', {}, `${base}#brief`),
  ]);
  ok(!tap.got, 'a phone that is only touched and scrolled a little does not fetch the landscape', JSON.stringify(tap));
  ok(!brief.got && !short.got, 'nor does anybody who goes for the short version', JSON.stringify({ brief, short }));
  ok(reach.got, 'the story brings it', JSON.stringify(reach));
  ok(!save.got && save.why === 'data', 'Save-Data keeps the stills', JSON.stringify(save));
  ok(!lite.got && lite.why === 'light', 'Lightweight is remembered', JSON.stringify(lite));
  ok(whole.got, 'Full cinematic is remembered', JSON.stringify(whole));
}

// A phone's browser shows and hides its own bars while the page scrolls. The window's height changes then, by a tenth or so, and
// a picture that follows the window would jump in size every time. Emulation has no such bars: here the window says it has
// become shorter, as it does on a phone, while the large viewport (lvh) stays what it is.
if (groups.has('bars')) {
  const { ctx, page } = await open('phone', {}, `${base}?tier=low`);
  await alive(page);
  await jumpTo(page, 'chapter-2'); await page.waitForFunction(() => ['ready', 'partial', 'off'].includes(document.documentElement.dataset.scans), null, { timeout: PATIENT }).catch(() => {}); await page.waitForTimeout(1500);
  const read = () => page.evaluate(strict => { const c = document.querySelector('canvas.world'), W = window.__world, b = document.querySelector('.backdrop'), y = Math.round(scrollY); return { canvas: strict ? `${c.width}x${c.height}` : '', shown: `${c.clientHeight} ${b.clientHeight}`, aspect: +W.camera.aspect.toFixed(4), fov: +W.camera.fov.toFixed(3), y, time: +window.__story.time(y).toFixed(5), heading: Math.round(document.querySelector('#chapter-2 .chapter__title').getBoundingClientRect().top) }; }, CHROME);
  const bar = h => page.evaluate(h => new Promise(done => { Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => h }); window.dispatchEvent(new Event('resize')); setTimeout(done, 500); }), h);
  const was = await read(); await bar(748); const shown = await read(); await bar(844); const gone = await read();
  ok(JSON.stringify(was) === JSON.stringify(shown) && JSON.stringify(was) === JSON.stringify(gone), "a phone's own bars come and go without the picture, the place or the hour moving", JSON.stringify({ was, shown, gone }));
  // the page's own word for it: the large viewport, not the visible one
  const large = await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;height:100lvh'; document.body.append(d); const h = d.clientHeight, css = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => /\.world/.test(r.selectorText || '') && /lvh/.test(r.cssText)).length; d.remove(); return { h, css, canvas: document.querySelector('canvas.world').clientHeight }; });
  ok(large.css > 0 && large.h === large.canvas, 'the picture is as tall as the screen without them', JSON.stringify(large));
  ok(!page.errors.length, 'no errors on the way', page.errors.join(' | ')); await ctx.close();
  // a notch: nothing to read or to press under it, held upright or sideways (only Chrome can pretend to have one)
  if (engine === 'chrome') await Promise.all([['held sideways', 844, 390, { left: 59, right: 59, bottom: 21 }], ['held sideways, small', 667, 320, { left: 44, right: 44, bottom: 21 }], ['upright', 390, 844, { top: 59, bottom: 34 }]].map(async ([name, width, height, some]) => {
    const c = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), p = await c.newPage(), dev = await c.newCDPSession(p), i = { top: 0, left: 0, right: 0, bottom: 0, ...some };
    await dev.send('Emulation.setSafeAreaInsetsOverride', { insets: { ...i, topMax: i.top, leftMax: i.left, rightMax: i.right, bottomMax: i.bottom } });
    await p.goto(`${base}?tier=none`, { waitUntil: 'load' }); await p.waitForFunction(() => document.documentElement.classList.contains('is-laid-out'), null, { timeout: 8000 }); await p.waitForTimeout(300);
    const r = await p.evaluate(i => {
      const bad = [], range = document.createRange(), wide = document.documentElement.clientWidth, walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const slides = e => { for (let a = e; a && a !== document.body; a = a.parentElement) if (/auto|scroll/.test(getComputedStyle(a).overflowX) && a.scrollWidth > a.clientWidth + 4) return true; return false; };
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const e = n.parentElement; if (!n.textContent.trim() || e.closest('.visually-hidden, script, style, [hidden], .skip, .chapters__list, svg') || getComputedStyle(e).visibility !== 'visible' || slides(e)) continue;
        range.selectNodeContents(n); if ([...range.getClientRects()].some(q => q.width > 2 && (q.left < i.left - 1 || q.right > wide - i.right + 1))) bad.push(n.textContent.trim().slice(0, 40));
      }
      const band = document.querySelector('.band--top').getBoundingClientRect(), tops = [...document.querySelectorAll('.band--top :is(a, button)')].filter(e => e.getClientRects().length && !e.closest('.chapters__list')).map(e => e.getBoundingClientRect()).filter(q => q.top < i.top || q.bottom > band.bottom).length;
      return { bad, band: band.height, tops, over: document.documentElement.scrollWidth > wide };
    }, i);
    ok(!r.bad.length && !r.tops && !r.over && r.band >= 50 + i.top, `[${name}] nothing lies under the notch`, JSON.stringify(r));
    await p.locator('.chapters__toggle').click(); await p.locator('.chapters__list a[href="#chapter-3"]').click(); await arrive(p, 'chapter-3'); const g = await geometry(p, 'chapter-3');
    ok(landed(g) && g.band >= 50 + i.top, `[${name}] a link still ends with the heading below the band`, JSON.stringify(g)); await c.close();
  }));
}

// what the lightest landscape may cost, whatever the screen: hard limits, not aims
if (groups.has('budget')) {
  const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 } }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}?cinema&p=0&tier=low`, { waitUntil: 'load' }); await alive(page);
  const size = () => page.evaluate(() => { const c = document.querySelector('canvas.world'), s = window.__world.stats; return { px: c.width * c.height, same: s.targets.scene[0] === c.width && s.targets.scene[1] === c.height, w: c.width, h: c.height, scale: s.scale }; }), over = [];
  for (const [w, h] of [[2560, 1440], [1920, 1080], [3440, 1440], [1080, 1920], [390, 844], [844, 390], [3840, 2160], [1920, 1080]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250); const s = await size(); if (s.px > 800000 || !s.same) over.push(`${w}x${h}: ${JSON.stringify(s)}`); }
  ok(!over.length, 'the lightest landscape never draws more than 800,000 pixels, however large the window', over.join(' '));
  for (const [tier, most] of [['mid', 1.75e6], ['high', 3.7e6]]) {
    const p = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })).newPage(); await p.goto(`${base}?cinema&p=0&tier=${tier}`, { waitUntil: 'load' }); await alive(p);
    const px = await p.evaluate(() => { const c = document.querySelector('canvas.world'); return c.width * c.height; }); ok(px <= most && px > most * 0.9, `the ${tier === 'mid' ? 'middle' : 'full'} one keeps to its own budget on a screen that could take more`, String(px)); await p.context().close();
  }
  // everything together: the picture, the shadow map and the mirror, all of them drawn anew
  const cost = await page.evaluate(async () => {
    const W = window.__world, r = W.renderer, out = [];
    for (const p of [0, 0.08, 0.16, 0.3, 0.45, 0.52, 0.6, 0.7, 0.77, 0.88, 0.95, 1]) {
      W.snap(p); const t = performance.now(); do await new Promise(q => setTimeout(q, 120)); while ((W.stats.busy || W.stats.curtain) && performance.now() - t < 8000);
      W.stage.cast.stale(); W.stage.pond?.now(); r.info.autoReset = false; r.info.reset(); W.update(0); W.render(); out.push([p, r.info.render.triangles, r.info.render.calls]); r.info.autoReset = true;
    }
    return out;
  });
  const most = cost.reduce((a, c) => [Math.max(a[0], c[1]), Math.max(a[1], c[2])], [0, 0]), many = await page.evaluate(() => window.__world.renderer.extensions.has('WEBGL_multi_draw'));
  ok(most[0] <= 500000 && (most[1] <= 100 || (!CHROME && !many)) && most[0] > 50000, many ? 'and never more than 500,000 triangles in 100 calls, shadows and mirror included' : 'and never more than 500,000 triangles, shadows and mirror included (this engine cannot gather its calls)', `most: ${most[0]} triangles, ${most[1]} calls`);
  console.log(`      (at most ${Math.round(most[0] / 1000)} k triangles, ${most[1]} calls)`);
  ok(!errors.length, 'no errors on the way', errors.join(' | ')); await ctx.close();
}

// how the landscape works while it runs: no program is built in the middle of the ride, no picture is drawn for nobody
if (groups.has('engine')) {
  // remarks of the test builds about themselves: Firefox warns of what its driver lacks, WebKit's build for Windows cannot unpack AVIF for the graphics card
  const theirs = CHROME ? /$^/ : engine === 'firefox' ? /^\[JavaScript Warning|WEBGL_multi_draw extension not supported/ : /^The landscape goes without its/;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (['warning', 'error'].includes(m.type()) && /landscape|WebGL|shader|GL_/i.test(m.text()) && !theirs.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await page.goto(`${base}?tier=high`, { waitUntil: 'load' }); await alive(page);
  // straight to a place that is not standing yet: the still of that hour stays up until it is
  const seen = await page.evaluate(async () => {
    const root = document.documentElement, W = window.__world, s = []; document.getElementById('chapter-5').scrollIntoView({ block: 'start' }); const at = performance.now();
    while (performance.now() - at < 9000) { await new Promise(r => requestAnimationFrame(r)); const st = W.stats; s.push([st.curtain, root.classList.contains('world-live')]); if (!st.curtain && s.length > 30 && !st.busy) break; }
    return { wrong: s.filter(([c, live]) => c === live).length, waited: s.some(([c]) => c), end: s.at(-1) };
  });
  ok(seen.wrong <= 2 && seen.end[1] === true, 'a jump ahead of the builders shows the still of that hour, then the place itself', JSON.stringify(seen));
  await page.waitForFunction(() => ['ready', 'partial'].includes(document.documentElement.dataset.scans), null, { timeout: 30000 }).catch(() => {});
  const ride = await page.evaluate(async () => {
    const W = window.__world, r = W.renderer, list = () => r.info.programs.length, before = list(), wait = ms => new Promise(q => setTimeout(q, ms));
    for (let p = 0; p <= 1.0001; p += 0.04) { W.snap(p); await wait(40); }
    for (const s of ['poster', 'second', 'first', 'camp']) { W.frame({ stand: s, x: 640, y: 400, h: 400, weight: 1 }); W.snap({ poster: 0.15, second: 0.58, first: 0.77, camp: 1 }[s]); await wait(80); }
    return { before, after: list(), state: document.documentElement.dataset.scans };
  });
  ok(ride.before === ride.after && ride.before > 20 && (ride.state === 'ready' || (engine === 'webkit' && ride.state === 'partial')), 'every program is ready before the ride needs it', JSON.stringify(ride));
  // the rhythm: near sixty while something moves, half of it while somebody reads, nothing once nobody is there
  const count = ms => page.evaluate(ms => new Promise(q => { const W = window.__world, a = W.stats.pictures, t = performance.now(); setTimeout(() => q((W.stats.pictures - a) / (performance.now() - t) * 1000), ms); }), ms);
  await page.evaluate(() => scrollTo({ top: document.getElementById('chapter-3').offsetTop, behavior: 'instant' })); await page.waitForTimeout(300);
  await page.mouse.move(600, 400); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(60); }
  const riding = await count(900); await page.waitForTimeout(CHROME ? 2900 : 3600); const reading = await count(1200);      // the glide after the wheel is longer in slow engines
  await page.waitForFunction(() => document.documentElement.dataset.world === 'paused', null, { timeout: 12000 }).catch(() => {});
  const asleep = await page.evaluate(() => document.documentElement.dataset.world), nobody = await count(1500);
  await page.mouse.move(700, 420); await page.waitForTimeout(500); const back = await page.evaluate(() => document.documentElement.dataset.world);
  ok(riding <= 78 && riding >= (CHROME ? 20 : 1), 'no more than about sixty pictures a second, however fast the screen', riding.toFixed(0));
  ok(reading <= 40, 'about thirty while somebody only reads', reading.toFixed(0));
  ok(asleep === 'paused' && nobody === 0 && back !== 'paused', 'none at all once nobody is there; the first movement wakes it', JSON.stringify({ asleep, nobody, back }));
  // shadows are drawn when something has changed, not with every picture
  const maps = await page.evaluate(async () => { const W = window.__world, a = { ...W.stats.drawn }; for (let i = 0; i < 20; i++) { W.update(1 / 60); W.render(); } const b = W.stats.drawn; return { near: b.near - a.near, sun: b.sun - a.sun }; });
  ok(maps.near <= 2 && maps.sun <= 1, 'twenty pictures from the same place need no new shadow maps', JSON.stringify(maps));
  ok(!errors.length, 'no errors on the way', errors.join(' | ')); await ctx.close();
  // whoever asks whether a program is ready must have sent the order off first: Chrome keeps the end of it back at times, and one start in ten came 2 seconds late (prepare.ts)
  const late = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await late.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype, { linkProgram, flush, getProgramParameter } = G, kept = new WeakMap(), n = window.__asked = { built: 0, asked: 0, unsent: 0 };
    G.linkProgram = function (p) { n.built++; if (!kept.has(this)) kept.set(this, new Set()); kept.get(this).add(p); return linkProgram.call(this, p); };
    G.flush = function () { kept.get(this)?.clear(); return flush.call(this); };
    G.getProgramParameter = function (p, what) { if (what === 0x91B1) { n.asked++; if (kept.get(this)?.has(p)) n.unsent++; } return getProgramParameter.call(this, p, what); };
  });
  await late.goto(base, { waitUntil: 'load' }); await late.evaluate(() => document.querySelector('a[href="#chapter-1"]').click()); await alive(late);
  const asked = await late.evaluate(() => window.__asked); ok(asked.built > 20 && asked.unsent === 0, 'no program is waited for before its order has been sent off', JSON.stringify(asked)); await late.context().close();
}

console.log(`\n${pass} passed, ${fails.length} failed${fails.length ? ':\n - ' + fails.join('\n - ') : ''}`);
// (Safari's test build now and then ends without its helper for graphics, and would then be waited for forever)
if (await Promise.race([browser.close().then(() => false), new Promise(r => setTimeout(r, 20000, true))])) console.log('(the test browser did not close by itself)');
process.exit(fails.length ? 1 : 0);
