import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';
import { TILES } from './textures';

/**
 * Scanned desert materials and objects (Poly Haven, CC0; packed by tools/polyhaven.mjs).
 * They upgrade the world after its first frame: the maps drawn on the GPU at start-up (textures.ts) carry the
 * landscape until these arrive, and keep carrying it if they never do.
 */
const url = import.meta.glob('../assets/scans/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const file = (n: string) => url[`../assets/scans/${n}`];

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

async function bitmap(name: string): Promise<ImageBitmap> {
  const r = await fetch(file(name));
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}
const raw = (b: ImageBitmap) => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

export type Surface = 'cliff' | 'scree' | 'gravel' | 'ripple' | 'wood';
const PLACE = { cliff: ['tRock', 'rock'], scree: ['tReg', 'reg'], gravel: ['tSand', 'sand'], ripple: ['tRipple', 'ripple'], wood: ['tWood', 'wood'] } as const;

/** The scanned grounds, cliffs and timber. Each takes the place of a drawn map when it arrives; the files may come long before that. */
export class Surfaces {
  private join = new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D a, b; varying vec2 v; void main() { gl_FragColor = vec4(texture(a, v).rgb, texture(b, v).r); }' });
  readonly quad = new THREE.Mesh(TRI, this.join);
  private files = new Map<string, Promise<[ImageBitmap, ImageBitmap]>>();
  private laid = new Map<Surface, { t: THREE.WebGLRenderTarget; small: boolean }>();
  private cam = new THREE.Camera();
  constructor(private renderer: THREE.WebGLRenderer) { this.quad.frustumCulled = false; }

  /** Have the files come. `small`: the light set. */
  fetch(name: Surface, small: boolean) {
    const s = `${name}${small ? '-s' : ''}`; let f = this.files.get(s);
    if (!f) { f = Promise.all([bitmap(`${s}.avif`), bitmap(`${s}-h.avif`)]); this.files.set(s, f); f.catch(() => this.files.delete(s)); }
    return f;
  }
  has(name: Surface, small: boolean) { const l = this.laid.get(name); return !!l && (small || !l.small); }

  /** Join its colour planes and its height plane into one filtered map, on the graphics card, and wear it. */
  async lay(name: Surface, small: boolean) {
    if (this.has(name, small)) return;
    const [rgb, h] = await this.fetch(name, small), r = this.renderer, a = raw(rgb), b = raw(h), out = new THREE.WebGLRenderTarget(rgb.width, rgb.height, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()),
    });
    this.join.uniforms.a.value = a; this.join.uniforms.b.value = b;
    const prev = r.getRenderTarget(); r.setRenderTarget(out); r.render(this.quad, this.cam); r.setRenderTarget(prev);
    a.dispose(); b.dispose(); rgb.close(); h.close(); this.files.delete(`${name}${small ? '-s' : ''}`);
    const [slot, tile] = PLACE[name]; U[slot].value = out.texture; U.uTile.value[TILES.index[tile]] = TILES.scan[tile];
    if (tile === 'wood') U.uTile.value[TILES.index.woodAcross] = TILES.scan.woodAcross;
    this.laid.get(name)?.t.dispose(); this.laid.set(name, { t: out, small });
  }
  /** `U` outlives this landscape: the next one starts with the drawn maps again. */
  dispose() { this.laid.forEach(l => l.t.dispose()); this.join.dispose(); (Object.keys(TILES.index) as (keyof typeof TILES.index)[]).forEach(k => { U.uTile.value[TILES.index[k]] = TILES.baked[k]; }); }
}

/* ---------------- objects ---------------- */

/** `shapes`: from the finest to the plainest. */
export type Scan = { shapes: THREE.BufferGeometry[]; material: (instanced: boolean) => THREE.ShaderMaterial; size: THREE.Vector3; dispose: () => void };

