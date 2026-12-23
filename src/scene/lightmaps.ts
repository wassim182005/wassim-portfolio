import * as THREE from 'three';
import { U } from './shaders';
import { DOMAIN } from './layout';
import type { Splat } from './shapes/plants';
import { prepare, standIn, type Breathe } from './prepare';

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Side of the square round the campfire that its baked shadows cover, in metres. */
export const FIRE_SPAN = 20;
/** The land's shadows are drawn anew in so many strips, one with each picture. */
const STRIPS = 4;
const SOFT = { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter } as const;

/**
 * Top-down light maps over the whole landscape:
 *  - height: the real terrain and rock meshes rasterised from above (exact, not a re-derived noise);
 *  - ao: horizon-based ambient occlusion, baked once, with a soft dark spot under everything that stands there;
 *  - sun: soft visibility of the key light (sun by day, moon by night), ray-marched through the height map and
 *    drawn anew only while the light moves: a strip at a time, on a second map that takes over when it is whole.
 */
export class Lightmaps {
  readonly height: THREE.WebGLRenderTarget;
  readonly ao: THREE.WebGLRenderTarget;
  private sun: THREE.WebGLRenderTarget[];                  // the map in use, and the one being drawn
  private strip = -1;                                      // the next strip to draw; -1: the map is up to date
  private lit = new THREE.Vector3(0, -1, 0);               // the light it was, or is being, drawn for
  private marks: Splat[] = [];
  private fire: THREE.WebGLRenderTarget | null = null;
  private quad = new THREE.Mesh(TRI);
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mHeight: THREE.ShaderMaterial; private mAO: THREE.ShaderMaterial; private mSun: THREE.ShaderMaterial; private mSpot: THREE.ShaderMaterial;
  /** How many strips have been drawn (for tests and diagnostics). */
  drawn = 0;

