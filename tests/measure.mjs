// Weight, speed and smoothness of the built site, for one build or for two side by side. Two builds take turns, so a change in
// the computer's load hits both alike. Nothing else should be running. Parts (ONLY=visit,weight,lines,taps,scene,ride,rest,memory):
//   visit   a first visit in a new browser and a second one in the same: the page alone, then a press on the first button until the landscape
//           moves (live) and until its last detail is there (complete). Transfer, longest task, style, layout and script time, layout shift.
//           Every device chooses its own level, only the weak phone is given the lowest: naming a level in the address starts the landscape
//           at once, so there the page alone is looked at in a visit of its own, and the clock starts when the landscape does
//   weight  what a visit has fetched: the page alone, the landscape complete at the opening, after "Begin the story", after the whole ride
//   lines   the page over three slow lines
//   taps    how long the page takes to answer a press or a key (current build only)
//   scene   twelve moments of the journey: size, objects drawn, triangles over all passes, time for one whole picture
//   ride    from the top to the bottom in 24 seconds: time between pictures
//   rest    pictures per second and work of the main thread while scrolling, reading, idle, paused
//   memory  scripts' memory and objects on the graphics card after one ride and after four
// Tablet and phone emulate the window, the pixel ratio and a slower processor, never another graphics card: that is this computer's at
// every size. So they ask for the level such devices get: middle on tablets and recent phones, low on weaker phones.
// Usage: node tests/measure.mjs <out.json> [repeats=3] <base> [base to compare]     WHO=desktop,tablet,phone,weak-phone
import { chromium } from 'playwright';
import fs from 'node:fs';
const [outFile = 'tests/out/measure.json', repeats = '3', ...bases] = process.argv.slice(2);
if (!bases.length) bases.push('http://localhost:4173/');
const parts = new Set((process.env.ONLY || 'visit,weight,lines,taps,scene,ride,rest,memory').split(',')), who = (process.env.WHO || 'desktop,desktop-slow,tablet,phone,weak-phone').split(',');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, dpr: 1, cpu: 1 },
  'desktop-slow': { viewport: { width: 1440, height: 900 }, dpr: 1, cpu: 4 },
  tablet: { viewport: { width: 768, height: 1024 }, dpr: 2, touch: true, cpu: 2, tier: 'mid' },
  phone: { viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 4, tier: 'mid' },
  'weak-phone': { viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, cpu: 4, tier: 'low' },
};
const wait = ms => new Promise(r => setTimeout(r, ms));
/** A browser that has just been started paints its first page late, whatever is on it: so it paints an empty one beforehand. */
const launch = async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), c = await b.newContext(), page = await c.newPage();
  await page.goto('about:blank'); await page.screenshot(); await c.close(); return b;
};
const room = (b, p) => b.newContext({ viewport: p.viewport, deviceScaleFactor: p.dpr, isMobile: !!p.mobile, hasTouch: !!(p.touch || p.mobile), ...(p.mobile ? { userAgent: ANDROID } : {}) });
const address = (base, p, more = '') => { const q = [p.tier ? `tier=${p.tier}` : '', more].filter(Boolean).join('&'); return base + (q ? '?' + q : ''); };
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? +(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2).toFixed(2) : null; };
const share = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2) : null; };
const live = () => document.documentElement.classList.contains('world-live') || !!document.querySelector('canvas.world')?.classList.contains('is-live');
const settled = () => ['ready', 'off', 'partial'].includes(document.documentElement.dataset.scans) && !window.__world?.stats?.busy;
const result = { when: new Date().toISOString(), note: 'headless Chrome on the development machine; tablet and phone emulate window, pixel ratio and a slower processor, not a real device', bases };
const save = () => fs.writeFileSync(outFile, JSON.stringify(result, null, 1));

