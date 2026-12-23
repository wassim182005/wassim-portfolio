import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, Shape, ShapeGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seenFrom, SITES, WAYSIDE } from '../layout';
import { heightAt, noise2 } from '../noise';
import { boulderGeometry, Kit, log, MAT, mat, ni, part, round, settle, skin, type Props } from './kit';
import { growPalm, type Leaves } from './props';
import type { ShadowItem, Splat } from './plants';

/**
 * Places the rider passes without stopping: a hill town of the M'zab, the last pasture with its well, and a few small
 * things people have left beside the track. The marks on those (a pencil drawing, a stamp, initials) are drawn as fine
 * strips of colour on the object itself, so they need no picture and stay sharp from any distance.
 */
type P2 = [number, number];
const random = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const placed = (at: [number, number, number], rot: [number, number, number] = [0, 0, 0], s = 1) => mat(at, rot).multiply(new Matrix4().makeScale(s, s, s));

/** Lines drawn on the plane z = 0 of `m`, `w` wide in the middle and thinner at both ends, as a hand draws them. */
function pen(k: Kit, lines: P2[][], w: number, color: string, m: Matrix4, even = false) {
  const pos: number[] = [];
  for (const line of lines) {
    const raw = line.map(([x, y]) => new Vector3(x, y, 0)), c = line.length > 2 && !even ? new CatmullRomCurve3(raw, false, 'centripetal').getPoints(line.length * 3) : raw, n = c.length - 1;
    const half = (i: number) => (w / 2) * (even ? 1 : 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, Math.max(0, 0.08 + 0.84 * (i / n)))));
    const edge = (i: number, s: number) => { const d = c[Math.min(n, i + 1)].clone().sub(c[Math.max(0, i - 1)]).normalize(); return [c[i].x - d.y * half(i) * s, c[i].y + d.x * half(i) * s, 0]; };
    for (let i = 0; i < n; i++) { const [a, b, d, e] = [edge(i, 1), edge(i, -1), edge(i + 1, 1), edge(i + 1, -1)]; pos.push(...a, ...b, ...e, ...a, ...e, ...d); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  k.add(g, color, m, 0, MAT.plain);
}
/** Capitals as somebody burns or stencils them: straight strokes in a box one high. */
const LETTER: Record<string, P2[][]> = {
  A: [[[0, 0], [0.3, 1], [0.6, 0]], [[0.12, 0.36], [0.48, 0.36]]],
  H: [[[0, 0], [0, 1]], [[0.52, 0], [0.52, 1]], [[0, 0.5], [0.52, 0.5]]],
  I: [[[0, 0], [0, 1]]],
  J: [[[0.42, 1], [0.42, 0.24], [0.3, 0.04], [0.13, 0.04], [0, 0.22]]],
  M: [[[0, 0], [0.04, 1], [0.36, 0.34], [0.68, 1], [0.72, 0]]],
  T: [[[0, 1], [0.6, 1]], [[0.3, 1], [0.3, 0]]],
  '.': [[[0, 0], [0.07, 0]]],
};
const WIDE: Record<string, number> = { A: 0.6, H: 0.52, I: 0, J: 0.42, M: 0.72, T: 0.6, '.': 0.07 };
/** A word, centred, `h` high. */
function word(k: Kit, text: string, h: number, w: number, color: string, m: Matrix4, gap = 0.26) {
  const all: P2[][] = [], total = [...text].reduce((s, c) => s + WIDE[c] + gap, -gap); let x = -total / 2;
  for (const c of text) { for (const l of LETTER[c]) all.push(l.map(([u, v]): P2 => [(x + u) * h, (v - 0.5) * h])); x += WIDE[c] + gap; }
  pen(k, all, w, color, m, true);
}

/* ---------------- 1: a sketchbook, left on the ledge under the notice ---------------- */

