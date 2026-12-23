import * as THREE from 'three';
import { U } from './shaders';
import { LAYER } from './layers';
import { standIn } from './prepare';

export type CastSizes = { near: number; far: number };
/** Fills the lists of what one of the two maps can see (flora.ts, rows.ts). */
export type Fill = (list: 'near' | 'far', cam: THREE.Camera) => void;
type Cascade = {
  list: 'near' | 'far'; target: THREE.WebGLRenderTarget; cam: THREE.OrthographicCamera; matrix: THREE.Matrix4; radius: number; tall: number;
  /** The box moves in steps of so many metres, and never more often than every so many pictures. */
  step: number; rest: number;
  since: number; key: string;
};

/**
 * Two orthographic depth maps that follow the rider: a tight one for blades of grass, pebbles and planks,
 * and a wide one for machines, palms and poles. The boxes are fitted to the ground as the light sees it, so
 * a low sun spends its texels across the shadows instead of wasting them, and they move in whole texels,
 * so nothing crawls while the camera rides.
 *
 * What a map shows stays true as long as the light and the things stand still, wherever the rider goes. So a map is
 * drawn again only when the light has turned, when something in it moves, or when the rider is about to leave its box.
 */
export class CastShadows {
  private cascades: Cascade[] = [];
  private mat: THREE.ShaderMaterial;
  private right = new THREE.Vector3(); private up = new THREE.Vector3(); private c = new THREE.Vector3(); private fwd = new THREE.Vector3(); private eye = new THREE.Vector3();
  /** How often each map has been drawn (for tests and diagnostics). */
  readonly drawn = { near: 0, far: 0 };

  /** The maps themselves come with the first resize(). */
  constructor(private renderer: THREE.WebGLRenderer) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * p; }`,
      fragmentShader: /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`,
    });
    this.mat.colorWrite = false;
  }

  /** What prepare() has to build programs for: one thing, a crowd, a patchwork. (The dunes throw no shadow here: lightmaps.ts has theirs.) */
  get things() { return (['one', 'many', 'patch'] as const).map(s => standIn(this.mat, s)); }

  /** Other map sizes, for another tier. A far size of 0 leaves the wide map out. */
  resize(sizes: CastSizes) {
    const make = (list: 'near' | 'far', size: number, radius: number, tall: number, step: number, rest: number): Cascade => {
      const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      depth.compareFunction = THREE.LessEqualCompare;       // hardware PCF: each tap is already a 2x2 blend
      depth.minFilter = depth.magFilter = THREE.LinearFilter;
      target.depthTexture = depth;
      const cam = new THREE.OrthographicCamera();
      cam.layers.set(LAYER[list]); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
      return { list, target, cam, matrix: new THREE.Matrix4(), radius, tall, step, rest, since: 0, key: '' };
    };
    this.free();
    this.cascades = [make('near', sizes.near, 26, 5, 0.8, 1)];
    if (sizes.far) this.cascades.push(make('far', sizes.far, 130, 16, 4, 2));
    U.tCastA.value = this.cascades[0].target.depthTexture;
    U.tCastB.value = (this.cascades[1] ?? this.cascades[0]).target.depthTexture;
    // give both maps real storage (all lit) at once: a shadow sampler pointing at an unallocated texture makes
    // the driver refuse the draw, and other things are drawn before the first shadow pass
    const prev = this.renderer.getRenderTarget();
    for (const s of this.cascades) { this.renderer.setRenderTarget(s.target); this.renderer.clear(); }
    this.renderer.setRenderTarget(prev);
  }

  /** Bring the maps up to date for this camera and light. `moving`: whether something within so many metres of a place throws a moving shadow. `now`: both maps, whatever has changed. */
  update(scene: THREE.Scene, camera: THREE.PerspectiveCamera, light: THREE.Vector3, fill: Fill, moving: (x: number, z: number, r: number) => boolean, now = false) {
    const f = camera.getWorldDirection(this.fwd); f.y = 0; f.normalize();
    const flat = Math.max(Math.hypot(light.x, light.z), 1e-4), el = light.y;
    this.right.set(light.z / flat, 0, -light.x / flat);                      // level, across the light
    this.up.crossVectors(light, this.right).normalize();
    let prev: THREE.WebGLRenderTarget | null | undefined;
    for (const s of this.cascades) {
      const size = s.target.width, hx = s.radius, hy = s.radius * Math.max(el, 0.06) + s.tall * flat * 0.6;
      // centre: ahead of the rider, at about half the height of what stands there
      this.c.copy(camera.position).addScaledVector(f, s.radius * 0.72);
      this.c.y = camera.position.y - 2.5 + s.tall * 0.35;
      const [cx, cz] = [this.c.x, this.c.z];
      // whole texels, and several at a time
      const tx = (hx * 2) / size, ty = (hy * 2) / size, sx = tx * Math.max(1, Math.round(s.step / tx)), sy = ty * Math.max(1, Math.round((s.step * hy / hx) / ty));
      const a = Math.round(this.c.dot(this.right) / sx) * sx, b = Math.round(this.c.dot(this.up) / sy) * sy, d = Math.round(this.c.dot(light) / s.step) * s.step;
      const key = `${a.toFixed(3)},${b.toFixed(3)},${d.toFixed(1)},${light.x.toFixed(4)},${light.y.toFixed(4)},${light.z.toFixed(4)}`;
      s.since++;
      if (!now && (s.since < s.rest || (key === s.key && !(s.list === 'far' && moving(cx, cz, s.radius))))) continue;
      s.key = key; s.since = 0; this.drawn[s.list]++;
      this.c.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(light, d);
      const reach = s.radius + Math.min(260, s.tall / Math.max(el, 0.045));  // include what stands between here and a low sun
      s.cam.left = -hx; s.cam.right = hx; s.cam.bottom = -hy; s.cam.top = hy; s.cam.near = 0; s.cam.far = reach + s.radius * 2.2;
      s.cam.updateProjectionMatrix();
      const eye = this.eye.copy(this.c).addScaledVector(light, reach);
      s.cam.matrix.makeBasis(this.right, this.up, light).setPosition(eye);
      s.cam.matrixWorld.copy(s.cam.matrix); s.cam.matrixWorldInverse.copy(s.cam.matrix).invert();
      s.matrix.multiplyMatrices(s.cam.projectionMatrix, s.cam.matrixWorldInverse);
      if (prev === undefined) prev = this.renderer.getRenderTarget();
      fill(s.list, s.cam);
      const bg = scene.background; scene.overrideMaterial = this.mat; scene.background = null;
      this.renderer.setRenderTarget(s.target);
      this.renderer.clear();
      this.renderer.render(scene, s.cam);
      scene.overrideMaterial = null; scene.background = bg;
      (s.list === 'near' ? U.uCastA : U.uCastB).value.copy(s.matrix);
    }
    if (prev !== undefined) this.renderer.setRenderTarget(prev);
    U.uCastInfo.value.set(1, 1.15 / this.cascades[0].target.width, this.cascades[1] ? 1.1 / this.cascades[1].target.width : 0, this.cascades[1] ? 1 : 0);
  }
  /** Something new stands there: the next picture draws both maps again. */
  stale() { for (const s of this.cascades) { s.key = ''; s.since = s.rest; } }

  private free() { this.cascades.forEach(s => { s.target.depthTexture?.dispose(); s.target.dispose(); }); }
  dispose() { this.free(); this.mat.dispose(); U.uCastInfo.value.set(0, 0, 0, 0); }
}
