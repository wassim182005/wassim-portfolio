/**
 * How much picture this device can carry.
 *
 * Nobody is judged by the name of the graphics card. Before anything is loaded a small drawing is timed (bench below);
 * it says where to begin, and errs on the careful side. The first real pictures are timed again while nobody sees them,
 * and the governor goes on measuring while the visitor rides (governor.ts). Going up or down changes settings in place:
 * the world is never built twice.
 */
export type TierName = 'low' | 'mid' | 'high';
export const TIERS: readonly TierName[] = ['low', 'mid', 'high'];
export type Quality = {
  tier: TierName;
  samples: number;               // multisampling
  lite: boolean;                 // the shorter shaders
  scans: 0 | 1 | 2;              // scanned surfaces: none, light set, full set (with props)
  flora: number;                 // plants and stones, 1 = all
  error: number;                 // how far a simplified shape may stray from the full one, in pixels
  cast: { near: number; far: number };   // cast-shadow maps, px (far 0 = none)
  reflect: number;               // width of the pond's mirror, px
  life: number;                  // drifting sand, crest smoke and embers, 1 = all
  maxPixels: number;             // most pixels per frame, whatever the screen: a hard limit, nothing may raise it
  minScale: number; maxScale: number;    // how far the governor goes down for speed, and the sharpest picture worth drawing
  targetMs: number;
  worstMs: number;               // slower than this at the smallest picture, and something lighter takes over
};
export type Caps = { gpu: string; cores: number; memory: number; dpr: number; maxTexture: number; mobile: boolean };

const PRESETS: Record<TierName, Omit<Quality, 'tier' | 'maxScale' | 'targetMs' | 'worstMs'> & { cap: number }> = {
  high: { samples: 4, lite: false, scans: 2, flora: 1, error: 0.8, cast: { near: 2048, far: 2048 }, reflect: 1280, life: 1, maxPixels: 3.7e6, minScale: 0.75, cap: 2 },
  mid: { samples: 4, lite: false, scans: 1, flora: 0.7, error: 1.2, cast: { near: 1536, far: 1024 }, reflect: 768, life: 0.6, maxPixels: 1.75e6, minScale: 0.8, cap: 1.5 },
  low: { samples: 0, lite: true, scans: 0, flora: 0.42, error: 2.2, cast: { near: 1024, far: 0 }, reflect: 512, life: 0.3, maxPixels: 0.8e6, minScale: 0.7, cap: 1.15 },
};
/** What one pixel costs in each landscape compared with the middle one (measured with GPU timers, tests/cost.mjs). */
const WEIGHT: Record<TierName, number> = { high: 1.1, mid: 1, low: 0.7 };
/** A picture blown up more than twice each way looks worse than a still. */
export const LEAST_SCALE = 0.5;

/** The ladder: each landscape at sixty or at thirty pictures a second. A steady thirty beats a struggling sixty. */
export type Rung = { tier: TierName; fps: 60 | 30 };
export const RUNGS: readonly Rung[] = [{ tier: 'high', fps: 60 }, { tier: 'mid', fps: 60 }, { tier: 'mid', fps: 30 }, { tier: 'low', fps: 30 }];
export const rungOf = (tier: TierName, fps?: 60 | 30): Rung => RUNGS.find(r => r.tier === tier && (!fps || r.fps === fps)) ?? RUNGS[RUNGS.length - 1];
const place = (r: Rung) => RUNGS.findIndex(x => x.tier === r.tier && x.fps === r.fps);

/** The most a device may ever be given. A phone that could do more would only get hot. */
export const topTier = (c: Caps): TierName => (c.maxTexture < 8192 ? 'low' : c.mobile ? 'mid' : 'high');
/** Where it starts when nothing could be measured. */
export const startRung = (c: Caps): Rung => (c.mobile || c.maxTexture < 8192 ? rungOf('low') : rungOf('mid', 60));

export function qualityFor(tier: TierName, dpr: number, fps = rungOf(tier).fps): Quality {
  const { cap, ...q } = PRESETS[tier];
  // so slow at its smallest picture that the next one down would look better: 40 a second where 60 are wanted, 24 where 30 are
  return { tier, ...q, maxScale: Math.min(cap, Math.max(1, dpr || 1)), targetMs: 1000 / fps, worstMs: fps > 30 ? 25 : 42 };
}