// ---------------------------------------------------------------- visits
const watch = () => {
  window.__m = { fcp: 0, lcp: 0, cls: 0, tasks: [] }; const see = (type, f) => new PerformanceObserver(l => l.getEntries().forEach(f)).observe({ type, buffered: true });
  see('paint', e => { if (e.name === 'first-contentful-paint') window.__m.fcp = Math.round(e.startTime); }); see('largest-contentful-paint', e => { window.__m.lcp = Math.round(e.startTime); });
  see('layout-shift', e => { if (!e.hadRecentInput) window.__m.cls += e.value; }); see('longtask', e => window.__m.tasks.push([Math.round(e.startTime), Math.round(e.duration)]));
};
async function visit(ctx, plain, base, p) {
  let bytes = 0, files = 0;
  const enter = async (ctx, url) => {
    const page = await ctx.newPage(), c = await ctx.newCDPSession(page); bytes = files = 0;
    c.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; files++; }); await c.send('Network.enable'); await c.send('Performance.enable');
    if (p.cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    await page.goto(url, { waitUntil: 'load' }); await wait(p.cpu > 1 ? 1200 : 700); return { page, c };          // the page has set itself up; the landscape has not begun
  };
  let { page, c } = await enter(plain, base);
  const cost = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])), a = await page.evaluate(() => ({ ...window.__m, now: performance.now() })), kB = Math.round(bytes / 1000), n = files;
  if (plain !== ctx) { await page.close(); ({ page, c } = await enter(ctx, address(base, p))); }
  await page.evaluate(() => { const began = performance.getEntriesByType('resource').find(r => /\/world-[\w-]+\.js/.test(r.name))?.startTime ?? Infinity; window.__pressed = Math.min(performance.now(), began); document.querySelector('a[href="#chapter-1"]').click(); });
  await page.waitForFunction(live, null, { timeout: 60000, polling: 50 }); const t1 = await page.evaluate(() => performance.now() - window.__pressed), kB1 = Math.round(bytes / 1000);
  await page.waitForFunction(settled, null, { timeout: 60000, polling: 100 }).catch(() => {}); await wait(300); const t2 = await page.evaluate(() => performance.now() - window.__pressed), z = await page.evaluate(() => ({ ...window.__m, pressed: window.__pressed, tier: window.__world.stats.tier, fps: window.__world.stats.fps, size: `${window.__world.renderer.domElement.width}x${window.__world.renderer.domElement.height}` }));
  await page.close();
  return { fcp: a.fcp, lcp: a.lcp, cls: +Math.max(a.cls, z.cls).toFixed(4), pageKB: kB, pageFiles: n, pageTask: Math.max(0, ...a.tasks.map(t => t[1])), style: Math.round(cost.RecalcStyleDuration * 1000), layout: Math.round(cost.LayoutDuration * 1000), layouts: cost.LayoutCount, script: Math.round(cost.ScriptDuration * 1000), main: Math.round(cost.TaskDuration * 1000),
    live: Math.round(t1), complete: Math.round(t2), liveKB: kB1, allKB: Math.round(bytes / 1000), landscapeTask: Math.max(0, ...z.tasks.filter(t => t[0] + t[1] > z.pressed).map(t => t[1])), tier: z.tier, fps: z.fps, size: z.size };
}
if (parts.has('visit')) {
  const rows = [];
  for (const name of who) {
    const p = { ...PROFILES[name], tier: PROFILES[name].tier === 'low' ? 'low' : '' }, runs = [];
    for (let i = 0; i < +repeats; i++) for (const base of bases) {
      const b = await launch(), ctx = await room(b, p), plain = p.tier ? await room(b, p) : ctx; for (const x of new Set([ctx, plain])) await x.addInitScript(watch);
      for (const which of ['first', 'second']) runs.push({ base, which, ...await visit(ctx, plain, base, p) }); await b.close();
    }
    for (const which of ['first', 'second']) for (const base of bases) {
      const own = runs.filter(r => r.base === base && r.which === which), row = { profile: name, visit: which, base, runs: own.length };
      for (const k of Object.keys(own[0])) if (typeof own[0][k] === 'number' && k !== 'fps') row[k] = { median: median(own.map(r => r[k])), min: Math.min(...own.map(r => r[k])), max: Math.max(...own.map(r => r[k])) }; else if (!['base', 'which'].includes(k)) row[k] = [...new Set(own.map(r => r[k]))].filter(x => x !== undefined).join(' / ');
      rows.push(row); const m = k => row[k].median;
      console.log(`${name.padEnd(12)} ${which.padEnd(6)} ${base.slice(-5, -1)} | words ${m('fcp')}/${m('lcp')} | page ${m('pageKB')} kB, longest task ${m('pageTask')} (${row.pageTask.max}), style ${m('style')} layout ${m('layout')} (${m('layouts')}x) script ${m('script')} | live ${m('live')} (${row.live.min}-${row.live.max}), complete ${m('complete')}, ${m('liveKB')}/${m('allKB')} kB, longest task ${m('landscapeTask')} (${row.landscapeTask.max}) | shift ${m('cls')} | ${row.tier}@${row.fps || '-'} ${row.size}`);
    }
  }
  result.visits = rows; save();
}

