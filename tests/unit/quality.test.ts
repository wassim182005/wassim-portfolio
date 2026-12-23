import { describe, it, expect } from 'vitest';
import { carries, qualityFor, rungAbove, rungBelow, rungFor, rungOf, RUNGS, scaleFloor, scaleLimit, startRung, startScale, TIERS, topTier, type Caps, type Measured, type Rung, type Screen } from '../../src/scene/quality';
import { Governor } from '../../src/scene/governor';

const caps = (more: Partial<Caps> = {}): Caps => ({ gpu: '', cores: 8, memory: 8, dpr: 2, maxTexture: 16384, mobile: false, ...more });
const name = (r: Rung | null) => (r ? `${r.tier}@${r.fps}` : 'stills');
const HD: Screen = { w: 1920, h: 1080, dpr: 1 }, PHONE: Screen = { w: 390, h: 844, dpr: 3 };
/** So many milliseconds for a million pixels of the middle landscape. */
const costs = (ms: number): Measured => ({ ms, pixels: 1e6, tier: 'mid' });

describe('starting quality', () => {
  it('does not depend on the name of the graphics card', () => {
    for (const mobile of [false, true]) {
      const all = ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)', 'NVIDIA GeForce GTX 750', 'ANGLE (Intel, Intel(R) UHD Graphics 600)', 'Apple GPU', 'Adreno (TM) 740', 'Mali-G52', ''].map(gpu => name(startRung(caps({ gpu, mobile }))) + topTier(caps({ gpu, mobile })));
      expect(new Set(all).size).toBe(1);
    }
  });
  it('is careful where nothing could be measured: the middle on a desktop, the lightest on a phone or an old driver', () => {
    expect(name(startRung(caps()))).toBe('mid@60'); expect(topTier(caps())).toBe('high');
    expect(name(startRung(caps({ mobile: true })))).toBe('low@30'); expect(topTier(caps({ mobile: true }))).toBe('mid');
    expect(name(startRung(caps({ maxTexture: 4096 })))).toBe('low@30'); expect(topTier(caps({ maxTexture: 4096 }))).toBe('low');
  });
  it('follows what the first pictures cost, from the richest landscape down to the stills', () => {
    const order = [0.5, 2, 4, 5, 6, 9, 14, 22, 40, 70, 120, 300].map(ms => name(rungFor(costs(ms), 'high', HD)));
    expect(order[0]).toBe('high@60'); expect(order[order.length - 1]).toBe('stills');
    const rank = [...RUNGS.map(name), 'stills'], places = order.map(n => rank.indexOf(n));
    expect(places).toEqual([...places].sort((a, b) => a - b));                  // a slower card never gets more
    expect(new Set(order).size).toBe(5);                                       // and every rung is somebody's
  });
  it('stops a phone at the middle, however fast it is', () => {
    expect(name(rungFor(costs(0.3), 'mid', PHONE))).toBe('mid@60');
  });
  it('knows nothing from nothing', () => { expect(rungFor(costs(NaN), 'high', HD)).toBeNull(); expect(rungFor({ ms: 3, pixels: 0, tier: 'mid' }, 'high', HD)).toBeNull(); });
  it('knows that fewer pixels do not help a slow processor', () => {
    expect(name(rungFor({ ms: 1, cpu: 4, pixels: 1e6, tier: 'mid' }, 'high', HD))).toBe('high@60');
    expect(rungFor({ ms: 1, cpu: 12, pixels: 1e6, tier: 'mid' }, 'high', HD)?.fps).toBe(30);
    expect(rungFor({ ms: 1, cpu: 300, pixels: 1e6, tier: 'high' }, 'high', HD)).toBeNull();
  });
  it('errs on the careful side when told to', () => {
    const rank = [...RUNGS.map(name), 'stills'];
    for (const ms of [1, 3, 5, 8, 13, 20, 33]) expect(rank.indexOf(name(rungFor(costs(ms), 'high', HD, 1.4)))).toBeGreaterThanOrEqual(rank.indexOf(name(rungFor(costs(ms), 'high', HD))));
  });
});

/** Every kind of window a visitor may have, in CSS pixels. */
const SCREENS: [number, number][] = [[320, 568], [568, 320], [360, 800], [800, 360], [390, 844], [430, 932], [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080], [1080, 1920], [2560, 1440], [3440, 1440], [3840, 2160], [5120, 2880], [7680, 4320]];
/** What the canvas gets: three.js cuts fractions off. */
const pixels = (w: number, h: number, s: number) => Math.floor(w * s) * Math.floor(h * s);

