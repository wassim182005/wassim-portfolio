import * as THREE from 'three';

/**
 * Programs are built by the driver in the background, before anything is drawn with them, and asked for one at a time,
 * so the page never stands still. A program made for the screen cannot be used in an off-screen target (colours leave
 * it differently), so the target it will draw into has to be the current one while it is requested.
 */
type Program = { program: WebGLProgram; name: string; isReady(): boolean; getUniforms(): unknown };
export type Breathe = () => Promise<void>;

/** One thing, a crowd (InstancedMesh), a patchwork (patchwork.ts) or points: the same material makes a program for each. */
export type Sort = 'one' | 'many' | 'patch' | 'points';
const shapes = new Map<string, THREE.BufferGeometry>();
/** Something that would be drawn with this material, so its program can be asked for before there are any shapes. `has`: the attributes the real shapes will have. */
export function standIn(mat: THREE.Material, sort: Sort = 'one', has = 'position normal'): THREE.Object3D {
  let g = shapes.get(has);
  if (!g) { g = new THREE.BufferGeometry(); for (const n of has.split(' ')) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3), 3)); shapes.set(has, g); }
  if (sort === 'points') return new THREE.Points(g, mat);
  if (sort === 'many') return new THREE.InstancedMesh(g, mat, 1);
  const m = new THREE.Mesh(g, mat); if (sort === 'patch') Object.assign(m, { isBatchedMesh: true, _colorsTexture: null });
  return m;
}

const EMPTY = new THREE.Scene(), sound = new WeakSet<object>();
const drawables = (roots: THREE.Object3D[]) => { const out: THREE.Object3D[] = []; for (const r of roots) r.traverse(o => { if ((o as THREE.Mesh).material) out.push(o); }); return out; };

/**
 * Which version of its shaders everything wears: the short ones (LITE in shaders.ts and land.ts) on small devices, and
 * torn edges smoothed by the multisampling where there is any.
 */
export function suit(roots: THREE.Object3D[], lite: boolean, smooth: boolean) {
  for (const o of drawables(roots)) {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (!m.isShaderMaterial) continue;
    const { LITE: _l, SMOOTH_EDGE: _s, ...own } = (m.defines ?? {}) as Record<string, string>, torn = !!m.userData.torn;
    const defines: Record<string, string> = { ...own, ...(lite && m.fragmentShader.includes('LITE') ? { LITE: '' } : {}), ...(smooth && torn ? { SMOOTH_EDGE: '' } : {}) };
    if (Object.keys(defines).join() === Object.keys(m.defines ?? {}).join() && m.alphaToCoverage === (smooth && torn)) continue;
    m.defines = defines; m.alphaToCoverage = smooth && torn; m.needsUpdate = true;
  }
}

export async function prepare(renderer: THREE.WebGLRenderer, roots: THREE.Object3D[], camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, breathe: Breathe = async () => {}): Promise<void> {
  const parallel = renderer.extensions.has('KHR_parallel_shader_compile'), gl = renderer.getContext(), mine = new Set<Program>();
  const count = () => renderer.info.programs?.length ?? 0;
  let asked = count();
  for (const o of drawables(roots)) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.compile({ traverse: (f: (o: THREE.Object3D) => void) => f(o), traverseVisible: () => {} } as unknown as THREE.Object3D, camera, EMPTY);
    renderer.setRenderTarget(before);
    const p = ((renderer.properties as unknown as { get(k: object): { currentProgram?: Program } }).get((o as THREE.Mesh).material as THREE.Material)).currentProgram; if (p) mine.add(p);
    // Firefox cannot say whether a program is ready: it calls every one ready, then stands still at the first use, for
    // seconds. So it gets a few programs at a time, and the next ones when the graphics process has worked through those.
    if (!parallel && count() - asked >= 5) { asked = count(); await caughtUp(renderer); }
    await breathe();
  }
  // Chrome sends its commands off in batches. When one leaves between "build this" and "tell me when it is done", the second half stays behind,
  // and mere asking does not send it: every tenth start waited up to 2.5 seconds for nothing. So the batch is sent off by hand.
  if (!parallel) await caughtUp(renderer);
  else { gl.flush(); for (let i = 1; ![...mine].every(p => p.isReady()); i++) { if (i % 16 === 0) gl.flush(); await new Promise(r => setTimeout(r, 6)); } }
  for (const p of mine) {
    if (sound.has(p)) continue; sound.add(p);
    await breathe();                                                                              // (not while the browser builds something for the page: the answer would have to wait for it)
    if (!gl.isContextLost() && !gl.getProgramParameter(p.program, gl.LINK_STATUS)) throw new Error(`${p.name || 'a program'} was refused: ${gl.getProgramInfoLog(p.program)}`);
    p.getUniforms();                                                                              // asks the graphics process once, now rather than in the first picture
    await breathe();
  }
}

/** Draw things once where nobody sees them, one by one: their shapes and pictures travel to the graphics card now, not in the middle of the ride. */
export async function rehearse(renderer: THREE.WebGLRenderer, roots: THREE.Object3D[], camera: THREE.Camera, target: THREE.WebGLRenderTarget, breathe: Breathe) {
  for (const o of drawables(roots)) {
    const m = o as THREE.InstancedMesh, was = { visible: m.visible, count: m.count, culled: m.frustumCulled, layers: m.layers.mask };
    m.visible = true; m.frustumCulled = false; m.layers.set(0); if (m.isInstancedMesh) m.count = Math.max(1, m.count);
    target.scissorTest = true; target.scissor.set(0, 0, 1, 1);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target); renderer.render(m, camera); renderer.setRenderTarget(before);
    target.scissorTest = false; target.scissor.set(0, 0, target.width, target.height);
    m.visible = was.visible; m.frustumCulled = was.culled; m.layers.mask = was.layers; if (m.isInstancedMesh) m.count = was.count;
    await breathe();
  }
}

/**
 * Wait, without blocking the page, until the graphics process has passed everything asked of it so far. Firefox only
 * checks its markers when a pixel is read back, so each look asks for one; it blocks when about twenty such requests
 * are waiting, so the pauses grow.
 */
export async function caughtUp(renderer: THREE.WebGLRenderer, first = 20) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const marker = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), pixel = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pixel); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ);
  const until = performance.now() + 30000;
  for (let pause = first; marker && performance.now() < until; pause = Math.min(500, pause * 1.2)) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pixel);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    renderer.setRenderTarget(before);
    gl.flush();
    await new Promise(r => setTimeout(r, pause));
    if (gl.clientWaitSync(marker, 0, 0) !== gl.TIMEOUT_EXPIRED) break;
  }
  gl.deleteSync(marker); gl.deleteBuffer(pixel);
}
