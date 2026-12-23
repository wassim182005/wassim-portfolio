import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { KEYS, makeState, sample } from '../../src/scene/keys';
import { blend } from '../../src/ui/stills';
import { storyTime } from '../../src/ui/story';

const at = (p: number) => { const s = makeState(); sample(p, s); return s; };
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('the day', () => {
  it('has its cues in order, from dawn to night', () => {
    const p = KEYS.map(k => k.p);
    expect(p).toEqual([...p].sort((a, b) => a - b));
    expect(at(0).sunEl).toBeGreaterThan(0);
    expect(at(0.45).sunEl).toBeGreaterThan(45);
    expect(at(1).sunEl).toBeLessThan(-12);
  });
  it('moves without jumps and without holes', () => {
    let a = at(0);
    for (let i = 1; i <= 1000; i++) {
      const b = at(i / 1000);
      for (const [k, v] of Object.entries(b)) {
        if (typeof v === 'number') expect(Number.isFinite(v), `${k} at ${i / 1000}`).toBe(true);
        else expect(Math.abs(lum(v as THREE.Color) - lum((a as unknown as Record<string, THREE.Color>)[k])), `${k} at ${i / 1000}`).toBeLessThan(0.03);
      }
      expect(Math.abs(b.sunEl - a.sunEl)).toBeLessThan(0.6);
      a = b;
    }
  });
  it('never brightens the sky again after sundown', () => {
    let last = Infinity;
    for (let p = 0.8; p <= 1.0001; p += 0.01) { const h = lum(at(p).horizon); expect(h).toBeLessThanOrEqual(last + 1e-3); last = h; }
  });
  it('is hit exactly at every key', () => {
    for (const k of KEYS) if (k.sunEl !== undefined) expect(at(k.p).sunEl).toBeCloseTo(k.sunEl, 5);
  });
});

describe('stills', () => {
  it('stand still at their own hour and cross-fade between', () => {
    expect(blend(0)).toEqual({ i: 0, f: 0 });
    expect(blend(1)).toEqual({ i: 6, f: 1 });
    expect(blend(0.45).f).toBe(0);
    const mid = blend((0.3 + 0.45) / 2); expect(mid.i).toBe(2); expect(mid.f).toBeCloseTo(0.5, 5);
  });
});

describe('story time', () => {
  const anchors = [{ y: 0, t: 0 }, { y: 1000, t: 0.2 }, { y: 1500, t: 0.21 }, { y: 4000, t: 1 }];
  it('runs from anchor to anchor', () => {
    expect(storyTime(anchors, -50)).toBe(0);
    expect(storyTime(anchors, 500)).toBeCloseTo(0.1);
    expect(storyTime(anchors, 1250)).toBeCloseTo(0.205);
    expect(storyTime(anchors, 9999)).toBe(1);
  });
  it('never runs backwards, even over anchors that share a place', () => {
    const same = [{ y: 0, t: 0 }, { y: 100, t: 0.3 }, { y: 100, t: 0.5 }, { y: 300, t: 1 }];
    let last = -1; for (let y = 0; y <= 320; y++) { const t = storyTime(same, y); expect(t).toBeGreaterThanOrEqual(last); last = t; }
  });
});
