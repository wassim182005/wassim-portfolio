import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, Quaternion, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOOK, seenFrom, SITES, STATION, telegraphOffset, WAYSIDE, zAt, Z0, Z1 } from '../layout';
import { heightAt, noise2, pathX } from '../noise';
import { crate, sketchbook } from './places';
import { boulderGeometry, Kit, log, MAT, mat, ni, part, settle, skin, type Part, type Props } from './kit';
import { ballOf, pack, packed, type Packed, type Pieces } from './pack';
import type { ShadowItem, Splat } from './plants';
import { surfaceAt } from './rocks';

/** Everything people have built along the ride, as shapes: the telegraph line, the well site, the way station, the oasis and the camp. */

/* ---------------- the telegraph line: right of the road, so it never crosses the chapter titles ---------------- */

export type Telegraph = {
  pole: Packed;
  /** One matrix and one ball for each pole, in the order the rider passes them. */
  at: Float32Array; ball: Float32Array;
  /** The wires, one piece for every span between two poles. */
  wires: { geo: Packed; pieces: Pieces; full: number };
  splats: Splat[]; shadows: ShadowItem[];
};

export function telegraph(): Telegraph {
  const zFrom = Z0 - 240, zTo = Z1 - 600, step = 46, H = 8.6;              // starts ahead of the opening shot: no wires over the title
  const pts: Vector3[] = [];
  // the line goes round the foot of a butte, not up its scree, and turns a little at a time
  const zs = Array.from({ length: Math.ceil((zFrom - zTo) / step) }, (_, i) => zFrom - i * step);
  const free = zs.map(z => { let o = telegraphOffset(z); while (o > 24 && [0, 5].some(more => surfaceAt(pathX(z) + o + more, z) > heightAt(pathX(z) + o + more, z) + 0.6)) o -= 2; return o; });
  zs.forEach((z, i) => { const x = pathX(z) + Math.min(...free.map((o, j) => o + Math.abs(i - j) * 13)); pts.push(new Vector3(x, surfaceAt(x, z), z)); });
  const k = new Kit();
  k.wood(0.26, H, 0.26, '#6e5743', [0, H / 2, 0]);
  k.wood(3.2, 0.16, 0.14, '#6a5340', [0, H - 0.55, 0.12]);
  for (const x of [-1.35, -0.45, 0.45, 1.35]) k.cyl(0.06, 0.07, 0.22, '#8e9a90', [x, H - 0.35, 0]);   // glass insulators
  k.rod(new Vector3(-0.9, H - 0.55, 0), new Vector3(0, H - 1.6, 0), 0.04, '#3b2c21');       // brace
  const pole = k.build(), n = pts.length, at = new Float32Array(n * 16), ball = new Float32Array(n * 4);
  pts.forEach((p, i) => {
    const lean = (((i * 9301 + 49297) % 233280) / 233280 - 0.5);
    new Matrix4().compose(p, new Quaternion().setFromEuler(new Euler(lean * 0.05, 0, lean * 0.07)), new Vector3(1, 0.95 + Math.abs(lean) * 0.15, 1)).toArray(at, i * 16);
    ball.set([p.x, p.y + H / 2, p.z, H * 0.62], i * 4);
  });
  return { pole: pack(pole), at, ball, wires: wires(pts, H), splats: pts.map(p => ({ x: p.x, z: p.z, r: 1.4, s: 0.35 })), shadows: pts.map(p => ({ x: p.x, y: p.y, z: p.z, h: H, w: 0.2, arm: 1.4 })) };
}