// ---------------------------------------------------------------- what a visit fetches
if (parts.has('weight')) {
  result.weight = [];
  for (const base of bases) {
    const row = { base }, p = PROFILES.desktop;
    for (const how of ['alone', 'begun']) {
      const b = await launch(), page = await (await room(b, p)).newPage(), c = await page.context().newCDPSession(page); let bytes = 0; const kB = () => Math.round(bytes / 1000);
      c.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; }); await c.send('Network.enable'); await page.goto(base, { waitUntil: 'load' }); await wait(700); row.page ??= kB();
      if (how === 'begun') await page.evaluate(() => document.querySelector('a[href="#chapter-1"]').click());
      const there = await page.waitForFunction(live, null, { timeout: 15000 }).then(() => true, () => false);          // the page before the refinement started its landscape by itself as well
      if (there) { await page.waitForFunction(settled, null, { timeout: 60000 }).catch(() => {}); await wait(1500); row[how] = kB(); }
      if (how === 'begun') { await page.evaluate(async () => { const end = document.documentElement.scrollHeight - innerHeight; for (let i = 0; i <= 80; i++) { scrollTo({ top: end * i / 80, behavior: 'instant' }); await new Promise(r => setTimeout(r, 180)); } }); await wait(1500); row.whole = kB(); }
      await b.close();
    }
    result.weight.push(row); console.log(`${base.slice(-5, -1)} fetched: the page ${row.page} kB, left alone ${row.alone ?? '-'} kB, story begun ${row.begun} kB, whole ride ${row.whole} kB`);
  }
  save();
}

// ---------------------------------------------------------------- slow lines
if (parts.has('lines')) {
  const LINES = { 'fast 4G (9 Mbit/s, 60 ms)': [9e6, 60], 'slow 4G (1.6 Mbit/s, 150 ms)': [1.6e6, 150], 'fast 3G (0.75 Mbit/s, 250 ms)': [0.75e6, 250] }; result.lines = [];
  for (const name of ['desktop-slow', 'phone']) for (const [line, [bits, latency]] of Object.entries(LINES)) {
    const p = PROFILES[name], runs = [];
    for (let i = 0; i < +repeats; i++) for (const base of bases) {
      const b = await launch(), ctx = await room(b, p); await ctx.addInitScript(watch); const page = await ctx.newPage(), c = await ctx.newCDPSession(page);
      await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: bits / 8, uploadThroughput: bits / 16 }); await c.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
      await page.goto(base + '?tier=none', { waitUntil: 'load', timeout: 90000 }); await wait(600); const m = await page.evaluate(() => ({ ...window.__m, loaded: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd) }));
      runs.push({ base, fcp: m.fcp, lcp: m.lcp, loaded: m.loaded, cls: m.cls }); await b.close();
    }
    for (const base of bases) { const own = runs.filter(r => r.base === base), row = { profile: name, line, base, fcp: median(own.map(r => r.fcp)), lcp: median(own.map(r => r.lcp)), loaded: median(own.map(r => r.loaded)), cls: Math.max(...own.map(r => +r.cls.toFixed(4))) }; result.lines.push(row); console.log(`${name.padEnd(12)} ${line.padEnd(30)} ${base.slice(-5, -1)} | words ${row.fcp}/${row.lcp}, loaded ${row.loaded}, shift at most ${row.cls}`); }
  }
  save();
}

