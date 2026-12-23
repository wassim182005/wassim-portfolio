import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';
import type { Flora, Kind, Splat, Stand } from './shapes/plants';
import { unpack } from './shapes/pack';
import { view, Sides } from './patchwork';
import { LAYER } from './layers';
import { Row } from './rows';

/**
 * Plants and stones along the ride, drawn as crowds. Each frame, every camera gets a list of the ones it can see, each
 * at the detail its distance deserves: the picture, the two shadow maps and the pond's mirror have lists of their own.
 * Nothing stands in a list that is behind the rider, out of reach or left out on this device.
 */

/* ---------------- material ---------------- */

type Look = { a: string; b: string; c: string; wind: number; trans: number; swap: number; reach: number; fade: number; thin: [number, number] };
const KIND: Record<Kind, Look> = {
  // a, b: the range of colours between plants; c: dry tips and bark; swap: metres at which the close version takes over;
  // reach: how far away the last of them stands, fade: from which share of that on they are thinned out, one by one;
  // thin: half the width of a usual blade or leaf, close and far version, metres
  tuft: { a: '#cdb277', b: '#97935a', c: '#e0cc98', wind: 0.2, trans: 0.45, swap: 34, reach: 520, fade: 0.55, thin: [0.011, 0.02] },
  shrub: { a: '#7d8159', b: '#a1976a', c: '#6d5642', wind: 0.045, trans: 0.4, swap: 40, reach: 900, fade: 0.6, thin: [0.0095, 0.034] },
  acacia: { a: '#5f6b3c', b: '#7b7646', c: '#5b4534', wind: 0.07, trans: 0.45, swap: 95, reach: 1700, fade: 0.8, thin: [0.034, 0.13] },
  stone: { a: '#6d4f3a', b: '#b08a63', c: '#3d2d25', wind: 0, trans: 0, swap: 0, reach: 4000, fade: 1, thin: [1, 1] },
  pebble: { a: '#7a5b45', b: '#bd9c76', c: '#43322a', wind: 0, trans: 0, swap: 0, reach: 44, fade: 0.6, thin: [1, 1] },
};
/** Stones are judged by their size in the picture instead: pixels from which on the fine and the middling shape are worth it, and below which none is. */
const STONE_PX = [58, 20, 2.2];