/** The most this screen may render at. The pixel budget has the last word: over the tier's own floor, and on any screen. */
export const scaleLimit = (q: Quality, cssW: number, cssH: number) => Math.min(q.maxScale, Math.sqrt(q.maxPixels / Math.max(1, cssW * cssH)));
/** As far down as the governor may go here. */
export const scaleFloor = (q: Quality, limit: number) => Math.min(q.minScale, limit);
/** Whether this landscape can fill a screen of this size within its budget without falling apart. */
export const carries = (q: Quality, cssW: number, cssH: number) => scaleLimit(q, cssW, cssH) >= LEAST_SCALE;

/** From the measured cost of one frame at `scale`, the scale that leaves a comfortable margin. */
export function startScale(costMs: number, scale: number, limit: number, q: Quality): number {
  if (!(costMs > 0)) return limit;
  const room = (q.targetMs * 0.5) / costMs;                                           // cost grows with the pixel count
  return Math.max(scaleFloor(q, limit), Math.min(limit, +(scale * Math.sqrt(room)).toFixed(3)));
}

/** How much there is for the processor to arrange, compared with the middle one (draw calls: tests/regression.mjs, budget). */
const CALLS: Record<TierName, number> = { high: 1.15, mid: 1, low: 0.6 };
/** What a picture took: `ms` for `pixels` pixels of the landscape `tier`, and `cpu` ms of the processor's time, which fewer pixels do not shorten. */
export type Measured = { ms: number; cpu?: number; pixels: number; tier: TierName };
export type Screen = { w: number; h: number; dpr: number };
/** What another landscape would take for so many pixels. */
export const costOf = (m: Measured, tier: TierName, pixels: number) => Math.max(m.ms * (pixels / m.pixels) * (WEIGHT[tier] / WEIGHT[m.tier]), (m.cpu ?? 0) * (CALLS[tier] / CALLS[m.tier]));
/** What another landscape would take on this screen, at `share` of the way from its smallest to its sharpest picture. */
function forecast(m: Measured, r: Rung, s: Screen, share: number): number {
  const q = qualityFor(r.tier, s.dpr, r.fps), limit = scaleLimit(q, s.w, s.h), floor = scaleFloor(q, limit), at = floor + (limit - floor) * share;
  return costOf(m, r.tier, s.w * s.h * at * at);
}
const allowed = (r: Rung, top: TierName, s: Screen) => TIERS.indexOf(r.tier) <= TIERS.indexOf(top) && carries(qualityFor(r.tier, s.dpr, r.fps), s.w, s.h);

/** The richest landscape that should need little more than half of the time there is, at nearly its sharpest picture. Null: none, not even at its smallest. */
export function rungFor(m: Measured, top: TierName, s: Screen, care = 1): Rung | null {
  if (!(m.ms > 0) || !(m.pixels > 0)) return null;
  for (const r of RUNGS) if (allowed(r, top, s) && forecast(m, r, s, 0.7) * care <= (1000 / r.fps) * 0.55) return r;
  const last = RUNGS[RUNGS.length - 1];
  return allowed(last, top, s) && forecast(m, last, s, 0) * care <= qualityFor(last.tier, s.dpr, last.fps).worstMs ? last : null;
}
/** What takes over when a landscape needs `m.ms` for its smallest picture; null: the stills. */
export function rungBelow(r: Rung, m: Measured, s: Screen): Rung | null {
  return RUNGS.slice(place(r) + 1).find(x => allowed(x, 'high', s) && forecast(m, x, s, 0.15) <= (1000 / x.fps) * 0.95) ?? null;
}
/** One step up the ladder, when what was measured says the device can carry it. */
export function rungAbove(r: Rung, m: Measured, top: TierName, s: Screen): Rung | null {
  const best = rungFor(m, top, s), next = RUNGS[place(r) - 1];
  return best && next && allowed(next, top, s) && place(best) < place(r) ? next : null;
}

export type Found = { rung: Rung; top: TierName; caps: Caps; forced: boolean; benchMs: number };

