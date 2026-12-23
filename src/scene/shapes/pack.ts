import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';

/**
 * Geometry as plain arrays, so a worker can hand it to the page without copying anything.
 */
export type Numbers = Float32Array | Int8Array | Uint8Array | Int16Array | Uint16Array | Uint32Array;
export type Packed = { at: Record<string, { a: Numbers; n: number; norm: boolean }>; ix: Uint16Array | Uint32Array | null; ball: [number, number, number, number] };

/**
 * A drawing cut into pieces that are culled one by one, each at several levels of detail (scene/patchwork.ts).
 * `range`: start and count in the index, per piece and level; `stray`: how far a level strays from the full shape, in metres.
 */
export type Pieces = { n: number; levels: number; ball: Float32Array; range: Uint32Array; stray: Float32Array };

const indexArray = (ix: ArrayLike<number>, vertices: number) => (vertices > 65535 ? (ix instanceof Uint32Array ? ix : Uint32Array.from(ix)) : ix instanceof Uint16Array ? ix : Uint16Array.from(ix));

export function pack(g: BufferGeometry): Packed {
  const at: Packed['at'] = {};
  for (const [name, b] of Object.entries(g.attributes)) at[name] = { a: b.array as Numbers, n: b.itemSize, norm: b.normalized };
  if (!g.boundingSphere) g.computeBoundingSphere();
  const s = g.boundingSphere!;
  return { at, ix: g.index ? indexArray(g.index.array, g.attributes.position.count) : null, ball: [s.center.x, s.center.y, s.center.z, s.radius] };
}
export const packed = (at: Record<string, [Numbers, number]>, ix: ArrayLike<number> | null, ball: [number, number, number, number]): Packed => {
  const count = at.position[0].length / 3;
  return { at: Object.fromEntries(Object.entries(at).map(([k, [a, n]]) => [k, { a, n, norm: false }])), ix: ix && indexArray(ix, count), ball };
};

/** Back to a geometry. Once the graphics card has the arrays, the page lets go of them. */
export function unpack(p: Packed, keep = false): BufferGeometry {
  const g = new BufferGeometry(), drop = function (this: BufferAttribute) { (this as { array: unknown }).array = null; };
  const add = (a: Numbers, n: number, norm: boolean) => { const b = new BufferAttribute(a, n, norm); if (!keep) b.onUpload(drop); return b; };
  for (const [name, { a, n, norm }] of Object.entries(p.at)) g.setAttribute(name, add(a, n, norm));
  if (p.ix) g.setIndex(add(p.ix, 1, false));
  g.boundingSphere = new Sphere(new Vector3(p.ball[0], p.ball[1], p.ball[2]), p.ball[3]);
  return g;
}

/** Every buffer inside a message, each once: what postMessage may move instead of copying. */
export function buffers(x: unknown, found = new Set<ArrayBuffer>()): ArrayBuffer[] {
  if (ArrayBuffer.isView(x)) found.add(x.buffer as ArrayBuffer);
  else if (Array.isArray(x)) x.forEach(v => buffers(v, found));
  else if (x && typeof x === 'object') Object.values(x).forEach(v => buffers(v, found));
  return [...found];
}

/** The ball round some vertices. */
export function ballOf(pos: ArrayLike<number>, ids: Iterable<number>): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const list = [...ids];
  for (const i of list) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2; let r = 0;
  for (const i of list) r = Math.max(r, Math.hypot(pos[i * 3] - cx, pos[i * 3 + 1] - cy, pos[i * 3 + 2] - cz));
  return [cx, cy, cz, r];
}

/** Collects the pieces of one drawing. */
export class PieceList {
  index: number[] = [];
  private ball: number[] = []; private range: number[] = []; private stray: number[] = [];
  constructor(readonly levels: number) {}
  /** Level 0 of every piece comes first in the index, so the whole drawing at full detail is one run from the start (lightmaps.ts captures it that way). */
  private later: { at: number; ix: number[] }[] = [];
  add(ball: [number, number, number, number], levels: { ix: number[]; stray: number }[]) {
    this.ball.push(...ball);
    let last = levels[0];
    for (let k = 0; k < this.levels; k++) {
      const l = levels[k] ?? last; last = l;
      this.stray.push(l.stray);
      if (k === 0) { this.range.push(this.index.length, l.ix.length); for (const i of l.ix) this.index.push(i); }
      else if (levels[k]) { this.later.push({ at: this.range.length, ix: l.ix }); this.range.push(0, l.ix.length); }
      else this.range.push(-1, -1);                                                 // no such level: the one before it
    }
  }
  /** How much of the index is the drawing at full detail. */
  full = 0;
  finish(): Pieces {
    this.full = this.index.length;
    for (const { at, ix } of this.later) { this.range[at] = this.index.length; for (const i of ix) this.index.push(i); }
    for (let i = 0; i < this.range.length; i += 2) if (this.range[i] < 0) { this.range[i] = this.range[i - 2]; this.range[i + 1] = this.range[i - 1]; }
    return { n: this.ball.length / 4, levels: this.levels, ball: Float32Array.from(this.ball), range: Uint32Array.from(this.range), stray: Float32Array.from(this.stray) };
  }
}