/** A buck, drawn from the side in a few soft lines. The page is 1 wide and 1.3 high. */
const BUCK: P2[][] = [
  [[0.17, 0.62], [0.25, 0.695], [0.42, 0.685], [0.57, 0.7], [0.65, 0.75], [0.705, 0.84], [0.745, 0.935], [0.79, 0.975]],
  [[0.785, 0.975], [0.84, 0.95], [0.905, 0.9], [0.925, 0.876], [0.9, 0.86], [0.85, 0.866], [0.808, 0.85]], [[0.808, 0.85], [0.8, 0.77], [0.775, 0.67], [0.735, 0.575]],
  [[0.735, 0.575], [0.65, 0.53], [0.5, 0.535], [0.37, 0.52], [0.305, 0.555]],
  [[0.17, 0.62], [0.14, 0.545], [0.155, 0.46], [0.128, 0.365], [0.145, 0.33], [0.137, 0.2], [0.142, 0.155], [0.172, 0.155], [0.166, 0.21], [0.176, 0.335], [0.222, 0.425], [0.3, 0.55]],
  [[0.262, 0.5], [0.236, 0.385], [0.252, 0.35], [0.262, 0.2], [0.268, 0.16], [0.296, 0.16], [0.288, 0.34], [0.312, 0.42], [0.335, 0.52]],
  [[0.698, 0.55], [0.694, 0.4], [0.702, 0.355], [0.696, 0.2], [0.702, 0.155], [0.732, 0.155], [0.726, 0.21], [0.737, 0.375], [0.765, 0.6]], [[0.622, 0.53], [0.622, 0.4], [0.606, 0.345], [0.62, 0.2], [0.626, 0.16], [0.652, 0.16], [0.646, 0.36], [0.662, 0.53]],
  [[0.768, 0.958], [0.722, 0.99], [0.698, 0.968], [0.728, 0.942], [0.76, 0.94]], [[0.826, 0.928], [0.838, 0.932]],
  [[0.786, 0.976], [0.768, 1.05], [0.72, 1.12], [0.716, 1.2], [0.768, 1.27]], [[0.768, 1.05], [0.82, 1.065], [0.848, 1.115]], [[0.727, 1.11], [0.678, 1.145], [0.66, 1.2]], [[0.716, 1.2], [0.69, 1.25]],
  [[0.804, 0.974], [0.842, 1.04], [0.9, 1.088], [0.926, 1.165], [0.905, 1.25]], [[0.9, 1.088], [0.955, 1.1], [0.985, 1.142]], [[0.926, 1.165], [0.965, 1.225]],
  [[0.168, 0.632], [0.125, 0.602], [0.13, 0.556]],
  // a little shade along the belly and the neck, and the grass it stands in
  [[0.42, 0.56], [0.45, 0.6]], [[0.47, 0.555], [0.505, 0.6]], [[0.52, 0.555], [0.555, 0.6]], [[0.57, 0.55], [0.605, 0.595]], [[0.72, 0.74], [0.752, 0.79]], [[0.735, 0.7], [0.765, 0.75]], [[0.2, 0.56], [0.235, 0.6]], [[0.21, 0.52], [0.25, 0.565]],
  [[0.04, 0.13], [0.3, 0.142], [0.62, 0.135], [0.94, 0.15]], [[0.4, 0.14], [0.385, 0.2]], [[0.42, 0.14], [0.43, 0.22]], [[0.445, 0.14], [0.475, 0.19]], [[0.85, 0.145], [0.835, 0.205]], [[0.87, 0.146], [0.885, 0.22]],
];
/** Open, its back against the boards. `m`: the middle of its lower edge, z towards the reader. */
export function sketchbook(k: Kit, m: Matrix4) {
  const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => m.clone().multiply(mat([x, y, z], [rx, ry, rz])), W = 0.118, H = 0.165, HIDE = ['#4a2d1b', '#5b3a22'];
  for (const s of [-1, 1]) {
    // each half: the board in worn leather, a block of pages, the open leaf bulging towards the gutter
    const turn = -s * 0.2, half = at(0, 0, 0.012).multiply(mat([0, 0, 0], [0, turn, 0]));
    k.add(skin((u, v) => { const r = 0.012, x = Math.min(u, W + 0.008), edge = Math.max(Math.abs(v - 0.5) - 0.47, 0) / 0.03; return [s * x, v * (H + 0.014) - 0.004, -0.006 + 0.0025 * noise2(x * 40, v * 9) - 0.004 * edge * edge * (r / 0.012)]; }, [0, W + 0.008], [0, 1], 6, 8), HIDE[s > 0 ? 0 : 1], half);
    for (let i = 0; i < 3; i++) k.slab(W - i * 0.002, H - i * 0.002, 0.0028, i % 2 ? '#a8946f' : '#c3b08a', half.clone().multiply(mat([s * (W / 2 + 0.002), H / 2 + 0.002, -0.0025 + i * 0.0028], [0, 0, 0])));
    const leaf = (u: number, v: number): [number, number, number] => [s * u, 0.003 + v * (H - 0.004), 0.0062 + 0.0075 * Math.sin(Math.min(1, u / (W * 0.55)) * Math.PI) + 0.004 * Math.max(0, u / W - 0.86) * 7 * v];
    k.add(skin((u, v) => leaf(u, v), [0.001, W - 0.004], [0, 1], 10, 4), '#d3c19a', half);
    const page = half.clone().multiply(mat([s * W * 0.5, H * 0.03, 0.0148], [0, 0, 0]));
    if (s > 0) pen(k, BUCK.map(l => l.map(([x, y]): P2 => [(x - 0.53) * 0.104, y * 0.112])), 0.0016, '#3b3128', page);
    else {
      word(k, 'A.M.', 0.011, 0.0013, '#4a3c30', page.clone().multiply(mat([-0.028, 0.012, 0], [0, 0, 0.05])));
      for (let i = 0; i < 6; i++) pen(k, [Array.from({ length: 9 }, (_, j): P2 => [-0.042 + j * (0.0105 - (i === 5 ? 0.0045 : 0)), 0.128 - i * 0.0135 + 0.0014 * Math.sin(j * 2.3 + i * 1.7)])], 0.0011, '#5d5042', page);      // some lines of writing, too small to read
    }
  }
  // the strap that keeps it shut, hanging down over the ledge
  k.add(skin((u, v) => [0.03 + u * 0.008 + 0.012 * Math.sin(v * 3), 0.004 - v * 0.13, 0.03 + 0.006 * Math.sin(v * 5)], [0, 1], [0, 1], 1, 8), '#3b2416', m);
}

/* ---------------- 2: a fruit crate, by the track to the wells ---------------- */

