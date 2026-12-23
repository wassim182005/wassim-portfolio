import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, IcosahedronGeometry, Matrix4, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITES } from '../layout';
import { heightAt, noise2 } from '../noise';
import { pack, type Packed } from './pack';
import type { ShadowItem, Splat } from './plants';

/** What a group of props is made of: shapes with the material each wears (scene/setpieces.ts), and the marks they leave on the ground. */
export type Part = { geo: Packed; look: 'lit' | 'sway' | 'reed' | 'frond'; standIn?: 'rock' | 'prop'; still?: true };
export type Props = { parts: Part[]; splats: Splat[]; shadows: ShadowItem[] };
export const part = (g: BufferGeometry, more: Partial<Part> = {}): Part => ({ geo: pack(g), look: 'lit', ...more });

/* ---------------- primitives with per-vertex colour and sway weight ---------------- */
export const ni = (g: BufferGeometry) => (g.index ? g.toNonIndexed() : g);
/** Round timber of radius `r`: its grain is laid by the way round it, which a flat board reads off its face. `w`: the uv that runs round. */
export const round = (g: BufferGeometry, r: number, w: 'x' | 'y' = 'y') => { const uv = g.attributes.uv, a = new Float32Array(uv.count); for (let i = 0; i < uv.count; i++) a[i] = (w === 'x' ? uv.getX(i) : uv.getY(i)) * Math.PI * 2 * r; g.setAttribute('girth', new BufferAttribute(a, 1)); return g; };

/** Surface kinds for litMaterial: plain paint, rough varnished rock, weathered timber, a glowing lamp, steel, mud plaster;
    then the parts of the lit sign (monument.ts): its lamps, and the timber and iron they shine on. */
export const MAT = { plain: 0, rock: 1, wood: 2, lamp: 3, metal: 4, adobe: 5, bulb: 6, sign: 7, signMetal: 8, painted: 9, wool: 10, log: 11 } as const;
/** Height of the pond's surface: the bowl is 1.5 m deep at the middle (noise.ts). */
export const WATER_LEVEL = () => { const o = SITES.oasis(); return heightAt(o.x, o.z) + 1.22; };

export class Kit {
  private parts: BufferGeometry[] = [];
  constructor(private base: number = MAT.plain) {}
  /** kind: a MAT value; axis: the grain direction for timber (in the part's own frame). */
  add(g: BufferGeometry, color: string | Color, m?: Matrix4, bend = 0, kind = this.base, axis = new Vector3(0, 1, 0)) {
    const n = ni(g);
    if (m) n.applyMatrix4(m);
    const shade = n.attributes.shade, girth = n.attributes.girth;                // own darkening, vertex by vertex (boulderGeometry); how far round a log a point lies, in metres
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    if (!n.attributes.normal) n.computeVertexNormals();
    const c = new Color(color);
    const ax = axis.clone();
    if (m) ax.transformDirection(m);
    ax.multiplyScalar(1 + ((this.parts.length * 0.61803) % 1) * 0.5);            // the length tells boards apart (each gets its own piece of timber)
    const cnt = n.attributes.position.count;
    const col = new Float32Array(cnt * 3), b = new Float32Array(cnt), mk = new Float32Array(cnt), axv = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      const d = shade ? shade.getX(i) : 1;
      col[i * 3] = c.r * d; col[i * 3 + 1] = c.g * d; col[i * 3 + 2] = c.b * d; b[i] = girth ? girth.getX(i) : bend; mk[i] = girth ? MAT.log : kind;
      axv[i * 3] = ax.x; axv[i * 3 + 1] = ax.y; axv[i * 3 + 2] = ax.z;
    }
    n.setAttribute('color', new BufferAttribute(col, 3));
    n.setAttribute('aBend', new BufferAttribute(b, 1));
    n.setAttribute('aMat', new BufferAttribute(mk, 1));
    n.setAttribute('aAxis', new BufferAttribute(axv, 3));
    this.parts.push(n);
    return this;
  }
  box(w: number, h: number, d: number, color: string, at: [number, number, number], rot: [number, number, number] = [0, 0, 0], kind = this.base) {
    const axis = w >= h && w >= d ? new Vector3(1, 0, 0) : h >= d ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
    return this.add(new BoxGeometry(w, h, d), color, mat(at, rot), 0, kind, axis);
  }
  /** the same, placed by a matrix */
  slab(w: number, h: number, d: number, color: string, m: Matrix4, kind = this.base) {
    return this.add(new BoxGeometry(w, h, d), color, m, 0, kind, w >= h && w >= d ? new Vector3(1, 0, 0) : h >= d ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1));
  }
  /** a weathered plank or post: a box with timber grain along its longest side */
  wood(w: number, h: number, d: number, color: string, at: [number, number, number], rot: [number, number, number] = [0, 0, 0]) {
    return this.box(w, h, d, color, at, rot, MAT.wood);
  }
  cyl(rt: number, rb: number, h: number, color: string, at: [number, number, number], rot: [number, number, number] = [0, 0, 0], seg = 10, kind = this.base) {
    const g = new CylinderGeometry(rt, rb, h, seg); return this.add(kind === MAT.wood ? round(g, Math.max(rt, rb), 'x') : g, color, mat(at, rot), 0, kind);
  }
  /** a rod between two points */
  rod(a: Vector3, b: Vector3, r: number, color: string, seg = 6) {
    const len = a.distanceTo(b);
    const g = new CylinderGeometry(r, r, len, seg);
    const m = new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize()), new Vector3(1, 1, 1));
    return this.add(g, color, m);
  }
  /** Woven wool. The vertex colour carries the place on the cloth in metres and which piece it is (weave() below). */
  cloth(g: BufferGeometry, piece: number, size: [number, number], m?: Matrix4) {
    const uv = ni(g).attributes.uv; this.add(g, '#ffffff', m, 0, MAT.wool);
    const c = this.parts[this.parts.length - 1].attributes.color as BufferAttribute;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, uv.getX(i) * size[0], uv.getY(i) * size[1], piece);
    return this;
  }
  build(): BufferGeometry { const g = mergeGeometries(this.parts, false)!; g.computeBoundingSphere(); return g; }
}
/** Turn a finished kit and set it down, grain directions included. */
export const settle = (g: BufferGeometry, yaw: number, x: number, y: number, z: number) => {
  g.rotateY(yaw); g.attributes.aAxis.applyMatrix4(new Matrix4().makeRotationY(yaw)); g.translate(x, y, z); g.computeBoundingSphere(); return g;
};
export const mat = (at: [number, number, number], rot: [number, number, number]) =>
  new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(1, 1, 1));