  constructor(private renderer: THREE.WebGLRenderer, size: number) {
    this.height = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.ao = new THREE.WebGLRenderTarget(size, size, SOFT);
    this.sun = [0, 1].map(() => new THREE.WebGLRenderTarget(size, size, SOFT));
    U.tAO.value = this.ao.texture;
    U.tHeight.value = this.height.texture;
    U.tShadow.value = this.sun[0].texture;
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const common = /* glsl */ `
      uniform sampler2D tH; uniform vec4 uDomain; uniform vec2 uTexel; varying vec2 vUv;
      vec2 toUV(vec2 xz) { return (xz - uDomain.xy) / uDomain.zw; }
      float H(vec2 xz) { return texture(tH, toUV(xz)).r; }`;
    const sees = () => ({ tH: { value: this.height.texture }, uDomain: U.uDomain, uTexel: { value: new THREE.Vector2(1 / size, 1 / size) } });
    this.mHeight = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying float vY; void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
    });
    this.mAO = new THREE.ShaderMaterial({
      uniforms: sees(), vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */ `${common}
        void main() {
          vec2 xz = uDomain.xy + vUv * uDomain.zw;
          float h0 = H(xz);
          float occ = 0.0, wsum = 0.0;
          for (int i = 0; i < 12; i++) {
            float a = float(i) / 12.0 * 6.2831853 + 0.3;
            vec2 d = vec2(cos(a), sin(a));
            for (int k = 0; k < 3; k++) {
              float r = k == 0 ? 3.0 : k == 1 ? 9.0 : 26.0;
              float w = k == 0 ? 1.0 : k == 1 ? 0.8 : 0.55;
              float dh = H(xz + d * r) - h0;
              occ += clamp(dh / r, 0.0, 1.0) * w;
              wsum += w;
            }
          }
          gl_FragColor = vec4(1.0 - clamp(occ / wsum * 1.7, 0.0, 0.78), 0.0, 0.0, 1.0);
        }`,
    });
    this.mSun = new THREE.ShaderMaterial({
      uniforms: { ...sees(), uL: { value: new THREE.Vector3() } }, vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */ `${common}
        uniform vec3 uL;
        void main() {
          vec2 xz = uDomain.xy + vUv * uDomain.zw;
          if (uL.y <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          float h0 = H(xz) + 0.35;
          vec2 dir = normalize(uL.xz);
          float slope = uL.y / max(length(uL.xz), 1e-4);
          /* How far the sun clears everything on the way, as an angle. The half-shadow lies on both sides of the edge:
             ground that runs along the rays then dims evenly, where a hard yes or no would flip from texel to texel. */
          float res = 1.0, t = 2.4;
          for (int i = 0; i < 44; i++) {
            res = min(res, 0.18 + 9.0 * (h0 + t * slope - H(xz + dir * t)) / t);
            t *= 1.16;
            if (res <= 0.0 || t > 2600.0) break;
          }
          res = clamp(res, 0.0, 1.0);
          gl_FragColor = vec4(res * res * (3.0 - 2.0 * res), 0.0, 0.0, 1.0);
        }`,
    });
    this.mSpot = new THREE.ShaderMaterial({
      uniforms: { uDomain: U.uDomain },
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      vertexShader: /* glsl */ `
        uniform vec4 uDomain; attribute vec4 aSplat; varying vec2 vL; varying float vS;
        void main() {
          vL = position.xy; vS = aSplat.w;
          vec2 xz = aSplat.xy + position.xy * aSplat.z;
          vec2 uv = (xz - uDomain.xy) / uDomain.zw;
          gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vL; varying float vS;
        void main() { float d = length(vL); float k = 1.0 - smoothstep(0.0, 1.0, d); gl_FragColor = vec4(vec3(1.0 - vS * k * k), 1.0); }`,
    });
  }

  /** What prepare() has to build programs for. */
  get things() { return [standIn(this.mHeight, 'one', 'position'), standIn(this.mAO, 'one', 'position uv'), standIn(this.mSun, 'one', 'position uv'), standIn(this.mSpot, 'one', 'position')]; }

  /** Rasterise the given meshes from above into the height map. */
  capture(meshes: THREE.Mesh[]) {
    const scene = new THREE.Scene();
    for (const m of meshes) {
      // the same buffers, but only what is needed of them; never disposed of, or the buffers would go with it
      const g = new THREE.BufferGeometry(); g.setAttribute('position', m.geometry.attributes.position); g.setIndex(m.geometry.index); g.setDrawRange(m.geometry.drawRange.start, m.geometry.drawRange.count);
      const c = new THREE.Mesh(g, this.mHeight); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); c.frustumCulled = false; g.boundingSphere = m.geometry.boundingSphere; scene.add(c);
    }
    // left/right swapped so texture u grows with world x and v with world z, matching domUV()
    const cam = new THREE.OrthographicCamera(DOMAIN.xs / 2, -DOMAIN.xs / 2, DOMAIN.zs / 2, -DOMAIN.zs / 2, 1, 6000);
    cam.position.set(DOMAIN.x0 + DOMAIN.xs / 2, 3000, DOMAIN.z0 + DOMAIN.zs / 2);
    cam.up.set(0, 0, 1);
    cam.lookAt(cam.position.x, 0, cam.position.z);
    cam.updateMatrixWorld();
    const prev = this.renderer.getRenderTarget();
    const prevClear = this.renderer.getClearColor(new THREE.Color()).clone();
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setRenderTarget(this.height);
    this.renderer.clear();
    this.renderer.render(scene, cam);
    this.renderer.setRenderTarget(prev);
    this.renderer.setClearColor(prevClear, 1);
  }

  private run(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) {
    this.quad.material = mat;
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.setRenderTarget(prev);
  }

  /** Occlusion from the lie of the land, then the spots under everything that has been put up so far. `more`: those under the plants. */
  bakeAO(more: Splat[]) { this.run(this.mAO, this.ao); this.spot(this.marks); this.spot(more); }
  /** Something has been put up: darken the ground under it. */
  mark(list: Splat[]) { this.marks.push(...list); this.spot(list); }

  /** Soft contact shadows, multiplied into the occlusion map. */
  private spot(list: Splat[]) {
    if (!list.length) return;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(list.length * 4);
    list.forEach((s, i) => { a[i * 4] = s.x; a[i * 4 + 1] = s.z; a[i * 4 + 2] = s.r; a[i * 4 + 3] = s.s; });
    g.setAttribute('aSplat', new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = list.length;
    const mesh = new THREE.Mesh(g, this.mSpot);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene(); scene.add(mesh);
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.ao);
    const auto = this.renderer.autoClear; this.renderer.autoClear = false;
    this.renderer.render(scene, this.quadCam);
    this.renderer.autoClear = auto;
    this.renderer.setRenderTarget(prev);
    g.dispose();
  }

  /**
   * What the campfire cannot reach on the ground round it. A fire is a body of flame, not a point: the shadows are
   * averaged over places all through it, so they are sharp where a thing stands and soften as they run outwards.
   */
  async bakeFire(casters: Float32Array, fire: THREE.Vector3, camera: THREE.Camera, breathe: Breathe) {
    const N = 24, size = 1024, mask = new THREE.WebGLRenderTarget(size, size, SOFT); this.fire = new THREE.WebGLRenderTarget(size, size, SOFT);
    const thrown = new THREE.ShaderMaterial({
      uniforms: { uL: { value: new THREE.Vector3() }, uC: { value: fire } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */ `uniform vec3 uL, uC;
        void main() {            // thrown from uL onto level ground; what reaches above the light is cut off by w
          float w = uL.y - position.y; vec2 at = (uL.xz - uC.xz) * w + (position.xz - uL.xz) * (uL.y - uC.y);
          gl_Position = vec4(at * ${(2 / FIRE_SPAN).toFixed(4)}, 0.0, w);
        }`,
      fragmentShader: /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`,
    });
    const add = new THREE.ShaderMaterial({
      uniforms: { tM: { value: mask.texture } }, vertexShader: VERT, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      fragmentShader: /* glsl */ `uniform sampler2D tM; varying vec2 vUv; void main() { gl_FragColor = vec4(texture(tM, vUv).r / ${N.toFixed(1)}); }`,
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(casters, 3));
    const mesh = new THREE.Mesh(g, thrown), scene = new THREE.Scene(), r = this.renderer; mesh.frustumCulled = false; scene.add(mesh);
    await prepare(r, [mesh, standIn(add, 'one', 'position uv')], camera, mask, breathe);
    const prev = r.getRenderTarget(), auto = r.autoClear, clear = r.getClearColor(new THREE.Color()).clone(), alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0); r.autoClear = false;
    r.setRenderTarget(this.fire); r.clear();
    for (let i = 0; i < N; i++) {
      const a = i * 2.399963, d = 0.3 * Math.sqrt((i + 0.5) / N);
      (thrown.uniforms.uL.value as THREE.Vector3).set(fire.x + Math.cos(a) * d, fire.y + 0.32 + 0.75 * (((i * 0.61803) % 1)), fire.z + Math.sin(a) * d);
      r.setRenderTarget(mask); r.clear(); r.render(scene, this.quadCam);
      this.run(add, this.fire);
    }
    r.setRenderTarget(prev); r.autoClear = auto; r.setClearColor(clear, alpha);
    U.tFire.value = this.fire.texture;
    mask.dispose(); thrown.dispose(); add.dispose(); g.dispose();
  }

  /**
   * Keep the land's shadows with the light. Below a tenth of a degree nobody sees a difference; beyond it a new map is
   * drawn, a strip with each picture, and takes over when it is whole. `now`: all of it at once.
   */
  follow(dir: THREE.Vector3, now = false): void {
    if (now || this.strip < 0) {
      if (!now && dir.angleTo(this.lit) < 0.0018) return;
      this.lit.copy(dir); (this.mSun.uniforms.uL.value as THREE.Vector3).copy(dir); this.strip = 0;
    }
    const next = this.sun[1], n = now ? 1 : STRIPS, h = next.height / n;
    next.scissorTest = !now; next.scissor.set(0, this.strip * h, next.width, h);
    this.run(this.mSun, next); this.drawn++;
    if (++this.strip < n) return;
    this.strip = -1; this.sun.reverse(); U.tShadow.value = this.sun[0].texture;
  }

  dispose() {
    this.fire?.dispose(); if (U.tFire.value === this.fire?.texture) U.tFire.value = null;
    for (const t of [this.height, this.ao, ...this.sun]) t.dispose();
    for (const m of [this.mHeight, this.mAO, this.mSun, this.mSpot]) m.dispose();
  }
}