/** Four wires from pole to pole with a catenary sag, as ribbons that the shader turns towards the eye. */
function wires(poles: Vector3[], H: number): Telegraph['wires'] {
  const pos: number[] = [], tan: number[] = [], side: number[] = [], idx: number[] = [], ball: number[] = [], range: number[] = [];
  const N = 14, sagOf = (i: number) => 0.7 + 0.35 * (((i * 7919) % 97) / 97);
  for (let i = 0; i < poles.length - 1; i++) {
    const first = pos.length / 3; range.push(idx.length);
    for (const [w, dx] of [-1.35, -0.45, 0.45, 1.35].entries()) {
      const a = poles[i], b = poles[i + 1], base = pos.length / 3, sag = sagOf(i * 4 + w);
      const at = (t: number) => new Vector3(a.x + dx + (b.x - a.x) * t, a.y + H - 0.24 + (b.y - a.y) * t - 4 * t * (1 - t) * sag, a.z + (b.z - a.z) * t);
      for (let s = 0; s <= N; s++) {
        const t = s / N, p = at(t), q = at(t + 0.01).sub(at(t - 0.01)).normalize();
        for (const e of [-1, 1]) { pos.push(p.x, p.y, p.z); tan.push(q.x, q.y, q.z); side.push(e); }
        if (s < N) { const k = base + s * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    range.push(idx.length - range[range.length - 1]);
    ball.push(...ballOf(pos, Array.from({ length: pos.length / 3 - first }, (_, k) => first + k)));
  }
  const P = Float32Array.from(pos);
  return { geo: packed({ position: [P, 3], aTan: [Float32Array.from(tan), 3], aSide: [Float32Array.from(side), 1] }, idx, ballOf(P, [0, P.length / 3 - 1])), pieces: { n: poles.length - 1, levels: 1, ball: Float32Array.from(ball), range: Uint32Array.from(range), stray: new Float32Array(poles.length - 1) }, full: idx.length };
}

/* ---------------- the oil field: four articulated pumpjacks, a tank battery and a flare ---------------- */

const PAINT = { beam: '#c9902f', red: '#93391f', steel: '#4c4a45', pad: '#b3aa9c', galv: '#9ea4a6', guard: '#d8b13a', motor: '#3f6a55', valve: '#9e2a1c', tank: '#d8d2c4' };

/** The parts of a pumpjack that move against each other. */
export type JackPart = 'frame' | 'beam' | 'cranks' | 'pitman' | 'rod';
export type OilField = Props & { jack: Record<JackPart, Packed>; jacks: { x: number; y: number; z: number; yaw: number; scale: number; phase: number; speed: number }[]; tracks: [number, number, number, number][]; flare: [number, number, number] };

function jack(): Record<JackPart, Packed> {
  const s = new Kit(MAT.metal);
  s.box(10.5, 0.35, 3.2, PAINT.pad, [0.6, 0.15, 0], undefined, MAT.plain);                                    // concrete pad
  for (const z of [-0.65, 0.65]) s.box(9.2, 0.42, 0.3, PAINT.steel, [0.5, 0.52, z]);    // skid beams
  // samson post: an A-frame of four legs and braces carrying the saddle bearing
  const top = new Vector3(0, 5.5, 0);
  for (const [x, z] of [[-1.25, -0.95], [1.25, -0.95], [-1.25, 0.95], [1.25, 0.95]]) s.rod(new Vector3(x, 0.7, z), top.clone().add(new Vector3(x * 0.08, 0, z * 0.25)), 0.11, PAINT.beam);
  for (const z of [-0.6, 0.6]) s.rod(new Vector3(-0.85, 2.4, z), new Vector3(0.85, 2.4, z), 0.06, PAINT.beam);
  s.box(0.5, 0.35, 0.7, PAINT.steel, [0, 5.5, 0]);
  // gear reducer, prime mover, belt guard
  s.box(1.5, 1.4, 1.2, PAINT.beam, [3.0, 1.45, 0]);
  s.cyl(0.62, 0.62, 1.2, PAINT.beam, [3.0, 2.15, 0], [Math.PI / 2, 0, 0], 14);
  s.cyl(0.38, 0.38, 1.15, PAINT.motor, [4.85, 1.2, 0.15], [0, 0, Math.PI / 2], 12);
  s.box(1.2, 1.2, 0.18, PAINT.guard, [4.1, 1.5, 0.75]);
  // wellhead: casing, tee, valves and stuffing box under the horsehead
  s.cyl(0.24, 0.26, 1.3, PAINT.galv, [-4.6, 1.0, 0], undefined, 12);
  s.cyl(0.12, 0.12, 0.9, PAINT.galv, [-4.6, 1.45, 0], [Math.PI / 2, 0, 0], 8);
  for (const z of [-0.45, 0.45]) s.add(new TorusGeometry(0.16, 0.035, 6, 14), PAINT.valve, mat([-4.6, 1.45, z], [0, 0, 0]));
  s.cyl(0.1, 0.13, 0.5, PAINT.galv, [-4.6, 1.9, 0], undefined, 8);
  // what people need around it: a ladder up the post, a railed platform by the gearbox, a sign, pipework
  for (const z of [-0.22, 0.22]) s.rod(new Vector3(-1.05, 0.6, z), new Vector3(-0.22, 5.2, z), 0.035, PAINT.guard);
  for (let i = 0; i < 11; i++) { const t = i / 11; s.rod(new Vector3(-1.05 + 0.83 * t, 0.8 + 4.4 * t, -0.22), new Vector3(-1.05 + 0.83 * t, 0.8 + 4.4 * t, 0.22), 0.022, PAINT.guard, 5); }
  for (const x of [1.9, 3.0, 4.1, 5.4]) s.rod(new Vector3(x, 0.4, 1.75), new Vector3(x, 1.55, 1.75), 0.035, PAINT.guard);
  for (const y of [1.0, 1.52]) s.rod(new Vector3(1.9, y, 1.75), new Vector3(5.4, y, 1.75), 0.03, PAINT.guard);
  s.rod(new Vector3(-4.6, 1.45, 0.45), new Vector3(-4.6, 1.45, 1.7), 0.07, PAINT.galv, 8); s.rod(new Vector3(-4.6, 1.45, 1.7), new Vector3(-4.6, 0.3, 1.7), 0.07, PAINT.galv, 8);
  s.rod(new Vector3(-4.6, 0.3, 1.7), new Vector3(-6.4, 0.3, 1.7), 0.07, PAINT.galv, 8);

  // walking beam with horsehead and equaliser; pivots on the saddle (scene/setpieces.ts moves it)
  const b = new Kit(MAT.metal);
  b.box(8.4, 0.55, 0.36, PAINT.beam, [-0.9, 0, 0]);
  b.box(8.4, 0.08, 0.7, PAINT.beam, [-0.9, 0.3, 0]);
  b.box(8.4, 0.08, 0.7, PAINT.beam, [-0.9, -0.3, 0]);
  // horsehead: a curved plate whose arc is centred on the pivot
  const shape = new Shape();
  const R = 4.6, a0 = Math.PI - 0.24, a1 = Math.PI + 0.3;
  shape.moveTo(Math.cos(a0) * (R - 1.2), Math.sin(a0) * (R - 1.2));
  shape.absarc(0, 0, R, a0, a1, false);
  shape.lineTo(Math.cos(a1) * (R - 1.2), Math.sin(a1) * (R - 1.2));
  shape.absarc(0, 0, R - 1.2, a1, a0, true);
  const head = new ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: false, curveSegments: 10 });
  head.translate(0, 0, -0.35);
  b.add(head, PAINT.beam);
  b.box(0.6, 0.45, 1.5, PAINT.steel, [3.3, -0.2, 0]);                                    // equaliser bar

  // cranks and counterweights on the reducer shaft
  const c = new Kit(MAT.metal);
  for (const z of [-0.85, 0.85]) {
    c.box(2.6, 0.32, 0.2, PAINT.red, [0.55, 0, z]);
    c.box(1.25, 1.0, 0.32, PAINT.red, [-0.55, 0, z]);
  }
  // the pitman arms and the polished rod, one metre long: posed and stretched every frame
  const arm = (r: number, tone: number) => pack(new Kit().add(new CylinderGeometry(r, r, 1, 6).translate(0, 0.5, 0), new Color(tone, tone, tone)).build());
  return { frame: pack(s.build()), beam: pack(b.build()), cranks: pack(c.build()), pitman: arm(0.07, 0.12), rod: arm(0.04, 0.7) };
}

export function oilfield(): OilField {
  const zCenter = zAt(0.5), splats: Splat[] = [], shadows: ShadowItem[] = [], goods = new Kit();
  const spots = [{ dz: 92, dx: 35, s: 1.05, rot: -0.35 }, { dz: 40, dx: 42, s: 1.0, rot: 0.12 }, { dz: -30, dx: 84, s: 1.1, rot: -0.05 }, { dz: -112, dx: 62, s: 1.1, rot: 0.3 }];
  const side = SITES.oilField().side;
  const jacks = spots.map((sp, i) => {
    const z = zCenter + sp.dz, x = pathX(z) + side * sp.dx;
    splats.push({ x, z, r: 10 * sp.s, s: 0.35 });
    // beams roughly parallel to the road
    return { x, y: heightAt(x, z) - 0.1, z, yaw: Math.PI / 2 + sp.rot + (side < 0 ? Math.PI : 0), scale: sp.s * 1.45, phase: i * 1.9, speed: 0.85 + i * 0.09 };
  });
  // worn tracks from the road to each wellhead (drawn by the ground shader)
  const tracks = jacks.map(j => { const z0 = j.z + 24; return [pathX(z0) + side * 3.5, z0, j.x - side * 4.5, j.z + 2] as [number, number, number, number]; });
  // tank battery behind the field
  const tz = zCenter - 170, tx = pathX(tz) + side * 140, ty = heightAt(tx, tz);
  const t = new Kit(MAT.metal);
  for (let i = 0; i < 3; i++) {
    const x = tx + side * i * 10.5;
    t.cyl(4.2, 4.2, 6.5, PAINT.tank, [x, ty + 3.25, tz], undefined, 28);
    t.add(new ConeGeometry(4.3, 1.1, 28), PAINT.tank, mat([x, ty + 7.05, tz], [0, 0, 0]));
    t.box(0.2, 7.5, 0.6, PAINT.steel, [x + 4.25, ty + 3.75, tz]);                           // ladder
    t.cyl(4.25, 4.25, 0.25, PAINT.red, [x, ty + 0.12, tz], undefined, 28);                   // rusty foot ring
    splats.push({ x, z: tz, r: 7, s: 0.45 });
  }
  // flowlines from the wellheads to the tanks
  for (const j of jacks) {
    const w = new Vector3(-4.6, 0.6, 0).applyMatrix4(new Matrix4().compose(new Vector3(j.x, j.y, j.z), new Quaternion().setFromEuler(new Euler(0, j.yaw, 0)), new Vector3(j.scale, j.scale, j.scale)));
    t.rod(new Vector3(w.x, heightAt(w.x, w.z) + 0.25, w.z), new Vector3(tx - side * 4, ty + 0.4, tz), 0.09, PAINT.galv, 5);
  }
  // flare stack
  const fx = tx + side * 60, fz = tz - 40, fy = heightAt(fx, fz);
  t.cyl(0.35, 0.5, 24, PAINT.steel, [fx, fy + 12, fz], undefined, 10);
  t.cyl(0.55, 0.55, 0.6, PAINT.red, [fx, fy + 24, fz], undefined, 10);
  splats.push({ x: fx, z: fz, r: 3, s: 0.4 });
  // a derrick at work further out: a lattice mast over its floor, the travelling block half way up
  {
    const z = zCenter - 250, x = pathX(z) + side * 118, y = heightAt(x, z), H = 44, w = (u: number) => 4.6 - 3.7 * u, at = (sx: number, sz: number, u: number) => new Vector3(x + sx * w(u), y + 6 + u * H, z + sz * w(u)), c: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    t.box(13, 0.8, 12, PAINT.steel, [x, y + 5.6, z]); for (const [a, b] of c) t.rod(new Vector3(x + a * 5.4, y - 0.5, z + b * 5), new Vector3(x + a * 5.4, y + 5.4, z + b * 5), 0.32, PAINT.red, 6);
    for (const [a, b] of c) t.rod(at(a, b, 0), at(a, b, 1), 0.2, PAINT.red, 5);
    const n = 9; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const [a, b] = c[k], [d, e] = c[(k + 1) % 4], u = i / n, u1 = (i + 1) / n; t.rod(at(a, b, u1), at(d, e, u1), 0.11, PAINT.tank, 4); t.rod(at(a, b, u), at(d, e, u1), 0.08, PAINT.red, 4); t.rod(at(d, e, u), at(a, b, u1), 0.08, PAINT.red, 4); }
    t.box(2.6, 1.4, 2.6, PAINT.guard, [x, y + 6 + H + 0.5, z]); t.box(1.1, 2.2, 0.8, PAINT.guard, [x, y + 6 + H * 0.46, z]); t.rod(new Vector3(x, y + 6 + H, z), new Vector3(x, y + 6, z), 0.07, PAINT.steel, 4);
    t.box(5, 3, 3, PAINT.tank, [x - side * 9, y + 1.4, z + 3]); t.box(3.6, 2.6, 6, PAINT.motor, [x + side * 11, y + 1.2, z - 1]);
    splats.push({ x, z, r: 9, s: 0.4 }); shadows.push({ x, y, z, h: H + 6, w: 1.6 });
  }
  // somebody's fruit crate, where the track to the wells turns off
  { const [x, z] = WAYSIDE.crate, [ex, ez] = seenFrom(0.45, 0, 0); crate(goods, x, z, Math.atan2(ex - x, ez - z) - 0.36); splats.push({ x, z, r: 0.9, s: 0.45 }); }
  return { jack: jack(), jacks, tracks, flare: [fx, fy + 27.2, fz], parts: [part(t.build()), part(goods.build())], splats, shadows };
}