/** `level` 0: the close version, 1: the far one, whose blades are fewer and broader. */
function floraMaterial(kind: Kind, level: 0 | 1): THREE.ShaderMaterial {
  const k = KIND[kind], rock = kind === 'stone' || kind === 'pebble';
  return new THREE.ShaderMaterial({
    side: rock ? THREE.FrontSide : THREE.DoubleSide,
    defines: rock ? { ROCK: '' } : {},
    uniforms: { ...U, uA: { value: new THREE.Color(k.a) }, uB: { value: new THREE.Color(k.b) }, uC: { value: new THREE.Color(k.c) }, uWindAmt: { value: k.wind }, uTrans: { value: k.trans }, uThin: { value: k.thin[level] } },
    vertexShader: /* glsl */ `
      uniform float uTime, uWindAmt, uThin; uniform vec3 uWind; uniform vec2 uRes;
      attribute float aBend, aTone, aWood; attribute vec3 aSide, aRun;
      varying vec3 vWorld, vNormal, vBase; varying float vBend, vSeed, vTone, vWood;
      void main() {
        vec4 base = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec4 p = instanceMatrix * vec4(position, 1.0);
        float seed = fract(sin(dot(base.xz, vec2(12.9898, 78.233))) * 43758.5453);
        // wind: a slow sway, plus gusts that travel across the plain
        float gust = 0.5 + 0.5 * sin(uTime * 0.7 - dot(base.xz, vec2(0.055, 0.037)));
        gust *= gust;
        float sway = sin(uTime * (1.5 + seed) + seed * 6.28 + aTone * 2.4) * (0.35 + 0.65 * gust) + gust * 0.8;
        p.xz += uWind.xz * aBend * aBend * uWindAmt * uWind.y * sway;
        #ifndef ROCK
          // No blade or twig gets thinner than a pixel, or it would break into dots. Blades widened that way are
          // thinned out by as much, so a plant far off is as dense as it should be.
          float halfPx = (projectionMatrix * viewMatrix * p).w / (projectionMatrix[1][1] * uRes.y);
          vec3 off = mat3(instanceMatrix) * aSide; float wide = length(off);
          if (dot(aRun, aRun) > 0.0) {               // a flat blade: what counts is the width the camera sees of it
            vec3 across = cross(mat3(instanceMatrix) * aRun, cameraPosition - p.xyz); float l = length(across);
            if (l > 1e-4 && wide > 1e-5) { across /= l; float seen = dot(off, across); p.xyz += across * (seen < 0.0 ? -1.0 : 1.0) * max(halfPx - abs(seen), 0.0); }
          } else if (wide > 1e-5) p.xyz += off * max(halfPx / wide - 1.0, 0.0);
          if (aWood < 0.5 && fract(aTone * 13.7 + 0.31) > max(uThin * length(instanceMatrix[1].xyz) / halfPx, 0.3)) p = base;
        #endif
        vWorld = p.xyz; vBase = base.xyz; vNormal = normalize(mat3(instanceMatrix) * normal);
        vBend = aBend; vSeed = seed; vTone = aTone; vWood = aWood;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uA, uB, uC; uniform float uTrans;
      varying vec3 vWorld, vNormal, vBase; varying float vBend, vSeed, vTone, vWood;
      void main() {
        vec3 n = normalize(vNormal), V = normalize(cameraPosition - vWorld);
        #ifdef ROCK
          vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
          vec3 q = (vWorld - vBase) * 0.9 + vSeed * 7.0;
          vec4 a = texture(tRock, q.zy), b = texture(tRock, q.xy + 0.37), t = texture(tRock, q.xz + 0.6);
          vec2 sx = slopeOf(a), sz = slopeOf(b), sy = slopeOf(t);
          float tone = a.b * w.x + b.b * w.z + t.b * w.y, cav = a.a * w.x + b.a * w.z + t.a * w.y;
          vec3 alb = mix(uA, uB, vSeed);
          alb = mix(alb, uC, smoothstep(0.35, 0.85, fract(vSeed * 7.3)) * smoothstep(-0.1, 0.7, n.y) * 0.85);    // varnish darkens the exposed top
          alb *= (0.5 + 1.0 * tone) * mix(0.55, 1.0, cav);
          float lift = clamp((vWorld.y - vBase.y) * 5.0, 0.0, 1.0);
          alb = mix(vec3(0.6, 0.42, 0.26) * (0.6 + 0.8 * tone), alb, 0.35 + 0.65 * lift);                         // dust where it meets the sand
          n = normalize(n - (vec3(0.0, sx.y, sx.x) * w.x + vec3(sz.x, sz.y, 0.0) * w.z + vec3(sy.x, 0.0, sy.y) * w.y) * 0.7);
          float vis = sunVis(vBase.xz), ao = mix(0.5, 1.0, lift) * mix(0.8, 1.0, cav) * aoAt(vBase.xz);
          vec3 col = lightSurface(alb, n, vWorld, vis, ao);
          col += uKeyColor * uKeyI * vis * pow(max(dot(n, normalize(uKeyDir + V)), 0.0), 30.0) * 0.12;
        #else
          if (vWood > 0.5 && !gl_FrontFacing) n = -n;
          vec3 leaf = mix(uA, uB, clamp(vSeed * 0.7 + vTone * 0.3, 0.0, 1.0));
          leaf = mix(leaf, uC, smoothstep(0.55, 1.0, vTone) * 0.5 * step(vWood, 0.5));
          vec3 alb = mix(leaf * (0.72 + 0.56 * vTone), uC * (0.6 + 0.7 * vTone), vWood);
          float vis = sunVis(vBase.xz), ao = mix(0.42, 1.0, smoothstep(0.0, 0.75, vBend)) * aoAt(vBase.xz);
          vec3 col = lightSurface(alb, n, vWorld, vis, ao);
          // light through thin leaves and blades when the sun is behind them
          float back = pow(max(dot(-V, uKeyDir), 0.0), 3.0);
          col += alb * uKeyColor * uKeyI * back * uTrans * vis * castSeen * (0.4 + 0.6 * vBend) * (1.0 - vWood);
        #endif
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
  });
}

/** For each kind the material of its close and of its far version. */
export type FloraLooks = Record<Kind, [THREE.ShaderMaterial, THREE.ShaderMaterial]>;
export function floraLooks(): FloraLooks {
  return Object.fromEntries((Object.keys(KIND) as Kind[]).map(k => { const close = floraMaterial(k, 0); return [k, [close, k === 'stone' || k === 'pebble' ? close : floraMaterial(k, 1)]]; })) as FloraLooks;
}

/* ---------------- the crowd ---------------- */

type Shown = 'main' | 'near' | 'far' | 'mirror';
/** Which of its shapes a kind shows in each list; -1: the one the picture shows. */
const LEVEL: Record<Exclude<Shown, 'main'>, Record<Kind, number>> = {
  near: { tuft: -1, shrub: -1, acacia: -1, stone: -1, pebble: 0 },
  far: { tuft: 1, shrub: 1, acacia: 1, stone: -1, pebble: 9 },                                     // a pebble throws no shadow anybody could see from there
  mirror: { tuft: 9, shrub: 1, acacia: 1, stone: 2, pebble: 9 },
};

export class Crowd {
  readonly group = new THREE.Group();
  /** How many of them there are on this device, 1 = all; and how early they turn simple, 1 = as late as possible. */
  density = 1; detail = 1;
  private rows: { s: Stand; at: Record<Shown, Row[]> }[] = [];
  private shapes = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material }>();
  private sides = new Sides();
  private was = new Map<Shown, string>();

  constructor(private f: Flora, looks: FloraLooks, mirror: boolean) {
    for (const [kind, all] of Object.entries(f.shapes) as [Kind, Flora['shapes'][Kind]][])
      all.forEach((levels, v) => levels.forEach((p, k) => this.shapes.set(`${kind}${v}.${k}`, { geo: unpack(p, kind === 'stone' && k === 0), mat: looks[kind][k ? 1 : 0] })));
    for (const s of f.stands) {
      const levels = f.shapes[s.kind][s.v].length, row = (layer: number, k: number) => { const { geo, mat } = this.shapes.get(`${s.kind}${s.v}.${k}`)!; const r = new Row(geo, mat, layer); this.group.add(r.mesh); return r; };
      const list = (shown: Exclude<Shown, 'main'>, layer: number) => Array.from({ length: levels }, (_, k) => { const only = LEVEL[shown][s.kind]; return only < 0 || only === k ? row(layer, k) : (null as unknown as Row); });
      this.rows.push({ s, at: { main: Array.from({ length: levels }, (_, k) => row(0, k)), near: list('near', LAYER.near), far: list('far', LAYER.far), mirror: mirror ? list('mirror', LAYER.mirror) : [] } });
    }
  }

  /** The soft shadows under those that are there (lightmaps.ts). */
  splats(): Splat[] { const a = this.f.splats, out: Splat[] = []; for (let i = 0; i < a.length; i += 5) if (a[i + 4] < this.density) out.push({ x: a[i], z: a[i + 1], r: a[i + 2], s: a[i + 3] }); return out; }

  /** Scanned stones take over from the drawn ones (dressing.ts). `level`: which of its shapes to replace. */
  replace(v: number, level: number, geo: THREE.BufferGeometry, mat: THREE.Material) {
    for (const { s, at } of this.rows) if (s.kind === 'stone' && s.v === v) for (const list of Object.values(at)) if (list[level]) { const m = list[level].mesh; m.geometry = geo; m.material = mat; m.userData.scan = true; }
    this.was.clear();
  }
  /** The drawn stone's own shape, to fit a scanned one to its size. */
  stone(v: number) { return this.shapes.get(`stone${v}.0`)?.geo ?? null; }

  /**
   * Make one camera's list. `cam` is what the list is for; distances count from the visitor's eye.
   * `water`: height of the mirror, for which the picture's own camera sees everything upside down.
   */
  fill(shown: Shown, cam: THREE.Camera, water = 0) {
    const { eye, sharp } = view, sides = this.sides.from(cam), e = cam.matrixWorld.elements;
    const key = `${e[12].toFixed(1)},${e[13].toFixed(1)},${e[14].toFixed(1)},${e[8].toFixed(3)},${e[9].toFixed(3)},${e[10].toFixed(3)},${(cam as THREE.PerspectiveCamera).fov ?? 0},${cam.projectionMatrix.elements[8].toFixed(3)},${eye.x.toFixed(1)},${eye.z.toFixed(1)},${this.density},${this.detail}`;
    if (this.was.get(shown) === key) return;
    this.was.set(shown, key);
    // how far along the ride this camera can see at all
    const span = this.span(cam);
    for (const { s, at } of this.rows) {
      const rows = at[shown]; if (!rows.length) continue;
      const k = KIND[s.kind], stone = s.kind === 'stone', only = shown === 'main' ? -1 : LEVEL[shown][s.kind], last = rows.length - 1;
      if (only > last) continue;
      const reach = shown === 'mirror' ? Math.min(k.reach, s.kind === 'acacia' ? 900 : 300) : k.reach, swap = k.swap * this.detail, fine = STONE_PX[0] / this.detail, coarse = STONE_PX[1] / this.detail;
      const z0 = Math.min(eye.z + reach, eye.z + span[0] * reach, span[2]) + 8, z1 = Math.max(eye.z - reach, eye.z + span[1] * reach, span[3]) - 8;
      // the list is sorted along the ride, from the start (high z) to the end
      let i = 0, hi = s.n; while (i < hi) { const mid = (i + hi) >> 1; if (s.at[mid * 4 + 2] > z0) i = mid + 1; else hi = mid; }
      for (; i < s.n; i++) {
        const o = i * 4, z = s.at[o + 2]; if (z < z1) break;
        const rank = s.rank[i]; if (rank >= this.density) continue;
        const x = s.at[o], y = s.at[o + 1], r = s.at[o + 3], d = Math.sqrt((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2);
        if (d > reach * (1 - (1 - k.fade) * rank)) continue;
        const px = (2 * r * sharp) / Math.max(0.1, d); if (stone && px < STONE_PX[2]) continue;
        if (!sides.sees(x, water ? 2 * water - y : y, z, r + 0.3 + d * 0.004)) continue;            // a little room, so small turns need no new list
        const level = only >= 0 ? only : Math.min(last, stone ? (px >= fine ? 0 : px >= coarse ? 1 : 2) : last && d > swap * (0.86 + 0.28 * rank) ? 1 : 0);
        rows[level]?.push(s.m, i);
      }
      for (const row of rows) row?.done();
    }
  }

  private ray = new THREE.Vector3(); private box = [0, 0, Infinity, -Infinity];
  /** What a camera's picture spans along the ride: per metre of distance from the eye (perspective), or outright (the shadow maps). */
  private span(cam: THREE.Camera): number[] {
    const b = this.box, p = this.ray;
    if ((cam as THREE.OrthographicCamera).isOrthographicCamera) {
      b[0] = Infinity; b[1] = -Infinity; b[2] = -Infinity; b[3] = Infinity;
      for (let k = 0; k < 8; k++) { p.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1).applyMatrix4(cam.projectionMatrixInverse).applyMatrix4(cam.matrixWorld); b[2] = Math.max(b[2], p.z); b[3] = Math.min(b[3], p.z); }
      return b;
    }
    b[0] = 0; b[1] = 0; b[2] = Infinity; b[3] = -Infinity;
    const o = cam.matrixWorld.elements; let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < 4; k++) {
      p.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, 0.5).applyMatrix4(cam.projectionMatrixInverse).applyMatrix4(cam.matrixWorld);
      const x = p.x - o[12], y = p.y - o[13], z = p.z - o[14], l = Math.hypot(x, y, z); mx += x / l; my += y / l; mz += z / l;
      b[0] = Math.max(b[0], z / l); b[1] = Math.min(b[1], z / l);
    }
    const bulge = 0.95 * Math.hypot(mx, my, mz) / 4;                                                // between the corners a picture reaches a little further than at them
    b[0] = Math.min(1, b[0] / bulge); b[1] = Math.max(-1, b[1] / bulge);
    return b;
  }

  dispose() { for (const { at } of this.rows) for (const list of Object.values(at)) for (const row of list) row?.mesh.dispose(); this.shapes.forEach(({ geo, mat }) => { geo.dispose(); mat.dispose(); }); }
}
