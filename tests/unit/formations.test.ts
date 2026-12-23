import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FORMATIONS } from '../../src/scene/layout';
import { formationGeometry, rockAt, rocks, surfaceAt } from '../../src/scene/shapes/rocks';
import { flora } from '../../src/scene/shapes/plants';
import { heightAt, pathX } from '../../src/scene/noise';

describe('rock formations', () => {
  const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  const name = (f: (typeof FORMATIONS)[number]) => `${f.kind} at (${f.x.toFixed(0)}, ${f.z.toFixed(0)})`;
  const all = FORMATIONS.map(f => { const { g } = formationGeometry(f); return { f, g, m: new THREE.Mesh(g, both) }; });

  it('are placed along the whole ride', () => {
    expect(FORMATIONS.length).toBeGreaterThan(20);
  });

  // the back of a triangle is not drawn: wherever one looks from, the first thing met has to face the eye
  for (const kind of [...new Set(FORMATIONS.map(f => f.kind))]) it(`every ${kind} shows its outside from every side and from above`, () => {
    const wrong: string[] = []; let met = 0;
    for (const { f, g, m } of all.filter(({ f }) => f.kind === kind).filter((_, i, a) => i % Math.ceil(a.length / 6) === 0)) {
      g.computeBoundingBox(); const box = g.boundingBox!, foot = formationFoot(f), mid = box.getCenter(new THREE.Vector3()), far = f.r * 5;
      const look = (from: THREE.Vector3, to: THREE.Vector3, what: string) => { const d = to.sub(from).normalize(); ray.set(from, d); const hit = ray.intersectObject(m)[0]; if (!hit) return; met++; if (hit.face!.normal.dot(d) > 1e-3) wrong.push(`${name(f)} ${what}`); };
      for (let i = 0; i < 24; i++) { const a = i * 0.2618 + 0.07; for (const u of [0.1, 0.25, 0.45, 0.65, 0.85]) { const y = foot + f.h * u; look(new THREE.Vector3(f.x + Math.cos(a) * far, y, f.z + Math.sin(a) * far), new THREE.Vector3(mid.x, y, mid.z), `from ${i * 15}° at ${u}`); } }
      for (let i = 0; i < 24; i++) { const a = i * 0.2618, r = f.r * (0.1 + (i % 6) * 0.22), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r; look(new THREE.Vector3(x, 900, z), new THREE.Vector3(x, 0, z), 'from above'); }
    }
    expect(met).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });

  it('stand in the ground: no part of a foot hangs in the air', () => {
    const floating = all.filter(({ f, g }) => {
      const pos = g.attributes.position, segs = g.index!.getX(1);                    // the first ring is the foot
      return Array.from({ length: segs }, (_, i) => pos.getY(i) - heightAt(pos.getX(i), pos.getZ(i))).some(gap => gap > -Math.min(1, f.h * 0.15));
    }).map(({ f }) => name(f));
    expect(floating).toEqual([]);
  });

  it('keep their scree off the road', () => {
    let nearest = Infinity;                                                          // (the two low ledges beside the road are set by hand)
    for (const { f } of all.filter(({ f }) => f.kind !== 'wall')) for (let i = 0; i < 360; i++) for (let r = 1; r < 3; r += 0.1) {
      const x = f.x + Math.cos(i * Math.PI / 180) * f.r * r, z = f.z + Math.sin(i * Math.PI / 180) * f.r * r, d = Math.abs(x - pathX(z));
      if (d < nearest && surfaceAt(x, z) > heightAt(x, z)) nearest = d;
    }
    expect(nearest).toBeGreaterThan(5);
  });

  it('are where surfaceAt says they are: no fallen stone hangs in the air or is lost inside a rock', () => {
    rocks(true); const lost: string[] = []; let checked = 0;
    for (const s of flora(true).stands) if (s.kind === 'stone') for (let i = 0; i < s.n; i++) {
      const o = i * 16, x = s.m[o + 12], y = s.m[o + 13], z = s.m[o + 14], ground = heightAt(x, z), size = Math.hypot(s.m[o], s.m[o + 1], s.m[o + 2]);
      if (y < ground + 0.5) continue; checked++;                                     // on the plain itself
      ray.set(new THREE.Vector3(x, 700, z), down);
      const drawn = all.filter(({ f }) => Math.hypot(f.x - x, f.z - z) < f.r * 3.4 + 40).flatMap(({ m }) => ray.intersectObject(m)).map(h => h.point.y);
      const seen = 0.4 + Math.abs(x - pathX(z)) * 0.005;                              // what could be noticed from the road: a third of a degree
      if (rockAt(x, z) || !drawn.some(h => h > y - seen && h < y + 2 + size * 0.4)) lost.push(`(${x.toFixed(0)}, ${z.toFixed(0)}) at ${y.toFixed(1)}, drawn ${drawn.map(h => h.toFixed(1)).join(' ')}, ground ${ground.toFixed(1)}`);
    }
    expect(checked).toBeGreaterThan(80);
    expect(lost).toEqual([]);
  });

  it('get simpler with distance, and know how far each version strays', () => {
    const t = performance.now(), { pieces: p, geo } = rocks(true), took = performance.now() - t;
    const n = (k: number) => { let q = 0; for (let i = 0; i < p.n; i++) q += p.range[(i * p.levels + k) * 2 + 1] / 3; return q; };
    if (process.env.LOUD) console.log('rocks', took.toFixed(0) + ' ms', geo.at.position.a.length / 3, 'vertices', [0, 1, 2, 3].map(n), [1, 2, 3].map(k => { const s = Array.from({ length: p.n }, (_, i) => p.stray[i * 4 + k]).sort((a, b) => a - b); return s[s.length >> 1].toFixed(2) + '/' + s[s.length - 1].toFixed(2); }));
    expect(p.n).toBe(FORMATIONS.length + 1);                                          // and the arch
    expect(n(3)).toBeLessThan(n(0) * 0.15);
    for (let i = 0; i < p.n; i++) for (let k = 1; k < 4; k++) expect(p.stray[i * 4 + k]).toBeGreaterThanOrEqual(p.stray[i * 4 + k - 1]);
    expect(Math.max(...p.stray)).toBeLessThan(8);
  });
});

/** The ground a formation is built up from: the lowest under its rim. */
function formationFoot(f: (typeof FORMATIONS)[number]) { let lo = Infinity; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; lo = Math.min(lo, heightAt(f.x + Math.cos(a) * f.r * 1.05, f.z + Math.sin(a) * f.r * 1.05)); } return lo; }
