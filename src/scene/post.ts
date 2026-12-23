import * as THREE from 'three';
import { prepare, type Breathe } from './prepare';

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
TRI.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(TRI, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/** Areas of the frame that carry text directly on the landscape (see ui/legibility.ts). */
export const ND_MAX = 8;

/** Which parts of the chain run: used by the inspection mode (?post=...) to judge each one on its own. */
export type PostSwitches = { sharpen: boolean; bloom: boolean; shafts: boolean; grain: boolean; vignette: boolean; grade: boolean; nd: boolean };

/**
 * Scene (HDR, multisampled) → highlights-only bloom and light shafts at quarter size → one composite:
 * edge-aware sharpening on the resolved image, exposure, filmic curve, grade, text protection, fine grain, sRGB.
 */
export class Film {
  scene: THREE.WebGLRenderTarget;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private c: THREE.WebGLRenderTarget;     // light shafts, quarter resolution
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private holder = new THREE.Scene();
  private bright; private blur; private comp; private shaft;
  switches: PostSwitches = { sharpen: true, bloom: true, shafts: true, grain: true, vignette: true, grade: true, nd: true };
  readonly grade = {
    uExposure: { value: 1 }, uLift: { value: new THREE.Color() }, uGain: { value: new THREE.Color(1, 1, 1) },
    uSat: { value: 1 }, uContrast: { value: 1.08 }, uBloom: { value: 0.5 }, uTime: { value: 0 }, uGrain: { value: 0.012 },
    uSun: { value: new THREE.Vector2(0.5, 0.5) }, uAura: { value: 0 }, uShafts: { value: 0 }, uShaftColor: { value: new THREE.Color(1, 1, 1) }, uSharp: { value: 0.75 },
    uHeat: { value: 0 }, uHorizonY: { value: 0.5 }, uCap: { value: 1.4 },
    uNd: { value: Array.from({ length: ND_MAX }, () => new THREE.Vector4(0, 0, -9, -9)) },   // centre and half size, in screen units
    uNdT: { value: Array.from({ length: ND_MAX }, () => new THREE.Vector2(1, 0.08)) },         // ceiling (linear luminance), feather
  };

  constructor(private renderer: THREE.WebGLRenderer, w: number, h: number, samples: number) {
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    this.a = new THREE.WebGLRenderTarget(1, 1, opts);
    this.b = new THREE.WebGLRenderTarget(1, 1, opts);
    this.c = new THREE.WebGLRenderTarget(1, 1, opts);
    /* Light shafts: march from each pixel towards the sun through the frame and gather the sky that
       is visible near it (the sky writes alpha 0, everything solid alpha 1), so rock, palms and poles
       cut dark rays into a bright haze. A screen-space stand-in for visibility-weighted in-scattering. */
    this.shaft = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
      float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main() {
        const int N = 32;
        vec2 d = (uSun - vUv) * (0.94 / float(N));
        vec2 uv = vUv + d * h12(gl_FragCoord.xy);
        float decay = 1.0, acc = 0.0;
        for (int i = 0; i < N; i++) {
          vec4 s = texture(tSrc, uv);
          vec2 q = (uv - uSun) * vec2(uAspect, 1.0);
          acc += min(max(dot(s.rgb, vec3(0.3, 0.5, 0.2)) - 0.9, 0.0), 2.0) * clamp(1.0 - s.a, 0.0, 1.0) * exp(-dot(q, q) * 60.0) * decay;   // only the glow round the disc emits
          decay *= 0.94; uv += d;
        }
        gl_FragColor = vec4(vec3(acc * (1.0 / float(N))), 1.0);
      }`, { tSrc: { value: null }, uSun: this.grade.uSun, uAspect: { value: 1.6 } });
    /* Bloom reads exposed light, so it answers to what the eye would call bright: the sun, the fire, a glint. */
    this.bright = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uExposure, uCap; varying vec2 vUv;
      vec3 tap(vec2 o) { vec3 c = min(texture(tSrc, vUv + uTexel * o).rgb * uExposure, vec3(12.0)); return c / (1.0 + max(max(c.r, c.g), c.b) * 0.25); }
      void main() {
        vec3 c = (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.25;
        float l = max(max(c.r, c.g), c.b);
        // alpha carries how bright this part of the picture is; blurred along with the glow, it tells the text filter
        // what a few words' width of country looks like
        float lum = min(dot((texture(tSrc, vUv - uTexel).rgb + texture(tSrc, vUv + uTexel).rgb) * 0.5 * uExposure, vec3(0.2126, 0.7152, 0.0722)), uCap);           // a small sun, or a fire at night, must not make the country round it look bright
        gl_FragColor = vec4(c * smoothstep(0.95, 1.9, l), lum);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uExposure: this.grade.uExposure, uCap: this.grade.uCap });
    this.blur = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main() {
        vec4 c = texture(tSrc, vUv) * 0.227027;
        c += (texture(tSrc, vUv + uDir * 1.3846153) + texture(tSrc, vUv - uDir * 1.3846153)) * 0.3162162;
        c += (texture(tSrc, vUv + uDir * 3.2307692) + texture(tSrc, vUv - uDir * 3.2307692)) * 0.0702703;
        gl_FragColor = c;
      }`, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.comp = pass(/* glsl */ `
      #define ND ${ND_MAX}
      uniform sampler2D tScene, tBloom, tShafts;
      uniform vec2 uTexel; uniform float uAspect, uExposure, uSat, uContrast, uBloom, uTime, uGrain, uShafts, uSharp, uHeat, uHorizonY, uGrade, uVig, uCap, uAura; uniform vec2 uSun;
      uniform vec3 uLift, uGain, uShaftColor; uniform vec4 uNd[ND]; uniform vec2 uNdT[ND];
      varying vec2 vUv;
      const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
      vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      // a reversible squeeze to 0..1, so sharpening weighs edges the way the finished picture shows them
      vec3 squeeze(vec3 c) { c = max(c, vec3(0.0)) * uExposure; return c / (1.0 + max(max(c.r, c.g), c.b)); }
      vec3 release(vec3 c) { return c / max(1.0 - max(max(c.r, c.g), c.b), 0.004); }

      // light → print: contrast around middle grey, a filmic curve that keeps hue in the highlights, then the grade
      vec3 develop(vec3 c) {
        c = 0.18 * pow(max(c, vec3(0.0)) / 0.18, vec3(uContrast));
        float L0 = max(dot(c, LUM), 1e-4);
        c = mix(aces(c), clamp(c * (aces(vec3(L0)).r / L0), 0.0, 1.0), 0.32);
        float l = dot(c, LUM);
        vec3 g = mix(vec3(l), c, uSat);
        g = g * uGain + uLift * (1.0 - g);
        return mix(c, g, uGrade);
      }

      void main() {
        vec2 uv = vUv;
        // midday shimmer: only the thin band of far ground and sky at the horizon wavers, below one or two pixels
        if (uHeat > 0.001) {
          float band = exp(-pow((uv.y - uHorizonY - 0.004) / 0.013, 2.0));
          float w = sin(uv.y * 260.0 - uTime * 3.2 + sin(uv.x * 23.0 + uTime * 0.6) * 1.8) + 0.5 * sin(uv.x * 70.0 + uTime * 2.1);
          uv += vec2(w * 0.5, w * 0.22) * band * uHeat * uTexel;
        }
        vec3 c = squeeze(texture(tScene, uv).rgb);
        if (uSharp > 0.001) {
          /* Robust contrast-adaptive sharpening (after AMD's RCAS): the strength is limited per pixel by how
             much headroom its neighbours leave, so edges gain bite without halos or ringing, and pixels that
             already look like noise are left alone. */
          vec3 n = squeeze(texture(tScene, uv + vec2(0.0, uTexel.y)).rgb), s = squeeze(texture(tScene, uv - vec2(0.0, uTexel.y)).rgb);
          vec3 e = squeeze(texture(tScene, uv + vec2(uTexel.x, 0.0)).rgb), w = squeeze(texture(tScene, uv - vec2(uTexel.x, 0.0)).rgb);
          vec3 mn = min(min(n, s), min(e, w)), mx = max(max(n, s), max(e, w));
          vec3 lo = min(mn, c) / max(4.0 * mx, vec3(1e-4)), hi = (1.0 - max(mx, c)) / min(4.0 * mn - 4.0, vec3(-1e-4));
          vec3 lim = max(-lo, hi);
          float lobe = clamp(max(lim.r, max(lim.g, lim.b)), -0.1875, 0.0) * uSharp;
          float lc = dot(c, LUM), ln = dot(n + s + e + w, LUM) * 0.25;
          float range = max(dot(mx, LUM), lc) - min(dot(mn, LUM), lc);
          lobe *= 1.0 - 0.5 * clamp(abs(ln - lc) / max(range, 1e-4), 0.0, 1.0);
          c = clamp((lobe * (n + s + e + w) + c) / (4.0 * lobe + 1.0), 0.0, 0.9995);
        }
        c = release(c);
        c += texture(tBloom, uv).rgb * uBloom;
        c += uShaftColor * texture(tShafts, uv).r * uShafts * uExposure;
        vec2 d = vUv - 0.5;
        float vig = 1.0 - smoothstep(0.16, 0.62, dot(d, d)) * 0.3 * uVig;
        vec3 light = c;
        c = develop(light) * vig;

        /* Text protection, as a photographer would do it: a graduated filter in front of the lens. It takes light
           away, by stops, from the country around the words, just as much as that country is too bright for them.
           Judged on the local average, not pixel by pixel, so sand keeps its grain and a sky its clouds, as if a
           cloud's shadow lay there; and it fades like a Gaussian, so there is no edge to see. */
        float stops = 0.0, words = 0.0, near = 0.0;           // words: 1 where letters stand, gone a finger's breadth away; near: the same, a hand's breadth
        for (int i = 0; i < ND; i++) {
          vec2 q = max(abs(vUv - uNd[i].xy) - uNd[i].zw, 0.0) * vec2(uAspect, 1.0);
          float s = -log2(uNdT[i].x) * exp(-dot(q, q) / (uNdT[i].y * uNdT[i].y)); s *= s; s *= s; stops += s * s; // where areas meet, very nearly the stronger one, without a crease
          words = max(words, exp(-dot(q, q) / 0.0007)); near = max(near, exp(-dot(q, q) / 0.0085));
        }
        stops = sqrt(sqrt(sqrt(stops)));
        // nobody holds a filter over the sun: its glow stays whole, and gives way gradually as it comes near letters
        vec2 g = (vUv - uSun) * vec2(uAspect, 1.0);
        stops *= 1.0 - 0.9 * uAura * exp(-dot(g, g) / 0.03) * (1.0 - near);
        if (stops > 0.01) {
          /* Every point is judged by the neighbours that are about as bright as itself: the sky beside a rock by
             sky, the rock by rock, the glow round the sun by glow. A plain average would draw a bright rim round
             every mesa and a dark ring round the sun. */
          float here = clamp(dot(light, LUM), 1e-3, uCap), sum = 0.0, mean = 0.0;
          for (int i = 0; i < 9; i++) {
            float a = float(i) * 2.399963, r = 0.0155 * sqrt(float(i));                  // nine taps in a sunflower, 4 % of the height wide
            float t = clamp(texture(tBloom, uv + vec2(cos(a) / uAspect, sin(a)) * r).a, 1e-3, uCap), e = log2(t / here);
            float w = exp(-e * e * 0.9) + 0.004; sum += w; mean += w * t;
          }
          mean /= sum;
          float top = exp2(-stops), base = top * 0.61, was = dot(develop(vec3(mean)), LUM) * vig, k = 1.0;
          // too bright is brought down to a fifth of its lead, not cut level: the sky still brightens towards the sun; and it
          // begins gently, below the limit already, or the eye would find a line where the filter sets in
          float lead = log2(max(was, 1e-4) / base), goal = was * exp2(-0.4 * smoothstep(0.0, 0.7, stops) * (lead + sqrt(lead * lead + 0.5)));
          for (int i = 0; i < 4; i++) { float d = dot(develop(vec3(mean * k)), LUM) * vig; if (d <= goal * 1.005) break; k *= pow(goal / d, 1.15); }
          c = develop(light * k) * vig;
          // what still stands out is rounded off by exposing that point less, not by scaling down a colour the curve has
          // already bleached: a glint or a veiled sun stays gold instead of turning grey
          float L = dot(c, LUM), lim = top * 1.45, q = k;
          if (L > top) {
            float hold = top + (lim - top) * (1.0 - exp(-(L - top) / (lim - top)));
            for (int i = 0; i < 4; i++) { float d = dot(develop(light * q), LUM) * vig; if (d <= hold * 1.02) break; q *= pow(hold / d, 1.25); }
            c = develop(light * q) * vig;
          }
          c = mix(c, vec3(dot(c, LUM)), (1.0 - k) * 0.22);                  // stopping down deepens colour; give some of that back
          // like the tobacco filters of old Westerns: until sundown a warm sky deepens towards amber as it darkens, instead of greying; a blue one stays blue
          float keep = dot(c, LUM), cool = smoothstep(-0.12, 0.16, (c.b - c.r) / max(max(c.r, c.g), max(c.b, 1e-4)));
          c *= pow(vec3(1.757, 0.842, 0.33), vec3((1.0 - k) * 0.34 * (1.0 - cool) * smoothstep(1.15, 1.4, uCap)));
          c *= keep / max(dot(c, LUM), 1e-4);
          // things that shine by themselves, clear of the letters: the sun by day may be as bright as it is, and a flame at
          // night is always brighter than what it lights: orange climbs through yellow to white
          vec3 hue = light / max(max(light.r, light.g), max(light.b, 1e-4));
          float raw = dot(light, LUM), day = smoothstep(0.7, 1.3, uCap), sun = smoothstep(uCap * 1.15, uCap * 2.6, raw) * day * (1.0 - words), flame = smoothstep(uCap * 1.8, uCap * 4.3, raw) * (1.0 - day);
          float b = mix(min(top * 3.4, 0.95), 0.98, sun) * vig, has = dot(hue, LUM), want = mix(min(dot(c, LUM) * 1.2 / b, 0.97), 0.91, sun);
          vec3 own = b * pow(hue, vec3(want > has ? log(want) / log(has) : 1.0));
          c = mix(c, own, max(sun, flame) * smoothstep(0.0, 0.3, 1.0 - k));
        }
        c = toSRGB(clamp(c, 0.0, 1.0));
        // grain: one pixel wide, at film cadence, strongest in the mid-tones, gone in deep shadow and highlights
        vec2 cell = gl_FragCoord.xy + floor(uTime * 12.0) * vec2(37.0, 17.0);
        float t = h12(cell) + h12(cell + 71.7) - 1.0, m = dot(c, LUM);
        c += t * uGrain * (0.35 + 2.6 * m * (1.0 - m));
        gl_FragColor = vec4(c, 1.0);
      }`, { tScene: { value: null }, tBloom: { value: null }, tShafts: { value: null }, uTexel: { value: new THREE.Vector2() }, uAspect: { value: 1.6 }, uGrade: { value: 1 }, uVig: { value: 1 }, ...this.grade });
    this.holder.add(this.bright.mesh, this.blur.mesh, this.comp.mesh, this.shaft.mesh);
    this.setSize(w, h);
  }

  /** Multisampling, for another tier; the picture itself is made anew by the next frame. */
  set samples(n: number) { if (this.scene.samples !== n) { this.scene.samples = n; this.scene.dispose(); } }

  setSize(w: number, h: number) {
    this.scene.setSize(w, h);
    // the glow and the shafts are soft by nature: a fixed small size keeps their look and cost the same everywhere
    const k = Math.min(1 / 3, 480 / Math.max(w, h));
    const bw = Math.max(1, Math.round(w * k)), bh = Math.max(1, Math.round(h * k));
    this.a.setSize(bw, bh); this.b.setSize(bw, bh); this.c.setSize(bw, bh);
    this.shaft.mat.uniforms.uAspect.value = this.comp.mat.uniforms.uAspect.value = w / Math.max(1, h);
    (this.bright.mat.uniforms.uTexel.value as THREE.Vector2).set(0.5 / bw, 0.5 / bh);
    (this.comp.mat.uniforms.uTexel.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  /** Build the passes' programs in the background: three draw into small targets, the last one on the screen. */
  async prepare(breathe?: Breathe) {
    await prepare(this.renderer, [this.comp.mesh], this.cam, null, breathe);
    await prepare(this.renderer, [this.bright.mesh, this.blur.mesh, this.shaft.mesh], this.cam, this.a, breathe);
  }

  /** Every target's size, for the consistency check in the tests. */
  get sizes() { return { scene: [this.scene.width, this.scene.height], bloom: [this.a.width, this.a.height], shafts: [this.c.width, this.c.height], samples: this.scene.samples }; }

  private draw(m: { mesh: THREE.Mesh }, target: THREE.WebGLRenderTarget | null) {
    for (const c of this.holder.children) c.visible = c === m.mesh;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.holder, this.cam);
  }

  render() {
    const g = this.grade, on = this.switches, keep = { b: g.uBloom.value, s: g.uShafts.value, k: g.uSharp.value, r: g.uGrain.value, n: g.uNdT.value.map(v => v.x) };
    if (!on.bloom) g.uBloom.value = 0;
    if (!on.shafts) g.uShafts.value = 0;
    if (!on.sharpen) g.uSharp.value = 0;
    if (!on.grain) g.uGrain.value = 0;
    if (!on.nd) g.uNdT.value.forEach(v => { v.x = 1; });
    this.comp.mat.uniforms.uGrade.value = on.grade ? 1 : 0;
    this.comp.mat.uniforms.uVig.value = on.vignette ? 1 : 0;
    this.bright.mat.uniforms.tSrc.value = this.scene.texture;
    this.draw(this.bright, this.a);
    const bw = this.a.width, bh = this.a.height;
    for (let i = 0; i < 2; i++) {
      this.blur.mat.uniforms.tSrc.value = this.a.texture;
      (this.blur.mat.uniforms.uDir.value as THREE.Vector2).set((1 + i) / bw, 0);
      this.draw(this.blur, this.b);
      this.blur.mat.uniforms.tSrc.value = this.b.texture;
      (this.blur.mat.uniforms.uDir.value as THREE.Vector2).set(0, (1 + i) / bh);
      this.draw(this.blur, this.a);
    }
    if (g.uShafts.value > 0.001) {
      this.shaft.mat.uniforms.tSrc.value = this.scene.texture;
      this.draw(this.shaft, this.c);
    }
    this.comp.mat.uniforms.tScene.value = this.scene.texture;
    this.comp.mat.uniforms.tBloom.value = this.a.texture;
    this.comp.mat.uniforms.tShafts.value = this.c.texture;
    this.draw(this.comp, null);
    g.uBloom.value = keep.b; g.uShafts.value = keep.s; g.uSharp.value = keep.k; g.uGrain.value = keep.r; g.uNdT.value.forEach((v, i) => { v.x = keep.n[i]; });
  }

  dispose() {
    this.scene.dispose(); this.a.dispose(); this.b.dispose(); this.c.dispose();
    for (const m of [this.bright, this.blur, this.comp, this.shaft]) m.mat.dispose();
  }
}
