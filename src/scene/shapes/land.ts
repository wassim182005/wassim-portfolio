import { BufferAttribute, BufferGeometry } from 'three';
import { baseHeight, heightAt, terrainMeshHeight, pathX, STRIP, smoothstep } from '../noise';
import { ERGS, ergMask, duneShape, type Erg } from '../layout';
import { cut, normals, type Field } from './grid';
import { PieceList, packed, ballOf, type Packed, type Pieces } from './pack';

export const Z_NEAR = 520;
export const Z_FAR = -3700;
const SPAN = 2300;

export type Drawing = { geo: Packed; pieces: Pieces; full: number };
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** The broad land: a grid that follows the road, dense near the rider and sparse towards the horizon. */
export function terrainField(fine = true): Field {
  const ROWS = fine ? 380 : 200, COLS = fine ? 220 : 120, W = COLS + 1, H = ROWS + 1, pos = new Float32Array(W * H * 3);
  for (let r = 0, k = 0; r < H; r++) {
    const z = Z_NEAR + (Z_FAR - Z_NEAR) * (r / ROWS), cx = pathX(z);
    for (let c = 0; c < W; c++) {
      const u = (c / COLS) * 2 - 1;
      // dense near the road but never sliver-thin: a linear term keeps columns >= ~1.2 m apart there
      const x = cx + Math.sign(u) * (0.06 * Math.abs(u) + 0.94 * Math.pow(Math.abs(u), 1.65)) * SPAN;
      pos[k++] = x; pos[k++] = terrainMeshHeight(x, z); pos[k++] = z;
    }
  }
  const idx = new Uint32Array(ROWS * COLS * 6);
  for (let r = 0, k = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const a = r * W + c, b = a + 1, d = a + W, e = d + 1;
    idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = b; idx[k++] = e; idx[k++] = d;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(idx, 1)); g.computeVertexNormals();
  return { W, H, pos, nrm: g.attributes.normal.array as Float32Array };
}

/** Columns across the strip: fine over the ruts and shoulders, wider towards the edge. */
const HALF = [0.14, 0.42, 0.62, 0.78, 0.92, 1.06, 1.24, 1.46, 1.78, 2.15, 2.55, 2.95, 3.3, 3.7, 4.15, 4.7, 5.4, 6.2, 7.1, 8.2, 9.4, 10.8, 12.4, 14.2, 16.2, 18.2, 20.3, 22.5, 24.8, 27.2, 29.7, 32.4, 35.2, 38.2, 41.4, 44.7, STRIP.half];
const HALF_LIGHT = [0.3, 0.7, 0.92, 1.2, 1.8, 2.6, 3.3, 4.2, 5.6, 7.6, 10.4, 13.6, 17.2, 21.2, 25.6, 30.4, 36, 42, STRIP.half];

/** The ground along the ride at the scale you see it from: ruts, shoulders, hummocks. */
export function stripField(fine = true): Field {
  const half = fine ? HALF : HALF_LIGHT, PER = fine ? 96 : 48, cols = [...half.map(v => -v).reverse(), ...half], W = cols.length, dz = 100 / PER, H = Math.ceil((STRIP.z0 - STRIP.z1) / 100) * PER + 1;
  const pos = new Float32Array(W * H * 3), Y = new Float32Array(W * H);
  for (let r = 0; r < H; r++) {
    const z = STRIP.z0 - r * dz, cx = pathX(z);
    for (let c = 0; c < W; c++) {
      const x = cx + cols[c], i = r * W + c, y = heightAt(x, z);
      Y[i] = y; pos[i * 3] = x; pos[i * 3 + 1] = y - 0.55 * smoothstep(44, STRIP.half, Math.abs(cols[c])); pos[i * 3 + 2] = z;   // hem tucked under the broad mesh
    }
  }
  return { W, H, pos, nrm: normals(W, H, pos, Y) };
}

/** The broad land and the strip under the rider, drawn as one. */
export function ground(fine: boolean): Drawing {
  const a = terrainField(fine), b = stripField(fine), list = new PieceList(4), nA = a.pos.length / 3;
  cut(a, list, { cw: 20, rh: 20, tries: [[2, 1], [2, 2], [4, 1], [4, 2], [4, 4], [10, 2], [10, 4], [10, 10]], budgets: [0.55, 0.27, 0.1] });
  // the ruts stay as long as anybody can see them
  const half = fine ? HALF : HALF_LIGHT, keep = new Set((fine ? [0.78, 0.92, 1.06, 2.55, 3.7] : [0.7, 0.92, 1.2, 3.3]).flatMap(v => { const k = half.indexOf(v); return [half.length + k, half.length - 1 - k]; }));
  cut(b, list, { cw: b.W - 1, rh: fine ? 96 : 48, tries: [[2, 2], [3, 4], [4, 8], [8, 12]], budgets: [0.5, 0.2, 0.09], col: c => keep.has(c), least: [0.045, 0.12, 0.3], shift: nA });
  const pos = new Float32Array(a.pos.length + b.pos.length), nrm = new Float32Array(pos.length);
  pos.set(a.pos); pos.set(b.pos, a.pos.length); nrm.set(a.nrm); nrm.set(b.nrm, a.nrm.length);
  const pieces = list.finish();
  return { geo: packed({ position: [pos, 3], normal: [nrm, 3] }, Uint32Array.from(list.index), ballOf(pos, range(nA))), pieces, full: list.full };
}