/** Packed mesh (tools/polyhaven.mjs) → geometry, standing on y = 0 with its centre over the origin. */
async function parse(buf: ArrayBuffer): Promise<{ shapes: THREE.BufferGeometry[]; size: THREE.Vector3 }> {
  const d = new DataView(buf), count = d.getUint32(0, true), f = (i: number) => d.getFloat32(4 + i * 4, true), size = new THREE.Vector3(f(3) - f(0), f(4) - f(1), f(5) - f(2));
  const b = new Uint8Array(await new Response(new Blob([new Uint8Array(buf, 28 + count * 8)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  let at = 0;
  const shapes = Array.from({ length: count }, (_, i) => { const V = d.getUint32(28 + i * 8, true), N = d.getUint32(32 + i * 8, true), g = shape(b, at, V, N, size); at += V * 16 + N * 2; return g; });
  return { shapes, size };
}
function shape(b: Uint8Array, at: number, V: number, N: number, size: THREE.Vector3): THREE.BufferGeometry {
  const pos = new Float32Array(V * 3), nrm = new Float32Array(V * 3), uv = new Float32Array(V * 2), index = new Uint16Array(N);
  /** One column of steps: `n` numbers, first their low bytes, then the high ones. */
  const column = (into: Float32Array, stride: number, off: number, scale: number, base: number) => { for (let k = 0, v = 0; k < V; k++) { const z = b[at + k] | (b[at + V + k] << 8); v += (z >> 1) ^ -(z & 1); into[k * stride + off] = v * scale + base; } at += V * 2; };
  column(pos, 3, 0, size.x / 16383, -size.x / 2); column(pos, 3, 1, size.y / 16383, 0); column(pos, 3, 2, size.z / 16383, -size.z / 2);
  for (const c of [0, 1, 2]) column(nrm, 3, c, 1 / 127, 0);
  for (const c of [0, 1]) column(uv, 2, c, 1 / 8191, 0);
  for (let k = 0, next = 0; k < N; k++) { const back = b[at + k] | (b[at + N + k] << 8); index[k] = next - back; if (!back) next++; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

type Look = { tint: string; amount: number; dust: number; metal: number; glow: number; lift?: number };

/** Scanned objects lit by the same sun, sky, shadows, fire and air as everything else. */
function scanMaterial(map: THREE.Texture, nor: THREE.Texture, instanced: boolean, o: Look): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, tMap: { value: map }, tNor: { value: nor }, uTint: { value: new THREE.Color(o.tint) }, uK: { value: new THREE.Vector4(o.amount, o.dust, o.metal, o.glow) }, uLift: { value: o.lift ?? 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld, vNormal; varying vec2 vUv; varying float vLift;
      void main() {
        mat4 m = modelMatrix;
        ${instanced ? 'm = modelMatrix * instanceMatrix;' : ''}
        vec4 p = m * vec4(position, 1.0);
        vWorld = p.xyz; vNormal = mat3(m) * (normal / vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz))); vUv = uv;
        vLift = p.y - m[3].y;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform sampler2D tMap, tNor; uniform vec3 uTint; uniform vec4 uK; uniform float uLift;
      varying vec3 vWorld, vNormal; varying vec2 vUv; varying float vLift;
      void main() {
        vec3 n = normalize(vNormal), V = normalize(cameraPosition - vWorld);
        // tangent frame from the texture's own layout, so no tangents need to travel with the mesh
        vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld); vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
        vec3 a = cross(dp2, n), b = cross(n, dp1), T = a * du1.x + b * du2.x, B = a * du1.y + b * du2.y;
        float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
        vec3 m = texture(tNor, vUv).rgb; vec2 s = m.xy * 2.0 - 1.0;
        n = normalize(T * inv * s.x - B * inv * s.y + n * sqrt(max(1.0 - dot(s, s), 0.05)));
        vec3 alb = pow(texture(tMap, vUv).rgb, vec3(2.2));
        float g = dot(alb, vec3(0.3, 0.55, 0.15));
        alb = mix(alb, uTint * (g * 2.6), uK.x) * uLift;                                  // pulled towards this desert's own rock
        float low = 1.0 - smoothstep(0.0, 0.22, vLift + (g - 0.2) * 0.2);
        alb = mix(alb, vec3(0.6, 0.41, 0.25) * (0.7 + g), clamp(low * uK.y + smoothstep(0.75, 1.0, n.y) * uK.y * 0.45, 0.0, 0.85));   // dust and sand it has gathered
        float ao = m.z * aoAt(vWorld.xz) * mix(0.55, 1.0, smoothstep(0.0, 0.35, vLift));
        float vis = sunVis(vWorld.xz);
        vec3 col = lightSurface(alb, n, vWorld, vis, ao);
        float sp = pow(max(dot(n, normalize(uKeyDir + V)), 0.0), mix(18.0, 60.0, uK.z)) * mix(0.06, 0.9, uK.z);
        col += uKeyColor * uKeyI * sp * vis * castSeen + uFireColor * uFire * uFlicker * pow(max(dot(n, normalize(normalize(uFirePos - vWorld) + V)), 0.0), 40.0) * uK.z * 1.6 / (1.0 + dot(uFirePos - vWorld, uFirePos - vWorld) * 0.2);
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}

const LOOK: Record<string, Look> = {
  'boulder-a': { tint: '#ab8160', amount: 0.55, dust: 0.8, metal: 0, glow: 0, lift: 1.75 }, 'boulder-b': { tint: '#a27455', amount: 0.55, dust: 0.8, metal: 0, glow: 0, lift: 1.75 },
  'boulder-c': { tint: '#9a705a', amount: 0.55, dust: 0.8, metal: 0, glow: 0, lift: 1.75 }, barrel: { tint: '#8a6a4c', amount: 0.45, dust: 0.45, metal: 0.1, glow: 0 },
  lantern: { tint: '#6a5442', amount: 0.2, dust: 0.1, metal: 0.4, glow: 1 }, crate: { tint: '#8d6b4b', amount: 0.4, dust: 0.3, metal: 0.05, glow: 0 },
  bucket: { tint: '#8d6b4b', amount: 0.4, dust: 0.3, metal: 0.05, glow: 0 }, pot: { tint: '#6b5236', amount: 0.55, dust: 0.1, metal: 0.8, glow: 0 },
};

export async function loadScan(renderer: THREE.WebGLRenderer, name: string): Promise<Scan> {
  const get = async (n: string) => { const r = await fetch(file(n)); if (!r.ok) throw new Error(n); return r.arrayBuffer(); };
  const [bin, c, n] = await Promise.all([get(`${name}.bin`), bitmap(`${name}-c.avif`), bitmap(`${name}-n.avif`)]);
  const tex = (b: ImageBitmap) => { const t = new THREE.Texture(b); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
  const map = tex(c), nor = tex(n), { shapes, size } = await parse(bin), mats: THREE.ShaderMaterial[] = [];
  return {
    shapes, size,
    material: instanced => { const m = scanMaterial(map, nor, instanced, LOOK[name]); mats.push(m); return m; },
    dispose: () => { shapes.forEach(g => g.dispose()); map.dispose(); nor.dispose(); mats.forEach(m => m.dispose()); },
  };
}