describe('the pixel budget', () => {
  it('is never exceeded, on any screen, at any pixel ratio, in any landscape', () => {
    for (const tier of TIERS) for (const dpr of [0.5, 1, 1.25, 1.5, 2, 3, 4]) for (const [w, h] of SCREENS) {
      const q = qualityFor(tier, dpr), s = scaleLimit(q, w, h);
      expect(s).toBeLessThanOrEqual(q.maxScale);
      expect(pixels(w, h, s), `${tier} ${w}x${h} at ${dpr}`).toBeLessThanOrEqual(q.maxPixels);
    }
  });
  it('is 800,000 pixels for the lightest landscape, also at full HD and above', () => {
    const q = qualityFor('low', 1);
    expect(q.maxPixels).toBe(800_000);
    for (const [w, h] of [[1920, 1080], [2560, 1440]] as const) expect(pixels(w, h, scaleLimit(q, w, h))).toBeLessThanOrEqual(800_000);
  });
  it('wins over the smallest scale, the starting scale and everything the governor does', () => {
    for (const tier of TIERS) for (const [w, h] of SCREENS) {
      const q = qualityFor(tier, 2), limit = scaleLimit(q, w, h);
      expect(scaleFloor(q, limit)).toBeLessThanOrEqual(limit);
      for (const cost of [0.5, 10, 60, 400, NaN]) expect(startScale(cost, limit, limit, q)).toBeLessThanOrEqual(limit);
      const g = new Governor({ ...q, minScale: scaleFloor(q, limit), maxScale: limit }, 3);
      let t = 0; const ride = (iv: number, cost: number, s: number) => { for (const end = t + s * 1000; t < end; t += iv) { g.sample(t, cost); expect(g.scale).toBeLessThanOrEqual(limit); } };
      ride(80, 70, 12); ride(16, 1, 40);
    }
  });
  it('holds when the window grows, shrinks or turns', () => {
    for (const tier of TIERS) {
      const q = qualityFor(tier, 3), g = new Governor({ ...q, maxScale: scaleLimit(q, 390, 844) });
      for (const [w, h] of [[844, 390], [390, 844], [1920, 1080], [320, 568], [3840, 2160], [1024, 768], [2560, 1440]] as const) {
        g.setLimits({ ...q, maxScale: scaleLimit(q, w, h) });
        expect(pixels(w, h, g.scale), `${tier} ${w}x${h}`).toBeLessThanOrEqual(q.maxPixels);
      }
    }
  });
  it('gives the picture back when the window is small again', () => {
    const q = qualityFor('low', 1), g = new Governor({ ...q, maxScale: scaleLimit(q, 1024, 768) });
    g.setLimits({ ...q, maxScale: scaleLimit(q, 2560, 1440) }); expect(g.limits.minScale).toBeLessThan(q.minScale);
    g.setLimits({ ...q, maxScale: scaleLimit(q, 1024, 768) }); expect(g.limits.minScale).toBe(q.minScale);
  });
  it('hands a screen that is too large for it to something lighter', () => {
    expect(carries(qualityFor('low', 1), 1920, 1080)).toBe(true);
    expect(carries(qualityFor('low', 1), 2560, 1440)).toBe(false);
    expect(carries(qualityFor('high', 1), 3840, 2160)).toBe(true);
  });
});

describe('the starting picture', () => {
  it('is smaller when the first frames are slow', () => {
    const q = qualityFor('high', 2);
    expect(startScale(4, 1.5, 1.5, q)).toBe(1.5);
    expect(startScale(30, 1.5, 1.5, q)).toBeLessThan(1);
    expect(startScale(NaN, 1.5, 1.5, q)).toBe(1.5);
  });
});

describe('when a landscape is too heavy, or too light', () => {
  /** What the smallest picture of a rung took. */
  const crawl = (r: Rung, ms: number, s: Screen): Measured => { const q = qualityFor(r.tier, s.dpr, r.fps), at = scaleFloor(q, scaleLimit(q, s.w, s.h)); return { ms, pixels: s.w * s.h * at * at, tier: r.tier }; };
  it('takes the next rung that the device can really hold, and the stills when there is none', () => {
    const high = rungOf('high'), low = rungOf('low');
    expect(rungBelow(high, crawl(high, 26, HD), HD)?.tier).toBe('mid');
    expect(name(rungBelow(high, crawl(high, 60, HD), HD))).toBe('low@30');
    expect(rungBelow(low, crawl(low, 70, HD), HD)).toBeNull();
    expect(rungBelow(high, crawl(high, 900, HD), HD)).toBeNull();
  });
  it('only ever goes down, whatever was measured', () => {
    for (const r of RUNGS) for (const ms of [1, 20, 30, 60, 200]) { const to = rungBelow(r, crawl(r, ms, HD), HD); if (to) expect(RUNGS.indexOf(to)).toBeGreaterThan(RUNGS.indexOf(r)); }
  });
  it('grows one step at a time, never past the device\'s own ceiling', () => {
    const fast = costs(0.6);
    expect(name(rungAbove(rungOf('low'), fast, 'high', HD))).toBe('mid@30'); expect(name(rungAbove(rungOf('mid', 30), fast, 'high', HD))).toBe('mid@60'); expect(name(rungAbove(rungOf('mid', 60), fast, 'high', HD))).toBe('high@60');
    expect(rungAbove(rungOf('high'), fast, 'high', HD)).toBeNull(); expect(rungAbove(rungOf('mid', 60), fast, 'mid', HD)).toBeNull(); expect(rungAbove(rungOf('low'), fast, 'low', HD)).toBeNull();
  });
  it('does not see-saw: what sent it down does not send it up again', () => {
    for (const s of [HD, PHONE, { w: 2560, h: 1440, dpr: 1 }]) for (const r of RUNGS) for (let ms = 5; ms < 200; ms += 3) {
      const m = crawl(r, ms, s); if (ms <= qualityFor(r.tier, s.dpr, r.fps).worstMs) continue;
      const to = rungBelow(r, m, s); if (to) { const up = rungAbove(to, m, 'high', s); expect(up && RUNGS.indexOf(up) <= RUNGS.indexOf(r), `${name(r)} ${ms} ms, ${name(to)}`).toBeFalsy(); }
    }
  });
});
