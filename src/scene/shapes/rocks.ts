import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from 'three';
import { FORMATIONS, SITES, ergAt, type Formation } from '../layout';
import { heightAt, noise2, pathX } from '../noise';
import { ballOf, packed, PieceList } from './pack';
import type { Drawing } from './land';

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The scree round every formation as it is drawn, ring by ring from the foot inwards, for things that stand on it. */
type Scree = { segs: number; steps: number; R: Float32Array; Y: Float32Array; reach: number };
const SCREE = new Map<Formation, Scree>();

/** A place as a formation sees it: how far out of its middle (as if it were round), and between which columns of its scree. */
function seenBy(f: Formation, { segs, reach }: Scree, x: number, z: number) {
  const dx = x - f.x, dz = z - f.z; if (dx * dx + dz * dz > reach * reach) return null;
  const c = Math.cos(f.rot), s = Math.sin(f.rot), lx = dx * c + dz * s, lz = (dz * c - dx * s) / f.ell;
  const a = ((Math.atan2(lz, lx) / (Math.PI * 2) + 1) % 1) * segs, j = Math.floor(a) % segs;
  return { r: Math.hypot(lx, lz), j, i: (j + 1) % segs, u: a - Math.floor(a) };
}

/** Height of what you would step on: the ground, or the scree where it covers the ground (once the rocks are made). */
export function surfaceAt(x: number, z: number): number {
  let h = heightAt(x, z);
  for (const [f, scree] of SCREE) {
    const at = seenBy(f, scree, x, z); if (!at) continue;
    const { r, j, i, u } = at, { segs, steps, R, Y } = scree, mix = (A: Float32Array, k: number) => A[k * segs + j] * (1 - u) + A[k * segs + i] * u;
    let r0 = mix(R, 0), y0 = mix(Y, 0);
    if (r > r0) continue;
    for (let k = 1; k <= steps; k++) {
      const r1 = mix(R, k), y1 = mix(Y, k);
      if (r >= r1 || k === steps) { h = Math.max(h, y0 + (y1 - y0) * Math.min(1, Math.max(0, (r0 - r) / Math.max(1e-3, r0 - r1)))); break; }
      r0 = r1; y0 = y1;
    }
  }
  return h;
}

/** Whether a rock itself stands here, inside the ring its scree ends in: nothing can be put down in such a place. */
export function rockAt(x: number, z: number): boolean {
  for (const [f, scree] of SCREE) {
    const at = seenBy(f, scree, x, z); if (!at) continue;
    const last = scree.steps * scree.segs; if (at.r < scree.R[last + at.j] * (1 - at.u) + scree.R[last + at.i] * at.u) return true;
  }
  return false;
}

/** A column of rock: its surface at height t (0 to 1) in direction j, and the heights it is drawn at. */
type Skin = { at: (j: number, t: number) => [number, number, number]; rings: number[]; H: number };

/** aGround of the cliffs, which no sand reaches. */
const AWAY: [number, number] = [-1e4, 0];

/** Lowest ground around the footprint, so the base is always buried in its talus. */
export function formationBase(f: Formation): number {
  let lo = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    lo = Math.min(lo, heightAt(f.x + Math.cos(a) * f.r * 1.05, f.z + Math.sin(a) * f.r * 1.05));
  }
  return lo;
}

/**
 * A sandstone formation as stacked beds. Each band (wall, ledge, cap) has its own vertices so
 * edges stay crisp while each wall stays smooth around its circumference.
 * Attribute aH: 0 at the foot, 1 at the top (used for base occlusion). aGround: height of the ground under the
 * scree and how much of it is dune, for the sand that banks up against the foot. aTile: metres to a tile of the rock
 * map, and a hundred more for each other kind of rock (formations.ts): 1 the dark sandstone of the Tassili, 2 lava.
 */
