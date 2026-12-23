import { describe, it, expect } from 'vitest';
import { Governor, Pace } from '../../src/scene/governor';
import { qualityFor } from '../../src/scene/quality';

const phone = qualityFor('low', 3), desktop = qualityFor('high', 2);
/** Feed frames at a fixed interval and cost for a number of seconds. */
function run(g: Governor, intervalMs: number, costMs: number, seconds: number, t0 = 0) {
  let t = t0; const end = t0 + seconds * 1000;
  while (t < end) { g.sample(t, costMs); t += intervalMs; }
  return t;
}

describe('frame-rate governor', () => {
  it('keeps a healthy 30 fps phone at full resolution', () => {
    const g = new Governor(phone);
    run(g, 33.4, 6, 60);
    expect(g.scale).toBe(phone.maxScale);
  });
  it('steps down a phone that genuinely misses its 30 fps budget, but never below the floor', () => {
    const g = new Governor(phone);
    run(g, 55, 30, 60);
    expect(g.scale).toBe(phone.minScale);
  });
  it('needs two slow windows before reacting', () => {
    const g = new Governor(phone);
    const t = run(g, 33.4, 5, 5);
    run(g, 60, 20, 2, t);           // one slow window only
    expect(g.scale).toBe(phone.maxScale);
  });
  it('recovers gradually once frames are fast again', () => {
    const g = new Governor(desktop);
    let t = run(g, 30, 20, 20);     // slow desktop: 30 ms against a 16.7 ms budget
    const low = g.scale;
    expect(low).toBeLessThan(desktop.maxScale);
    t = run(g, 16.7, 3, 90, t);     // a step up that had to be undone is not retried for a minute
    expect(g.scale).toBeGreaterThan(low);
    expect(g.scale).toBeLessThanOrEqual(desktop.maxScale);
  });
  it('ignores pauses instead of reading them as slowness', () => {
    const g = new Governor(phone);
    let t = run(g, 33.4, 5, 3);
    t += 20000;                      // tab hidden for 20 s
    run(g, 33.4, 5, 10, t);
    expect(g.scale).toBe(phone.maxScale);
  });
  it('follows a smaller pixel budget at once', () => {
    const g = new Governor(desktop);
    expect(g.setLimits({ ...desktop, maxScale: 1.2 })).toBe(true);
    expect(g.scale).toBe(1.2);
    expect(g.setLimits({ ...desktop, maxScale: 0.5 })).toBe(true);              // smaller than its own floor: the budget wins
    expect(g.scale).toBe(0.5);
  });
  it('says so when the sharpest picture has been easy for a good while, and not before', () => {
    const g = new Governor(desktop); let t = run(g, 16.7, 2, 8);
    expect(g.ready).toBe(false);
    t = run(g, 16.7, 2, 8, t); expect(g.ready).toBe(true);
    run(g, 16.7, 9, 3, t); expect(g.ready).toBe(false);                         // one demanding stretch and it starts over
    const busy = new Governor(desktop); run(busy, 16.7, 8, 60); expect(busy.ready).toBe(false);
  });
});

describe('another landscape', () => {
  it('starts with a clean sheet', () => {
    const g = new Governor(phone); run(g, 80, 70, 60); expect(g.hopeless).toBeGreaterThan(0);
    g.restart(desktop, 1.5); expect(g.hopeless).toBe(0); expect(g.ready).toBe(false); expect(g.scale).toBe(1.5); expect(g.cost).toBeNaN(); expect(g.limits.targetMs).toBe(desktop.targetMs);
    run(g, 16.7, 3, 30); expect(g.scale).toBeGreaterThan(1.5); expect(g.cost).toBeCloseTo(3);
  });
});

describe('the rhythm of the pictures', () => {
  const every = (hz: number, target: number) => { const p = new Pace(); for (let i = 0; i < 60; i++) p.tick(i * 1000 / hz, target); return p.every(target); };
  it('comes near sixty a second on every screen, and near thirty on a slow device', () => {
    for (const hz of [60, 75, 90, 100, 120, 144, 165, 175, 240]) {
      expect(hz / every(hz, 1000 / 60)).toBeGreaterThanOrEqual(45); expect(hz / every(hz, 1000 / 60)).toBeLessThanOrEqual(75);
      expect(hz / every(hz, 1000 / 30)).toBeGreaterThanOrEqual(25); expect(hz / every(hz, 1000 / 30)).toBeLessThanOrEqual(37.5);
    }
    expect(every(60, 1000 / 60)).toBe(1); expect(every(144, 1000 / 60)).toBe(2); expect(every(175, 1000 / 60)).toBe(3); expect(every(60, 1000 / 30)).toBe(2);
  });
  it('is even: always the same number of refreshes apart', () => {
    const p = new Pace(), drawn: number[] = []; for (let i = 0; i < 400; i++) if (p.tick(i * 1000 / 144, 1000 / 60)) drawn.push(i);
    expect(new Set(drawn.slice(30).map((v, i, a) => (i ? v - a[i - 1] : 2)))).toEqual(new Set([2]));
  });
  it('does not take a struggling device for a slow screen', () => {
    const p = new Pace(); for (let i = 0; i < 100; i++) p.tick(i * 50, 1000 / 60);
    expect(p.period).toBeCloseTo(1000 / 60); expect(p.planned(1000 / 60)).toBeCloseTo(1000 / 60);
  });
});

describe('a device that cannot keep up', () => {
  it('is recognised at the smallest picture, also when a frame takes a third of a second', () => {
    for (const ms of [80, 330]) { const g = new Governor(phone); run(g, ms, ms * 0.9, 60); expect(g.scale).toBe(phone.minScale); expect(g.hopeless).toBeCloseTo(ms); }
  });
  it('is helped within seconds, not one small step at a time', () => {
    const g = new Governor(desktop), t = run(g, 400, 380, 4.5);              // two and a half pictures a second
    expect(g.scale).toBe(desktop.minScale); expect(g.hopeless).toBe(0);
    run(g, 400, 380, 6, t); expect(g.hopeless).toBeCloseTo(400);
  });
  it('is not confused with one that is merely slow, or with a bad moment', () => {
    const slow = new Governor(phone); run(slow, 40, 34, 60);                   // 25 a second at the floor: still worth watching
    expect(slow.hopeless).toBe(0);
    const film = new Governor(desktop); run(film, 24, 20, 60); expect(film.hopeless).toBe(0);      // where sixty are wanted it has to do better: 40 a second
    const jerky = new Governor(desktop); run(jerky, 34, 30, 60); expect(jerky.hopeless).toBeCloseTo(34);
    const g = new Governor(phone); let t = run(g, 80, 70, 3.2); t = run(g, 33.4, 8, 10, t);
    expect(g.hopeless).toBe(0);
  });
  it('does not carry the verdict over a pause', () => {
    const g = new Governor(phone); run(g, 80, 70, 60); g.reset();
    expect(g.hopeless).toBe(0);
  });
});