/* ---------------- the oasis: date palms, reeds, water, and the ruin of a mud-brick ksar ---------------- */

/** The pond is an ellipse of 30 by 19 m whose rim is pushed in and out by a few sines, so its shore is no regular line. */
export const shore = (a: number) => 1 + 0.13 * Math.sin(3 * a + 1.1) + 0.07 * Math.sin(5 * a + 2.3) + 0.04 * Math.sin(9 * a + 0.7);

const PALM = { live: ['#4c5f30', '#5c6c38', '#6d7844', '#7c8450'], dead: '#8b6b40', trunk: '#6d5842', trunkB: '#4e3d2c' };

export type Leaves = { pos: number[]; nor: number[]; col: number[]; bend: number[]; leaf: number[]; idx: number[] };

/**
 * One date palm. The trunk is a leaning column stepped with old leaf bases; each frond is a V-folded ribbon that
 * bends under its own weight, and the leaflets are drawn on it (frondMaterial), so they stay clean at any distance.
 */
export function growPalm(rnd: () => number, height: number, at: Vector3, fronds: Leaves, full: boolean): BufferGeometry {
  const az = rnd() * Math.PI * 2, lean = 0.05 + rnd() * 0.16, bow = (rnd() - 0.5) * 0.12 * height;
  const L = new Vector3(Math.cos(az), 0, Math.sin(az)), Lp = new Vector3(-L.z, 0, L.x);
  const curve = new CatmullRomCurve3([0, 0.35, 0.7, 1].map(t => new Vector3(0, height * t - (t ? 0 : 0.4), 0).addScaledVector(L, lean * height * Math.pow(t, 1.6)).addScaledVector(Lp, bow * Math.sin(t * Math.PI))));
  const step = full ? 0.17 : 0.4, rings = Math.round(height / step), radial = full ? 9 : 6;
  const pos: number[] = [], idx: number[] = [], col: number[] = [], bend: number[] = [], mk: number[] = [], axv: number[] = [];
  const cA = new Color(PALM.trunk), cB = new Color(PALM.trunkB);
  for (let r = 0; r <= rings; r++) {
    const t = r / rings, c = curve.getPoint(t), tan = curve.getTangent(t), n1 = new Vector3(1, 0, 0).cross(tan).normalize(), n2 = tan.clone().cross(n1).normalize();
    // slim above a swollen foot, with the stubs of cut leaves standing out all the way up
    const rad = (0.2 - 0.05 * t + 0.17 * Math.exp(-t * height * 0.9) + 0.05 * smooth01((t - 0.93) / 0.07)) * (r % 2 ? 1.13 : 0.93);
    for (let i = 0; i <= radial; i++) {
      const a = ((i + (r % 4 < 2 ? 0.5 : 0)) / radial) * Math.PI * 2;
      pos.push(at.x + c.x + (n1.x * Math.cos(a) + n2.x * Math.sin(a)) * rad, at.y + c.y + (n1.y * Math.cos(a) + n2.y * Math.sin(a)) * rad, at.z + c.z + (n1.z * Math.cos(a) + n2.z * Math.sin(a)) * rad);
      const k = r % 2 ? cA : cB; col.push(k.r, k.g, k.b); bend.push(t * 0.42); mk.push(MAT.wood); axv.push(tan.x * 1.2, tan.y * 1.2, tan.z * 1.2);
    }
  }
  for (let r = 0; r < rings; r++) for (let i = 0; i < radial; i++) { const q = r * (radial + 1) + i, w = q + radial + 1; idx.push(q, w, q + 1, q + 1, w, w + 1); }
  const g = new BufferGeometry();
  for (const [name, d, n] of [['position', pos, 3], ['color', col, 3], ['aBend', bend, 1], ['aMat', mk, 1], ['aAxis', axv, 3]] as const) g.setAttribute(name, new Float32BufferAttribute(d, n));
  g.setIndex(idx); g.computeVertexNormals();

  const crown = curve.getPoint(1).add(at), S = full ? 9 : 6;
  const frond = (a: number, el: number, bendBy: number, len: number, wide: number, dead: boolean) => {
    const c = new Color(dead ? PALM.dead : PALM.live[Math.floor(rnd() * PALM.live.length)]), shade = 0.85 + rnd() * 0.3, base = fronds.pos.length / 3;
    const side = new Vector3(-Math.sin(a), 0, Math.cos(a)), twist = (rnd() - 0.5) * 0.7, P = crown.clone(), T = new Vector3(), N = new Vector3(), Sd = new Vector3(), q = new Vector3();
    for (let i = 0; i <= S; i++) {
      const t = i / S, e = el - bendBy * Math.pow(t, 1.25);
      T.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); N.crossVectors(side, T).normalize(); if (N.y < 0 && !dead) N.negate();
      Sd.copy(side).multiplyScalar(Math.cos(twist * t)).addScaledVector(N, Math.sin(twist * t));
      const w = wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.86)), 0.75) * (t < 0.12 ? t / 0.12 : 1), fold = dead ? -0.5 : 0.42;
      for (const v of [-1, 0, 1]) {
        q.copy(P).addScaledVector(Sd, v * w * Math.cos(fold)).addScaledVector(N, Math.abs(v) * w * Math.sin(fold));
        fronds.pos.push(q.x, q.y, q.z); fronds.nor.push(N.x - Sd.x * v * 0.4, N.y - Sd.y * v * 0.4, N.z - Sd.z * v * 0.4);
        fronds.col.push(c.r * shade, c.g * shade, c.b * shade); fronds.bend.push(0.42 + 0.58 * t); fronds.leaf.push(t * len, v * w, Math.max(w, 0.02), dead ? 1 : 0);
      }
      P.addScaledVector(T, len / S);
      if (i < S) { const k = base + i * 3; fronds.idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 1, k + 2, k + 4, k + 2, k + 5, k + 4); }
    }
  };
  const live = full ? 34 : 20;
  for (let i = 0; i < live; i++) { const k = i / live; frond(i * 2.39996 + rnd() * 0.35, 1.32 - 1.62 * Math.pow(k, 0.85) + (rnd() - 0.5) * 0.2, 0.75 + rnd() * 0.55 + 0.35 * (1 - k), 3.1 + rnd() * 1.4 - 0.7 * (1 - k), 0.5 + rnd() * 0.12, false); }
  for (let i = 0; i < (full ? 13 : 6); i++) frond(i * 2.39996 + 1, -0.85 - rnd() * 0.45, 0.35 + rnd() * 0.3, 1.9 + rnd() * 0.9, 0.34, true);
  return g;
}
const smooth01 = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/**
 * What is left of a ksar: the fortified mud-brick granaries of the Gourara and Touat. Battered walls the colour of
 * the ground they were dug from, pointed merlons at the corners, small high openings, one wall already falling.
 */
