import * as THREE from 'three';
import { prepare, type Breathe } from './prepare';
import { U } from './shaders';

/**
 * Material maps, drawn by the GPU once at start-up and never downloaded.
 *
 * Each map is an original procedural drawing on a seamless tile. Baking it buys two things per-pixel noise
 * cannot give: as much detail per texel as we like (stones with their own shapes, ripples that fork, cracks),
 * and proper filtering. Mipmaps and anisotropy keep the ground crisp at a grazing angle without shimmer.
 *
 * Layout of every map: R,G = slope of the surface (0.5 = flat), B = tone, A = height or mask.
 */

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Periodic noise toolkit: every function repeats exactly after `per` cells, so the tiles are seamless. */
const NOISE = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uSeed;
  vec2 pm(vec2 c, float per) { return mod(c, per); } vec2 pm(vec2 c, vec2 per) { return mod(c, per); }
  float h1(vec2 p) { vec3 q = fract(vec3(p.xyx + uSeed * 0.137) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx + uSeed * 0.137) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  vec4 h4(vec2 p) { vec4 q = fract(vec4(p.xyxy + uSeed * 0.137) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
  // gradient noise, -1..1; stretched patterns repeat after a different number of cells along and across
  float gn(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define G(o) dot(normalize(h2(pm(i + o, per)) - 0.5 + 1e-4), f - o)
    return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), u.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), u.x), u.y) * 1.41;
  }
  float gn(vec2 p, float per) { return gn(p, vec2(per)); }
  float fbmP(vec2 p, float per, int oct) { float s = 0.0, a = 0.5; for (int i = 0; i < 9; i++) { if (i >= oct) break; s += a * gn(p, per); p *= 2.0; per *= 2.0; a *= 0.5; } return s; }
  float ridgeP(vec2 p, float per, int oct) { float s = 0.0, a = 0.5; for (int i = 0; i < 9; i++) { if (i >= oct) break; float n = 1.0 - abs(gn(p, per)); s += a * n * n; p *= 2.0; per *= 2.0; a *= 0.5; } return s; }
  // cellular: x = distance to the nearest point, y = second nearest, zw = the nearest cell's id
  vec4 cells(vec2 p, float per, float jitter) {
    vec2 i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), c = pm(i + o, per); vec2 r = o + 0.5 + (h2(c) - 0.5) * jitter - f; float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) d2 = d;
    }
    return vec4(sqrt(d1), sqrt(d2), id);
  }
