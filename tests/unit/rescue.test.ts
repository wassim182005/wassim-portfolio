import { describe, expect, it } from 'vitest';
import { Sim, WALL, FREE } from '../../src/ui/rescue-sim';

/** The illustration has to keep its own promises on any track a visitor can draw. */
describe('the Rescue Run illustration', () => {
  const tracks = [[56, 28], [28, 32], [40, 26]].flatMap(([w, h]) => Array.from({ length: 14 }, (_, s) => new Sim(1000 + s * 37, w, h)));

  it('delivers every drop, gets home and has battery left', () => {
    for (const s of tracks) {
      for (let i = 0; i < 20000 && !s.finished; i++) s.step(1 / 30);
      expect(s.finished, `track ${s.seed} ${s.w}×${s.h}`).toBe(true);
      expect(s.delivered).toBe(s.drops.length);
      expect(s.battery).toBeGreaterThan(0);
    }
  });
  it('never flies through rock', () => {
    for (const s of tracks) for (const p of s.trail) expect(s.walls[Math.floor(p.y) * s.w + Math.floor(p.x)], `track ${s.seed}`).toBe(0);
  });
  it('only knows what its rays have touched, and knows it correctly', () => {
    const s = new Sim(7, 56, 28); const before = s.known.filter(k => k).length;
    expect(before).toBeGreaterThan(0); expect(before).toBeLessThan(s.known.length * 0.4);
    for (let i = 0; i < 300; i++) s.step(1 / 30);
    s.known.forEach((k, c) => { if (k === WALL) expect(s.walls[c]).toBe(1); if (k === FREE) expect(s.walls[c]).toBe(0); });
  });
  it('draws the same track for the same number', () => {
    expect(new Sim(42, 56, 28).walls).toEqual(new Sim(42, 56, 28).walls);
  });
});