function ksar(x: number, z: number, yaw: number): BufferGeometry {
  const k = new Kit(MAT.adobe), y = heightAt(x, z), A = ['#a3603f', '#b06c47', '#96563a'], DARK = '#1a0f0a';
  const block = (w: number, d: number, h: number, px: number, pz: number, c: string, batter = 0.86, ry = 0, sink = 0.6) => {
    const g = new CylinderGeometry(Math.SQRT1_2 * batter, Math.SQRT1_2, h + sink, 4, 5).rotateY(Math.PI / 4), p = g.attributes.position as BufferAttribute;
    for (let i = 0; i < p.count; i++) { const yy = p.getY(i) + (h + sink) / 2, wob = noise2(px + p.getX(i) * 9 + yy * 0.8, pz + p.getZ(i) * 9) * 0.05; p.setXYZ(i, p.getX(i) * w * (1 + wob * 0.6), yy - sink + (yy > h ? wob * 5 : 0), p.getZ(i) * d * (1 + wob * 0.6)); }
    const f = ni(g); f.computeVertexNormals(); k.add(f, c, mat([px, 0, pz], [0, ry, 0]));
  };
  const horn = (px: number, py: number, pz: number, s = 1) => k.add(new ConeGeometry(0.36 * s, 1.15 * s, 4).rotateY(Math.PI / 4), A[1], mat([px, py + 0.45 * s, pz], [0, 0, 0]));
  block(6.4, 6.0, 8.2, 0, 0, A[0]);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) horn(a * 2.45, 8.1, b * 2.3);
  for (const a of [-0.85, 0, 0.85]) { horn(a, 8.0, 2.3, 0.62); horn(a, 8.0, -2.3, 0.62); }
  block(10.5, 5.2, 4.8, -7.4, 0.8, A[1], 0.92);
  for (const a of [-12.0, -9.0, -5.2]) { horn(a, 4.7, 2.9, 0.8); horn(a, 4.7, -1.2, 0.8); }
  block(4.6, 4.4, 3.4, 4.6, 1.2, A[2], 0.9);
  // the courtyard wall, broken down towards the water
  for (const [px, h, w] of [[8.6, 2.8, 3.4], [11.6, 2.0, 2.9], [14.0, 1.1, 2.3], [16.2, 0.55, 1.8]]) block(w, 0.8, h, px, 3.2, A[(px * 10) % 3 | 0], 0.9, (px % 1) * 0.12);
  for (const [px, h] of [[-13.6, 2.6], [-16.4, 1.7], [-18.8, 0.8]]) block(2.9, 0.8, h, px, 2.6, A[1], 0.9);
  // openings: a low door, slits and triangles high up
  k.box(1.15, 1.9, 0.12, DARK, [0.2, 0.95, 2.93], [-0.05, 0, 0], MAT.plain); k.cyl(0.575, 0.575, 0.12, DARK, [0.2, 1.9, 2.88], [Math.PI / 2 - 0.05, 0, 0], 16, MAT.plain);
  for (const [px, py] of [[-1.5, 5.6], [0, 6.1], [1.5, 5.6]]) k.add(new ConeGeometry(0.28, 0.62, 3).scale(1, 1, 0.2), DARK, mat([px, py, 2.62], [-0.05, 0, 0]), 0, MAT.plain);
  for (const px of [-10.4, -8.2, -6]) k.box(0.22, 0.62, 0.1, DARK, [px, 3.2, 3.24], [-0.05, 0, 0], MAT.plain);
  return settle(k.build(), yaw, x, y, z);
}