`;

/** Metres one tile of each map covers (rock: a multiplier on each formation's own scale). The scanned maps bring their own. */
export const TILES = {
  index: { ripple: 0, reg: 1, sand: 2, rock: 3, wood: 4, woodAcross: 5 },
  baked: { ripple: 3.4, reg: 4.3, sand: 1.9, rock: 1, wood: 1.7, woodAcross: 0.62 },
  scan: { ripple: 6.4, reg: 3.6, sand: 2.3, rock: 1.25, wood: 1.15, woodAcross: 0.6 },
} as const;

type Recipe = { name: string; size: number; seed: number; slope: number; height: string };

/**
 * Pass 1 writes (height, tone, mask) in half float; pass 2 turns height into slopes and packs the map.
 * `slope` scales the encoded slope: 0.5 ± slope * dh, clamped.
 */
const RECIPES: Recipe[] = [
  {
    // Wind ripples as they form on Saharan sand: near-parallel, but forking, dying out and starting again.
    // A sum of oriented wave packets does that on its own; a warped sine never forks and always looks drawn.
    name: 'ripple', size: 1, seed: 11, slope: 5.2, height: /* glsl */ `
      vec3 surface(vec2 uv) {
        const float PER = 9.0;                         // cells per tile; one tile is ~3.4 m
        vec2 p = uv * PER, i = floor(p), f = fract(p);
        float h = 0.0, w = 0.0;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
          vec2 o = vec2(x, y), c = pm(i + o, PER);
          for (int k = 0; k < 2; k++) {
            vec4 r = h4(c + float(k) * 37.0);
            vec2 q = f - o - r.xy;
            float ang = (r.z - 0.5) * 0.62;                               // each packet leans a little
            vec2 dir = vec2(cos(ang), sin(ang));
            float freq = 2.55 * (0.9 + 0.22 * r.w);
            float g = exp(-dot(q, q) * 1.05);
            h += g * cos(6.2831853 * (dot(q, dir) * freq + r.w * 7.0));
            w += g * g;
          }
        }
        h /= sqrt(max(w, 1e-3));
        h = h * 0.42;                                                     // about -1..1
        float crest = 1.0 - pow(1.0 - clamp(h * 0.5 + 0.5, 0.0, 1.0), 1.7);  // sharper crests, broad troughs
        float fine = gn(uv * 96.0, 96.0) * 0.05 + gn(uv * 210.0, 210.0) * 0.035;
        return vec3(crest * 0.9 + fine, 0.5 + (crest - 0.5) * 0.45 + fine * 0.6, crest);
      }`,
  },
  {
    // Loose sand: grains, coarser grains sorted into the hollows, soft lumps
    name: 'sand', size: 1, seed: 23, slope: 3.4, height: /* glsl */ `
      vec3 surface(vec2 uv) {
        float lumps = fbmP(uv * 7.0, 7.0, 4) * 0.55;
        vec4 a = cells(uv * 190.0, 190.0, 0.95), b = cells(uv * 74.0 + 0.37, 74.0, 0.95);
        float ga = 1.0 - smoothstep(0.12, 0.55, a.x), gb = (1.0 - smoothstep(0.1, 0.42, b.x)) * step(0.62, h1(b.zw + 3.0));
        float gr = gn(uv * 420.0, 420.0);
        float h = lumps + ga * 0.12 * (0.4 + 0.6 * h1(a.zw)) + gb * 0.24 + gr * 0.05;
        float tone = 0.5 + lumps * 0.16 + (h1(a.zw + 9.0) - 0.5) * 0.34 * ga + (h1(b.zw + 5.0) - 0.62) * 0.75 * gb + gr * 0.1;
        return vec3(h, tone, clamp(gb, 0.0, 1.0));
      }`,
  },
  {
    // Reg: the stone pavement of the gravel plains. Pebbles of several sizes, each with its own outline and
    // tone, lying in sand. Alpha is the height of the stones, so the ground can bury them to any depth.
    name: 'reg', size: 2, seed: 37, slope: 2.3, height: /* glsl */ `
      vec3 layer(vec2 uv, float per, float keep, float big, float squash) {
        vec2 warp = vec2(gn(uv * per * 1.7, per * 1.7), gn(uv * per * 1.7 + 5.3, per * 1.7)) * 0.16;
        vec2 p = uv * per + warp, i = floor(p), f = fract(p);
        float best = -1.0, tone = 0.5, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(x, y), c = pm(i + o, per); vec4 r = h4(c);
          if (r.w > keep) continue;
          vec2 q = f - o - 0.5 - (r.xy - 0.5) * 0.72;
          float a = r.z * 6.2831853, s = big * mix(0.34, 1.0, h1(c + 2.7) * h1(c + 8.1));
          q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q * vec2(1.0, 1.0 + squash * h1(c + 4.4));
          // a worn polygon rather than a disc: the largest of a few slanted edges
          float d = 0.0;
          for (int k = 0; k < 5; k++) { float t = (float(k) + 0.6 * h1(c + float(k) * 1.9)) * 1.2566371; d = max(d, dot(q, vec2(cos(t), sin(t)))); }
          d = mix(d * 1.12, length(q), 0.35) / s;
          float dome = 1.0 - smoothstep(0.62, 1.0, d);
          float top = dome * (0.7 + 0.3 * (1.0 - d * d)) * s;
          if (top > best) { best = top; tone = h1(c + 6.6); id = d; }
        }
        return vec3(max(best, 0.0), tone, id);
      }
      vec3 surface(vec2 uv) {
        vec3 a = layer(uv, 13.0, 0.5, 0.5, 0.7), b = layer(uv + 0.31, 34.0, 0.62, 0.52, 0.6), c = layer(uv + 0.67, 92.0, 0.7, 0.52, 0.4);
        float ha = a.x * 1.0, hb = b.x * 0.46, hc = c.x * 0.2;
        float stone = max(ha, max(hb, hc));
        float tone = stone <= 0.004 ? 0.5 : (ha >= stone ? a.y : hb >= stone ? b.y : c.y);
        float pits = gn(uv * 260.0, 260.0) * 0.5 + gn(uv * 90.0, 90.0) * 0.5;
        float bed = fbmP(uv * 9.0, 9.0, 4) * 0.05 + gn(uv * 330.0, 330.0) * 0.012;
        float h = max(bed, 0.0) + stone + pits * 0.014 * step(0.01, stone);
        return vec3(h, clamp(tone + pits * 0.1, 0.0, 1.0), clamp(stone * 2.2, 0.0, 1.0));
      }`,
  },
  {
    // Sandstone: fine bedding (v runs up the cliff), upright joints that stop and restart at the beds,
    // broken faces, and salt pits gathered in patches. No cellular cracks: rock splits along its own structure.
    name: 'rock', size: 2, seed: 51, slope: 2.5, height: /* glsl */ `
      vec3 surface(vec2 uv) {
        vec2 w = vec2(fbmP(uv * 4.0, 4.0, 5), fbmP(uv * 4.0 + 7.7, 4.0, 5));
        float v = uv.y + w.x * 0.045;
        // laminae of uneven thickness, some proud, some undercut, none of them running the whole way
        float lam = 0.0, a = 0.5, under = 0.0, fr = 7.0;
        for (int k = 0; k < 5; k++) {
          float c = floor(v * fr), t = fract(v * fr), r = h1(vec2(mod(c, fr), float(k) * 3.1));
          float run = 0.55 + 0.45 * gn(vec2(uv.x * 4.0 + r * 9.0, uv.y * 4.0), 4.0);
          float e = 0.1 + 0.05 * float(k);
          lam += a * (r - 0.5) * 2.0 * smoothstep(0.0, e, t) * (1.0 - smoothstep(1.0 - e, 1.0, t)) * run;
          under = max(under, (1.0 - smoothstep(0.0, 0.05 * fr / 7.0, t)) * step(0.62, r) * run * a * 2.0);
          fr *= 2.0; a *= 0.6;
        }
        // upright joints: each bed breaks in its own places
        float bed = floor(v * 7.0), jx = uv.x * 6.0 + w.y * 0.7 + h1(vec2(mod(bed, 7.0), 4.0)) * 6.0;
        float c = mod(floor(jx), 6.0), pos = 0.2 + 0.6 * h1(vec2(c, mod(bed, 7.0) + 1.0));
        float live = smoothstep(0.45, 0.8, h1(vec2(c + 9.0, mod(bed, 7.0))));
        float joint = live * (1.0 - smoothstep(0.006, 0.05, abs(fract(jx) - pos + gn(uv * 32.0, 32.0) * 0.03)));
        // broken faces: angular planes at two sizes
        vec2 q = uv * 9.0 + w * 1.4; float f1 = gn(q, 9.0), f2 = gn(uv * 23.0 + w * 2.0, 23.0);
        float facet = abs(f1) * 0.62 + abs(f2) * 0.3;
        float rough = fbmP(uv * 28.0, 28.0, 6);
        vec4 pit = cells(uv * 44.0, 44.0, 0.95);
        float pits = (1.0 - smoothstep(0.05, 0.42, pit.x)) * smoothstep(0.05, 0.42, fbmP(uv * 5.0 + 3.0, 5.0, 4)) * step(0.4, h1(pit.zw));
        float h = lam * 0.62 + facet * 0.7 + rough * 0.4 - under * 0.35 - joint * 0.55 - pits * 0.26;
        float cav = (1.0 - under * 0.5) * (1.0 - joint * 0.72) * (1.0 - pits * 0.5) * (0.82 + 0.18 * smoothstep(0.0, 0.22, abs(f1)));
        float tone = 0.5 + lam * 0.34 + rough * 0.3 + (facet - 0.2) * 0.3;
        return vec3(h * 0.6, tone, cav);
      }`,
  },
  {
    // Weathered timber: grain along u, raised latewood, checks, a few knots, silvered fibres
    name: 'wood', size: 1, seed: 71, slope: 2.4, height: /* glsl */ `
      vec3 surface(vec2 uv) {
        // plain-sawn figure: growth rings cut lengthwise wander like contour lines and bend round the knots
        vec4 kn = cells(vec2(uv.x * 2.0, uv.y * 2.0), 2.0, 0.6);
        float knot = h1(kn.zw + 2.0) > 0.45 ? kn.x : 9.0, bend = exp(-knot * knot * 90.0);
        float drift = fbmP(vec2(uv.x * 2.0, uv.y * 2.0), 2.0, 4);
        float y = uv.y * 13.0 + drift * 2.6 + exp(-knot * knot * 26.0) * 2.2;
        float ring = abs(fract(y + 0.5 * h1(vec2(floor(y), 3.0))) - 0.32); ring = smoothstep(0.0, 0.34, ring) * (1.0 - smoothstep(0.52, 0.68, ring));
        // fibres run along the board, broken every hand or so
        float fib = 0.0, amp = 0.5;
        for (int o = 0; o < 4; o++) { float f = 48.0 * exp2(float(o)); fib += amp * gn(vec2(uv.x * f * 0.0625 + float(o) * 3.0, uv.y * f), vec2(f * 0.0625, f)); amp *= 0.62; }
        // checks: long dry cracks that open and close along the grain
        float ck = 0.0;
        for (int o = 0; o < 2; o++) { float f = o == 0 ? 16.0 : 32.0; float c = gn(vec2(uv.x * 4.0 + float(o) * 5.0, uv.y * f + drift * 2.0), vec2(4.0, f)); ck = max(ck, (1.0 - smoothstep(0.0, 0.045, abs(c))) * smoothstep(0.2, 0.55, gn(vec2(uv.x * 4.0 + 7.0, uv.y * f * 0.5 + float(o) * 2.0), vec2(4.0, f * 0.5)))); }
        float h = (1.0 - ring) * 0.2 + fib * 0.42 - ck * 0.9 - bend * 0.2;
        return vec3(h * 0.7, 0.5 + fib * 0.36 + (ring - 0.6) * 0.18 - bend * 0.32 - ck * 0.2, 1.0 - ck);
      }`,
  },
  {
    // Weather: R billowing cloud body, G finer edges, B wind-drawn cirrus, A slow large-scale variation
    name: 'sky', size: 1, seed: 97, slope: 0, height: /* glsl */ `
      vec4 raw(vec2 uv) {
        float base = fbmP(uv * 5.0, 5.0, 7);
        float worley = 1.0 - cells(uv * 6.0 + base * 0.6, 6.0, 1.0).x, w2 = 1.0 - cells(uv * 15.0 + base, 15.0, 1.0).x;
        float body = base * 0.75 + 0.5 + (worley * 0.65 + w2 * 0.35 - 0.55) * 0.55;
        float edge = 0.5 + 0.5 * fbmP(uv * 28.0, 28.0, 6);
        vec2 c = vec2(uv.x * 3.0 + fbmP(uv * 4.0, 4.0, 3) * 0.5, uv.y * 22.0 + fbmP(uv * 3.0, 3.0, 4) * 2.6);
        float cirrus = 0.5 + 0.5 * (gn(vec2(c.x * 2.0, c.y), vec2(6.0, 22.0)) * 0.6 + gn(vec2(c.x * 4.0, c.y * 2.0 + 3.0), vec2(12.0, 44.0)) * 0.4 + fbmP(uv * 9.0, 9.0, 5) * 0.8);
        return vec4(body, edge, cirrus, 0.5 + 0.9 * fbmP(uv * 2.0, 2.0, 5));
      }`,
  },
];

export type Maps = { textures: THREE.Texture[]; dispose: () => void };

/** Heights → slopes in the first two channels (Sobel: smoother than a two-tap difference, still one texel sharp). */
const SLOPES = /* glsl */ `
  varying vec2 vUv; uniform sampler2D t; uniform float uPx, uK;
  float H(vec2 o) { return texture(t, vUv + o * uPx).r; }
  void main() {
    vec4 c = texture(t, vUv);
    float dx = (H(vec2(1, 0)) - H(vec2(-1, 0))) * 2.0 + H(vec2(1, 1)) + H(vec2(1, -1)) - H(vec2(-1, 1)) - H(vec2(-1, -1));
    float dy = (H(vec2(0, 1)) - H(vec2(0, -1))) * 2.0 + H(vec2(1, 1)) + H(vec2(-1, 1)) - H(vec2(1, -1)) - H(vec2(-1, -1));
    vec2 s = vec2(dx, dy) * 0.25 * uK;
    s /= sqrt(1.0 + dot(s, s));                 // steep faces saturate softly instead of clipping
    gl_FragColor = vec4(0.5 + 0.5 * s, clamp(c.g, 0.0, 1.0), clamp(c.b, 0.0, 1.0));
  }`;

/**
 * Bake the maps. `size` is the edge in pixels of the standard ones (rock and gravel use twice that), `sky` that of the
 * weather map, which no scan replaces.
 */
export async function bakeMaps(renderer: THREE.WebGLRenderer, size: number, sky = size, pause: Breathe = async () => {}): Promise<Maps> {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(TRI); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const prev = renderer.getRenderTarget();
  const kept: THREE.WebGLRenderTarget[] = [];
  const slots: Record<string, { value: THREE.Texture | null }> = { ripple: U.tRipple, sand: U.tSand, reg: U.tReg, rock: U.tRock, wood: U.tWood, sky: U.tSky };
  const paint = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const jobs = RECIPES.map(r => ({ r, draw: paint(r.slope ? `${NOISE}${r.height} void main() { gl_FragColor = vec4(surface(vUv), 1.0); }` : `${NOISE}${r.height} void main() { gl_FragColor = clamp(raw(vUv), 0.0, 1.0); }`, { uSeed: { value: r.seed } }) }));
  const slopes = paint(SLOPES, { t: { value: null }, uPx: { value: 1 }, uK: { value: 1 } });

  // the driver builds all these programs side by side while the page goes on
  const spot = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  await prepare(renderer, [...jobs.map(j => j.draw), slopes].map(m => new THREE.Mesh(TRI, m)), cam, spot, pause);
  spot.dispose();

  for (const { r, draw } of jobs) {
    const px = Math.min((r.name === 'sky' ? sky : size) * r.size, renderer.capabilities.maxTextureSize);
    const out = new THREE.WebGLRenderTarget(px, px, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso,
    });
    out.texture.name = r.name;
    quad.material = draw;
    if (!r.slope) { renderer.setRenderTarget(out); renderer.render(scene, cam); }
    else {
      const field = new THREE.WebGLRenderTarget(px, px, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      renderer.setRenderTarget(field); renderer.render(scene, cam);
      slopes.uniforms.t.value = field.texture; slopes.uniforms.uPx.value = 1 / px; slopes.uniforms.uK.value = r.slope * px / 1024;
      quad.material = slopes; renderer.setRenderTarget(out); renderer.render(scene, cam);
      field.dispose();
    }
    renderer.setRenderTarget(null);          // resolves the mip chain
    slots[r.name].value = out.texture;
    kept.push(out);
    await pause();
  }
  jobs.forEach(j => j.draw.dispose()); slopes.dispose();
  renderer.setRenderTarget(prev);
  return { textures: kept.map(k => k.texture), dispose: () => kept.forEach(k => k.dispose()) };
}