export function crate(k: Kit, x: number, z: number, yaw: number) {
  const W = 0.68, H = 0.41, D = 0.44, m = placed([x, heightAt(x, z) - 0.05, z], [0.06, yaw, -0.07]), AGE = ['#b39a72', '#a18963', '#bca57c', '#947d5a'];
  const board = (w: number, h: number, d: number, i: number, at: [number, number, number], rot: [number, number, number] = [0, 0, 0]) => k.slab(w, h, d, AGE[i % 4], m.clone().multiply(mat(at, rot)), MAT.wood);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) board(0.035, H, 0.035, sx + 2, [sx * (W / 2 - 0.02), H / 2, sz * (D / 2 - 0.02)]);
  for (let i = 0; i < 3; i++) { board(W, 0.129, 0.014, i, [0, 0.07 + i * 0.134, D / 2 + 0.006]); board(W, 0.105, 0.014, i + 2, [0, 0.06 + i * 0.134, -D / 2 - 0.006], [0, 0, (i - 1) * 0.008]); }
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) board(0.014, 0.105, D, i + 1, [sx * (W / 2 + 0.006), 0.06 + i * 0.134, 0]);
  board(W, 0.012, D, 1, [0, 0.02, 0]); board(W * 0.9, 0.013, 0.12, 0, [0.1, H + 0.006, 0.13], [0.02, 0.12, 0.05]); board(W, 0.013, 0.11, 2, [-0.02, H + 0.008, -0.12], [0, -0.03, 0]);
  // the shipper's mark across the front, faded by the sun: a mango with its leaf, and where it was bound
  const face = m.clone().multiply(mat([0, 0.204, D / 2 + 0.0145], [0, 0, 0])), INK = '#4d2c19', ring = (s: number) => Array.from({ length: 41 }, (_, i): P2 => [Math.cos(i / 40 * 6.2832) * 0.262 * s, Math.sin(i / 40 * 6.2832) * 0.148 * s]);
  pen(k, [ring(1)], 0.006, INK, face, true); pen(k, [ring(0.95)], 0.0025, INK, face, true); word(k, 'TAHITI', 0.082, 0.0155, INK, face.clone().multiply(mat([0.042, -0.004, 0], [0, 0, 0])), 0.27);
  const fruit = new Shape(); fruit.absellipse(0, 0, 0.036, 0.027, 0, Math.PI * 2, false, 0.5); k.add(new ShapeGeometry(fruit, 10), '#9c7038', face.clone().multiply(mat([-0.187, -0.008, 0], [0, 0, 0]))); pen(k, [[[-0.166, 0.016], [-0.152, 0.036], [-0.122, 0.039]]], 0.011, '#5f6a35', face);
  // two fruits nobody came back for
  for (const [dx, dz, s, c] of [[0.5, 0.3, 1, '#8f6233'], [0.62, 0.12, 0.86, '#7d6c36']] as const) { const fx = x + dx * Math.cos(yaw) + dz * Math.sin(yaw), fz = z - dx * Math.sin(yaw) + dz * Math.cos(yaw); k.add(skin((u, a) => [Math.cos(a) * Math.sin(u) * 0.045 * s, Math.cos(u) * 0.036 * s, Math.sin(a) * Math.sin(u) * 0.06 * s + 0.01 * Math.cos(u * 2)], [0.001, Math.PI], [0, Math.PI * 2], 7, 12), c, placed([fx, heightAt(fx, fz) + 0.024, fz], [0.2, dx * 9, 0.3])); }
}

/* ---------------- 3: the last pasture: a fence somebody is mending by lantern light, and the well ---------------- */

/** A carpenter's hammer; x runs along the handle to the head, y away from the flat of it. */
function hammer(k: Kit, m: Matrix4) {
  const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => m.clone().multiply(mat([x, y, z], [rx, ry, rz]));
  const IRON = '#6f685e', worn = (g: BufferGeometry, f: (x: number, y: number, z: number) => number) => { const p = g.attributes.position, s = new Float32Array(p.count); for (let i = 0; i < p.count; i++) s[i] = f(p.getX(i), p.getY(i), p.getZ(i)); g.setAttribute('shade', new BufferAttribute(s, 1)); return g; };
  k.add(round(skin((u, a) => { const r = 0.0125 + 0.0065 * Math.exp(-(((u - 0.09) / 0.075) ** 2)) - 0.003 * Math.exp(-(((u - 0.23) / 0.05) ** 2)), c = Math.cos(a); return [u, Math.sign(c) * Math.pow(Math.abs(c), 0.6) * r * 0.62, Math.sin(a) * r * 1.2]; }, [0, 0.33], [0, Math.PI * 2], 14, 24), 0.05), '#b07a44', m, 0, MAT.wood, new Vector3(1, 0, 0));
  // the head: neck and bell with a face struck bright, the cheeks round the eye, and the claw that bends down over the handle
  const bell = [[0.0135, 0.014], [0.0115, 0.026], [0.0118, 0.034], [0.0152, 0.043], [0.0168, 0.05], [0.0168, 0.071], [0.0148, 0.0755], [0, 0.0762]].map(([r, z]) => new Vector2(r, z));
  k.add(worn(new LatheGeometry(bell, 22), (x, y, z) => { const a = Math.atan2(z, x); return (y > 0.07 ? 1.7 : 0.62) * (0.7 + 0.5 * Math.max(0, Math.cos(a - 0.9))); }), IRON, at(0.325, 0, 0, Math.PI / 2));
  k.add(worn(new BoxGeometry(0.036, 0.029, 0.036, 6, 1, 6), (x, _, z) => 0.5 + 0.55 * Math.max(Math.abs(x) / 0.018, Math.abs(z) / 0.018) ** 5), IRON, at(0.326, 0, 0));
  for (const s of [-1, 1]) {
    const claw = skin((t, a) => { const c = Math.cos(a), q = Math.sin(a), thick = 0.0022 + 0.0125 * (1 - t) ** 0.8, e = (n: number) => Math.sign(n) * Math.abs(n) ** 0.55; return [0.329 - 0.043 * t * t + e(c) * thick, s * (0.0065 + 0.006 * t) + e(q) * 0.0058 * (1 - 0.35 * t), -0.014 - 0.068 * t + e(c) * thick * t * 0.9]; }, [0, 1], [0, Math.PI * 2], 10, 14);
    k.add(worn(claw, (x, _, z) => 0.5 + 0.6 * Math.max(0, (-z - 0.05) / 0.035) + (x > 0.334 ? 0.35 : 0)), IRON, m);
  }
  word(k, 'J.M.', 0.021, 0.0036, '#24130a', at(0.1, 0.0124, 0.0006, -Math.PI / 2, 0, 0), 0.2);
}