export function oasis(fine: boolean): Props {
  const site = SITES.oasis(), cx = site.x, cz = site.z;
  let s = 77;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const splats: Splat[] = [], shadows: ShadowItem[] = [], parts: Part[] = [];
  const trunks: BufferGeometry[] = [], sheet: Leaves = { pos: [], nor: [], col: [], bend: [], leaf: [], idx: [] };
  const layout: [number, number, number][] = [
    // seen from the near bank they frame the lit sign (monument.ts): one on its left, a group on its right, sky between
    [-26, 4, 14], [-23, -1, 11.5], [-20, -12, 10], [-29, -9, 10], [14, 19, 9.5], [-30, -27, 12.5], [-25, -31, 9.5],
    [18, -16, 14.5], [14, -27, 11.5], [27, 2, 16], [30, 5, 12.5], [22, 14, 11], [35, -4, 10], [10, 21, 7],
    [17, -30, 8], [-27, 15, 7], [41, 10, 6], [-53, -18, 13], [52, -22, 14.5], [56, -25, 11], [64, 24, 11], [-70, 30, 12],
  ];
  for (const [dx, dz, h] of layout) {
    const x = cx - dx, z = cz + dz, y = heightAt(x, z);      // mirrored: the grove spreads away from the road
    trunks.push(growPalm(rnd, h, new Vector3(x, y, z), sheet, fine));
    splats.push({ x, z, r: 4.5, s: 0.4 });
    shadows.push({ x, y, z, h, w: 0.2, arm: 3.4 });
  }
  parts.push(part(mergeGeometries(trunks, false)!, { look: 'sway' }));
  const fg = new BufferGeometry();
  for (const [name, d, n] of [['position', sheet.pos, 3], ['normal', sheet.nor, 3], ['color', sheet.col, 3], ['aBend', sheet.bend, 1], ['aLeaf', sheet.leaf, 4]] as const) fg.setAttribute(name, new Float32BufferAttribute(d, n));
  fg.setIndex(sheet.idx); parts.push(part(fg, { look: 'frond' }));

  // up on the far bank, against the sunset, left of the sign
  const kx = cx - 26, kz = cz - 56;
  parts.push(part(ksar(kx, kz, 0.28)));
  splats.push({ x: kx, z: kz, r: 8, s: 0.45 }, { x: kx - 8, z: kz + 1, r: 8, s: 0.4 }, { x: kx + 9, z: kz + 2, r: 6, s: 0.3 });
  shadows.push({ x: kx, y: heightAt(kx, kz), z: kz, h: 8.5, w: 3.4, arm: 0 }, { x: kx - 7, y: heightAt(kx - 7, kz), z: kz, h: 4.8, w: 5.0, arm: 0 });

  // reeds ringing the water (shore: see below)
  const reeds = new Kit(), blade = (h: number, bend: number) => {
    const g = new BufferGeometry(), p: number[] = [], N = 4;
    for (let i = 0; i < N; i++) { const a0 = i / N, a1 = (i + 1) / N, w0 = 0.03 * (1 - a0), w1 = 0.03 * (1 - a1), x0 = bend * a0 * a0, x1 = bend * a1 * a1; p.push(x0 - w0, a0 * h, 0, x0 + w0, a0 * h, 0, x1 + w1, a1 * h, 0, x0 - w0, a0 * h, 0, x1 + w1, a1 * h, 0, x1 - w1, a1 * h, 0); }
    g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  };
  for (let i = 0; i < (fine ? 104 : 46); i++) {
    const a = rnd() * Math.PI * 2, r = (1.0 + rnd() * 0.1) * shore(a), tall = 0.7 + rnd() * 1.3;
    for (let b = 0; b < (fine ? 9 : 5); b++) {
      const x = cx + Math.cos(a) * 30 * r + (rnd() - 0.5) * 1.5, z = cz - Math.sin(a) * 19 * r + (rnd() - 0.5) * 1.5;
      reeds.add(blade(tall * (0.6 + rnd() * 0.6), 0.15 + rnd() * 0.5), ['#66733a', '#7c8145', '#8f8b50', '#57662f'][Math.floor(rnd() * 4)], mat([x, heightAt(x, z), z], [0, rnd() * 6.28, 0]), 1);
    }
  }
  parts.push(part(reeds.build(), { look: 'reed' }));
  for (let i = 0; i < 24; i++) {          // damp sand around the water
    const a = (i / 24) * Math.PI * 2, k = shore(a) * 1.08;
    splats.push({ x: cx + Math.cos(a) * 30 * k, z: cz - Math.sin(a) * 19 * k, r: 7, s: 0.3 });
  }
  return { parts, splats, shadows };
}

/* ---------------- the way station, the fallen blocks of the opening, the camp ---------------- */

/**
 * Chapter I: a weathered timber notice board beside the trail, where a wanted notice would be posted
 * (it faces the oncoming rider), with a hitching rail, a water trough and a barrel.
 */