/**
 * A block fallen from a sandstone ledge: a squarish lump (superellipsoid, exponent `block`: 2 = round, higher =
 * squarer) broken along flat faces, notched where its beds part, with worn edges and a flat seat. The attribute
 * `shade` darkens the joints; Kit.add multiplies it into the colour.
 */
export function boulderGeometry(rnd: () => number, block: number, detail: number): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, Math.round(detail * 4));
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as BufferAttribute, shade = new Float32Array(p.count);
  const o = [rnd() * 50, rnd() * 50, rnd() * 50], turn = rnd() * 6.28;
  // faces go round the block in turn, most of them steep, one or two across the top
  const planes = Array.from({ length: 9 }, (_, i) => { const a = turn + i * 2.4 + rnd() * 0.7, y = i % 4 === 3 ? 0.75 + rnd() * 0.5 : (rnd() - 0.4) * 0.75; return { n: new Vector3(Math.cos(a), y, Math.sin(a)).normalize(), d: 0.66 + rnd() * 0.26 }; });
  const beds = 2.2 + rnd() * 1.6, tilt = (rnd() - 0.5) * 0.35, v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.divideScalar(Math.pow(Math.pow(Math.abs(v.x), block) + Math.pow(Math.abs(v.y), block) + Math.pow(Math.abs(v.z), block), 1 / block));
    for (const f of planes) { const d = v.dot(f.n) - f.d; if (d > 0) v.addScaledVector(f.n, -d * 0.95); }
    const around = Math.atan2(v.z, v.x), k = (v.y + v.x * tilt + noise2(v.x * 1.9 + o[0], v.z * 1.9) * 0.07) * beds + o[0], c = Math.floor(k), t = k - c;
    // each bed stands out or back a little; the joint between two is open along part of its length only
    const edge = Math.min(t, 1 - t), near = t < 0.5 ? c : c + 1, open = Math.max(0, Math.min(1, 0.55 + noise2(near * 5.1 + around * 1.1, o[1]) * 1.5)) * Math.max(0, 1 - edge * 6.5);
    const step = noise2(c * 3.7, o[1]) * 0.07 + noise2(c * 1.3 + around * 0.9, o[2]) * 0.045;
    const lump = noise2(v.x * 1.7 + o[0], v.z * 1.7 + v.y) * 0.05 + noise2(v.x * 4.3 + v.y * 2.1, v.z * 4.3 + o[1]) * 0.03 + noise2(v.x * 9 + o[2], v.z * 9 + v.y * 7) * 0.014;
    const r = 1 + step + lump - open * 0.11;
    v.x *= r; v.z *= r; v.y *= 1 + lump;
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.25;
    p.setXYZ(i, v.x, v.y, v.z); shade[i] = 1 - 0.62 * open;
  }
  // broken faces meet in an edge, worn ones in a curve: a corner only averages the triangles that lie nearly in line
  const ix = g.index!.array, T = ix.length / 3, fn = new Float32Array(T * 3), at = Array.from({ length: p.count }, () => [] as number[]), e1 = new Vector3(), e2 = new Vector3();
  for (let f = 0; f < T; f++) {
    const [A, B, C] = [ix[f * 3], ix[f * 3 + 1], ix[f * 3 + 2]];
    v.fromBufferAttribute(p, A); e1.fromBufferAttribute(p, B).sub(v); e2.fromBufferAttribute(p, C).sub(v); e1.cross(e2).normalize().toArray(fn, f * 3);
    at[A].push(f); at[B].push(f); at[C].push(f);
  }
  const P = new Float32Array(T * 9), N = new Float32Array(T * 9), S = new Float32Array(T * 3);
  for (let f = 0; f < T; f++) for (let c = 0; c < 3; c++) {
    const i = ix[f * 3 + c], q = f * 9 + c * 3, [nx, ny, nz] = [fn[f * 3], fn[f * 3 + 1], fn[f * 3 + 2]];
    let x = 0, y = 0, z = 0;
    for (const h of at[i]) if (nx * fn[h * 3] + ny * fn[h * 3 + 1] + nz * fn[h * 3 + 2] > 0.88) { x += fn[h * 3]; y += fn[h * 3 + 1]; z += fn[h * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1;
    P[q] = p.getX(i); P[q + 1] = p.getY(i); P[q + 2] = p.getZ(i); N[q] = x / l; N[q + 1] = y / l; N[q + 2] = z / l; S[f * 3 + c] = shade[i];
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(P, 3)); out.setAttribute('normal', new BufferAttribute(N, 3)); out.setAttribute('shade', new BufferAttribute(S, 1));
  return out;
}

/** A skin stretched over a function of two parameters, u and v. */
export const skin = (f: (u: number, v: number) => [number, number, number], [u0, u1]: [number, number], [v0, v1]: [number, number], nu = 16, nv = 24) => {
  const g = new PlaneGeometry(1, 1, nu, nv), q = g.attributes.position;
  for (let i = 0; i < q.count; i++) q.setXYZ(i, ...f(u0 + (q.getX(i) + 0.5) * (u1 - u0), v0 + (q.getY(i) + 0.5) * (v1 - v0)));
  g.computeVertexNormals(); return g;
};

/** A cut log: bark with swellings and furrows, sawn ends that show their rings. x runs along it, from r0 to r1 thick. */
export function log(k: Kit, len: number, r0: number, r1: number, seed: number, m: Matrix4, bark: string, cut: [string, string]) {
  const at = (u: number, a: number, q = 1): [number, number, number] => {
    const c = Math.cos(a), z = Math.sin(a), r = q * (r0 + (r1 - r0) * u) * (1 + 0.16 * noise2(c * 1.4 + seed, z * 1.4 + u * len * 1.7) + 0.09 * noise2(c * 4.6 + seed, z * 4.6 + u * len * 0.9));
    return [(u - 0.5) * len + (1 - q) * (0.5 - u) * 0.012, r * z, r * c];
  };
  k.add(round(skin((u, a) => at(u, a), [0, 1], [0, Math.PI * 2], 7, 26), r0), bark, m, 0, MAT.wood, new Vector3(1, 0, 0));
  const rings = [0.001, 0.13, 0.27, 0.33, 0.44, 0.49, 0.59, 0.63, 0.72, 0.76, 0.84, 0.87, 0.93, 1], heart = new Color(cut[1]).multiplyScalar(0.62);
  for (const u of [0, 1]) for (let i = 1; i < rings.length; i++) k.add(skin((q, a) => at(u, a, q), [rings[i - 1], rings[i]], [0, Math.PI * 2], 1, 26), i === rings.length - 1 ? bark : i < 3 ? heart : cut[i % 2], m);
}
