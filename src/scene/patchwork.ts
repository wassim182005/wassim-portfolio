import * as THREE from 'three';
import { unpack, type Packed, type Pieces } from './shapes/pack';

/**
 * Where the visitor's eye is and how fine it sees. Shadows and the mirror pick the same detail as the picture itself,
 * otherwise a rock would throw the shadow of a slightly different rock onto itself.
 */
export const view = {
  eye: new THREE.Vector3(),
  /** Pixels per radian at the middle of the picture. */
  sharp: 1000,
  /** How far a simplified shape may stray from the full one, in pixels. */
  error: 1,
  set(cam: THREE.PerspectiveCamera, pixels: number, error: number) {
    this.eye.copy(cam.position); this.sharp = pixels / (2 * Math.tan(cam.fov * Math.PI / 360)); this.error = error;
  },
  /** The farthest a shape that strays by `metres` still shows it. */
  reach(metres: number) { return metres * this.sharp / this.error; },
};

/** The sides of what a camera sees: left, right, bottom, top and near, never the far one (the mirror bends that plane). */
export class Sides {
  private p = new Float64Array(20);
  private m = new THREE.Matrix4();
  from(cam: THREE.Camera): this {
    const e = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, p = this.p;
    for (let k = 0; k < 5; k++) {
      const row = k < 4 ? k >> 1 : 2, sign = k < 4 ? (k & 1 ? -1 : 1) : 1;
      let x = e[3] + sign * e[row], y = e[7] + sign * e[4 + row], z = e[11] + sign * e[8 + row], w = e[15] + sign * e[12 + row];
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; w /= l;
      p[k * 4] = x; p[k * 4 + 1] = y; p[k * 4 + 2] = z; p[k * 4 + 3] = w;
    }
    return this;
  }
  sees(x: number, y: number, z: number, r: number): boolean {
    const p = this.p;
    for (let k = 0; k < 20; k += 4) if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] < -r) return false;
    return true;
  }
}
const sides = new Sides();

/**
 * One drawing cut into pieces. Every camera (picture, shadow, mirror) gets only the pieces it can see, each as simple
 * as its distance allows, in a single call where the browser can do that (WEBGL_multi_draw, which three.js uses for
 * its own batches: this mesh speaks the same language, without their per-piece matrices).
 *
 * Its material must not be shared with ordinary meshes, or the program would be exchanged several times per frame.
 */
export class Patchwork extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  readonly isBatchedMesh = true;
  // what the renderer reads of a batch
  _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount = 0;
  _matricesTexture = null; _indirectTexture = null; _colorsTexture = null; _instanceInfo = [];
  /** Pieces further away than this are left out (props that nobody could make out). */
  beyond = Infinity;
  /** At least so simple (0 = full), e.g. for the far shadow map. */
  private order: Uint32Array; private far: Float32Array; private bytes: number;

  constructor(geo: Packed, readonly pieces: Pieces, material: THREE.Material, readonly full: number, keep = false) {
    super(unpack(geo, keep), material);
    this.frustumCulled = false; this.matrixAutoUpdate = false;
    this._multiDrawStarts = new Int32Array(pieces.n); this._multiDrawCounts = new Int32Array(pieces.n);
    this.order = new Uint32Array(pieces.n); this.far = new Float32Array(pieces.n);
    this.bytes = geo.ix instanceof Uint32Array ? 4 : 2;
  }

  override onBeforeRender = (_r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) => {
    const { n, levels, ball, range, stray } = this.pieces, { eye } = view, near = view.reach(1);
    sides.from(cam);
    let count = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 4, x = ball[o], y = ball[o + 1], z = ball[o + 2], r = ball[o + 3];
      const d = Math.sqrt((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2) - r;
      if (d > this.beyond || !sides.sees(x, y, z, r)) continue;
      let k = levels - 1; while (k > 0 && stray[i * levels + k] * near > d) k--;
      // nearest first: what stands behind it need not be coloured in
      let at = count++; while (at > 0 && this.far[at - 1] > d) { this.far[at] = this.far[at - 1]; this.order[at] = this.order[at - 1]; at--; }
      this.far[at] = d; this.order[at] = i * levels + k;
    }
    for (let j = 0; j < count; j++) { const k = this.order[j] * 2; this._multiDrawStarts[j] = range[k] * this.bytes; this._multiDrawCounts[j] = range[k + 1]; }
    this._multiDrawCount = count;
  };
}