/** A hurricane lantern hanging by its wire. `m`: the middle of its foot. */
function lantern(k: Kit, m: Matrix4) {
  const TIN = '#7d766a', at = (x: number, y: number, z: number, rx = 0) => m.clone().multiply(mat([x, y, z], [rx, 0, 0]));
  // (tin that turns into the dark at both sides, with one soft reflection down it: `m` faces the reader, half a radian aside)
  const tin = (g: BufferGeometry, y: number) => { const p = g.attributes.position, s = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)) + 0.5, d = Math.atan2(Math.sin(a + 0.55), Math.cos(a + 0.55)); s[i] = 0.34 + 0.6 * Math.pow(Math.max(0, Math.cos(a)), 0.8) + 0.75 * Math.exp(-((d / 0.2) ** 2)); } g.setAttribute('shade', new BufferAttribute(s, 1)); k.add(g, TIN, at(0, y, 0)); };
  tin(new CylinderGeometry(0.08, 0.092, 0.044, 36), 0.024); tin(new CylinderGeometry(0.094, 0.094, 0.006, 36), 0.003); tin(new CylinderGeometry(0.076, 0.083, 0.006, 36), 0.049); tin(new CylinderGeometry(0.04, 0.056, 0.028, 30), 0.066);
  tin(new CylinderGeometry(0.016, 0.016, 0.02, 16).rotateX(Math.PI / 2).translate(-0.05, 0, 0.072), 0.03);
  for (const s of [-1, 1]) k.add(skin((t, a) => { const c = new Vector3(s * (0.085 + 0.018 * Math.sin(t * Math.PI)) * (t > 0.86 ? 1 - (t - 0.86) * 4 : 1), 0.03 + t * 0.31, 0); return [c.x + Math.cos(a) * 0.007, c.y, Math.sin(a) * 0.007]; }, [0, 1], [0, Math.PI * 2], 12, 8), TIN, m);
  tin(new CylinderGeometry(0.058, 0.061, 0.007, 36), 0.246); tin(new CylinderGeometry(0.034, 0.057, 0.034, 30), 0.266); tin(new CylinderGeometry(0.031, 0.034, 0.042, 28), 0.303); tin(new CylinderGeometry(0.036, 0.036, 0.005, 28), 0.324); tin(new CylinderGeometry(0.014, 0.05, 0.03, 30), 0.341);
  k.add(new TorusGeometry(0.092, 0.003, 6, 26, Math.PI), '#4a4640', at(0, 0.28, 0));
  // the glass glows brightest round the flame
  const glass = new LatheGeometry([[0.036, 0], [0.052, 0.02], [0.062, 0.05], [0.06, 0.085], [0.048, 0.125], [0.034, 0.16]].map(([r, y]) => new Vector2(r, y)), 22), p = glass.attributes.position, shade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) shade[i] = 0.16 + 0.84 * Math.exp(-(((p.getY(i) - 0.055) / 0.042) ** 2));
  glass.setAttribute('shade', new BufferAttribute(shade, 1)); k.add(glass, '#ffc276', at(0, 0.082, 0), 0, MAT.lamp);
}