// ---------------------------------------------------------------- answers to a press
if (parts.has('taps')) {
  result.taps = [];
  for (const [name, tier] of [['desktop-slow', ''], ['phone', 'none'], ['phone', 'mid']]) {
    const p = { ...PROFILES[name], tier }, b = await launch(), ctx = await room(b, p), page = await ctx.newPage(), c = await ctx.newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addInitScript(() => { window.__ev = []; new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.interactionId) window.__ev.push([e.name, e.duration]); })).observe({ type: 'event', durationThreshold: 16, buffered: true }); });
    await page.goto(address(bases[0], p), { waitUntil: 'load' }); await wait(1500); const list = [];
    if (tier !== 'none') { await page.evaluate(() => document.querySelector('a[href="#chapter-1"]').click()); await page.waitForFunction(live, null, { timeout: 60000 }); await page.waitForFunction(settled, null, { timeout: 60000 }).catch(() => {}); await wait(1500); }
    const press = async (what, sel, key) => {
      const e = page.locator(sel).first(); if (!await e.count()) { console.log('   not there:', what); return; }
      for (let i = 0; i < 4 && await e.evaluate(n => { if (n.closest('dialog')) return false; const r = n.getBoundingClientRect(), out = r.top < 90 || r.bottom > innerHeight - 90; if (out) scrollTo({ top: scrollY + r.top - innerHeight / 2, behavior: 'instant' }); return out; }); i++) await wait(900);   // a chapter may still unfold on the way
      const r = await e.boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2]; await page.evaluate(() => { window.__ev = []; });
      if (key) { await e.focus(); await page.keyboard.press(key); } else if (p.mobile) await page.touchscreen.tap(...at); else await page.mouse.click(...at); await wait(900);
      list.push([what, Math.max(0, ...await page.evaluate(() => window.__ev.map(x => x[1])))]);
    };
    if (p.mobile) { await press('chapter menu opens', '.chapters__toggle'); await press('chapter menu closes', '.chapters__toggle'); }
    await press('the poster comes closer', '.poster__look'); await press('and goes back', '.viewer__tools .btn');
    await press('a card at EXAI', '#chapter-4 [role=tab] >> nth=2'); await press('the next card by key', '#chapter-4 [role=tab][aria-selected=true]', 'ArrowRight'); await press('a card at HAICK', '#chapter-5 [role=tab] >> nth=3');
    await press('Rescue Run stops', '.rescue__buttons button >> nth=0'); await press('and goes on', '.rescue__buttons button >> nth=0'); await press('a new track', '.rescue__buttons button >> nth=1'); await press('copy the address', '.campfire__do .copy');
    const row = { profile: name + (tier ? ' ' + tier : ''), worst: Math.max(...list.map(x => x[1])), median: median(list.map(x => x[1])), list }; result.taps.push(row); console.log(`${row.profile.padEnd(16)} answers within ${row.median} ms (median), ${row.worst} ms at worst: ${list.map(x => x.join(' ')).join(', ')}`); await b.close();
  }
  save();
}