/**
 * One dune field. The grid runs along the crests: a column of vertices lies exactly on every crest and in every trough,
 * so the ridges stand against the sky as clean curves and not as stairs. aBaseN is the lie of the land underneath;
 * the crests' own normals are worked out per pixel (land.ts).
 */
export function dunes(e: Erg, fine = true): Drawing {
  const step = (e.wl < 160 ? 4 : e.wl < 250 ? 6 : 7) * (fine ? 1 : 1.6), windward = Math.round((e.c * e.wl) / step), slip = Math.max(4, Math.round(((1 - e.c) * e.wl) / (step * 2)));
  const phases = [...range(windward).map(i => (e.c * i) / windward), ...range(slip).map(i => e.c + ((1 - e.c) * i) / slip)], per = phases.length;
  const uv = (x: number, z: number) => [e.wx * x + e.wz * z, -e.wz * x + e.wx * z] as const;
  const bend = (u: number, v: number) => 24 * Math.sin(v * 0.0119 + 1.3) + 12 * Math.sin(v * 0.0297 + u * 0.0041 + 0.4) + 5 * Math.sin(v * 0.067 - u * 0.0093 + 2.2);
  // how far the field reaches, across the wind and along it
  let k0 = Infinity, k1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let z = e.z1 - 30; z <= e.z0 + 31; z += 20) for (let lat = e.a - 40; lat <= e.b + 41; lat += 20) {
    const [u, v] = uv(pathX(z) + lat, z), s = (u + bend(u, v)) / e.wl; k0 = Math.min(k0, Math.floor(s)); k1 = Math.max(k1, Math.ceil(s)); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const W = (k1 - k0) * per + 1, H = Math.ceil((v1 - v0) / step) + 1, N = W * H;
  const pos = new Float32Array(N * 3), base = new Float32Array(N), mask = new Float32Array(N);
  for (let r = 0; r < H; r++) {
    const v = v1 - r * step;                                                   // against the crests' own direction, so the faces look up
    for (let c = 0; c < W; c++) {
      const S = (k0 + Math.floor(c / per) + phases[c % per]) * e.wl;
      let u = S - bend(S, v);
      for (let i = 0; i < 4; i++) { const g = u + bend(u, v) - S, d = 1 + 0.0492 * Math.cos(v * 0.0297 + u * 0.0041 + 0.4) - 0.0465 * Math.cos(v * 0.067 - u * 0.0093 + 2.2); u -= g / d; }
      const x = e.wx * u - e.wz * v, z = e.wz * u + e.wx * v, i = r * W + c, m = ergMask(e, x, z);
      pos[i * 3] = x; pos[i * 3 + 2] = z; mask[i] = m;
      const near = z < e.z0 + 60 && z > e.z1 - 60 && Math.abs(x - pathX(z) - (e.a + e.b) / 2) < (e.b - e.a) / 2 + 70;
      base[i] = near ? baseHeight(x, z) : 0;
      pos[i * 3 + 1] = base[i] + m * duneShape(x, z, e.wl, e.h, e.c, e.wx, e.wz) - 0.8 * (1 - smoothstep(0, 0.25, m));
    }
  }
  const f: Field = { W, H, pos, nrm: normals(W, H, pos) }, list = new PieceList(4), under = normals(W, H, pos, base);
  cut(f, list, { cw: per, rh: 20, tries: [[1, 2], [2, 1], [2, 2], [3, 2], [2, 4], [4, 2], [4, 4], [5, 4], [5, 5], [10, 10]], budgets: [0.55, 0.27, 0.1], col: c => c % per === 0 || c % per === windward, alive: i => mask[i] > 0 });
  // only what is used travels
  const seat = new Int32Array(N).fill(-1); let n = 0;
  for (const i of list.index) if (seat[i] < 0) seat[i] = n++;
  const P = new Float32Array(n * 3), B = new Float32Array(n * 3);
  for (let i = 0; i < N; i++) if (seat[i] >= 0) for (let k = 0; k < 3; k++) { P[seat[i] * 3 + k] = pos[i * 3 + k]; B[seat[i] * 3 + k] = under[i * 3 + k]; }
  const pieces = list.finish(), ix = Uint32Array.from(list.index, i => seat[i]);
  return { geo: packed({ position: [P, 3], aBaseN: [B, 3] }, ix, ballOf(P, range(n))), pieces, full: list.full };
}

export const ergs = (fine: boolean): Drawing[] => ERGS.map(e => dunes(e, fine));