export function formationGeometry(f: Formation, ground = formationBase(f), fine = true): Rock {
  const rnd = mulberry32(f.seed);
  // rock near the road is seen in detail; a mesa on the horizon is only an outline
  const near = f.r / Math.max(20, Math.abs(f.x - pathX(f.z)) - f.r * 0.6);
  const pillar = f.kind === 'pillar', neck = f.kind === 'neck';
  const segs = Math.round((pillar ? 72 : neck ? 256 : f.r < 20 ? 168 : near > 0.6 ? 256 : near > 0.25 ? 192 : 128) * (fine ? 1 : 0.55));
  const harm = [2, 3, 4, 5, 7, 9, 13].map(k => ({ k, a: ((neck ? 0.16 : 0.3) / Math.pow(k, 0.75)) * (0.35 + rnd() * 0.9), ph: rnd() * Math.PI * 2 }));
  const outline = (th: number) => { let s = 1; for (const h of harm) s += h.a * Math.sin(h.k * th + h.ph); return Math.max(0.45, s); };
  // gullies: notches of random width and depth; some cut through every bed, others only a few
  const notches = Array.from({ length: 5 + Math.floor(rnd() * (f.r > 60 ? 16 : 8)) }, () => ({
    th: rnd() * Math.PI * 2, w: 0.025 + rnd() * 0.07, d: 0.04 + rnd() * 0.13, from: Math.floor(rnd() * f.layers), }));
  // collapsed sections: wide shallow scallops in the upper beds
  const scallops = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ th: rnd() * Math.PI * 2, w: 0.25 + rnd() * 0.4, d: 0.08 + rnd() * 0.12 }));
  const angDist = (a: number, b: number) => { const d = Math.abs(a - b) % (Math.PI * 2); return Math.min(d, Math.PI * 2 - d); };
  const bedPhase = Array.from({ length: f.layers + 1 }, () => ({ a: 0.02 + rnd() * 0.04, k: 3 + Math.floor(rnd() * 6), ph: rnd() * 6.283 }));
  const crumble = Array.from({ length: segs }, () => rnd());
  const lean = f.kind === 'spire' ? (rnd() - 0.5) * 0.25 : 0;
  const leanDir = rnd() * Math.PI * 2;
  const cr = Math.cos(f.rot), sr = Math.sin(f.rot);
  // vertical joints: the cliff breaks along them into buttresses that stand forward or back, each losing its own
  // share of the top, so the skyline steps instead of running smooth
  const joints: { th: number; inset: number; drop: number; gap: number }[] = [];
  {
    const n = Math.round((pillar ? 7 : neck ? 26 + f.r * 0.3 : f.r < 20 ? 15 : f.kind === 'spire' ? 13 : 17 + f.r * 0.11) * (0.85 + rnd() * 0.3));
    let a = rnd() * 0.3; const steps = Array.from({ length: n }, () => 0.45 + rnd() * rnd() * 2.2), sum = steps.reduce((x, y) => x + y, 0);
    for (const st of steps) { a += (st / sum) * Math.PI * 2; joints.push({ th: a % (Math.PI * 2), inset: rnd() * rnd() * 0.075, drop: rnd() < 0.3 ? 0.25 + rnd() * 0.75 : rnd() * 0.18, gap: 0.012 + rnd() * 0.03 }); }
    joints.sort((x, y) => x.th - y.th);
  }
  /** The buttress a direction falls in, and how close it is to the joint beside it (1 in the crack). */
  const buttress = (th: number) => {
    const t = ((th % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let i = joints.findIndex(q => q.th > t); if (i < 0) i = 0;
    const own = joints[(i - 1 + joints.length) % joints.length], next = joints[i];
    const d = Math.min(angDist(t, own.th), angDist(t, next.th)) * f.r;
    return { own, crack: Math.max(0, 1 - d / (f.r * 0.022 + 0.35)) };
  };

  // bed heights: uneven thicknesses
  const L = f.layers;
  const w = Array.from({ length: L }, () => 0.55 + rnd() * 0.9);
  if (f.kind === 'spire') w[L - 1] = 0.35;             // a thin caprock
  const sum = w.reduce((a, b) => a + b, 0);
  const top = ground + f.h;
  // geology: a cliff of stacked beds standing on a talus apron of fallen debris
  const talusFrac = ({ mesa: 0.34, butte: 0.42, spire: 0.3, wall: 0.36, pillar: 0.05, neck: 0.26 }[f.kind]) * (0.8 + rnd() * 0.4);
  const flare = ({ mesa: 0.55, butte: 0.75, spire: 0.85, wall: 0.6, pillar: 0.3, neck: 0.85 }[f.kind]) * (0.8 + rnd() * 0.4);
  const cliffBase = ground + f.h * talusFrac;
  const ys = [cliffBase];
  let acc = cliffBase;
  for (let i = 0; i < L; i++) { acc += (w[i] / sum) * (top - cliffBase); ys.push(acc); }

  // bed scales: taper upwards with a small step back at every ledge
  const taper = { mesa: 0.035, butte: 0.07, spire: 0.14, wall: 0.06, pillar: 0, neck: 0 }[f.kind];
  const scale: [number, number][] = [];
  let s = 1;
  for (let i = 0; i < L; i++) {
    const s0 = s;
    const s1 = s0 * (1 - taper * (0.6 + rnd() * 0.8));
    scale.push([s0, s1]);
    s = s1 * (1 - (rnd() < 0.35 ? 0 : 0.006 + rnd() * 0.028));   // some beds step back, some don't
  }
  if (f.kind === 'spire') { const [a] = scale[L - 1]; scale[L - 1] = [a * 1.12, a * 1.06]; }  // a modest caprock

  const point = (j: number, sc: number, y: number, bed: number, jitter: number, cliff = true): [number, number, number] => {
    const th = (j / segs) * Math.PI * 2;
    let cut = 0;
    for (const n of notches) if (bed >= n.from) { const a = angDist(th, n.th) / n.w; if (a < 1) cut = Math.max(cut, n.d * (1 - a * a)); }
    const upper = bed / Math.max(1, L - 1);
    for (const s of scallops) { const a = angDist(th, s.th) / s.w; if (a < 1) cut = Math.max(cut, s.d * (1 - a * a) * upper * upper); }
    const bp = bedPhase[Math.min(bed, bedPhase.length - 1)];
    if (cliff) { const b = buttress(th + bed * 0.012); cut += b.own.inset * (0.45 + 0.55 * upper) + b.crack * b.own.gap; }
    const R = f.r * sc * outline(th) * (1 - cut) * (1 + bp.a * Math.sin(bp.k * th + bp.ph)) * (1 + jitter);
    const lx = Math.cos(th) * R, lz = Math.sin(th) * R * f.ell;
    const lift = (y - ground) * lean;
    return [f.x + lx * cr - lz * sr + Math.cos(leanDir) * lift, y, f.z + lx * sr + lz * cr + Math.sin(leanDir) * lift];
  };
  // crumbled rim: the top edge is never a perfect line
  const rimAmp = f.kind === 'wall' ? Math.min(f.h * 0.14, 4) : Math.min(f.h * 0.05, 4);   // a low ledge is all broken edge
  const lastBed = ys[L] - ys[L - 1];
  const rimDrop = (j: number) => (crumble[j] * 0.6 + crumble[(j + 1) % segs] * 0.4) * rimAmp * 0.6
    + buttress((j / segs) * Math.PI * 2 + (L - 1) * 0.012).own.drop * lastBed * (f.kind === 'spire' ? 0.5 : 0.62);
  const hNorm = (y: number) => Math.max(0, (y - ground) / f.h);

  const parts: BufferGeometry[] = [], bands: Band[] = []; let seats = 0;
  let skinAt: Skin | null = null;
  const band = (rings: [number, number, number][][], hs: number[], ground?: (ring: number, j: number) => [number, number]) => {
    const pos: number[] = [], ah: number[] = [], ag: number[] = [], idx: number[] = [];
    bands.push({ at: seats, rings: rings.length }); seats += rings.length * segs;
    rings.forEach((ring, r) => ring.forEach((p, j) => { pos.push(...p); ah.push(hs[r]); ag.push(...(ground ? ground(r, j) : AWAY)); }));
    for (let r = 0; r < rings.length - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        const A0 = r * segs + j, A1 = r * segs + j1, B0 = (r + 1) * segs + j, B1 = (r + 1) * segs + j1;
        // walls (A below B) face outward; ledges (A outer, B inner) face up; overhang undersides face down
        idx.push(A0, B0, A1, A1, B0, B1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aH', new Float32BufferAttribute(ah, 1));
    g.setAttribute('aGround', new Float32BufferAttribute(ag, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  };
  // talus apron: from the buried foot up to the base of the cliff, flaring outwards, rubbly
  {
    const rings: [number, number, number][][] = [], hs: number[] = [];
    const deep = Math.min(1, Math.max(0.16, f.h / 20)), yFoot = ground - 5 * deep, steps = 10;     // a low ledge stands in a low bank
    const dune = new Float32Array(segs);
    // the land falls away under a wide apron: every side of it runs on down, and out at the slope loose debris
    // comes to rest at, until it is buried where it stands
    const feet = Array.from({ length: segs }, (_, j) => {
      let y = yFoot, wide = flare;
      for (let i = 0; i < 4; i++) {
        const [x, , z] = point(j, scale[0][0] * (1 + wide), y, 0, 0, false), low = Math.min(y, heightAt(x, z) - 2.5 * deep), drop = y - low;
        y = low;
        if (drop < 0.3) break;
        if (i < 3) wide += drop * 1.5 / Math.hypot(x - f.x, z - f.z) * (1 + wide);      // the last look only goes down
      }
      return { y: y - 1.5 * deep, wide };
    });
    const rough = Array.from({ length: steps - 1 }, () => Array.from({ length: segs }, () => [rnd() - 0.5, rnd() - 0.5]));
    if (pillar || neck) skinAt = column();
    // round a neck the debris lies against the rock and reaches up into its gullies, so no level line runs round it;
    // the little bank of a pillar closes round its foot
    const climb = skinAt && heads(skinAt);
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, inner = k > 0 && k < steps;
      const out = Math.pow(1 - u, 1.7);
      rings.push(Array.from({ length: segs }, (_, j) => {
        const th = (j / segs) * Math.PI * 2, [r0, r1] = inner ? rough[k - 1][j] : [0, 0];
        // rubble: lumpy relief that varies around and down the slope; chutes where gullies come out
        const lump = inner ? (Math.sin(th * 7 + k * 1.7 + f.seed) * 0.5 + Math.sin(th * 17 - k * 2.3) * 0.3 + r0 * 0.9) * 0.05 * (1 - u * 0.6) : 0;
        const { y, wide } = feet[j], p = point(j, scale[0][0] * (1 + wide * out) * (1 + lump), y + (cliffBase - y) * u + r1 * f.h * 0.025, 0, 0, false);
        if (climb) { const w = u ** 2.4; for (let c = 0; c < 3; c++) p[c] += climb[j][c] * w; }
        return p;
      }));
      hs.push(hNorm(yFoot + (cliffBase - yFoot) * u));
    }
    const R = new Float32Array(rings.length * segs), Y = new Float32Array(rings.length * segs); let reach = 0;
    rings.forEach((ring, k) => ring.forEach(([x, y, z], j) => {
      const dx = x - f.x, dz = z - f.z; reach = Math.max(reach, Math.hypot(dx, dz));
      R[k * segs + j] = Math.hypot(dx * cr + dz * sr, (dz * cr - dx * sr) / f.ell); Y[k * segs + j] = y;
    }));
    SCREE.set(f, { segs, steps, R, Y, reach });
    // the ground under it, at three rings out of the lower half
    const under = Array.from({ length: segs }, (_, j) => [0, 2, 5].map(k => { const [x, , z] = rings[k][j]; return heightAt(x, z); }));
    band(rings, hs, (k, j) => {
      const [a, b, c] = under[j], [x, , z] = rings[0][j];
      return [k < 2 ? a + (b - a) * k / 2 : k < 5 ? b + (c - b) * (k - 2) / 3 : c, k ? dune[j] : (dune[j] = ergAt(x, z).m)];
    });
  }
  if (skinAt) { raise(skinAt); return finish(); }
  // a small rock close to the road: every buttress has slipped a little, so no bed runs level all the way round,
  // and each keeps its own share of the ledge, from a full step to none
  const small = f.r < 20, own = (j: number, i: number) => buttress((j / segs) * Math.PI * 2 + i * 0.012).own.th, frac = (v: number) => v - Math.floor(v);
  const slip = (j: number, i: number) => !small || i < 1 || i > L - 1 ? 0
    : ((frac(Math.sin(own(j, i) * 91.7 + i * 37.3) * 4375.5) - 0.5) * 0.62 + (crumble[(j * 3 + i * 11) % segs] - 0.5) * 0.16) * Math.min(ys[i] - ys[i - 1], ys[i + 1] - ys[i]);
  const step = (j: number, i: number) => small && i > 0 ? scale[i][0] + (scale[i - 1][1] - scale[i][0]) * Math.min(1, frac(Math.sin(own(j, i) * 53.1 + i * 17.9) * 2917.3) * 1.5) : scale[i][0];
  for (let i = 0; i < L; i++) {
    const [s0, s1] = scale[i];
    const y0 = ys[i], y1 = ys[i + 1];
    const yMid = (y0 + y1) / 2;
    const ringB = Array.from({ length: segs }, (_, j) => point(j, step(j, i), y0 + slip(j, i), i, 0));
    const ringM = Array.from({ length: segs }, (_, j) => point(j, (s0 + s1) / 2, yMid + (slip(j, i) + slip(j, i + 1)) / 2, i, (rnd() - 0.5) * 0.02));
    const ringT = Array.from({ length: segs }, (_, j) => point(j, s1, i === L - 1 ? y1 - rimDrop(j) : y1 + slip(j, i + 1), i, 0));
    band([ringB, ringM, ringT], [hNorm(y0), hNorm(yMid), hNorm(y1)]);
    if (i < L - 1) {
      const next = Array.from({ length: segs }, (_, j) => point(j, step(j, i + 1), y1 + slip(j, i + 1), i + 1, 0));
      band([ringT, next], [hNorm(y1), hNorm(y1)]);
    }
  }
  // caprock: gently domed and uneven, the broken rim dying out inwards, closed by a small fan in the middle
  {
    const rim = Array.from({ length: segs }, (_, j) => point(j, scale[L - 1][1], top - rimDrop(j), L - 1, 0)), rise = Math.min(2.5, f.h * 0.03);
    const cx = rim.reduce((q, p) => q + p[0], 0) / segs, cz = rim.reduce((q, p) => q + p[2], 0) / segs, waves = [0, 1, 2].map(() => rnd() * 6.283);
    const rings = [0, 0.12, 0.3, 0.52, 0.76].map(u => {
      const w = Math.min(1, u / 0.7), soft = w * w * (3 - 2 * w), k = 5.2 / f.r, reach = Math.round(segs * u * 0.14);            // further in, only the broad steps of the rim are left
      let run = 0; for (let i = -reach; i <= reach; i++) run += rim[(i + segs) % segs][1];
      return rim.map(([x, , z], j): [number, number, number] => {
        const y = run / (reach * 2 + 1); run += rim[(j + reach + 1) % segs][1] - rim[(j - reach + segs) % segs][1];
        const px = x + (cx - x) * u, pz = z + (cz - z) * u;
        const lump = (Math.sin(px * k + waves[0]) + Math.sin(pz * k * 1.31 + waves[1]) + Math.sin((px + pz) * k * 1.9 + waves[2]) * 0.6) * Math.min(1.1, f.h * 0.02, f.r * 0.018);
        return [px, y + (top + rise * u - y) * soft + (u ? lump * (1 - soft * 0.4) : 0), pz];
      });
    });
    band(rings, rings.map(() => 1));
    const last = rings[rings.length - 1], pos: number[] = last.flat(), idx: number[] = [];
    pos.push(cx, last.reduce((q, p) => q + p[1], 0) / segs + rise * 0.15, cz);
    for (let j = 0; j < segs; j++) idx.push(j, segs, (j + 1) % segs);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aH', new Float32BufferAttribute(new Array(segs + 1).fill(1), 1));
    g.setAttribute('aGround', new Float32BufferAttribute(Array.from({ length: segs + 1 }, () => AWAY).flat(), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  return finish();

  function finish(): Rock {
    const g = mergeGeometries(parts, false)!;
    const tile = Math.min(9, Math.max(1.9, f.h * 0.16)) + (pillar ? 100 : neck ? 200 : 0);                  // metres per tile of the rock map, and which rock
    g.setAttribute('aTile', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(tile), 1));
    return { g, segs, bands, fan: seats };
  }

  /** Where the scree ends in every direction, as the way there from the level ring it would otherwise end in. */
  function heads({ at }: Skin): [number, number, number][] {
    const from = Array.from({ length: segs }, (_, j) => point(j, scale[0][0], cliffBase, 0, 0, false)), away = (p: number[]) => Math.hypot(p[0] - f.x, p[2] - f.z);
    const way = (j: number, t: number): [number, number, number] => { const b = from[j], p = at(j, t); return [f.x + (p[0] - f.x) * 0.97 - b[0], p[1] - b[1], f.z + (p[2] - f.z) * 0.97 - b[2]]; };
    if (pillar) return from.map((_, j) => way(j, 0.004));
    const up = Array.from({ length: segs }, (_, j) => {
      const th = (j / segs) * Math.PI * 2, c = Math.cos(th), q = Math.sin(th), set = Math.max(0, 1 - away(at(j, 0.06)) / away(from[j]));
      return 0.008 + 0.62 * set + 0.1 * Math.max(0, 0.35 + noise2(c * 1.9 + f.seed, q * 1.9)) + 0.03 * noise2(c * 6.3 + f.seed, q * 6.3);
    });
    return from.map((_, j) => {
      let t = 0; for (let i = -2; i <= 2; i++) t += up[(j + i + segs) % segs] * (3 - Math.abs(i)) / 9;
      return way(j, Math.min(0.26, Math.max(0.004, t)));
    });
  }

  /**
   * One skin from foot to top instead of stacked beds. A pillar of the Tassili: the wind has cut the soft beds back to
   * grooves, worn the foot thinnest and rounded everything else. A neck: the lava that cooled in a volcano's throat
   * and split into upright columns, each broken off at a height of its own; some end in a point, some in a broad crown.
   */
  function column(): Skin {
    const H = top - cliffBase, soft = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const slim = f.r / f.h, broad = neck ? soft(0.3, 0.5, slim) : 0;                            // a neck as wide as half its height is a tower
    const cuts = pillar ? Array.from({ length: L - 1 + Math.floor(rnd() * 3) }, () => ({ t: 0.06 + Math.pow(rnd(), 0.8) * 0.86, d: 0.04 + rnd() * rnd() * 0.3, w: 0.01 + rnd() * 0.024, tilt: (rnd() - 0.5) * 0.04, ph: rnd() * 6.283 })) : [];
    const own = Array.from({ length: L + 3 }, () => (pillar ? 0.8 + rnd() * 0.34 : 1)), flute = rnd() * 40, peak = pillar ? rnd() : 0;
    const head = pillar ? 0.9 - 0.42 * peak * peak : 0.62 + 0.26 * broad, bow = (rnd() - 0.5) * (pillar ? 0.12 : 0.05) * f.h, bowDir = rnd() * 6.283, spread = pillar ? 0.7 + rnd() * 0.16 : 1;
    const girth = (t: number) => pillar
      ? (spread + (1 - spread) * soft(0, 0.36, t) + 0.12 * Math.exp(-((t / 0.05) ** 2)) - 0.12 * soft(0.5, 1, t)) * Math.sqrt(Math.max(0.03, 1 - (0.8 + 0.16 * peak) * soft(head, 1, t) ** (2 - peak)))
      : (1 - (0.5 - 0.3 * broad) * t ** (0.75 + 0.5 * broad)) * (1 - (0.66 - 0.36 * broad) * soft(head, 1, t) ** 1.7);
    const at = new Set<number>([0, 1]), N = pillar ? 20 : 24;
    for (let i = 1; i < N; i++) at.add(i / N);
    for (const c of cuts) for (const k of [-1.7, -0.7, 0, 0.7, 1.7]) at.add(c.t + k * c.w);
    for (const t of pillar ? [0.9, 0.94, 0.97, 0.988] : [0.9, 0.94, 0.97, 0.99]) at.add(t);
    const rings = [...at].filter(t => t >= 0 && t <= 1).sort((a, b) => a - b).filter((t, i, a) => i === 0 || t === 1 || t - a[i - 1] > 0.006);
    // the crown of a neck: whole bundles of columns have come down, on one side more than on the other
    const fallen = rnd() * 6.283, crown = (th: number) => { const k = 0.5 + 0.5 * Math.cos(th - fallen); return k * k * 0.34 + 0.16 * Math.max(0, Math.sin(th * 2 + fallen * 3)) + 0.1 * Math.max(0, Math.sin(th * 5 + fallen)); };
    const at3 = (j: number, t: number): [number, number, number] => {
      const th = (j / segs) * Math.PI * 2, b = buttress(th); let r = girth(t), y = cliffBase + t * H, k = 0;
      for (const c of cuts) { const q = (t - c.t - c.tilt * Math.sin(th + c.ph)) / c.w; r *= 1 - c.d * (0.5 + 0.5 * noise2(Math.cos(th) * 1.3 + c.ph * 9, Math.sin(th) * 1.3)) * Math.exp(-q * q); k += soft(c.t - c.w, c.t + c.w, t); }
      const i = Math.min(own.length - 1, Math.floor(k)); r *= own[i] + (own[Math.min(own.length - 1, i + 1)] - own[i]) * (k - i);
      let cut = 0; for (const n of notches) { const a = angDist(th, n.th) / n.w; if (a < 1) cut = Math.max(cut, n.d * (pillar ? 0.6 : 0.8) * (1 - a * a)); }
      r *= 1 - cut - (pillar ? b.own.inset * 1.1 + b.crack * b.own.gap * 0.9 : b.own.inset * 1.7 + b.crack * 0.055 * (0.5 + 0.5 * soft(0, 0.2, t)));
      r *= 1 + (pillar ? 0.13 : 0.05) * noise2(Math.cos(th) * 1.7 + flute, Math.sin(th) * 1.7 + t * f.h * 0.11) + 0.03 * noise2(Math.cos(th) * 7 + flute, Math.sin(th) * 7 + t * f.h * 0.5);
      if (neck) y -= H * (b.own.drop * 0.17 * soft(0.4, 1, t) + crumble[j] * 0.012 * soft(0.5, 1, t) + crown(th) * (0.5 + 0.3 * broad) * soft(0.45, 1, t) * t);
      else y -= H * soft(0.55, 1, t) * (b.own.drop * 0.09 + 0.07 * Math.max(0, Math.sin(th + fallen)));
      const R = f.r * r * outline(th), lx = Math.cos(th) * R, lz = Math.sin(th) * R * f.ell, off = bow * Math.sin(t * 2.2);
      return [f.x + lx * cr - lz * sr + Math.cos(bowDir) * off, y, f.z + lx * sr + lz * cr + Math.sin(bowDir) * off];
    };
    return { at: at3, rings, H };
  }
  function raise({ at, rings, H }: Skin) {
    const all = rings.map(t => Array.from({ length: segs }, (_, j) => at(j, t))), hs = rings.map(t => (pillar ? 0.5 + 0.5 * t : hNorm(cliffBase + t * H)));
    if (neck) { all.unshift(all[0].map(([x, y, z]) => [x, y - 0.16 * H, z])); hs.unshift(hs[0]); }      // and on down inside the scree, whose own slope decides where it comes out
    band(all, hs);
    // the little lid
    const last = all[all.length - 1], pos: number[] = last.flat(), idx: number[] = [], mid = [0, 1, 2].map(k => last.reduce((q, p) => q + p[k], 0) / segs);
    pos.push(mid[0], mid[1] + f.r * 0.02, mid[2]);
    for (let j = 0; j < segs; j++) idx.push(j, segs, (j + 1) % segs);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('aH', new Float32BufferAttribute(new Array(segs + 1).fill(1), 1));
    g.setAttribute('aGround', new Float32BufferAttribute(Array.from({ length: segs + 1 }, () => AWAY).flat(), 2)); g.setIndex(idx); g.computeVertexNormals(); parts.push(g);
  }
}

/**
 * The arch: what is left of a wall of sandstone after the wind has gone through it. A leaning opening, the wall's own
 * outline round it (a broad shoulder on one side, a slim leg on the other, a level bed on top that has kept it standing),
 * and the stone between the two. A grid of `U` along the bow by `V` round the stone, simplified by leaving lines out.
 */
function arch(fine: boolean) {
  const { x: X, z: Z, yaw, span, h } = SITES.arch(), U = fine ? 84 : 48, V = fine ? 44 : 28, n = (U + 1) * V, cy = Math.cos(yaw), sy = Math.sin(yaw), low = heightAt(X, Z) - 2;
  const pos = new Float32Array(n * 3), aH = new Float32Array(n), aGround = new Float32Array(n * 2), aTile = new Float32Array(n).fill(104.5);
  const pow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e, part = (y: number) => y - Math.floor(y), groove = (y: number, w: number) => Math.exp(-(((part(y) - 0.5) * w) ** 2));
  for (let u = 0; u <= U; u++) for (let v = 0; v < V; v++) {
    const a = Math.PI * (u / U), q = (v / V) * Math.PI * 2, i = u * V + v, c = -Math.cos(a), si = Math.sin(a), left = c < 0;
    // the opening, and the outside of the wall
    const ix = c * span * 0.5 + si * 2.2, iy = si ** 0.82 * (h - 7.5), ox = pow(c, 0.62) * (span * 0.5 + (left ? 15 : 6.5)), oy = si ** 0.42 * (h - (left ? 3.4 * c * c : 1.2 * c)) + 1.6 * noise2(c * 2.3 + 5, 1.7) * si;
    const cs = pow(Math.cos(q), 0.72), sn = pow(Math.sin(q), 0.72), deep = 3.6 + (left ? 3.4 : 1.6) * Math.abs(c) ** 1.4;
    let px = (ix + ox) / 2 + (ox - ix) / 2 * cs, py = (iy + oy) / 2 + (oy - iy) / 2 * cs, pz = sn * deep;
    const cut = 0.13 * groove(py * 0.21, 7) + 0.09 * groove(py * 0.37 + 0.3, 6) + 0.05 * groove(py * 0.9, 5), lump = 0.17 * noise2(px * 0.16 + 9, py * 0.2 + pz * 0.1) + 0.08 * noise2(px * 0.6, py * 0.6 + pz * 0.5);
    pz *= 1 - cut + lump; px += (ox - ix) * 0.5 * cs * (lump * 0.6 - cut * 0.7) + noise2(py * 0.24, pz * 0.2 + 5) * 1.1; py += noise2(px * 0.3 + 2, pz * 0.3) * 0.7 * si;
    const wx = X + px * cy + pz * sy, wz = Z - px * sy + pz * cy, y = low + py - (u === 0 || u === U ? 4 : 0);
    pos.set([wx, y, wz], i * 3); aH[i] = 0.5 + 0.5 * Math.min(1, Math.max(0, py / h)); aGround.set([heightAt(wx, wz), ergAt(wx, wz).m], i * 2);
  }
  const lines = (us: number, vs: number) => { const ix: number[] = []; for (let u = 0; u < U; u += us) for (let v = 0; v < V; v += vs) { const a = u * V + v, b = u * V + (v + vs) % V, c = Math.min(U, u + us) * V + v, d = Math.min(U, u + us) * V + (v + vs) % V; ix.push(a, b, c, b, d, c); } return ix; };
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(lines(1, 1)); g.computeVertexNormals();
  return { at: { position: pos, normal: g.attributes.normal.array as Float32Array, aH, aGround, aTile }, n, levels: [{ ix: lines(1, 1), stray: 0 }, { ix: lines(2, 2), stray: 0.18 }, { ix: lines(3, 4), stray: 0.5 }, { ix: lines(6, 7), stray: 1.6 }] };
}

/** A formation is made of bands: rings of `segs` vertices, one above the other. `fan`: where the small lid begins. */
type Band = { at: number; rings: number };
export type Rock = { g: BufferGeometry; segs: number; bands: Band[]; fan: number };

/**
 * The same rock with fewer triangles. The cliff keeps the columns and the rings where its shape turns (joints, corners,
 * ledges) and drops what lies within `err` metres of the straight line between its neighbours. The scree below it is
 * rubble without any shape to keep: every so many columns and rings of it will do.
 */
function simpler({ g, segs, bands, fan }: Rock, err: number, [skip, rows]: [number, number[]]): { ix: number[]; stray: number } {
  const P = g.attributes.position.array, N = g.attributes.normal.array;
  const off = (i: number, a: number, b: number) => {                      // how far vertex i stands from the line a-b
    const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2], x = P[i * 3] - P[a * 3], y = P[i * 3 + 1] - P[a * 3 + 1], z = P[i * 3 + 2] - P[a * 3 + 2];
    return Math.hypot(y * dz - z * dy, z * dx - x * dz, x * dy - y * dx) / Math.max(1e-6, Math.hypot(dx, dy, dz));
  };
  const split = (a: number, b: number, keep: number[], far: (i: number, a: number, b: number) => number) => {
    if (b - a < 2) return;
    let worst = err, at = -1; for (let i = a + 1; i < b; i++) { const d = far(i, a, b); if (d > worst) { worst = d; at = i; } }
    if (at < 0) return;
    split(a, at, keep, far); keep.push(at); split(at, b, keep, far);
  };
  const ix: number[] = [], cliff = bands.slice(1); let stray = 0;
  /** Lay a band with these columns and rings; returns how far what was left out stands from it: the most, and on average. */
  const lay = ({ at }: Band, cols: number[], rows: number[]) => {
    let most = 0, sum = 0, n = 0;
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < cols.length - 1; c++) {
      const a = cols[c], b = cols[c + 1], lo = at + rows[r] * segs, hi = at + rows[r + 1] * segs, A0 = lo + a, A1 = lo + b % segs, B0 = hi + a, B1 = hi + b % segs;
      ix.push(A0, B0, A1, A1, B0, B1);
      for (let q = rows[r]; q < rows[r + 1]; q++) for (let j = a; j < b; j++) {
        const i = (at + q * segs + j) * 3, u = (j - a) / (b - a), w = (q - rows[r]) / (rows[r + 1] - rows[r]); let d = 0;
        for (let x = 0; x < 3; x++) d += (P[i + x] - ((P[A0 * 3 + x] * (1 - u) + P[A1 * 3 + x] * u) * (1 - w) + (P[B0 * 3 + x] * (1 - u) + P[B1 * 3 + x] * u) * w)) * N[i + x];
        most = Math.max(most, Math.abs(d)); sum += Math.abs(d); n++;
      }
    }
    return { most, mean: sum / n };
  };
  const ring = Array.from({ length: Math.ceil(segs / skip) }, (_, i) => i * skip); ring.push(segs);
  stray = lay(bands[0], ring, rows).mean * 1.6;
  const cols: number[] = [];
  for (let k = 0; k < 4; k++) {
    const a = Math.round(k * segs / 4), b = Math.round((k + 1) * segs / 4); cols.push(a);
    split(a, b, cols, (i, x, y) => { let d = 0; for (const { at, rings } of cliff) for (let r = 0; r < rings; r++) { const o = at + r * segs; d = Math.max(d, off(o + i, o + x, o + y % segs)); } return d; });
  }
  cols.push(segs);
  for (const band of cliff) {
    const { at, rings } = band, rows = [0]; split(0, rings - 1, rows, (i, x, y) => { let d = 0; for (const c of cols) if (c < segs) d = Math.max(d, off(at + i * segs + c, at + x * segs + c, at + y * segs + c)); return d; }); rows.push(rings - 1);
    stray = Math.max(stray, lay(band, cols, rows).most);
  }
  for (let c = 0; c < cols.length - 1; c++) ix.push(fan + cols[c], fan + segs, fan + cols[c + 1] % segs);
  return { ix, stray };
}

/** How much of the scree each simpler version keeps: every so many columns, and these of its eleven rings. */
const SCREE_AT: [number, number[]][] = [[2, [0, 2, 4, 6, 8, 10]], [4, [0, 3, 6, 10]], [8, [0, 5, 10]]];

/** Every formation, each a piece of its own in one drawing: full, and three simpler versions for the distance. */
export function rocks(fine: boolean): Drawing {
  const list = new PieceList(4), at: Record<'position' | 'normal' | 'aH' | 'aGround' | 'aTile', { a: Float32Array[]; n: number }> = { position: { a: [], n: 3 }, normal: { a: [], n: 3 }, aH: { a: [], n: 1 }, aGround: { a: [], n: 2 }, aTile: { a: [], n: 1 } };
  let base = 0;
  for (const f of [...FORMATIONS].sort((a, b) => b.z - a.z)) {
    const rock = formationGeometry(f, formationBase(f), fine), { g } = rock, n = g.attributes.position.count, s = g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere!);
    const levels = [{ ix: Array.from(g.index!.array), stray: 0 }];
    for (const [k, err] of (f.r < 20 ? [0.06, 0.18, 0.5] : [0.4, 1.2, 3]).entries()) { const l = simpler(rock, err, SCREE_AT[k]), last = levels[levels.length - 1]; if (l.ix.length < last.ix.length * 0.8) levels.push({ ix: l.ix, stray: Math.max(l.stray, last.stray) }); }
    list.add([s.center.x, s.center.y, s.center.z, s.radius], levels.map(l => ({ ix: l.ix.map(i => i + base), stray: l.stray })));
    for (const k of Object.keys(at) as (keyof typeof at)[]) at[k].a.push(g.attributes[k].array as Float32Array);
    base += n;
  }
  // the arch comes last and stays out of the drawing from above (lightmaps.ts): seen from there it would be a solid wall
  const solid = list.index.length, bow = arch(fine);
  list.add(ballOf(bow.at.position, Array.from({ length: bow.n }, (_, i) => i)), bow.levels.map(l => ({ ix: l.ix.map(i => i + base), stray: l.stray })));
  for (const k of Object.keys(at) as (keyof typeof at)[]) at[k].a.push(bow.at[k]);
  base += bow.n;
  const whole = Object.fromEntries(Object.entries(at).map(([k, { a, n }]) => { const out = new Float32Array(a.reduce((q, v) => q + v.length, 0)); let o = 0; for (const v of a) { out.set(v, o); o += v.length; } return [k, [out, n] as [Float32Array, number]]; }));
  const pieces = list.finish();
  return { geo: packed(whole, Uint32Array.from(list.index), ballOf(whole.position[0], [0, base >> 1, base - 1])), pieces, full: solid };
}

