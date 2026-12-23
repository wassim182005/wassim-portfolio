import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';
import type { ShadowItem } from './shapes/plants';
import { LAYER } from './layers';
import { Sides, view } from './patchwork';

/** One shape in one camera's list: the matrices of all that this camera sees, written anew when it has moved. */
export class Row {
  mesh: THREE.InstancedMesh; n = 0; private room = 32;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, layer: number) {
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, this.room);
    m.boundingSphere = new THREE.Sphere();                                                          // never asked for, but three.js would work one out for sorting
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = -5; m.visible = false; m.count = 0; m.layers.set(layer);
  }
  push(from: Float32Array, i: number) {
    if (this.n === this.room) {
      const old = this.mesh.instanceMatrix.array as Float32Array; this.room *= 2;
      const next = new THREE.InstancedBufferAttribute(new Float32Array(this.room * 16), 16); (next.array as Float32Array).set(old); next.setUsage(THREE.DynamicDrawUsage);
      this.mesh.dispose(); this.mesh.instanceMatrix = next;                                        // lets go of the smaller buffer
    }
    const to = this.mesh.instanceMatrix.array as Float32Array, a = i * 16, b = this.n++ * 16;
    for (let k = 0; k < 16; k++) to[b + k] = from[a + k];
  }
  done() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    if (this.n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, this.n * 16); m.instanceMatrix.needsUpdate = true; }
    this.n = 0;
  }
}

/**
 * Equal things here and there: telegraph poles, scanned stones. The picture and each shadow map have lists of their
 * own, with only what they can see in them, each as detailed as its size in the picture deserves.
 */
export class Things {
  readonly group = new THREE.Group();
  private rows: Record<'main' | 'near' | 'far', Row[]>; private sides = new Sides();
  /** `looks`: from the finest to the plainest, with the size in pixels from which on each is worth it. `at`: a matrix each; `ball`: centre and radius each. */
  constructor(private looks: { geo: THREE.BufferGeometry; mat: THREE.Material; px: number }[], private at: Float32Array, private ball: Float32Array) {
    const list = (layer: number) => looks.map(l => { const r = new Row(l.geo, l.mat, layer); this.group.add(r.mesh); return r; });
    this.rows = { main: list(0), near: list(LAYER.near), far: list(LAYER.far) };
  }
  fill(list: 'main' | 'near' | 'far', cam: THREE.Camera) {
    const { ball, at, looks } = this, rows = this.rows[list], s = this.sides.from(cam), { eye, sharp, error } = view;
    for (let i = 0; i < ball.length / 4; i++) {
      const o = i * 4, x = ball[o], y = ball[o + 1], z = ball[o + 2], r = ball[o + 3];
      const px = (2 * r * sharp) / Math.max(0.1, Math.hypot(x - eye.x, y - eye.y, z - eye.z)) / error;
      if (px < looks[looks.length - 1].px || !s.sees(x, y, z, r)) continue;
      let k = 0; while (px < looks[k].px) k++;
      rows[k].push(at, i);
    }
    for (const r of rows) r.done();
  }
  dispose() { for (const list of Object.values(this.rows)) for (const r of list) r.mesh.dispose(); }
}

/**
 * Long shadows of things beyond the reach of the shadow maps: poles, palms, trees, bushes. Each is a strip laid over
 * the ground away from the light. Only those the picture shows are drawn, all in one call.
 */
export class LongShadows {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private all: Float32Array = new Float32Array(0);     // x, y, z, height, half width, arm, rank; in the order the rider passes them
  private n = 0; private was = ''; private sides = new Sides();
  /** Which share of the plants there is on this device. */
  density = 1;