export function ranch(): Props {
  const { turn, at: spot, lamp } = SITES.ranch(), k = new Kit(), OLD = ['#85796c', '#776d62', '#92867a'], NEW = ['#c0935b', '#b58750'], splats: Splat[] = [], shadows: ShadowItem[] = [], rnd = random(77);
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z), stand = (right: number, ahead: number, up = 0) => { const [x, z] = spot(right, ahead); return v(x, heightAt(x, z) + up, z); };
  /** Placed by the rider's own right, up and towards them. */
  const own = (o: Vector3, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => mat([o.x, o.y, o.z], [0, -turn, 0]).multiply(mat([x, y, z], [rx, ry, rz]));
  const post = (right: number, ahead: number, h: number, r: number, i: number, lean = 0) => {
    const o = stand(right, ahead); log(k, h + 0.4, r * 1.08, r, i * 3.7, own(o, 0, h / 2 - 0.2, 0, lean, 0, Math.PI / 2 + lean * 0.6), '#6a5d50', ['#8c7e6e', '#786b5e']);
    splats.push({ x: o.x, z: o.z, r: 0.9, s: 0.3 }); shadows.push({ x: o.x, y: o.y, z: o.z, h, w: r }); return { o, right, ahead, h };
  };
  type Post = ReturnType<typeof post>;
  /** A rail nailed across two posts, on the rider's side of them: `aside` to the left of the line that runs ahead, `near` before the one that turns off. */
  const rail = (a: Post, b: Post, ya: number, yb: number, c: string, aside: number, near: number, over = 0.12) => {
    const from = stand(a.right - aside, a.ahead - near, ya), to = stand(b.right - aside, b.ahead - near, yb), way = to.clone().sub(from).normalize().multiplyScalar(over); from.sub(way); to.add(way);
    k.slab(0.034, 0.125, from.distanceTo(to), c, new Matrix4().lookAt(from, to, v(0, 1, 0)).setPosition(from.clone().add(to).multiplyScalar(0.5)), MAT.wood);
  };
  // one side runs ahead beside the road, old and grey, here and there a rail is down; the other turns off to the right
  const corner = post(1.27, 3.15, 1.36, 0.088, 1), line: Post[] = [corner], turnoff: Post[] = [corner];
  for (const [p, r0] of [[corner, 0.1]] as const) for (let i = 0; i < 9; i++) {
    const a = i * 0.72 + rnd() * 0.3, r = r0 + 0.045 + rnd() * 0.05, s = 0.034 + rnd() * 0.034, x = p.o.x + Math.cos(a) * r, z = p.o.z + Math.sin(a) * r;
    k.add(boulderGeometry(rnd, 3.4, 0.5), ['#7b6250', '#8d7059', '#6a5546'][i % 3], placed([x, heightAt(x, z) + s * 0.25, z], [rnd() * 0.6, rnd() * 6, rnd() * 0.6], s), 0, MAT.rock);
  }
  for (let i = 1; i < 13; i++) line.push(post(1.27 + 0.36 * i + 0.16 * Math.sin(i * 1.7), 3.15 + 2.95 * i, 1.28 + rnd() * 0.16, 0.07, 1 + i, i === 5 ? 0.24 : (rnd() - 0.5) * 0.1));
  for (let i = 1; i < 4; i++) turnoff.push(post(1.27 + 2.7 * i, 3.15 + 0.22 * i, 1.32 + rnd() * 0.1, 0.075, 20 + i, (rnd() - 0.5) * 0.06));
  const GONE = new Set(['0.2', '1.1', '4.0', '4.2', '5.1', '8.2']), DOWN = new Set(['0.2', '4.2', '8.2']);
  for (let i = 0; i < line.length - 1; i++) for (const [row, up] of [0.42, 0.78, 1.14].entries()) {
    const id = `${i}.${row}`, c = OLD[(i + row) % 3];
    if (DOWN.has(id)) rail(line[i], line[i + 1], up, 0.07, c, 0.085, 0, 0.02); else if (!GONE.has(id)) rail(line[i], line[i + 1], up + (rnd() - 0.5) * 0.04, up + (rnd() - 0.5) * 0.04, c, 0.085, 0, i ? 0.12 : 0.05);
  }
  for (let i = 0; i < 3; i++) for (const [row, up] of [0.42, 0.78, 1.14].entries()) rail(turnoff[i], turnoff[i + 1], up, up + 0.012, row === 0 && i ? OLD[1] : NEW[(i + row) % 2], 0, 0.108);
  // the lantern on its hook, and the hammer hung up on two nails
  {
    const [lx, lz] = lamp.at, foot = v(lx, heightAt(lx, lz) + lamp.up - 0.137, lz), hook = foot.clone().setY(foot.y + 0.372), up = own(corner.o, 0, 0, 0);
    lantern(k, own(foot, 0, 0, 0, 0, 0.5)); k.rod(v(0, 1.3, 0).applyMatrix4(up), hook, 0.007, '#3c3833', 6); k.rod(v(0, 1.12, 0.07).applyMatrix4(up), hook.clone().lerp(v(0, 1.3, 0).applyMatrix4(up), 0.35), 0.006, '#3c3833', 6);
    const wall = stand(1.7, 3.15 + 0.035 - 0.108, 0), face = own(wall, 0, 1.14, 0.0175), big = new Matrix4().makeScale(1.3, 1.3, 1.3);
    // (its handle down, its flat towards the reader)
    hammer(k, face.clone().multiply(mat([0.02, -0.4, 0.024], [0, 0, 0.06])).multiply(new Matrix4().makeBasis(v(0, 1, 0), v(0, 0, 1), v(1, 0, 0))).multiply(big));
    for (const s of [-1, 1]) k.rod(v(s * 0.028, 0.004, 0).applyMatrix4(face), v(s * 0.03, 0.012, 0.06).applyMatrix4(face), 0.0035, '#77716a', 5);
  }
  // where the rails are cut: two trestles with a plank across, a new board leaning on it, shavings all round
  {
    const o = stand(1.05, 6.1), beam = (w: number, h: number, d: number, c: string, m: Matrix4) => k.slab(w, h, d, c, m, MAT.wood), at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => own(o).multiply(mat([0, 0, 0], [0, 0.3, 0])).multiply(mat([x, y, z], [rx, ry, rz]));
    for (const s of [-0.62, 0.62]) { beam(0.07, 0.07, 0.62, OLD[1], at(s, 0.6, 0)); for (const e of [-1, 1]) beam(0.045, 0.68, 0.06, OLD[(e + 1) / 2], at(s, 0.3, e * 0.2, -e * 0.3)); }
    beam(1.8, 0.035, 0.24, NEW[0], at(0.05, 0.655, 0, 0, 0.04)); beam(1.5, 0.03, 0.13, NEW[1], at(-0.3, 0.684, 0.02, 0, -0.1)); beam(0.4, 0.03, 0.2, NEW[1], at(-0.4, 0.03, 0.5, 0.05, 0.9)); beam(0.3, 0.03, 0.13, NEW[0], at(0.5, 0.03, 0.62, 0.06, 0.2));
    for (let i = 0; i < 40; i++) { const a = rnd() * 6.28, r = 0.2 + rnd() * 1.1, sx = o.x + Math.cos(a) * r, sz = o.z + Math.sin(a) * r; k.box(0.03 + rnd() * 0.04, 0.004, 0.012, i % 3 ? '#d0a973' : '#c4965f', [sx, heightAt(sx, sz) + 0.008, sz], [rnd() * 0.5, rnd() * 6, rnd() * 0.5]); }
    splats.push({ x: o.x, z: o.z, r: 1.5, s: 0.35 }); shadows.push({ x: o.x, y: o.y, z: o.z, h: 0.7, w: 0.7 });
  }
  // the well, as the M'zab builds them: two leaning pillars of plaster, a pulley between them, a trough
  {
    const o = stand(7.6, 24.5), { x, y, z } = o, w = new Kit(MAT.adobe), WASH = ['#b9946d', '#a98460'];
    for (const s of [-1, 1]) {
      const g = new CylinderGeometry(0.26, 0.5, 3.6, 4, 6).rotateY(Math.PI / 4).scale(1, 1, 0.8), p = g.attributes.position as BufferAttribute;
      for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 3.6 + 0.5; p.setX(i, p.getX(i) - s * t * 0.22 + 0.03 * noise2(p.getY(i) * 2 + s, p.getZ(i) * 5)); }
      const f = ni(g); f.computeVertexNormals(); w.add(f, WASH[s > 0 ? 0 : 1], mat([s * 1.05, 1.7, 0], [0, 0, 0])); w.add(new ConeGeometry(0.2, 0.42, 4).rotateY(Math.PI / 4), WASH[0], mat([s * 0.83, 3.68, 0], [0, 0, 0]));
    }
    w.add(skin((r, a) => [Math.cos(a) * (0.72 + 0.2 * Math.min(1, r)), Math.min(r, 1) * 0.02 + (r < 1 ? 0.52 : 0.52 - (r - 1) * 0.62), Math.sin(a) * (0.72 + 0.2 * Math.min(1, r))], [0, 2], [0, Math.PI * 2], 4, 22), WASH[1]); w.cyl(0.72, 0.72, 0.02, '#120d09', [0, 0.36, 0], undefined, 20, MAT.plain);
    w.box(3.2, 0.42, 0.9, WASH[0], [-2.9, 0.18, 0.9]); w.box(2.9, 0.04, 0.6, '#2c3a3c', [-2.9, 0.375, 0.9], undefined, MAT.plain);
    w.wood(2.3, 0.13, 0.13, '#54463a', [0, 2.95, 0]); w.add(new TorusGeometry(0.2, 0.035, 6, 20), '#5f4a35', mat([0, 2.68, 0], [0, 0, 0])); w.rod(v(0.2, 2.68, 0), v(0.16, 0.62, 0), 0.014, '#8d7a5b', 5); w.rod(v(-0.2, 2.68, 0), v(-1.7, 0.5, 0.5), 0.014, '#8d7a5b', 5);
    w.add(skin((u, a) => [Math.cos(a) * (0.11 + 0.05 * u), u * 0.26, Math.sin(a) * (0.11 + 0.05 * u)], [0, 1], [0, Math.PI * 2], 3, 14), '#4a3020', mat([0.16, 0.36, 0], [0, 0, 0]));
    splats.push({ x, z, r: 2.4, s: 0.45 }, { x: x - 2.9, z: z + 0.9, r: 1.8, s: 0.35 }); for (const s of [-1, 1]) shadows.push({ x: x + s, y, z, h: 3.8, w: 0.36 });
    return { parts: [part(k.build()), part(settle(w.build(), -0.35 - turn, x, y, z))], splats, shadows };
  }
}

