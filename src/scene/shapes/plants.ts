import { BufferAttribute, BufferGeometry, Euler, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FORMATIONS, formationsNear, keepOpen, rideOffAt, SITES, Z0, Z1 } from '../layout';
import { heightAt, mounds, pathX, smoothstep, fbm, noise2 } from '../noise';
import { pack, type Packed } from './pack';
import { rockAt, surfaceAt } from './rocks';

/**
 * Saharan vegetation and stones: drinn bunch-grass, twiggy grey-green shrubs, umbrella-thorn acacias, varnished
 * stones, and the pebbles you only notice from the saddle. Shapes, and where each one stands along the road.
 */

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rnd = () => number;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

/**
 * Triangle soup with everything the plant shader needs: aBend 0 at the root → 1 at the tips (wind, occlusion),
 * aTone 0..1 per blade or leaf (colour variation), aWood 1 on bark. Leaves carry the normal of the crown they
 * belong to, not of their own tiny face: that is what makes foliage light up as a soft volume.
 */
class Plant {
  pos: number[] = []; nrm: number[] = []; bend: number[] = []; tone: number[] = []; wood: number[] = []; side: number[] = []; run: number[] = [];
  /** `off`: how far each corner stands from the middle line of its blade or twig (vector, metres); 0 = on it. `along`: which way a flat blade runs there. */
  tri(a: Vector3, b: Vector3, c: Vector3, n: Vector3 | [Vector3, Vector3, Vector3], bend: [number, number, number], tone: number, wood = 0, off: (Vector3 | 0)[] = [0, 0, 0], along: (Vector3 | 0)[] = [0, 0, 0]) {
    const ns = Array.isArray(n) ? n : [n, n, n];
    [a, b, c].forEach((p, i) => { this.pos.push(p.x, p.y, p.z); this.nrm.push(ns[i].x, ns[i].y, ns[i].z); this.bend.push(bend[i]); this.tone.push(tone); this.wood.push(wood); const o = off[i], w = along[i]; if (o) this.side.push(o.x, o.y, o.z); else this.side.push(0, 0, 0); if (w) this.run.push(w.x, w.y, w.z); else this.run.push(0, 0, 0); });
  }
  /** a tapering twig or limb with `k` sides */
  limb(a: Vector3, b: Vector3, ra: number, rb: number, k: number, ba: number, bb: number, tone: number, wood = 1) {
    const d = b.clone().sub(a).normalize(), u = (Math.abs(d.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).cross(d).normalize(), v = d.clone().cross(u);
    for (let i = 0; i < k; i++) {
      const t0 = (i / k) * Math.PI * 2, t1 = ((i + 1) / k) * Math.PI * 2;
      const n0 = u.clone().multiplyScalar(Math.cos(t0)).addScaledVector(v, Math.sin(t0)), n1 = u.clone().multiplyScalar(Math.cos(t1)).addScaledVector(v, Math.sin(t1));
      const oa0 = n0.clone().multiplyScalar(ra), oa1 = n1.clone().multiplyScalar(ra), ob0 = n0.clone().multiplyScalar(rb), ob1 = n1.clone().multiplyScalar(rb);
      const a0 = a.clone().add(oa0), a1 = a.clone().add(oa1), b0 = b.clone().add(ob0), b1 = b.clone().add(ob1);
      this.tri(a0, b0, a1, [n0, n0, n1], [ba, bb, ba], tone, wood, [oa0, ob0, oa1]); this.tri(a1, b0, b1, [n1, n0, n1], [ba, bb, bb], tone, wood, [oa1, ob0, ob1]);
    }
  }
  /** a leaf: a narrow diamond, folded a little along its midrib */
  leaf(at: Vector3, dir: Vector3, len: number, w: number, crown: Vector3, bend: number, tone: number, rnd: Rnd) {
    const side = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(dir).normalize(), mid = at.clone().addScaledVector(dir, len * 0.45), tip = at.clone().addScaledVector(dir, len);
    const ol = side.clone().multiplyScalar(w), or = side.multiplyScalar(-w), l = mid.clone().add(ol), r = mid.add(or), n = crown;
    this.tri(at, l, tip, n, [bend, bend, bend], tone, 0, [0, ol, 0], [0, dir, 0]); this.tri(at, tip, r, n, [bend, bend, bend], tone, 0, [0, 0, or], [0, 0, dir]);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aBend', new Float32BufferAttribute(this.bend, 1)); g.setAttribute('aTone', new Float32BufferAttribute(this.tone, 1)); g.setAttribute('aWood', new Float32BufferAttribute(this.wood, 1));
    g.setAttribute('aSide', new Float32BufferAttribute(this.side, 3)); g.setAttribute('aRun', new Float32BufferAttribute(this.run, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Drinn (Stipagrostis): a clump of long arching blades, dry straw outside, greener inside, a few seed stalks. */
function tuftGeometry(rnd: Rnd, fine: boolean): BufferGeometry {
  const p = new Plant(), blades = fine ? 46 : 15, seg = fine ? 4 : 2;
  for (let i = 0; i < blades; i++) {
    const a = rnd() * Math.PI * 2, out = Math.pow(rnd(), 0.7), len = (0.5 + rnd() * 0.55) * (1.05 - out * 0.25), w = (fine ? 0.009 : 0.02) + rnd() * 0.007;
    const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), lean = 0.16 + out * 0.95, droop = 0.25 + rnd() * 0.75;
    const root = dir.clone().multiplyScalar(0.02 + out * 0.07), tone = Math.min(1, out * 0.6 + rnd() * 0.5);
    const at = (t: number) => root.clone().addScaledVector(dir, len * lean * t * (0.55 + 0.45 * t)).add(V(0, len * (t - droop * lean * 0.55 * t * t * t), 0));
    for (let s = 0; s < seg; s++) {
      const t0 = s / seg, t1 = (s + 1) / seg, p0 = at(t0), p1 = at(t1), w0 = w * (1 - t0 * t0), w1 = w * (1 - t1 * t1);
      const n = dir.clone().multiplyScalar(0.55).add(V(0, 0.75, 0)).addScaledVector(side, rnd() * 0.3 - 0.15).normalize();
      const r0 = at(t0 + 0.02).sub(at(t0 - 0.02)).normalize(), r1 = at(t1 + 0.02).sub(at(t1 - 0.02)).normalize();
      const o0 = side.clone().multiplyScalar(w0), o1 = side.clone().multiplyScalar(w1), m0 = o0.clone().negate(), m1 = o1.clone().negate();
      const a0 = p0.clone().add(o0), b0 = p0.clone().add(m0), a1 = p1.clone().add(o1), b1 = p1.clone().add(m1);
      p.tri(a0, b0, a1, n, [t0, t0, t1], tone, 0, [o0, m0, o1], [r0, r0, r1]); if (s < seg - 1) p.tri(b0, b1, a1, n, [t0, t1, t1], tone, 0, [m0, m1, o1], [r0, r1, r1]);
    }
  }
  if (fine) for (let i = 0; i < 5; i++) {
    const a = rnd() * 6.28, tip = V(Math.cos(a) * 0.22, 1.02 + rnd() * 0.25, Math.sin(a) * 0.22), base = V(Math.cos(a) * 0.03, 0.1, Math.sin(a) * 0.03);
    const tone = 0.8 + rnd() * 0.18;                                                   // stalk and seeds share it, so they thin out together
    p.limb(base, tip, 0.004, 0.0025, 3, 0.1, 1, tone, 0);
    for (let k = 0; k < 8; k++) { const t = 0.7 + k * 0.036; p.leaf(base.clone().lerp(tip, t), V(rnd() - 0.5, 1.1, rnd() - 0.5).normalize(), 0.07, 0.006, V(0, 1, 0), 1, tone, rnd); }
  }
  return p.build();
}

/** A desert shrub: a dome of thin woody stems forking twice, with small leaves only towards the light. */
function shrubGeometry(rnd: Rnd, fine: boolean): BufferGeometry {
  const p = new Plant(), stems = fine ? 15 : 7;
  const crown = (q: Vector3) => V(q.x, q.y - 0.18, q.z).normalize();
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2 + rnd() * 0.5, lean = 0.2 + Math.pow(rnd(), 0.6) * 0.95, len = 0.34 + rnd() * 0.22;
    const dir = V(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
    const root = V(Math.cos(a) * 0.05, -0.02, Math.sin(a) * 0.05), fork = root.clone().addScaledVector(dir, len);
    p.limb(root, fork, 0.012, 0.007, fine ? 4 : 3, 0, 0.35, 0.3 + rnd() * 0.3);
    const kids = fine ? 4 : 2;
    for (let k = 0; k < kids; k++) {
      const d2 = dir.clone().add(V(rnd() - 0.5, (rnd() - 0.25) * 0.8, rnd() - 0.5).multiplyScalar(1.15)).normalize(), f2 = fork.clone().addScaledVector(d2, 0.18 + rnd() * 0.2);
      const tw = fine ? 0.4 + rnd() * 0.3 : 0.5; p.limb(fork, f2, 0.006, 0.003, 3, 0.35, 0.8, tw);
      const twigs = fine ? 3 : 1;
      for (let m = 0; m < twigs; m++) {
        const d3 = d2.clone().add(V(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).multiplyScalar(1.2)).normalize(), end = f2.clone().addScaledVector(d3, 0.1 + rnd() * 0.14);
        const te = fine ? 0.5 + rnd() * 0.3 : 0.6; p.limb(f2, end, 0.003, 0.0012, 3, 0.8, 1, te);
        const leaves = fine ? 9 : 7;
        for (let l = 0; l < leaves; l++) {
          const t = rnd(), at = f2.clone().lerp(end, t).add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(fine ? 0.035 : 0.17));
          p.leaf(at, d3.clone().add(V(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5)).normalize(), fine ? 0.045 + rnd() * 0.03 : 0.12, fine ? 0.0095 : 0.034, crown(at), 0.75 + 0.25 * t, rnd(), rnd);
        }
      }
    }
  }
  return p.build();
}

/** Umbrella thorn (Acacia raddiana): a short leaning trunk, limbs forking upwards, flat tiers of fine foliage. */
function acaciaGeometry(rnd: Rnd, fine: boolean): BufferGeometry {
  const p = new Plant(), tips: Vector3[] = [], H = 3.7 + rnd() * 0.7;
  const grow = (from: Vector3, dir: Vector3, len: number, r: number, depth: number) => {
    let a = from.clone(), d = dir.clone(); const parts = fine ? 4 : 2;
    for (let i = 0; i < parts; i++) {                                                  // limbs bend, they are not poles
      const b = a.clone().addScaledVector(d, len / parts), r0 = r * (1 - (i / parts) * 0.35), r1 = r * (1 - ((i + 1) / parts) * 0.35);
      p.limb(a, b, r0, r1, depth === 0 ? 7 : fine ? 5 : 4, Math.min(1, a.y / H) * 0.3, Math.min(1, b.y / H) * 0.3, 0.3 + rnd() * 0.25);
      a = b; d.add(V((rnd() - 0.5) * 0.36, depth ? (a.y > H * 0.8 ? -0.22 : 0.1) : 0.04, (rnd() - 0.5) * 0.36)).normalize();
    }
    if (depth >= (fine ? 3 : 2) || a.y > H) { tips.push(a); return; }
    const kids = depth === 0 ? 3 : 2 + (rnd() < 0.4 ? 1 : 0), spin = rnd() * 6.28;
    for (let k = 0; k < kids; k++) {
      const t = spin + (k / kids) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
      grow(a, d.clone().multiplyScalar(0.62).add(V(Math.cos(t) * 0.86, 0.3 + rnd() * 0.25, Math.sin(t) * 0.86)).normalize(), len * (0.66 + rnd() * 0.16), r * 0.58, depth + 1);
    }
  };
  grow(V(0, -0.1, 0), V((rnd() - 0.5) * 0.35, 1, (rnd() - 0.5) * 0.35).normalize(), 1.35 + rnd() * 0.5, 0.15, 0);
  const cy = tips.reduce((s, t) => s + t.y, 0) / tips.length;
  for (const t of tips) {
    const n = fine ? 62 : 16, R = 0.62 + rnd() * 0.5, tier = (rnd() - 0.4) * 0.22;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * R, at = V(t.x + Math.cos(a) * q, cy * 0.45 + t.y * 0.55 + 0.1 + tier + (rnd() - 0.5) * 0.17 - q * 0.05, t.z + Math.sin(a) * q);
      const up = V(at.x * 0.2 + (rnd() - 0.5) * 0.5, 1, at.z * 0.2 + (rnd() - 0.5) * 0.5).normalize();
      p.leaf(at, V(Math.cos(a) + (rnd() - 0.5), (rnd() - 0.45) * 0.7, Math.sin(a) + (rnd() - 0.5)).normalize(), fine ? 0.2 + rnd() * 0.12 : 0.44, fine ? 0.034 : 0.13, up, 0.6 + 0.4 * rnd(), rnd(), rnd);
    }
  }
  return p.build();
}

/** A weathered stone: a worn block with fracture faces, lying in the sand. */
function stoneGeometry(rnd: Rnd, detail: number): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as BufferAttribute, v = V(), o = rnd() * 60;
  const sx = 0.8 + rnd() * 0.4, sy = 0.44 + rnd() * 0.24, sz = 0.7 + rnd() * 0.35;
  const planes = Array.from({ length: 6 }, () => ({ n: V(rnd() - 0.5, (rnd() - 0.3) * 0.9, rnd() - 0.5).normalize(), d: 0.55 + rnd() * 0.32 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.divideScalar(Math.pow(Math.abs(v.x) ** 2.6 + Math.abs(v.y) ** 2.6 + Math.abs(v.z) ** 2.6, 1 / 2.6));
    for (const f of planes) { const d = v.dot(f.n) - f.d; if (d > 0) v.addScaledVector(f.n, -d * 0.88); }
    v.multiplyScalar(1 + noise2(v.x * 2.2 + o, v.z * 2.2 + v.y * 1.7) * 0.1);
    v.set(v.x * sx, v.y * sy, v.z * sz);
    if (v.y < -0.16) v.y = -0.16 + (v.y + 0.16) * 0.3;
    p.setXYZ(i, v.x, v.y + 0.1, v.z);
  }
  g.computeVertexNormals();
  const n = p.count, zero = new Float32Array(n);
  g.setAttribute('aBend', new BufferAttribute(zero, 1)); g.setAttribute('aTone', new BufferAttribute(zero.slice(), 1)); g.setAttribute('aWood', new BufferAttribute(zero.slice(), 1));
  return g;
}

export type Kind = 'tuft' | 'shrub' | 'acacia' | 'stone' | 'pebble';
/**
 * All plants of one shape, from the start of the ride to its end. `m`: a matrix each; `at`: the ball round each;
 * `rank`: 0..1, the order in which they are left out on a device that cannot draw them all.
 */
export type Stand = { kind: Kind; v: number; n: number; m: Float32Array; at: Float32Array; rank: Float32Array };
export type Splat = { x: number; z: number; r: number; s: number };
export type ShadowItem = { x: number; y: number; z: number; h: number; w: number; arm?: number };
export type Flora = {
  /** Finest first. */
  shapes: Record<Kind, Packed[][]>;
  stands: Stand[];
  /** Soft contact shadows for the occlusion map, and what throws a long shadow at a low sun: each with its rank. */
  splats: Float32Array; tall: Float32Array;
};

const clearOfRock = (x: number, z: number, pad: number) => !formationsNear(x, z).some(f => Math.hypot(x - f.x, z - f.z) < f.r * (1.3 + pad));

/** `fine` false: a phone's set, one shape for each kind instead of two or three. Needs the rocks to be there (surfaceAt). */
export function flora(fine: boolean): Flora {
  const rnd = mulberry32(4242), order = mulberry32(97);
  const tufts = [0, 1].map(() => tuftGeometry(rnd, true)), farTufts = [0, 1].map(() => tuftGeometry(rnd, false));
  const shrubs = [0, 1].map(() => shrubGeometry(rnd, true)), farShrubs = [0, 1].map(() => shrubGeometry(rnd, false));
  const pebbles = [0, 1].map(() => stoneGeometry(rnd, 1));
  const some = <T,>(a: T[]) => (fine ? a : a.slice(0, 1)), each = (...levels: BufferGeometry[][]) => some(levels[0]).map((_, v) => levels.map(l => pack(l[v])));
  // the versions of a tree or a stone share a seed, so they share an outline
  const shapes: Flora['shapes'] = {
    tuft: each(tufts, farTufts), shrub: each(shrubs, farShrubs), pebble: each(pebbles),
    acacia: some([11, 29]).map(seed => [true, false].map(f => pack(acaciaGeometry(mulberry32(seed), f)))),
    stone: some([5, 17, 41]).map(seed => [5, 3, 1].map(d => pack(stoneGeometry(mulberry32(seed), d)))),
  };
  type One = { m: Matrix4; rank: number };
  const lists = Object.fromEntries((Object.keys(shapes) as Kind[]).map(k => [k, shapes[k].map(() => [] as One[])])) as Record<Kind, One[][]>;
  const variants: Record<Kind, number> = { tuft: 2, shrub: 2, acacia: 2, stone: 3, pebble: 2 };
  const splats: number[] = [], tall: number[] = [];

  const oasis = SITES.oasis(), camp = SITES.camp(), town = SITES.town(), CHUNK = 160;
  const m = new Matrix4(), q = new Quaternion(), pv = V(), sc = V(), up = V(0, 1, 0);
  const plains = (x: number, z: number) => smoothstep(-0.15, 0.25, fbm(x * 0.006 + 2.2, z * 0.006 - 9.1, 2));

  // nothing in a desert is spread evenly: grass stands where water has run, stones lie where a ledge has broken up,
  // and between them there is open sand. `bare`: the gravel plain of the oilfields, where next to nothing grows
  const grassy = (x: number, z: number) => smoothstep(0.02, 0.3, noise2(x * 0.021 + 5.2, z * 0.021) + 0.45 * noise2(x * 0.075, z * 0.075 - 3));
  const stony = (x: number, z: number) => smoothstep(0.06, 0.34, noise2(x * 0.026 - 8.1, z * 0.026 + 2.4) + 0.5 * noise2(x * 0.09 + 1, z * 0.09));
  const bare = (z: number) => smoothstep(-1240, -1380, z) * smoothstep(-1840, -1700, z);

  for (let zc = Z0 + 60; zc > Z1 - 700; zc -= CHUNK) {
    const place = (kind: Kind, count: number, dMin: number, dMax: number, crowd: number, accept: (x: number, z: number, d: number) => number, size: () => number) => {
      for (let i = 0; i < count; i++) {
        const z = zc - rnd() * CHUNK, side = rnd() < 0.5 ? -1 : 1, d = dMin + Math.pow(rnd(), crowd) * (dMax - dMin), x = pathX(z) + side * d;
        if (rnd() > accept(x, z, d)) continue;
        if (Math.hypot(x - camp.x, z - camp.z) < (kind === 'pebble' ? 3 : 9) || Math.hypot(x - oasis.x, z - oasis.z) < 36 || Math.hypot(x - town.x, z - town.z) < town.r - 4) continue;
        const y = surfaceAt(x, z), s = size();
        if (kind === 'pebble') q.setFromEuler(new Euler((rnd() - 0.5) * 0.7, rnd() * 6.28, (rnd() - 0.5) * 0.7));
        else {
          const e = 0.8, nx = surfaceAt(x - e, z) - surfaceAt(x + e, z), nz = surfaceAt(x, z - e) - surfaceAt(x, z + e);     // sit on the slope
          q.setFromUnitVectors(up, V(nx, 2 * e, nz).normalize().lerp(up, kind === 'acacia' ? 0.85 : 0.3).normalize()).multiply(new Quaternion().setFromAxisAngle(up, rnd() * Math.PI * 2));
        }
        sc.set(s, s * (0.8 + rnd() * 0.4), s * (0.85 + rnd() * 0.3));
        m.compose(pv.set(x, y - (kind === 'stone' || kind === 'pebble' ? s * 0.12 : 0.02), z), q, sc);
        const pick = Math.floor(rnd() * variants[kind]) % lists[kind].length, rank = order();
        // (after every draw of rnd(), so the rest of the scatter keeps its places)
        if (kind !== 'pebble' && keepOpen(x, z, kind === 'acacia' || kind === 'shrub' || (kind === 'stone' && s > 0.5))) continue;
        if (kind !== 'pebble' && kind !== 'stone' && y > heightAt(x, z) + 0.4) continue;       // nothing grows on loose scree
        if (kind === 'stone' && rockAt(x, z)) continue;                                         // the cliff itself stands there
        const off = rideOffAt(z); if (Math.abs(off) > 2 && kind !== 'pebble' && Math.abs(side * d - off) < (kind === 'acacia' ? 7 : 1.2 + s * 1.6)) continue;       // the rider comes through here
        lists[kind][pick].push({ m: m.clone(), rank });
        if (kind === 'pebble') continue;
        if (d < 200) {
          if (kind === 'acacia') tall.push(x, y, z, 4.0 * s, 0.16 * s, 1.9 * s, rank);
          else if (kind === 'shrub') tall.push(x, y, z, 0.7 * s, 0.4 * s, 0, rank);
          else if (kind === 'stone' && s > 0.45) tall.push(x, y, z, 0.45 * s, 0.36 * s, 0, rank);
        }
        const reach = { tuft: 0.5, shrub: 0.8, acacia: 2.6, stone: 0.8 }[kind] * s;
        splats.push(x, z, Math.max(1.4, reach * 1.5), kind === 'tuft' ? 0.16 : kind === 'stone' ? 0.3 : 0.42, rank);
      }
    };
    // plants gather in the hollows and along the road's shoulders, and leave the ruts alone
    place('tuft', 520, 3.8, 200, 1.7, (x, z) => clearOfRock(x, z, 0) ? (0.03 + 0.97 * grassy(x, z)) * (0.25 + 0.75 * plains(x, z)) * (1 - 0.85 * bare(z)) : 0, () => 0.4 + rnd() * rnd() * 1.0);
    place('shrub', 74, 5.2, 300, 1.7, (x, z) => clearOfRock(x, z, 0) ? (0.1 + 0.9 * grassy(x, z)) * (0.3 + 0.7 * plains(x, z)) * (1 - 0.8 * bare(z)) : 0, () => 0.6 + rnd() * 0.95);
    place('acacia', 7, 20, 700, 1.5, (x, z) => clearOfRock(x, z, 0.4) ? (0.4 + 0.6 * plains(x, z)) * (1 - 0.7 * bare(z)) : 0, () => 0.85 + rnd() * 0.5);
    place('stone', 330, 3.3, 260, 1.7, (x, z) => 0.04 + 0.9 * stony(x, z), () => 0.1 + Math.pow(rnd(), 3.6) * 0.95);
    place('pebble', 1500, 1.5, 13, 0.9, (x, z, d) => (0.12 + 0.88 * smoothstep(2.0, 3.2, d) * (1 - smoothstep(4.5, 13, d) * 0.72)) * (0.25 + 0.75 * smoothstep(-0.1, 0.35, noise2(x * 0.35, z * 0.35))), () => 0.012 + Math.pow(rnd(), 2.6) * 0.075);
  }

  // what holds a mound together: a bush on its crown, grass in its lee
  for (const o of mounds().all) {
    const put = (kind: 'shrub' | 'tuft', x: number, z: number, s: number) => {
      const y = surfaceAt(x, z), rank = order() * 0.7, pick = Math.floor(rnd() * variants[kind]) % lists[kind].length;
      q.setFromAxisAngle(up, rnd() * Math.PI * 2); m.compose(pv.set(x, y - 0.04, z), q, sc.set(s, s * (0.8 + rnd() * 0.3), s));
      lists[kind][pick].push({ m: m.clone(), rank }); splats.push(x, z, Math.max(1.4, s * (kind === 'shrub' ? 1.2 : 0.8)), kind === 'shrub' ? 0.42 : 0.18, rank);
      if (kind === 'shrub') tall.push(x, y, z, 0.7 * s, 0.4 * s, 0, rank);
    };
    const bushes = o.r > 4.2 ? 2 : 1;
    for (let i = 0; i < bushes; i++) { const a = rnd() * 6.28, d = o.r * (0.06 + rnd() * 0.24) * (i + 0.6); put('shrub', o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, 0.55 + o.r * 0.1 + rnd() * 0.45); }
    for (let i = 0; i < 2 + rnd() * 5; i++) { const a = rnd() * 6.28, d = o.r * (0.3 + rnd() * 0.7), lee = o.r * 0.5 * rnd(); put('tuft', o.x + Math.cos(a) * d + 0.829 * lee, o.z + Math.sin(a) * d + 0.559 * lee, 0.35 + rnd() * 0.5); }
  }

  // fallen blocks at the foot of every cliff
  for (const f of FORMATIONS) {
    const n = Math.round(f.r / 5);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = f.r * (1.4 + rnd() * 0.6), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r * f.ell;
      const s = f.r < 14 ? 0.25 + rnd() * 0.45 : 0.6 + Math.pow(rnd(), 2) * Math.min(4.5, f.r * 0.055);
      if (Math.abs(x - pathX(z)) < 4 + s) continue;
      q.setFromEuler(new Euler(rnd() * 0.6, rnd() * 6.28, rnd() * 0.6));
      m.compose(pv.set(x, surfaceAt(x, z) - s * 0.18, z), q, sc.set(s, s * 0.8, s));
      const rank = order() * 0.8;                                                                                   // they matter more than a stone by the road
      if (rockAt(x, z)) continue;
      lists.stone[(i % 3) % lists.stone.length].push({ m: m.clone(), rank });
      splats.push(x, z, Math.max(1.4, s * 1.6), 0.35, rank);
    }
  }

  const stands: Stand[] = [], c = V();
  for (const kind of Object.keys(lists) as Kind[]) lists[kind].forEach((list, v) => {
    list.sort((a, b) => b.m.elements[14] - a.m.elements[14]);                                                         // in the order the rider meets them
    const n = list.length, out: Stand = { kind, v, n, m: new Float32Array(n * 16), at: new Float32Array(n * 4), rank: new Float32Array(n) }, ball = shapes[kind][v][0].ball;
    list.forEach((o, i) => {
      const e = o.m.elements, s = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      out.m.set(e, i * 16); c.set(ball[0], ball[1], ball[2]).applyMatrix4(o.m); out.at.set([c.x, c.y, c.z, ball[3] * s], i * 4); out.rank[i] = o.rank;
    });
    stands.push(out);
  });
  return { shapes, stands, splats: Float32Array.from(splats), tall: Float32Array.from(tall) };
}