/** Ask a throwaway context, time it at a small drawing, then let it go. Returns null when the landscape cannot run here. `force`: this tier and no other. */
export async function detect(force: string | null, s: Screen): Promise<Found | null> {
  let gl: WebGL2RenderingContext | null = null;
  try { gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance', antialias: false }); } catch { /* blocked */ }
  if (!gl) return null;
  const plain = String(gl.getParameter(gl.RENDERER) || ''), info = /^webkit/i.test(plain) ? gl.getExtension('WEBGL_debug_renderer_info') : null;      // Firefox names the card without it
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  const caps: Caps = {
    gpu: String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || plain),
    cores: nav.hardwareConcurrency || 4, memory: nav.deviceMemory || 4, dpr: window.devicePixelRatio || 1,
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    mobile: nav.userAgentData?.mobile ?? (/Android|iPhone|iPad|Mobile/i.test(nav.userAgent) || (/Mac/.test(nav.platform) && nav.maxTouchPoints > 1)),
  };
  const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const only = TIERS.find(t => t === force);
  // no graphics card at work, the processor would have to draw it all: the stills look better than a slide show
  const drawn = !!half && (!!force || !/swiftshader|llvmpipe|software|basic render|virgl/i.test(caps.gpu));      // the HDR picture needs half floats
  const benchMs = drawn && !only ? await bench(gl).catch(() => NaN) : NaN;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (!drawn) return null;
  if (only) return { rung: rungOf(only), top: only, caps, forced: true, benchMs };
  const top = topTier(caps), guess = benchMs > 0 ? rungFor({ ms: benchMs * BENCH, pixels: 1e6, tier: 'mid' }, top, s, 1.4) : startRung(caps);
  return { rung: guess ?? rungOf('low'), top, caps, forced: false, benchMs };
}

/** A million pixels of the middle landscape take about so many times as long as the drawing below (tests/cost.mjs: 4 to 5; one machine's word, hence the care above). */
const BENCH = 5;
const SIDE = 1024;
/** Milliseconds this graphics card takes for a million pixels of plain arithmetic. NaN when the browser gives no way to tell. */
async function bench(gl: WebGL2RenderingContext): Promise<number> {
  const make = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`); gl.compileShader(s); return s; };
  // asked for before the program is linked: only then does the browser keep the answer ready instead of waiting for it
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }'));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, 'uniform float k; out vec4 c; void main() { vec4 v = vec4(gl_FragCoord.xy, k, 1.0) * 0.01; for (int i = 0; i < 96; i++) v = fract(v.yzwx * 1.37 + v * v * 0.61 + 0.173); c = v; }'));
  gl.linkProgram(p); gl.flush();                                                       // sent off at once (prepare.ts has the reason)
  const late = performance.now() + 1500, wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
  while (parallel && !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR) && performance.now() < late) await wait(4);
  const t = gl.createTexture(), f = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SIDE, SIDE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.viewport(0, 0, SIDE, SIDE); gl.useProgram(p);
  const at = gl.getUniformLocation(p, 'k'), draw = (n: number) => { for (let i = 0; i < n; i++) { gl.uniform1f(at, i); gl.drawArrays(gl.TRIANGLES, 0, 3); } };
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null, scale = (SIDE * SIDE) / 1e6;
  if (timer) {
    let best = NaN;
    for (let i = 0; i < 3 && performance.now() < late; i++) {                          // the first one wakes the card up
      const q = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); draw(4); gl.endQuery(timer.TIME_ELAPSED_EXT); gl.flush();
      while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && performance.now() < late) await wait(1);
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(timer.GPU_DISJOINT_EXT)) { const ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 4e6 / scale; best = best < ms ? best : ms; }
      gl.deleteQuery(q);
    }
    return best;
  }
  // no clock on the card: give it more and more to do until the wait is long enough to be measured
  const pixel = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pixel); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ);
  for (let n = 1; performance.now() < late; n *= 4) {
    const from = performance.now(); draw(n); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);          // into a buffer: nobody waits for it
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!done) return NaN;
    while (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() < late) await wait(1);
    gl.deleteSync(done); const ms = performance.now() - from; if (ms > 24 || n >= 1024) return ms / n / scale;
  }
  return NaN;
}