/* ---------------- 4: a hat on a crooked post, where the outskirts of the EXAI camp begin ---------------- */

export function waymark(): Props {
  const [x, z] = WAYSIDE.hat, [ex, ez] = seenFrom(0.578, 0, 0), y = heightAt(x, z), k = new Kit(), m = placed([x, y - 0.25, z], [0.05, Math.atan2(ex - x, ez - z) + 0.24, 0.16]), at = (px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0) => m.clone().multiply(mat([px, py, pz], [rx, ry, rz]));
  // a hewn post that grew crooked, a cross board that names no place any more
  const bow = (h: number) => 0.055 * Math.sin(h * 2.3), H = 1.98, g = new BoxGeometry(0.15, H, 0.13, 2, 10, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const h = p.getY(i) + H / 2; p.setX(i, p.getX(i) * (1.08 - 0.09 * h) + bow(h)); p.setZ(i, p.getZ(i) * (1.08 - 0.06 * h)); }
  k.add(g, '#8b7d6d', at(0, H / 2, 0), 0, MAT.wood); k.slab(0.64, 0.135, 0.03, '#96897a', at(0.13 + bow(1.3), 1.3, 0.085, 0, 0, -0.3), MAT.wood);
  // pale felt, a pinched crown, a wide brim turned up at the sides, a dark band
  const hat = at(bow(H) + 0.012, H - 0.03, 0.01, 0.1, 1.72, -0.1).multiply(new Matrix4().makeScale(1.18, 1.18, 1.18)), FELT = ['#ecccb0', '#d0c3a8'], ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  const brim = skin((r, a) => [Math.cos(a) * r * 1.13, 0.044 * (Math.sin(a) * r / 0.2) ** 2 - 0.008 * Math.cos(a * 2), Math.sin(a) * r], [0.085, 0.205], [0, Math.PI * 2], 7, 40), bp = brim.attributes.position, low = new Float32Array(bp.count);
  for (let i = 0; i < bp.count; i++) { const r = Math.hypot(bp.getX(i) / 1.13, bp.getZ(i)); low[i] = 0.62 + 0.3 * ease((r - 0.095) / 0.07) + 0.12 * ease((r - 0.19) / 0.012); }          // darker where it meets the crown, a rolled edge that catches the light
  brim.setAttribute('shade', new BufferAttribute(low, 1)); k.add(brim, FELT[0], hat);
  const crown = skin((t, a) => {
    const f = t * Math.PI / 2, up = Math.pow(Math.sin(f), 0.7), r = 0.1 * (1 - 0.13 * t) * Math.pow(Math.cos(f), 0.4), c = Math.cos(a), x = c * r * 1.14, z = Math.sin(a) * r * (1 - 0.34 * ease(up * 1.5 - 0.5) * ease(c * 1.3 - 0.15));
    return [x, up * (0.137 + 0.014 * c) - 0.042 * Math.exp(-((z / 0.026) ** 2)) * ease(up * 2.4 - 1.4), z];
  }, [0, 0.9999], [0, Math.PI * 2], 18, 48), cp = crown.attributes.position, worn = new Float32Array(cp.count);
  for (let i = 0; i < cp.count; i++) worn[i] = (0.8 + 0.2 * ease((cp.getY(i) - 0.035) / 0.05)) * (0.95 + 0.09 * noise2(cp.getX(i) * 38 + 3, cp.getZ(i) * 38 + cp.getY(i) * 20)) * (1 - 0.28 * Math.exp(-((cp.getZ(i) / 0.02) ** 2)) * ease((cp.getY(i) - 0.07) / 0.03));
  crown.setAttribute('shade', new BufferAttribute(worn, 1)); k.add(crown, FELT[1], hat);
  k.add(skin((h, a) => [Math.cos(a) * 0.101 * 1.14, h, Math.sin(a) * 0.101], [0.0, 0.042], [0, Math.PI * 2], 1, 32), '#1d1511', hat);
  // cut into the wood below it, no longer than a thumb: something with a long tail
  const rat = new Shape(); rat.moveTo(-0.5, 0); rat.bezierCurveTo(-0.52, 0.3, -0.2, 0.46, 0.1, 0.34); rat.bezierCurveTo(0.16, 0.5, 0.3, 0.46, 0.27, 0.29); rat.bezierCurveTo(0.42, 0.26, 0.56, 0.12, 0.62, 0.04); rat.bezierCurveTo(0.5, -0.03, 0.38, 0, 0.3, 0); rat.lineTo(0.31, -0.07); rat.lineTo(0.22, -0.06); rat.lineTo(0.18, 0.0); rat.lineTo(-0.2, 0); rat.lineTo(-0.2, -0.07); rat.lineTo(-0.32, -0.06); rat.closePath();
  const face = at(bow(1.62) + 0.012, 1.6, 0.0665, -0.004, 0, 0.03).multiply(new Matrix4().makeScale(0.066, 0.066, 1));
  k.add(new ShapeGeometry(rat, 5), '#160e09', face); pen(k, [[[-0.47, 0.06], [-0.72, 0.0], [-0.8, 0.2], [-1.0, 0.16]]], 0.07, '#160e09', face);
  return { parts: [part(k.build())], splats: [{ x, z, r: 1.1, s: 0.35 }], shadows: [{ x, y, z, h: 1.95, w: 0.12 }] };
}