// ---------------------------------------------------------------- the landscape itself
const world = async (b, base, p, more = '') => { const ctx = await room(b, p), page = await ctx.newPage(); await page.goto(address(base, p, more), { waitUntil: 'load' }); await wait(500); if (!/cinema/.test(more)) await page.evaluate(() => document.querySelector('a[href="#chapter-1"]').click()); await page.waitForFunction(live, null, { timeout: 60000 }); await page.waitForFunction(settled, null, { timeout: 60000 }).catch(() => {}); return { ctx, page }; };
if (parts.has('scene')) {
  result.scene = [];
  for (const [label, p] of [['desktop, full', { viewport: { width: 1440, height: 900 }, dpr: 1, tier: 'high' }], ['tablet, middle', PROFILES.tablet], ['phone, middle', PROFILES.phone], ['phone, low', PROFILES['weak-phone']], ['full HD, low', { viewport: { width: 1920, height: 1080 }, dpr: 1, tier: 'low' }], ['2560x1440, low', { viewport: { width: 2560, height: 1440 }, dpr: 1, tier: 'low' }]]) for (const base of bases) {
    const b = await launch(), { page } = await world(b, base, p, 'cinema&p=0');
    const rows = await page.evaluate(async () => {
      const W = window.__world, r = W.renderer, gl = r.getContext(), px = new Uint8Array(4), pause = ms => new Promise(q => setTimeout(q, ms)), out = []; W.stop?.(); await pause(60);
      for (const at of [0, .08, .16, .3, .45, .52, .6, .7, .77, .88, .95, 1]) {
        W.snap(at); const t0 = performance.now(); do { W.update(1 / 60); W.render(); await pause(30); } while ((W.stats.busy || W.stats.curtain || performance.now() - t0 < 400) && performance.now() - t0 < 9000);
        r.info.autoReset = false; let calls = 0, triangles = 0; const cost = [];
        for (let i = 0; i < 40; i++) { if (i === 5) { W.stage?.cast?.stale?.(); W.stage?.pond?.now?.(); } r.info.reset(); const t = performance.now(); W.update(1 / 60); W.render(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 7) cost.push(performance.now() - t); calls = Math.max(calls, r.info.render.calls); triangles = Math.max(triangles, r.info.render.triangles); if (i % 8 === 7) await pause(0); }
        r.info.autoReset = true; cost.sort((a, b) => a - b); out.push({ at, size: `${r.domElement.width}x${r.domElement.height}`, calls, triangles, ms: +cost[cost.length >> 1].toFixed(2), ms95: +cost[Math.floor(cost.length * .95)].toFixed(2) });
      }
      return out;
    });
    result.scene.push({ label, base, tier: p.tier, rows }); const list = k => rows.map(r => r[k]);
    console.log(`${label.padEnd(16)} ${base.slice(-5, -1)} | ${rows[0].size} | triangles ${Math.round(Math.min(...list('triangles')) / 1e3)}k-${Math.round(Math.max(...list('triangles')) / 1e3)}k | objects ${Math.min(...list('calls'))}-${Math.max(...list('calls'))} | one picture ${Math.min(...list('ms'))}-${Math.max(...list('ms'))} ms, middle ${median(list('ms'))}`); await b.close();
  }
  save();
}