  constructor() {
    const g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [], S = 6;
    // a strip: u along the shadow (0..1), v across (-1..1); the last part widens for the crossarm / crown
    for (let i = 0; i <= S; i++) { const u = i / S; pos.push(u, -1, 0, u, 1, 0); }
    for (let i = 0; i < S; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = 0;
    this.room(g, 256);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...U },
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        uniform vec3 uKeyDir; uniform vec4 uDomain; uniform sampler2D tHeight;
        attribute vec4 aItem; attribute vec2 aSize;
        varying float vU; varying float vV; varying vec3 vW;
        void main() {
          vec3 L = uKeyDir;
          float el = max(L.y, 0.03);
          vec2 dir = -normalize(L.xz + vec2(1e-5));
          float len = min(aItem.w * length(L.xz) / el, 140.0);
          vec2 perp = vec2(-dir.y, dir.x);
          float u = position.x, v = position.y;
          // the far end widens into the crossarm (poles) or crown (palms)
          float w = aSize.x + aSize.y * smoothstep(0.88, 1.0, u);
          vec2 xz = aItem.xz + dir * (u * len) + perp * (v * w);
          float gy = texture(tHeight, (xz - uDomain.xy) / uDomain.zw).r;
          vU = u; vV = v; vW = vec3(xz.x, gy, xz.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, gy + 0.05, xz.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_COMMON}
        varying float vU; varying float vV; varying vec3 vW;
        void main() {
          float edge = 1.0 - smoothstep(0.55, 1.0, abs(vV));
          float strength = 0.55 * edge * (1.0 - smoothstep(0.75, 1.02, vU) * 0.4) * smoothstep(0.0, 0.06, uKeyDir.y + 0.02);
          strength *= sunVis(vW.xz) * clamp(uKeyI * 0.8, 0.0, 1.0);
          float d = distance(vW, cameraPosition);
          strength *= (1.0 - smoothstep(250.0, 600.0, d)) * (1.0 - castReach(vW));     // the cast maps own the ground near the rider
          gl_FragColor = vec4(vec3(1.0 - strength), 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.userData.noCast = true; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 2; this.mesh.visible = false;
  }
  private room(g: THREE.InstancedBufferGeometry, n: number) {
    g.setAttribute('aItem', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
  }

  /** `rank`: 0 for what is always there. */
  add(items: ShadowItem[] | Float32Array) {
    const more = items instanceof Float32Array ? items : Float32Array.from(items.flatMap(i => [i.x, i.y, i.z, i.h, i.w, i.arm ?? 0, 0]));
    const list: number[][] = []; for (const a of [this.all, more]) for (let i = 0; i < a.length; i += 7) list.push(Array.from(a.subarray(i, i + 7)));
    list.sort((a, b) => b[2] - a[2]); this.all = Float32Array.from(list.flat()); this.n = list.length; this.was = '';
  }

  fill(cam: THREE.PerspectiveCamera) {
    const e = cam.matrixWorld.elements, key = `${e[12].toFixed(0)},${e[14].toFixed(0)},${e[8].toFixed(2)},${e[10].toFixed(2)},${cam.projectionMatrix.elements[8].toFixed(2)},${cam.fov.toFixed(0)},${U.uKeyDir.value.x.toFixed(2)},${U.uKeyDir.value.y.toFixed(2)},${this.density}`;
    if (key === this.was) return; this.was = key;
    const g = this.mesh.geometry, L = U.uKeyDir.value, flat = Math.hypot(L.x, L.z), el = Math.max(L.y, 0.03), a = this.all, { eye } = view; this.sides.from(cam);
    let item = g.attributes.aItem.array as Float32Array, size = g.attributes.aSize.array as Float32Array, k = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 7, z = a[o + 2]; if (z > eye.z + 620) continue; if (z < eye.z - 620) break;
      const x = a[o], d = Math.hypot(x - eye.x, z - eye.z); if (d > 620 || a[o + 6] >= this.density) continue;
      const len = Math.min(a[o + 3] * flat / el, 140), hx = -L.x / flat * len / 2, hz = -L.z / flat * len / 2;                       // the middle of the strip
      if (!this.sides.sees(x + hx, a[o + 1], z + hz, len / 2 + a[o + 4] + a[o + 5] + 6)) continue;
      if ((k + 1) * 4 > item.length) { const i0 = item, s0 = size; g.dispose(); this.room(g, item.length / 2); item = g.attributes.aItem.array as Float32Array; size = g.attributes.aSize.array as Float32Array; item.set(i0); size.set(s0); }
      item[k * 4] = x; item[k * 4 + 1] = a[o + 1]; item[k * 4 + 2] = z; item[k * 4 + 3] = a[o + 3]; size[k * 2] = a[o + 4]; size[k * 2 + 1] = a[o + 5]; k++;
    }
    g.instanceCount = k; this.mesh.visible = k > 0;
    for (const [name, n] of [['aItem', 4], ['aSize', 2]] as const) { const b = g.attributes[name] as THREE.InstancedBufferAttribute; b.clearUpdateRanges(); b.addUpdateRange(0, k * n); b.needsUpdate = true; }
  }
}