/* ---------------- the hill town ---------------- */

/**
 * A ksar of the M'zab: cubes of lime-washed plaster climbing a low hill in rings, inside one wall, and at the top the
 * minaret, a tall tapered tower with four horns that watched the desert as much as it called to prayer.
 */
export function town(): Props {
  const { x: cx, z: cz } = SITES.town(), k = new Kit(MAT.adobe), rnd = random(4811), splats: Splat[] = [], shadows: ShadowItem[] = [];
  const WASH = ['#d8c19c', '#cba87d', '#e3d5ba', '#c0946a', '#dcc7a6', '#b9c0bd', '#cfae88', '#e0cba9'], DARK = '#22160e', view = Math.PI / 2;                             // most of it is seen from the south and east
  const cube = (x: number, z: number, y: number, w: number, d: number, h: number, yaw: number, c: string, sink = 1.4) => {
    const g = new CylinderGeometry(Math.SQRT1_2 * 0.95, Math.SQRT1_2, h + sink, 4).rotateY(Math.PI / 4).scale(w, 1, d); k.add(g, c, mat([x, y + (h - sink) / 2, z], [0, yaw, 0]));
  };
  /** An opening on the face turned `turn` quarter turns from the front. */
  const hole = (x: number, z: number, y: number, w: number, d: number, yaw: number, turn: number, along: number, up: number, ow: number, oh: number) => {
    const deep = (turn % 2 ? w : d) / 2, m = mat([x, y, z], [0, yaw + turn * Math.PI / 2, 0]).multiply(mat([along, up, deep * (1 - 0.012 * up) + 0.01], [0, 0, 0])); k.slab(ow, oh, 0.12, DARK, m, MAT.plain);
  };
  const house = (x: number, z: number, w: number, d: number, h: number, yaw: number, c: string, upper: boolean) => {
    const y = Math.min(heightAt(x, z), heightAt(x + w / 2, z), heightAt(x - w / 2, z), heightAt(x, z + d / 2));
    cube(x, z, y, w, d, h, yaw, c); cube(x, z, y + h - 0.02, w * 0.985, d * 0.985, 0.5, yaw, c, 0);
    const uh = 2.3 + rnd() * 0.6, uw = w * (0.45 + rnd() * 0.2), ud = d * 0.8, s = rnd() < 0.5 ? -1 : 1;
    if (upper) { const ox = s * (w - uw) * 0.44; cube(x + ox * Math.cos(yaw), z - ox * Math.sin(yaw), y + h, uw, ud, uh, yaw, WASH[Math.floor(rnd() * WASH.length)], 0); hole(x + ox * Math.cos(yaw), z - ox * Math.sin(yaw), y + h, uw, ud, yaw, 0, 0, uh * 0.5, uw * 0.42, uh * 0.6); }
    for (const turn of [0, 1, 3]) {
      const span = turn % 2 ? d : w, n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) hole(x, z, y, w, d, yaw, turn, span * ((i + 0.5) / n - 0.5) * 0.8 + (rnd() - 0.5) * 0.5, h * (0.6 + rnd() * 0.16), 0.42 + rnd() * 0.3, 0.55 + rnd() * 0.35);
      if (rnd() < 0.5) hole(x, z, y, w, d, yaw, turn, (rnd() - 0.5) * span * 0.5, 1.0, 1.05, 2.0);
    }
  };
  // rings of houses, each turned a little its own way, closer together towards the top
  for (let ring = 0; ring < 6; ring++) {
    const R = 10.5 + ring * 7.6, n = Math.round((Math.PI * 2 * R) / (6.6 + ring * 0.25));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.7 + (rnd() - 0.5) * 0.12, r = R + (rnd() - 0.5) * 2.4, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (ring === 5 && rnd() < 0.2) continue;
      if (Math.sin(a) < -0.55 && ring > 1 && rnd() < 0.7) continue;                                                                                            // nobody sees the far side
      house(x, z, 5.2 + rnd() * 2.6, 5 + rnd() * 2, 3.1 + rnd() * 2.4 + (ring < 2 ? 1 : 0), view - a + (rnd() - 0.5) * 0.3, WASH[Math.floor(rnd() * WASH.length)], rnd() < 0.42);
    }
  }
  // the mosque and its minaret
  const top = heightAt(cx, cz), tw = 5.4, th = 24;
  cube(cx + 6, cz + 4, top, 15, 9, 5.2, 0.12, '#e2d2b4'); for (let i = 0; i < 5; i++) hole(cx + 6, cz + 4, top, 15, 9, 0.12, 0, -5.4 + i * 2.7, 1.5, 1.5, 2.8);
  { const g = new CylinderGeometry(Math.SQRT1_2 * 0.5, Math.SQRT1_2, th + 2, 4, 8).rotateY(Math.PI / 4).scale(tw, 1, tw), p = g.attributes.position as BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i), w = 1 + 0.03 * noise2(y * 0.35, p.getX(i) * 0.4); p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w); } const f = ni(g); f.computeVertexNormals(); k.add(f, '#dbc19a', mat([cx - 3.4, top + th / 2 - 1, cz], [0, 0.2, 0])); }
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const c = Math.cos(0.2), s = Math.sin(0.2), ox = a * tw * 0.22, oz = b * tw * 0.22; k.add(new ConeGeometry(0.42, 2.1, 4).rotateY(Math.PI / 4), '#d3b78d', mat([cx - 3.4 + ox * c + oz * s, top + th + 0.9, cz - ox * s + oz * c], [0, 0.2, 0])); }
  for (const turn of [0, 1, 3]) for (const [u, w, h] of [[0.32, 0.4, 0.9], [0.52, 0.4, 0.9], [0.7, 0.45, 1], [0.86, 0.7, 1.5]]) { const wide = tw * (1 - 0.5 * u); hole(cx - 3.4, cz, top, wide, wide, 0.2, turn, 0, th * u, w, h); }
  shadows.push({ x: cx - 3.4, y: top, z: cz, h: th, w: 2.2, arm: 0 });
  // the wall round it, with a gate tower towards the road
  const N = 40, RW = 53.5, wall = Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2; return [cx + Math.cos(a) * RW, cz + Math.sin(a) * RW * 0.98] as const; });
  for (let i = 0; i < N; i++) { const [x0, z0] = wall[i], [x1, z1] = wall[(i + 1) % N], x = (x0 + x1) / 2, z = (z0 + z1) / 2, y = Math.min(heightAt(x0, z0), heightAt(x1, z1)); cube(x, z, y, Math.hypot(x1 - x0, z1 - z0) + 0.4, 0.9, 4.1, -Math.atan2(z1 - z0, x1 - x0), '#c49a6e'); if (i % 8 === 1) cube(x0, z0, heightAt(x0, z0), 4.2, 4.2, 6.6, 0.3 + i, '#caa278'); }
  // the palm gardens at its foot
  const trunks: BufferGeometry[] = [], sheet: Leaves = { pos: [], nor: [], col: [], bend: [], leaf: [], idx: [] };
  for (const [dx, dz, h] of [[62, 30, 11], [68, 38, 9], [58, 42, 12.5], [74, 24, 8.5], [66, 50, 10], [48, 54, 9.5], [40, 60, 11.5], [30, 62, 8.5], [82, 34, 11], [56, 60, 8], [20, 66, 10.5], [88, 46, 9]]) {
    const x = cx + dx, z = cz + dz, y = heightAt(x, z); trunks.push(growPalm(rnd, h, new Vector3(x, y, z), sheet, false)); splats.push({ x, z, r: 4, s: 0.35 }); shadows.push({ x, y, z, h, w: 0.2, arm: 3 });
  }
  const fronds = new BufferGeometry(); for (const [name, d, n] of [['position', sheet.pos, 3], ['normal', sheet.nor, 3], ['color', sheet.col, 3], ['aBend', sheet.bend, 1], ['aLeaf', sheet.leaf, 4]] as const) fronds.setAttribute(name, new Float32BufferAttribute(d, n)); fronds.setIndex(sheet.idx);
  splats.push({ x: cx, z: cz, r: 46, s: 0.18 });
  return { parts: [part(k.build()), part(mergeGeometries(trunks, false)!, { look: 'sway' }), part(fronds, { look: 'frond' })], splats, shadows };
}