// ---------------------------------------------------------------- a ride through the page
if (parts.has('ride')) {
  result.ride = [];
  for (const name of ['desktop', 'tablet', 'phone', 'weak-phone']) for (const base of bases) {
    const p = PROFILES[name], b = await launch(), { ctx, page } = await world(b, base, p), c = await ctx.newCDPSession(page); if (p.cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await wait(2500);
    const r = await page.evaluate(() => new Promise(done => {
      const W = window.__world, end = document.documentElement.scrollHeight - innerHeight, span = 24000, gaps = [], frames = [], draw = W.render.bind(W); let drawn = 0, last = 0, seen = 0, t0 = 0;
      W.render = () => { drawn++; const n = performance.now(); if (seen) frames.push(n - seen); seen = n; draw(); };
      const step = t => { t0 ||= t; if (last) gaps.push(t - last); last = t; const k = Math.min(1, (t - t0) / span); scrollTo({ top: end * k, behavior: 'instant' }); if (k < 1) requestAnimationFrame(step); else done({ gaps, frames, drawn, tier: W.stats.tier, fps: W.stats.fps, size: `${W.renderer.domElement.width}x${W.renderer.domElement.height}`, live: document.documentElement.classList.contains('world-live') }); }; requestAnimationFrame(step);
    }));
    const row = { profile: name, base, tier: r.tier, fps: r.fps ?? null, size: r.size, live: r.live, pictures: r.drawn, perSecond: +(r.drawn / 24).toFixed(1), between: { p50: share(r.frames, .5), p95: share(r.frames, .95), p99: share(r.frames, .99), max: share(r.frames, 1) }, page: { p50: share(r.gaps, .5), p95: share(r.gaps, .95), p99: share(r.gaps, .99) } };
    result.ride.push(row); console.log(`${name.padEnd(12)} ${base.slice(-5, -1)} | ${row.tier}@${row.fps ?? '-'} ${row.size} | ${row.perSecond} pictures/s, between them p50 ${row.between.p50} p95 ${row.between.p95} p99 ${row.between.p99} max ${row.between.max} ms${r.live ? '' : ' (the landscape went off)'}`); await b.close();
  }
  save();
}

// ---------------------------------------------------------------- when nobody touches it
if (parts.has('rest')) {
  result.rest = [];
  for (const base of bases) {
    const b = await launch(), { ctx, page } = await world(b, base, PROFILES.desktop), c = await ctx.newCDPSession(page); await c.send('Performance.enable'); await wait(2500);
    await page.evaluate(() => { const W = window.__world, draw = W.render.bind(W); window.__n = 0; W.render = () => { window.__n++; draw(); }; });
    const now = async () => ({ task: (await c.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration').value, n: await page.evaluate(() => window.__n), t: Date.now() });
    const span = async (label, ms, act) => { const x = await now(), end = Date.now() + ms; while (Date.now() < end) { if (act) await act(); await wait(act ? 40 : Math.min(500, Math.max(1, end - Date.now()))); } const y = await now(), s = (y.t - x.t) / 1000, row = { base, label, picturesPerSecond: +((y.n - x.n) / s).toFixed(1), mainThreadPercent: +((y.task - x.task) / s * 100).toFixed(1) }; result.rest.push(row); console.log(`${base.slice(-5, -1)} ${label}: ${row.picturesPerSecond} pictures/s, main thread ${row.mainThreadPercent} %`); };
    await page.mouse.move(700, 450); await span('scrolling', 5000, () => page.mouse.wheel(0, 40)); await wait(1500); await span('reading, first three seconds', 3000); await wait(3500); await span('idle, after eight seconds', 5000); await wait(33000); await span('paused, after 46 seconds', 4000); await b.close();
  }
  save();
}

// ---------------------------------------------------------------- memory
if (parts.has('memory')) {
  result.memory = [];
  for (const base of bases) {
    const b = await launch(), { ctx, page } = await world(b, base, PROFILES.desktop), c = await ctx.newCDPSession(page); await c.send('HeapProfiler.enable');
    const ride = () => page.evaluate(async () => { const end = document.documentElement.scrollHeight - innerHeight; for (let i = 0; i <= 60; i++) { scrollTo({ top: end * (i < 31 ? i / 30 : (60 - i) / 30), behavior: 'instant' }); await new Promise(r => setTimeout(r, 160)); } });
    const read = async () => { await wait(1500); for (let i = 0; i < 3; i++) await c.send('HeapProfiler.collectGarbage'); return { heapMB: +((await c.send('Runtime.getHeapUsage')).usedSize / 1e6).toFixed(1), ...await page.evaluate(() => { const i = window.__world.renderer.info; return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length }; }) }; };
    await ride(); const one = await read(); for (let i = 0; i < 3; i++) await ride(); const four = await read(); result.memory.push({ base, afterOne: one, afterFour: four }); console.log(`${base.slice(-5, -1)} memory after one ride ${JSON.stringify(one)}, after four ${JSON.stringify(four)}`); await b.close();
  }
  save();
}
save(); console.log('written to', outFile);