export function station(): Props {
  const { x, z, yaw } = STATION, y = heightAt(x, z);
  const k = new Kit();
  const W = ['#85807a', '#74706a', '#928c83', '#68635d'];
  const place = (lx: number, ly: number, lz: number): [number, number, number] => [lx, ly, lz];
  k.wood(0.2, 3.3, 0.2, W[1], place(-1.4, 1.65, 0), [0, 0, 0.02]);
  k.wood(0.2, 3.25, 0.2, W[3], place(1.4, 1.62, 0), [0.015, 0, -0.025]);
  // boards of uneven length, none quite level: a frontier carpenter had no use for a spirit level
  const cut = [[1.5, 1.44], [1.43, 1.49], [1.55, 1.4], [1.41, 1.46], [1.49, 1.52], [1.45, 1.42]], gap = [0.258, 0.263, 0.255, 0.262, 0.257, 0.26];
  for (let i = 0; i < 6; i++) k.wood(cut[i][0] + cut[i][1], gap[i], 0.05, W[(i * 3) % 4], place((cut[i][1] - cut[i][0]) / 2, 0.98 + i * 0.27, 0.07 + ((i * 7) % 3 - 1) * 0.003), [((i * 5) % 3 - 1) * 0.012, 0, ((i * 3) % 5 - 2) * 0.0026]);
  k.wood(3.0, 0.09, 0.05, W[3], place(0, 0.8, 0.075));
  k.wood(3.0, 0.09, 0.05, W[3], place(0, 2.52, 0.075));
  // tarred canvas behind the boards keeps the wind out: the gaps between them are dark
  k.box(2.7, 1.64, 0.01, '#1b1613', place(0, 1.655, 0.034));
  // the lower batten is broad enough to put something down on
  k.wood(2.7, 0.03, 0.11, W[2], place(-0.05, 0.86, 0.14), [0.03, 0, 0.004]);
  const book = new Kit(); sketchbook(book, mat([BOOK.x, BOOK.y, BOOK.z], [-0.13, 0.12, 0]));
  // the head of the frame closes the gap under the roof; the roof is three lapped boards a side
  k.wood(3.06, 0.17, 0.045, W[1], place(0.03, 2.655, 0.072), [0.01, 0, 0.004]);
  k.wood(2.98, 0.165, 0.045, W[2], place(-0.02, 2.826, 0.07), [-0.008, 0, -0.005]);
  for (const side of [1, -1]) for (let i = 0; i < 3; i++) {
    const s = 0.05 + i * 0.27 + 0.145, lift = (2 - i) * 0.016;                         // down the slope from the ridge
    k.wood(3.46 + ((i * 5 + side) % 3) * 0.05, 0.03, 0.3, W[(i * 2 + (side > 0 ? 2 : 1)) % 4], place(((i * 7 + side) % 3 - 1) * 0.03, 3.262 - Math.sin(0.5) * s + lift, side * Math.cos(0.5) * s), [side * (0.5 - 0.035), 0, ((i * 3 + side) % 3 - 1) * 0.004]);
  }
  k.wood(3.6, 0.09, 0.09, W[1], place(0, 3.29, 0));
  // old notices, faded and curling: the place a new one will go
  k.box(0.4, 0.54, 0.008, '#8a8577', place(0.5, 1.86, 0.104), [0, 0, 0.05]);
  k.box(0.3, 0.22, 0.008, '#7d7767', place(1.02, 1.3, 0.104), [0, 0, -0.09]);
  k.box(0.2, 0.15, 0.008, '#746d5c', place(1.1, 2.1, 0.104), [0, 0, 0.14]);
  // hitching rail, trough and barrel
  k.wood(0.16, 1.15, 0.16, W[3], place(-3.3, 0.57, -1.0));
  k.wood(0.16, 1.15, 0.16, W[1], place(-6.0, 0.57, -1.5));
  k.wood(2.9, 0.1, 0.11, W[0], place(-4.65, 1.05, -1.25), [0, -0.18, 0]);
  k.wood(2.0, 0.48, 0.06, W[1], place(-4.6, 0.26, -0.15));
  k.wood(2.0, 0.48, 0.06, W[3], place(-4.6, 0.26, -0.75));
  k.wood(0.06, 0.48, 0.66, W[0], place(-5.6, 0.26, -0.45));
  k.wood(0.06, 0.48, 0.66, W[2], place(-3.6, 0.26, -0.45));
  k.box(1.9, 0.02, 0.56, '#2a3434', place(-4.6, 0.44, -0.45));
  const kb = new Kit();
  kb.cyl(0.33, 0.3, 0.9, '#7d6148', place(2.3, 0.45, -0.5), [0, 0, 0], 14, MAT.wood);
  for (const hy of [0.15, 0.75]) kb.cyl(0.345, 0.335, 0.05, '#2f2a26', place(2.3, hy, -0.5), [0, 0, 0], 14);
  const parts = [part(settle(k.build(), yaw, x, y, z)), part(settle(kb.build(), yaw, x, y, z), { standIn: 'prop' }), part(settle(book.build(), yaw, x, y, z), { still: true })];      // the scanned barrel replaces the second one when it arrives; poster.ts draws the shadow of the third
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const at = (lx: number, lz: number) => ({ x: x + lx * c + lz * sn, z: z - lx * sn + lz * c });
  const splats = [{ ...at(0, 0), r: 2.6, s: 0.5 }, { ...at(-4.6, -0.6), r: 2.4, s: 0.45 }, { ...at(2.3, -0.5), r: 0.9, s: 0.5 }];
  const shadows = [
    { ...at(-1.4, 0), y, h: 3.3, w: 0.12 }, { ...at(1.4, 0), y, h: 3.25, w: 0.12 }, { ...at(0, 0.05), y, h: 2.4, w: 1.45 },
    { ...at(-4.65, -1.25), y, h: 1.1, w: 1.4 }, { ...at(2.3, -0.5), y, h: 0.9, w: 0.33 },
  ];
  return { parts, splats, shadows };
}

/** Blocks fallen from the ledge that frames the opening shot on the right (layout.ts). */
export function outcrop(): Props {
  const k = new Kit();
  const splats: Splat[] = [], shadows: ShadowItem[] = [];
  let seed = 913;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const rocks: [number, number, number, number, number, string][] = [
    // ahead (m), lateral (m, negative = left), sx, sy, sz, colour
    [25.5, 9.8, 1.25, 0.8, 1.0, '#8a5a3a'], [28.4, 8.2, 0.9, 0.62, 0.8, '#7c5236'], [21.8, 11.6, 0.75, 0.5, 0.65, '#94633f'],
    [34, 8.7, 0.9, 0.6, 0.75, '#80543a'], [23.6, 7.7, 0.42, 0.3, 0.36, '#9a6a45'], [30.4, 7.2, 0.34, 0.22, 0.3, '#8c5e3d'],
    [20.2, 9, 0.38, 0.26, 0.34, '#8f6040'], [52, -6.6, 0.95, 0.6, 0.8, '#86583a'], [49, -8.4, 0.5, 0.34, 0.42, '#7a4f35'],
  ];
  for (const [ahead, lat, sx, sy, sz, c] of rocks) {
    const z = Z0 - ahead, x = pathX(z) + lat, y = heightAt(x, z) + sy * 0.12;
    k.add(boulderGeometry(rnd, 3, sx > 0.8 ? 3 : 1.5), c, new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, rnd() * 6.28, (rnd() - 0.5) * 0.2)), new Vector3(sx, sy, sz)), 0, MAT.rock);
    splats.push({ x, z, r: Math.max(sx, sz) * 1.4, s: 0.5 });
    shadows.push({ x, y, z, h: sy * 1.6, w: Math.max(sx, sz) * 0.55 });
  }
  return { parts: [part(k.build(), { standIn: 'rock' })], splats, shadows };
}

/** A riding saddle put down over a log for the night: striped blanket, leather flaps, a dished seat between pommel and
    cantle, a stirrup hanging, and the rider's hat on the horn. Metres; x runs from cantle to pommel. */
