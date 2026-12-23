import { describe, expect, it } from 'vitest';
import { ground, dunes, stripField, terrainField } from '../../src/scene/shapes/land';
import { cut, type Field } from '../../src/scene/shapes/grid';
import { PieceList, type Pieces } from '../../src/scene/shapes/pack';
import { rocks } from '../../src/scene/shapes/rocks';
import { flora } from '../../src/scene/shapes/plants';
import { ERGS } from '../../src/scene/layout';

const LOUD = !!process.env.LOUD;
/** Triangles in a drawing when every piece shows level `k`. */
const count = (p: Pieces, k: number) => { let n = 0; for (let i = 0; i < p.n; i++) n += p.range[(i * p.levels + k) * 2 + 1] / 3; return n; };

/** Edges used by a single triangle, in a mesh drawn from these pieces at these levels: the border of the whole, and nothing else. */
function openEdges(index: ArrayLike<number>, p: Pieces, level: (i: number) => number) {
  const seen = new Map<number, number>(), N = 4194304;
  for (let i = 0; i < p.n; i++) {
    const o = (i * p.levels + level(i)) * 2;
    for (let k = p.range[o]; k < p.range[o] + p.range[o + 1]; k += 3) for (let e = 0; e < 3; e++) {
      const a = index[k + e], b = index[k + (e + 1) % 3], key = Math.min(a, b) * N + Math.max(a, b);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  return [...seen].filter(([, n]) => n === 1).map(([k]) => [Math.floor(k / N), k % N]);
}

describe('patches of ground', () => {
  const W = 41, H = 61, pos = new Float32Array(W * H * 3), nrm = new Float32Array(W * H * 3);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = (r * W + c) * 3; pos[i] = c; pos[i + 1] = Math.sin(c * 0.4) + Math.cos(r * 0.3); pos[i + 2] = -r; nrm[i + 1] = 1; }
  const f: Field = { W, H, pos, nrm };
  const make = () => { const list = new PieceList(4); cut(f, list, { cw: 20, rh: 20, tries: [[2, 2], [4, 4], [10, 10]], budgets: [0.5, 0.25, 0.12] }); return { list, p: list.finish() }; };

  it('has no gap between neighbours, whatever detail each one shows', () => {
    const { list, p } = make();
    expect(p.n).toBe(6);
    for (let seed = 0; seed < 12; seed++) {
      const open = openEdges(list.index, p, i => (i * 7 + seed * 3) % 4);
      // an open edge may only lie on the border of the field
      for (const [a, b] of open) for (const v of [a, b]) { const c = v % W, r = Math.floor(v / W); expect(c === 0 || c === W - 1 || r === 0 || r === H - 1).toBe(true); }
      expect(open.length).toBe(2 * (W - 1) + 2 * (H - 1));
    }
  });
  it('gets simpler level by level and knows how far each one strays', () => {
    const { p } = make();
    for (let i = 0; i < p.n; i++) for (let k = 1; k < 4; k++) {
      const a = (i * 4 + k - 1), b = i * 4 + k;
      expect(p.range[b * 2 + 1]).toBeLessThanOrEqual(p.range[a * 2 + 1]); expect(p.stray[b]).toBeGreaterThanOrEqual(p.stray[a]);
    }
    expect(p.stray[1]).toBeGreaterThan(0.01); expect(p.stray[3]).toBeLessThan(3);
  });
  it('keeps the full drawing in one run at the start of the index', () => {
    const { list, p } = make();
    expect(list.full).toBe((W - 1) * (H - 1) * 6);
    for (let i = 0; i < p.n; i++) expect(p.range[i * 8] + p.range[i * 8 + 1]).toBeLessThanOrEqual(list.full);
  });
  it('faces up everywhere', () => {
    const { list, p } = make();
    for (let i = 0; i < p.n * 4; i++) for (let k = p.range[i * 2]; k < p.range[i * 2] + p.range[i * 2 + 1]; k += 3) {
      const [a, b, c] = [0, 1, 2].map(e => list.index[k + e] * 3), ux = pos[b] - pos[a], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vz = pos[c + 2] - pos[a + 2];
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });
});

describe('the ground of the ride', () => {
  it('covers the land and thins out with distance', () => {
    const t = performance.now(), g = ground(true), took = performance.now() - t, p = g.pieces;
    if (LOUD) console.log('ground', took.toFixed(0) + ' ms', g.geo.at.position.a.length / 3, 'vertices', [0, 1, 2, 3].map(k => Math.round(count(p, k))), p.n, 'pieces', [1, 2, 3].map(k => { const s = Array.from({ length: p.n }, (_, i) => p.stray[i * 4 + k]).sort((a, b) => a - b); return s[s.length >> 1].toFixed(3) + '/' + s[s.length - 1].toFixed(2); }));
    const cells = (f: Field) => (f.W - 1) * (f.H - 1) * 2;
    expect(count(p, 0)).toBe(cells(terrainField()) + cells(stripField()));
    expect(count(p, 3)).toBeLessThan(count(p, 0) * 0.14);
    expect(g.geo.ix).toBeInstanceOf(Uint32Array);
  });
  it('draws the dunes with a vertex on every crest', () => {
    for (const e of ERGS) {
      const t = performance.now(), g = dunes(e), took = performance.now() - t, p = g.pieces, P = g.geo.at.position.a;
      if (LOUD) console.log('dunes', e.wl, took.toFixed(0) + ' ms', P.length / 3, 'vertices', [0, 1, 2, 3].map(k => Math.round(count(p, k))), p.n, 'pieces', [1, 2, 3].map(k => { const s = Array.from({ length: p.n }, (_, i) => p.stray[i * 4 + k]).sort((a, b) => a - b); return s[s.length >> 1].toFixed(3) + '/' + s[s.length - 1].toFixed(2); }));
      expect(count(p, 0)).toBeGreaterThan(5000); expect(count(p, 0)).toBeLessThan(90000);
      for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) throw new Error('a dune vertex is nowhere');
      const N = g.geo.at.aBaseN.a; for (let i = 0; i < N.length; i += 3) expect(N[i + 1]).toBeGreaterThan(0.2);
    }
  });
  it('is the land everything stands on', () => { const f = terrainField(); expect(f.W * f.H * 3).toBe(f.pos.length); });
});

describe('plants and stones', () => {
  it('stand in the order the rider meets them, each with a ball round it and a rank', () => {
    rocks(true);
    const t = performance.now(), f = flora(true), took = performance.now() - t;
    if (LOUD) console.log('flora', took.toFixed(0) + ' ms', f.stands.map(s => `${s.kind}${s.v}:${s.n}`).join(' '), Object.entries(f.shapes).map(([k, v]) => k + ' ' + v.map(l => l.map(p => (p.ix ? p.ix.length : p.at.position.a.length / 3) / 3).join('/')).join(' ')).join('; '), f.splats.length / 5, f.tall.length / 7);
    for (const s of f.stands) {
      expect(s.n).toBeGreaterThan(5);
      for (let i = 1; i < s.n; i++) expect(s.m[i * 16 + 14]).toBeLessThanOrEqual(s.m[(i - 1) * 16 + 14]);
      for (let i = 0; i < s.n; i++) { expect(s.rank[i]).toBeGreaterThanOrEqual(0); expect(s.rank[i]).toBeLessThan(1); expect(Math.hypot(s.at[i * 4] - s.m[i * 16 + 12], s.at[i * 4 + 2] - s.m[i * 16 + 14])).toBeLessThan(6); }
    }
  });
  it('make do with one shape of each kind on a phone', () => { rocks(false); expect(flora(false).stands.length).toBe(5); });
});