function saddle(k: Kit, m: Matrix4) {
  const R = 0.2, at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => m.clone().multiply(mat([x, y, z], [rx, ry, rz]));
  // cloth and leather lie on the log, then hang; s is measured over the top, from one hem to the other
  const drape = (s: number, lift: number): [number, number] => {
    const r = R + lift, a = Math.abs(s), arc = r * 1.42, t = Math.min(a, arc) / r, over = Math.max(a - arc, 0);
    return [Math.sign(s) * (r * Math.sin(t) + over * 0.16), Math.max(R + r * Math.cos(t) - over, 0.012 + lift * 0.4)];
  };
  log(k, 1.5, R * 0.99, R * 0.95, 3.7, at(0, R, 0), '#3c2a1c', ['#7f5a34', '#6f4c2a']);
  k.cloth(skin((u, v) => { const [z, y] = drape(v, 0.012); return [u, y, z]; }, [-0.48, 0.48], [-0.6, 0.6], 4, 30), 2, [0.96, 1.2], m);
  // flaps: rounded at the lower corners
  k.add(skin((u, v) => { const [z, y] = drape(v, 0.03), h = Math.min(1, Math.abs(v) / 0.52); return [u * (0.33 - 0.12 * h ** 6) + 0.03 * h, y, z]; }, [-1, 1], [-0.52, 0.52]), '#371d10', m);
  const rise = (u: number) => 0.1 * Math.exp(-(((u - 0.8) / 0.2) ** 2)) + 0.14 * Math.exp(-(((u + 0.88) / 0.26) ** 2));
  const seat = (u: number, v: number): [number, number, number] => { const [z, y] = drape(v, 0.055), t = Math.min(1, Math.max(0, (Math.abs(v) - 0.05) / 0.2)), k0 = 1 - t * t * (3 - 2 * t); return [u * (0.33 - 0.1 * (Math.abs(v) / 0.27) ** 2), y + rise(u) * k0, z * (1 - 0.18 * (1 - u * u))]; };
  k.add(skin(seat, [-1, 1], [-0.27, 0.27], 24), '#4e2a16', m);
  // piping round cantle and pommel
  for (const [u, w] of [[-0.9, 0.21], [0.84, 0.17]]) k.add(new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => new Vector3(...seat(u, (i / 6 - 1) * w)))), 20, 0.013, 6), '#7d5128', m);
  const top = seat(0.8, 0);
  k.add(new CylinderGeometry(0.022, 0.032, 0.05, 8), '#4a2a18', at(top[0], top[1] + 0.02, 0)); k.add(new SphereGeometry(0.036, 10, 6), '#5b381f', at(top[0], top[1] + 0.045, 0).multiply(new Matrix4().makeScale(1, 0.55, 1)));
  k.add(new BoxGeometry(0.035, 0.26, 0.008), '#2c180e', at(0.02, 0.27, 0.262, 0.12)); k.add(new TorusGeometry(0.062, 0.011, 6, 14), '#2c2520', at(0.02, 0.1, 0.285, 0.12));
  // the hat: a pinched crown, a brim curled up at the sides
  const hat = at(top[0] + 0.03, top[1] + 0.02, 0.02, 0.22, 0.5, -0.3);
  k.add(skin((r, a) => [Math.cos(a) * r * 1.12, 0.055 * (Math.sin(a) * r / 0.2) ** 2, Math.sin(a) * r], [0.085, 0.2], [0, Math.PI * 2], 4, 26), '#2f2118', hat);
  k.add(skin((h, a) => { const r = 0.098 - 0.02 * h; return [Math.cos(a) * r * 1.14, h * (0.125 - 0.028 * Math.exp(-((Math.sin(a) / 0.45) ** 2))), Math.sin(a) * r * (1 - 0.22 * h * Math.max(Math.cos(a), 0))]; }, [0, 1], [0, Math.PI * 2], 5, 26), '#35261b', hat);
  k.add(skin((r, a) => [Math.cos(a) * r * 1.14, 0.097 - 0.03 * (1 - r / 0.078), Math.sin(a) * r], [0.001, 0.078], [0, Math.PI * 2], 3, 26), '#2a1d15', hat);
  k.add(skin((h, a) => [Math.cos(a) * 0.1 * 1.14, h, Math.sin(a) * 0.1], [0.004, 0.028], [0, Math.PI * 2], 1, 26), '#7d2a1c', hat);
}

export type Camp = Props & { /** What stands in the firelight, for the shadows on the ground (lightmaps.ts). */ casters: Float32Array };

export function camp(): Camp {
  const site = SITES.camp(), fire = { x: site.x, y: heightAt(site.x, site.z), z: site.z };
  const parts: Part[] = [], standIns: BufferGeometry[] = [];
  const k = new Kit();
  const splats: Splat[] = [];
  // boulders fallen from the ledge: the firelight wraps round them and they break its silhouette
  {
    const kb = new Kit();
    let seed = 41;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const rocks: [number, number, number, number, number, string][] = [
      // dx, dz, sx, sy, sz, colour
      [5.5, -7.5, 2.6, 1.9, 2.2, '#9a5a3c'],
      [9.6, -9.8, 3.4, 2.6, 2.9, '#8a4e34'],
      [3.2, -13.0, 2.0, 3.1, 2.1, '#94563a'],
      [-6.5, -9.0, 1.8, 1.3, 1.6, '#8e5538'],
      [-12.0, -19.0, 2.9, 2.2, 2.5, '#86492f'],
      [13.5, -6.5, 1.4, 1.0, 1.2, '#9c5e40'],
      [-15.5, -22.0, 4.2, 3.3, 3.6, '#7e452d'],
      [-10.0, -26.5, 3.1, 2.4, 2.8, '#83492f'],
      [-19.5, -17.5, 1.6, 1.2, 1.5, '#8a4f33'],
    ];
    for (const [dx, dz, sx, sy, sz, c] of rocks) {
      const x = fire.x + dx, z = fire.z + dz, y = heightAt(x, z) + sy * 0.18;
      kb.add(boulderGeometry(rnd, 3.2, 2.5), c, new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, rnd() * 6.28, (rnd() - 0.5) * 0.25)), new Vector3(sx, sy, sz)), 0, MAT.rock);
      splats.push({ x, z, r: Math.max(sx, sz) * 1.5, s: 0.45 });
    }
    standIns.push(kb.build()); parts.push(part(standIns[0], { standIn: 'rock' }));
  }
  let seed2 = 97; const rnd = () => { seed2 = (seed2 * 16807) % 2147483647; return seed2 / 2147483647; };
  const put = (dx: number, dy: number, dz: number): [number, number, number] => [fire.x + dx, fire.y + dy, fire.z + dz];
  // the hearth: a ring of stones blackened on the inside, logs burning from the middle outwards
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.2, r = 0.15 + rnd() * 0.09;
    k.add(boulderGeometry(rnd, 3.2, 1.5), ['#6f5c4c', '#5d4d40', '#80695a'][i % 3], new Matrix4().compose(new Vector3(fire.x + Math.cos(a) * 1.02, fire.y + r * 0.3, fire.z + Math.sin(a) * 1.02), new Quaternion().setFromEuler(new Euler(rnd(), rnd() * 6, rnd())), new Vector3(r * 1.25, r * 0.85, r)), 0, MAT.rock);
  }
  const burning = new Kit();           // apart from the rest: the flames are all round these, so they throw no shadow
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + rnd() * 0.24, out = 0.3 + rnd() * 0.05; log(burning, 1.2 + rnd() * 0.3, 0.075 + rnd() * 0.02, 0.05 + rnd() * 0.015, i * 5.3, mat(put(Math.cos(a) * out, 0.25, Math.sin(a) * out), [0, Math.PI - a, 0.42 + rnd() * 0.12]), '#1d140f', ['#3a2415', '#241610']); }
  parts.push(part(burning.build()));
  // a woven rug by the fire, a corner turned up, its warp ends left loose, and a blanket rolled for the night
  {
    const at = new Matrix4().compose(new Vector3(...put(-2.75, 0, 1.55)), new Quaternion().setFromEuler(new Euler(0, 0.32, 0)), new Vector3(1, 1, 1));
    const lie = (u: number, v: number) => 0.018 + 0.009 * Math.sin(u * 7.3 + v * 3.1) * Math.sin(v * 5.7 + 1.2) + 0.11 * Math.max(0, (u / 0.775 + v / 0.525) / 2 - 0.72) ** 1.3 / 0.19;
    k.cloth(skin((u, v) => { const hem = Math.max(Math.abs(u) - 0.765, Math.abs(v) - 0.515, 0) / 0.01; return [u, lie(u, v) - 0.02 * hem, v]; }, [-0.775, 0.775], [-0.525, 0.525], 44, 30), 0, [1.55, 1.05], at);
    const p: number[] = [];
    for (const end of [-1, 1]) for (let i = 0; i < 58; i++) {
      const v = -0.515 + i * 0.0181, u = end * 0.768, long = 0.05 + rnd() * 0.05, turn = (rnd() - 0.5) * 0.05, y = lie(u, v);
      p.push(u, y, v - 0.0035, u, y, v + 0.0035, u + end * long, 0.008 + y * 0.4, v + turn);
    }
    const ends = new BufferGeometry(); ends.setAttribute('position', new Float32BufferAttribute(p, 3)); ends.setAttribute('uv', new Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); ends.computeVertexNormals();
    k.cloth(ends, 3, [1, 1], at);
    const roll = new Matrix4().compose(new Vector3(...put(-3.5, 0, 0.75)), new Quaternion().setFromEuler(new Euler(0, 1.134, 0)), new Vector3(1, 0.94, 1.05));
    k.cloth(skin((u, t) => { const r = 0.04 + 0.155 * t, a = 0.5 - t * 29; return [u + 0.014 * Math.sin(t * 21) * Math.sign(u), 0.195 + r * Math.sin(a), r * Math.cos(a)]; }, [-0.64, 0.64], [0, 1], 4, 150), 1, [1.28, 3.4], roll);
    for (const at of [-0.29, 0.29]) k.add(skin((u, t) => { const r = 0.045 + 0.155 * t, a = 0.5 - t * 29; return [at + u, 0.195 + r * Math.sin(a), r * Math.cos(a)]; }, [-0.018, 0.018], [1 - Math.PI * 2.04 / 29, 1], 1, 40), '#2f1f14', roll);
  }
  saddle(k, new Matrix4().compose(new Vector3(...put(2.35, -0.02, -0.55)), new Quaternion().setFromEuler(new Euler(0, 0.62, 0)), new Vector3(1.18, 1.18, 1.18)));
  // firewood, enamel cups, a skillet on the stones
  for (let i = 0; i < 9; i++) { const r = 0.055 + rnd() * 0.025, top = i > 4; log(k, 0.85 + rnd() * 0.35, r, r * (0.8 + rnd() * 0.2), 40 + i * 3.1, mat(put(-1.7 + rnd() * 0.16, top ? 0.19 : 0.065, -2.0 + (i % 5) * 0.155 + (top ? 0.08 : 0)), [0, (rnd() - 0.5) * 0.24, 0]), '#46331f', ['#83603a', '#73512f']); }
  for (const [dx, dz, turn] of [[1.42, 1.0, 0.6], [0.98, 1.3, 2.4]]) {
    const [cx, cy, cz] = put(dx, 0.052, dz);
    k.cyl(0.05, 0.043, 0.09, '#54707c', [cx, cy, cz], undefined, 18);
    k.add(new TorusGeometry(0.05, 0.0045, 6, 22), '#e2d8c4', mat([cx, cy + 0.045, cz], [Math.PI / 2, 0, 0]));
    k.add(new CircleGeometry(0.047, 18), '#2a1c14', mat([cx, cy + 0.0455, cz], [-Math.PI / 2, 0, 0]));
    k.add(new TorusGeometry(0.025, 0.005, 6, 14), '#54707c', mat([cx + Math.cos(turn) * 0.06, cy + 0.004, cz - Math.sin(turn) * 0.06], [0, turn, 0]));
  }
  k.cyl(0.17, 0.15, 0.045, '#242120', put(-0.85, 0.24, 0.55)); k.rod(new Vector3(...put(-0.72, 0.25, 0.62)), new Vector3(...put(-0.42, 0.27, 0.98)), 0.016, '#242120', 5);
  // drawn versions of what the scans replace later: pot, crate, lantern
  {
    const kp = new Kit(), [lx, ly, lz] = put(-1.75, 0.02, 1.75);
    kp.cyl(0.12, 0.15, 0.3, '#3d4146', put(1.05, 0.18, 0.62)); kp.wood(0.62, 0.42, 0.42, '#7a5e40', put(-2.35, 0.21, -1.35), [0, 0.5, 0]);
    // a hurricane lantern: oil tank, burner, side tubes that carry the hood, a wire handle
    const TIN = '#8d877b';
    kp.cyl(0.085, 0.1, 0.05, TIN, [lx, ly + 0.025, lz], undefined, 20); kp.cyl(0.045, 0.06, 0.03, TIN, [lx, ly + 0.065, lz], undefined, 16);
    for (const s of [-1, 1]) { const at = (r: number, y: number) => new Vector3(lx + s * r * 0.8, ly + y, lz + s * r * 0.6); kp.rod(at(0.085, 0.04), at(0.1, 0.12), 0.009, TIN, 8); kp.rod(at(0.1, 0.12), at(0.1, 0.27), 0.009, TIN, 8); kp.rod(at(0.1, 0.27), at(0.04, 0.33), 0.009, TIN, 8); }
    kp.cyl(0.036, 0.062, 0.035, TIN, [lx, ly + 0.262, lz], undefined, 18); kp.cyl(0.032, 0.036, 0.05, TIN, [lx, ly + 0.3, lz], undefined, 16); kp.cyl(0.02, 0.055, 0.03, TIN, [lx, ly + 0.34, lz], undefined, 18);
    kp.add(new TorusGeometry(0.1, 0.0035, 6, 26, Math.PI), '#4a4640', mat([lx, ly + 0.27, lz], [0, -0.6435, 0]));
    const globe = new Kit().add(new LatheGeometry([[0.04, 0], [0.056, 0.025], [0.066, 0.06], [0.062, 0.1], [0.046, 0.14], [0.036, 0.165]].map(([r, y]) => new Vector2(r, y)), 22), '#c9722c', mat([lx, ly + 0.08, lz], [0, 0, 0]), 0, MAT.lamp);
    standIns.push(kp.build());
    parts.push(part(globe.build(), { standIn: 'prop', still: true }), part(standIns[1], { standIn: 'prop' }));
    const flame = new Kit().add(new CylinderGeometry(0.035, 0.05, 0.13, 8), '#ffb765', mat([lx, ly + 0.17, lz], [0, 0, 0]), 0, MAT.lamp);
    parts.push(part(flame.build(), { still: true }));
  }
  const geo = k.build();
  parts.push(part(geo));

  // what stands in the firelight, for the shadows on the ground (lightmaps.ts); the scans have not come yet, so a bucket of their size
  const bucket = new Kit().cyl(0.16, 0.13, 0.3, '#000', put(-2.9, 0.15, -0.4)).build();
  const solid = [geo, bucket, ...standIns], casters = new Float32Array(solid.reduce((n, g) => n + g.attributes.position.array.length, 0));
  { let o = 0; for (const g of solid) { casters.set(g.attributes.position.array as Float32Array, o); o += g.attributes.position.array.length; } }
  splats.push({ x: fire.x, z: fire.z, r: 2.6, s: 0.35 }, { x: fire.x - 3.4, z: fire.z + 0.8, r: 1.4, s: 0.3 }, { x: fire.x + 2.4, z: fire.z - 0.8, r: 1.4, s: 0.3 });
  return { parts, splats, shadows: [], casters };
}
