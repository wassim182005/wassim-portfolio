import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { U, GLSL_COMMON } from './shaders';
import { SITES } from './layout';
import { castShadow, LAYER } from './layers';
import { Patchwork, view } from './patchwork';
import { Things } from './rows';
import { WATER_LEVEL, type Part } from './shapes/kit';
import type { Sign } from './shapes/letters';
import { unpack } from './shapes/pack';
import { shore, type JackPart, type OilField, type Telegraph } from './shapes/props';

/** What people have built along the ride: the materials it wears, and how the shapes from the workshop are put up. */

/** Vertex-coloured props, lit like the land: key light, terrain shadow, occlusion, fire, fog. */
function litMaterial(opts: { sway?: number; trans?: number; instanced?: boolean } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...U, uSway: { value: opts.sway ?? 0 }, uTrans: { value: opts.trans ?? 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uSway; uniform vec3 uWind;
      attribute float aBend; attribute float aMat; attribute vec3 aAxis;
      varying vec3 vWorld; varying vec3 vNormal; varying vec3 vColor; varying float vBend; varying vec3 vRoot;
      varying float vMat, vLocalZ; varying vec3 vAxis;
      void main() {
        vec4 p = vec4(position, 1.0); vLocalZ = position.z;
        vec3 nrm = normal;
        vec3 ax = aAxis;
        ${opts.instanced ? 'p = instanceMatrix * p; nrm = mat3(instanceMatrix) * nrm; ax = mat3(instanceMatrix) * ax; vRoot = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;' : 'vRoot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;'}
        vMat = aMat; vAxis = mat3(modelMatrix) * ax;
        p = modelMatrix * p;
        float b = aBend * aBend;
        float ph = uTime * 1.1 + dot(p.xz, vec2(0.13, 0.09));
        p.xz += uWind.xz * uWind.y * uSway * b * (0.55 + 0.45 * sin(ph)) ;
        p.y -= uSway * b * 0.15 * (0.5 + 0.5 * sin(ph * 1.7));
        vWorld = p.xyz; vNormal = normalize(mat3(modelMatrix) * nrm); vColor = color; vBend = aBend;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uTrans, uSign;
      varying vec3 vWorld; varying vec3 vNormal; varying vec3 vColor; varying float vBend; varying vec3 vRoot;
      varying float vMat, vLocalZ; varying vec3 vAxis;
      /* Hand-woven wool in the manner of the flat-weaves of southern Algeria: stepped lozenges, teeth and bands in
         madder red, undyed cream, black goat hair and ochre. q: place on the cloth in metres; w: what a pixel covers.
         0 the rug, 1 the rolled blanket, 2 the saddle blanket, 3 loose warp ends. */
      const vec3 MADDER = vec3(0.17, 0.032, 0.02), CREAM = vec3(0.55, 0.43, 0.28), GOAT = vec3(0.022, 0.015, 0.012), OCHRE = vec3(0.4, 0.19, 0.062);
      float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
      float under(float x, float e, float w) { return 1.0 - smoothstep(e - w, e + w, x); }
      vec3 weave(vec2 q, float piece, vec2 w) {
        if (piece > 2.5) return CREAM;
        vec3 c = MADDER;
        if (piece > 1.5) {
          float x = 0.48 - abs(q.x - 0.48);
          c = mix(c, CREAM, band(x, 0.09, 0.18, w.x)); return mix(c, GOAT, band(x, 0.11, 0.16, w.x));
        }
        if (piece > 0.5) {
          float x = abs(q.x - 0.64);
          c = mix(c, OCHRE, under(x, 0.075, w.x)); c = mix(c, GOAT, band(x, 0.075, 0.1, w.x)); c = mix(c, CREAM, band(x, 0.1, 0.15, w.x)); c = mix(c, GOAT, band(x, 0.15, 0.175, w.x));
          c = mix(c, GOAT, band(x, 0.4, 0.5, w.x)); return mix(c, CREAM, band(x, 0.425, 0.475, w.x));
        }
        float x = abs(q.x - 0.775);
        vec2 L = vec2(x, abs(fract(q.y / 0.35) - 0.5) * 0.35), S = mix((floor(L / 0.0205) + 0.5) * 0.0205, L, smoothstep(vec2(0.005), vec2(0.016), w));
        float d = S.x * 0.72 + S.y, e = w.x * 0.72 + w.y;
        c = mix(c, GOAT, under(d, 0.172, e)); c = mix(c, CREAM, under(d, 0.151, e)); c = mix(c, GOAT, under(d, 0.108, e)); c = mix(c, OCHRE, under(d, 0.088, e)); c = mix(c, MADDER, under(d, 0.045, e));
        float saw = abs(fract(q.y / 0.075) - 0.5) * 2.0, zig = abs(fract(q.y / 0.15) - 0.5) * 2.0;
        c = mix(c, CREAM, smoothstep(0.27 - w.x, 0.27 + w.x, x)); c = mix(c, GOAT, band(x, 0.27, 0.293 + 0.05 * saw, w.x + w.y));
        c = mix(c, GOAT, band(x, 0.352, 0.368, w.x)); c = mix(c, OCHRE, smoothstep(0.368 - w.x, 0.368 + w.x, x));
        c = mix(c, GOAT, under(abs(x - 0.389 - 0.06 * zig), 0.017, w.x + w.y)); c = mix(c, CREAM, under(abs(x - 0.389 - 0.06 * zig), 0.009, w.x + w.y));
        c = mix(c, GOAT, band(x, 0.47, 0.487, w.x)); c = mix(c, MADDER, smoothstep(0.487 - w.x, 0.487 + w.x, x));
        float s = abs(x - 0.553) + abs(fract(q.y / 0.175) - 0.5) * 0.175;
        c = mix(c, CREAM, under(s, 0.046, w.x + w.y)); c = mix(c, GOAT, under(s, 0.023, w.x + w.y));
        c = mix(c, CREAM, band(x, 0.62, 0.668, w.x)); c = mix(c, GOAT, band(x, 0.633, 0.655, w.x));
        return mix(c, GOAT, smoothstep(0.755 - w.x, 0.755 + w.x, x));
      }
      void main() {
        vec2 onePx = fwidth(vColor.xy) * 0.6 + 0.0004;
        // the sign's boards and rim are timber and steel that lamps shine on; painted boards show less of their grain
        float kind = vMat, lit = 0.0, paint = 0.0;
        bool logged = kind > 10.5; if (logged) kind = 2.0;
        bool wool = kind > 9.5;
        if (wool) kind = 0.0; else if (kind > 8.5) { paint = 1.0; kind = 2.0; } else if (kind > 7.5) { lit = 0.4; kind = 4.0; } else if (kind > 6.5) { lit = 1.0; paint = 1.0; kind = 2.0; }
        vec3 n = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(n, V) < 0.0) n = -n;
        vec3 alb = vColor * (0.9 + 0.2 * vnoise(vWorld.xz * 2.0 + vWorld.y * 1.3));
        float cav = 1.0, rust = 0.0;
        if (wool) {
          vec2 q = vColor.xy; float seen = 1.0 - smoothstep(0.0012, 0.006, max(onePx.x, onePx.y));
          float yarn = mix(0.5, vnoise(q * vec2(300.0, 46.0)) * 0.6 + vnoise(q * vec2(90.0, 300.0)) * 0.4, seen);
          alb = weave(q, vColor.z, onePx) * (0.62 + 0.76 * yarn) * (0.8 + 0.4 * vnoise(q * vec2(7.0, 1.7) + vColor.z * 13.0));   // uneven yarn, and dye that took differently from skein to skein
          n = normalize(n + vec3(vnoise(vWorld.xz * 95.0) - 0.5, 0.0, vnoise(vWorld.zx * 95.0 + 9.0) - 0.5) * 0.5 * seen);
          if (vColor.z < 0.5) {       // sand has blown onto the rug, most along its edges
            vec2 rim = min(q, vec2(1.55, 1.05) - q);
            float lay = texture(tSky, vWorld.xz * 0.33).r * 0.55 + texture(tSand, vWorld.xz * 0.8).b * 0.45 + 0.3 * exp(-min(rim.x, rim.y) * 22.0);
            alb = mix(alb, vec3(0.6, 0.39, 0.22) * (0.6 + 0.8 * texture(tSand, vWorld.xz * 0.9).b), smoothstep(0.52, 0.78, lay) * 0.75);
          }
        }
        if (kind > 4.5 && kind < 5.5) {
          // sun-dried mud: hand-smoothed plaster, straw and grit, rain channels, bricks showing where it fell away
          vec2 q = vec2(abs(n.x) > abs(n.z) ? vWorld.z : vWorld.x, vWorld.y);
          vec4 g = texture(tSand, q * 0.55), big = texture(tSky, q * vec2(0.11, 0.045)), run = texture(tSky, vec2(q.x * 0.42, q.y * 0.035) + 0.3);
          float bare = smoothstep(0.6, 0.72, big.r * 0.6 + big.g * 0.4 + (1.0 - smoothstep(0.0, 1.4, vWorld.y - vRoot.y)) * 0.12);
          vec2 br = vec2(q.x / 0.36 + 0.5 * mod(floor(q.y / 0.14), 2.0), q.y / 0.14), bf = abs(fract(br) - 0.5) * 2.0;
          float joint = max(smoothstep(0.82, 0.96, bf.x), smoothstep(0.7, 0.92, bf.y)) * bare;
          alb = vColor * (0.6 + 0.75 * g.b) * (0.8 + 0.4 * big.a) * (1.0 - 0.32 * smoothstep(0.52, 0.8, run.b)) * mix(1.0, 0.78 + 0.35 * hash12(floor(br)), bare) * (1.0 - joint * 0.45);
          vec2 sl = slopeOf(g) * 0.5; vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4));
          n = normalize(n - tx * sl.x - vec3(0.0, 1.0, 0.0) * sl.y);
          cav = 1.0 - joint * 0.3;
        } else if (kind > 3.5 && kind < 4.5) {
          // painted steel left in the desert: rust runs down from seams, sand scours the paint, dust settles
          vec2 q = vec2(vWorld.x + vWorld.z, vWorld.y);
          float runs = texture(tSky, vec2(q.y * 0.055, q.x * 0.31)).b, spots = texture(tRock, q * 0.42).b, grit = texture(tSand, q * 0.7).b;
          rust = smoothstep(0.56, 0.78, runs * 0.55 + spots * 0.5 + (0.5 - clamp((vWorld.y - vRoot.y) * 0.12, 0.0, 0.5)) * 0.22);
          alb *= 0.78 + 0.44 * grit;
          alb = mix(alb, mix(vec3(0.17, 0.062, 0.026), vec3(0.42, 0.18, 0.07), grit), rust * 0.85);
          alb = mix(alb, vec3(0.56, 0.39, 0.24), smoothstep(0.55, 1.0, n.y) * 0.42 + (1.0 - smoothstep(0.0, 1.6, vWorld.y - vRoot.y)) * 0.3);
        } else if (kind > 1.5 && kind < 2.5) {
          // weathered timber: grain along the board, raised latewood, dark checks, silvered where it faces the sky
          vec3 ax = normalize(vAxis + vec3(1e-4)), sd = normalize(cross(ax, n) + vec3(1e-4));
          float along = dot(vWorld, ax), across = logged ? vBend : dot(vWorld, sd);                       // on a round log the way round it, on a board the place on its face
          float tag = length(vAxis); vec2 id = fract(vec2(tag * 17.31, tag * 7.17));
          vec2 wt = 1.0 / vec2(uTile[4], uTile[5]);
          vec4 w = texture(tWood, vec2(along, across) * wt + id), w2 = texture(tWood, vec2(along, across) * wt * 0.31 + id.yx + 0.3);
          vec2 s = slopeOf(w) * 0.75 + slopeOf(w2) * 0.3;
          float grain = (0.62 + 1.05 * w.b) * (0.8 + 0.5 * w2.b) * mix(0.42, 1.0, w.a);
          // old paint: it lies over the grain, chalks in the sun, and has let go along the checks and board ends
          // (its own noise, not the timber map's brightness, which differs between the full and the light set)
          float flake = vnoise(vec2(along * 1.2, vWorld.y * 5.5) + id * 40.0) * 0.58 + vnoise(vec2(along * 4.7, vWorld.y * 24.0) + id * 17.0) * 0.42;
          flake += (vnoise(vWorld.xy * 0.9 + vWorld.z * 0.9 + 7.0) - 0.5) * 0.34 + (0.5 - w2.b) * 0.16;      // it goes in patches, not evenly
          float chip = paint * smoothstep(0.73, 0.81, flake + (1.0 - w.a) * 0.1);
          alb = mix(alb * mix(grain, 0.8 + 0.28 * w2.b, paint * 0.86), vec3(0.3, 0.255, 0.205) * grain, chip * 0.8);
          alb = mix(alb, vec3(dot(alb, vec3(0.33))) * vec3(1.16, 1.13, 1.08), (0.42 * smoothstep(-0.2, 0.9, n.y) + 0.12) * (1.0 - paint * 0.7));
          s *= 1.0 - paint * (1.0 - chip) * 0.72;
          n = normalize(n - ax * s.x * 0.5 - sd * s.y);
          cav = mix(mix(0.6, 1.0, w.a), 1.0, paint * (1.0 - chip) * 0.65);
        } else if (kind > 0.5 && kind < 1.5) {
          // sandstone from the baked map, projected on each face
          vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
          const float S = 2.1;
          vec4 a = texture(tRock, vec2(vWorld.z, vWorld.y) / S), b = texture(tRock, vec2(vWorld.x, vWorld.y) / S + 0.37), t = texture(tRock, vWorld.xz / S + 0.6);
          vec2 sx = slopeOf(a), sz = slopeOf(b), sy = slopeOf(t);
          float tn = a.b * w.x + b.b * w.z + t.b * w.y; cav = a.a * w.x + b.a * w.z + t.a * w.y;
          alb *= (0.45 + 1.1 * tn) * mix(0.42, 1.0, cav);
          vec3 up = n;
          n = normalize(n - (vec3(0.0, sx.y, sx.x) * w.x + vec3(sz.x, sz.y, 0.0) * w.z + vec3(sy.x, 0.0, sy.y) * w.y) * 0.85);
          alb = mix(alb, vec3(0.62, 0.43, 0.26) * (0.6 + 0.8 * texture(tSand, vWorld.xz * 0.6).b), smoothstep(0.72, 0.98, up.y + (tn - 0.5) * 0.3) * 0.55);   // blown sand on top
        }
        float vis = sunVis(vWorld.xz);
        float ao = aoAt(vRoot.xz) * mix(0.7, 1.0, clamp((vWorld.y - vRoot.y) * 0.4, 0.0, 1.0)) * cav;
        vec3 col = lightSurface(alb, n, vWorld, vis, ao);
        float back = pow(max(dot(-V, uKeyDir), 0.0), 3.0);
        col += alb * uKeyColor * uKeyI * back * uTrans * vis * castSeen;
        if (kind > 3.5 && kind < 4.5) col += uKeyColor * uKeyI * vis * castSeen * pow(max(dot(n, normalize(uKeyDir + V)), 0.0), 34.0) * (0.35 - 0.3 * rust);
        if (lit > 0.0) col += alb * vec3(1.0, 0.42, 0.16) * lit * uSign * smoothstep(-0.05, -0.01, vLocalZ) * 1.1;
        if (kind > 2.5 && kind < 3.5) { vec3 l = uLamp.xyz - vWorld; col = vColor * (0.4 + (dot(l, l) < 1.0 ? 5.0 * uLamp.w : 3.2 * uFire) * uFlicker); }       // a lamp: glows once it is lit
        if (kind > 5.5 && kind < 6.5) col = mix(col * 0.6 + 0.02, vColor * vec3(1.0, 0.86, 0.66) * 17.0, smoothstep(vBend, vBend + 0.05, uSign * 1.06) * (0.93 + 0.07 * sin(uTime * 3.1 + vBend * 61.0)));   // vBend: when this one is lit
        gl_FragColor = vec4(applyFog(col, vWorld), 1.0);
      }`,
    vertexColors: true,
  });
}

/** The clothes everything built is dressed from: one material of each kind for the whole ride. */
export class Wardrobe {
  readonly lit = litMaterial();
  readonly many = litMaterial({ instanced: true });
  readonly sway = litMaterial({ sway: 0.8 });
  readonly reed = litMaterial({ sway: 0.25, trans: 0.7 });
  readonly frond = frondMaterial();
  /** Put up a group of props. */
  put(parts: Part[]): THREE.Group {
    const group = new THREE.Group();
    for (const p of parts) {
      const m = new THREE.Mesh(unpack(p.geo), this[p.look]);
      m.renderOrder = -4;
      if (p.standIn) m.userData.standIn = p.standIn; if (p.still) m.userData.noCast = true;
      group.add(m);
    }
    return castShadow(group);
  }
  dispose() { for (const m of [this.lit, this.many, this.sway, this.reed, this.frond]) m.dispose(); }
}

/* ---------------- the telegraph line ---------------- */

/**
 * Wires are ribbons turned towards the eye. A 12 mm wire is thinner than a pixel a few metres away: below one pixel
 * the ribbon keeps its width and gives up opacity instead, so the lines stay whole and steady while the camera moves
 * rather than breaking into dashes.
 */
export const wireMaterial = () => new THREE.ShaderMaterial({
  uniforms: { ...U }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute vec3 aTan; attribute float aSide; uniform vec2 uRes;
    varying vec3 vW; varying float vSide, vFade, vHalf;
    void main() {
      vW = position;
      vec4 c = projectionMatrix * viewMatrix * vec4(position, 1.0), c2 = projectionMatrix * viewMatrix * vec4(position + aTan * 0.2, 1.0);
      vec2 d = normalize((c2.xy / max(c2.w, 1e-3) - c.xy / max(c.w, 1e-3)) * uRes + vec2(1e-6));
      float real = 0.012 * projectionMatrix[1][1] * uRes.y * 0.5 / max(c.w, 1e-3);      // half width in pixels
      float half_ = max(real, 0.5);
      vFade = clamp(real / half_, 0.0, 1.0); vHalf = half_ + 0.75; vSide = aSide * vHalf;
      c.xy += vec2(-d.y, d.x) * aSide * vHalf * 2.0 / uRes * c.w;
      gl_Position = c;
    }`,
  fragmentShader: /* glsl */ `${GLSL_COMMON}
    varying vec3 vW; varying float vSide, vFade, vHalf;
    void main() {
      float cover = clamp(vHalf - 0.25 - abs(vSide), 0.0, 1.0);
      vec3 V = normalize(cameraPosition - vW);
      float glint = pow(max(dot(-V, uKeyDir), 0.0), 24.0) * 0.5;                          // a wire catches a low sun behind it
      vec3 c = vec3(0.055, 0.045, 0.04) * (uAmb + uKeyColor * uKeyI * 0.25) + uKeyColor * uKeyI * glint * 0.12;
      gl_FragColor = vec4(applyFog(c, vW), cover * mix(0.35, 1.0, vFade));
    }`,
});

export class TelegraphLine {
  readonly group = new THREE.Group();
  private poles: Things; private wires: Patchwork;
  constructor(t: Telegraph, wear: Wardrobe, wire: THREE.Material) {
    this.poles = new Things([{ geo: unpack(t.pole), mat: wear.many, px: 6.6 }], t.at, t.ball);      // that is a tenth of a pixel wide: nobody could make out one any smaller
    this.wires = new Patchwork(t.wires.geo, t.wires.pieces, wire, t.wires.full); this.wires.renderOrder = 3; this.wires.userData.noCast = true;
    this.group.add(this.poles.group, this.wires);
  }
  fill(list: 'main' | 'near' | 'far', cam: THREE.Camera) { this.wires.beyond = view.reach(1.1); this.poles.fill(list, cam); }
}

/* ---------------- the oil field ---------------- */

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** Four pumpjacks at work: five drawings, one for each part that moves against the others. */
export class Pumpjacks {
  readonly group = new THREE.Group();
  private parts: Record<JackPart, THREE.InstancedMesh>;
  private roots: THREE.Matrix4[]; private at: { x: number; z: number }[];
  constructor(private f: OilField, wear: Wardrobe) {
    const n = f.jacks.length, make = (k: JackPart) => { const m = new THREE.InstancedMesh(unpack(f.jack[k]), wear.many, k === 'pitman' ? n * 2 : n); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = -5; m.layers.enable(LAYER.far); this.group.add(m); return m; };
    this.parts = { frame: make('frame'), beam: make('beam'), cranks: make('cranks'), pitman: make('pitman'), rod: make('rod') };
    this.roots = f.jacks.map(j => new THREE.Matrix4().compose(new THREE.Vector3(j.x, j.y, j.z), new THREE.Quaternion().setFromAxisAngle(Y, j.yaw), new THREE.Vector3(j.scale, j.scale, j.scale)));
    this.roots.forEach((m, i) => this.parts.frame.setMatrixAt(i, m)); this.at = f.jacks;
    this.pose(0);
  }
  /** Whether one of them moves where its shadow could be seen. */
  near(x: number, z: number, r: number) { return this.group.visible && this.at.some(j => Math.hypot(j.x - x, j.z - z) < r); }

  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private one = new THREE.Vector3(1, 1, 1); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private d = new THREE.Vector3();
  pose(time: number) {
    const { parts, m, q, one, a, b, d } = this, put = (mesh: THREE.InstancedMesh, i: number, root: THREE.Matrix4) => mesh.setMatrixAt(i, m.premultiply(root));
    this.f.jacks.forEach((j, i) => {
      const th = time * j.speed + j.phase, phi = 0.2 * Math.sin(th), root = this.roots[i];
      put(parts.beam, i, (m.compose(a.set(0, 5.85, 0), q.setFromAxisAngle(Z, phi), one), root));
      put(parts.cranks, i, (m.compose(a.set(3, 2.15, 0), q.setFromAxisAngle(Z, -th), one), root));
      // the pitman arms run from the crank pins to the ends of the equaliser
      for (const [k, z] of [-0.95, 0.95].entries()) {
        a.copy(X).multiplyScalar(1.75).applyAxisAngle(Z, -th).add(d.set(3, 2.15, z)); b.set(3.3, -0.35, 0).applyAxisAngle(Z, phi).add(d.set(0, 5.85, z)); const long = a.distanceTo(b);
        put(parts.pitman, i * 2 + k, (m.compose(a, q.setFromUnitVectors(Y, d.copy(b).sub(a).normalize()), b.set(1, long, 1)), root));
      }
      // the bridle wraps on the horsehead's arc (centred on the pivot), so the carrier bar moves by R times phi
      put(parts.rod, i, (m.compose(a.set(-4.6, 2.1, 0), q.identity(), b.set(1, Math.max(0.2, 5.85 - 1.3 - 4.6 * phi - 2.1), 1)), root));
    });
    for (const k of ['beam', 'cranks', 'pitman', 'rod'] as const) parts[k].instanceMatrix.needsUpdate = true;
  }
}

/** The flare's flame: a camera-facing card with a moving noise flame. */
export function makeFlare(at: [number, number, number]): THREE.Mesh {
  const flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { ...U },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += (position.xy) * vec2(3.2, 6.5); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform float uTime, uKeyI; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vUv - vec2(0.5, 0.0);
        float fl = n(vec2(p.x * 5.0, vUv.y * 3.0 - uTime * 3.0)) * 0.6 + n(vec2(p.x * 11.0, vUv.y * 6.0 - uTime * 5.0)) * 0.4;
        float shape = (1.0 - smoothstep(0.0, 0.45 - vUv.y * 0.35, abs(p.x) + fl * 0.12)) * (1.0 - smoothstep(0.25, 1.0, vUv.y + fl * 0.3));
        vec3 c = mix(vec3(1.0, 0.85, 0.45), vec3(1.0, 0.35, 0.08), vUv.y);
        float day = clamp(uKeyI / 1.8, 0.0, 1.0);
        gl_FragColor = vec4(c * shape * (1.6 - day * 0.9), 1.0);
      }`,
  }));
  flame.userData.noCast = true; flame.position.set(...at); flame.frustumCulled = false;
  return flame;
}

/* ---------------- the oasis ---------------- */

/** Fronds: leaflets drawn on the ribbon, antialiased by coverage, letting low sun through. */
function frondMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, userData: { torn: true }, uniforms: { ...U },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec3 uWind;
      attribute float aBend; attribute vec4 aLeaf;
      varying vec3 vWorld, vNormal, vColor; varying vec4 vLeaf; varying float vBend;
      void main() {
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float ph = uTime * 1.25 + dot(p.xz, vec2(0.11, 0.07)), b = aBend * aBend;
        p.xz += uWind.xz * uWind.y * b * (0.34 + 0.3 * sin(ph) + 0.1 * sin(ph * 2.7 + p.y));
        p.y -= b * 0.12 * sin(ph * 1.6 + p.x) * uWind.y;
        vWorld = p; vNormal = normal; vColor = color; vLeaf = aLeaf; vBend = aBend;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      varying vec3 vWorld, vNormal, vColor; varying vec4 vLeaf; varying float vBend;
      void main() {
        // leaflets spring forward from the midrib and narrow to a point
        float across = abs(vLeaf.y), k = clamp(across / vLeaf.z, 0.0, 1.0), ph = (vLeaf.x - across * 0.95) * 10.5;
        float id = floor(ph), tri = abs(fract(ph) - 0.5) * 2.0, w = mix(0.86, 0.12, pow(k, 1.6)) * (0.8 + 0.35 * hash12(vec2(id, sign(vLeaf.y))));
        w *= step(k, 0.78 + 0.22 * hash12(vec2(id, 7.0 + sign(vLeaf.y))));                     // some tips are torn off
        if (vLeaf.w > 0.5) w *= 0.62;
        float fw = fwidth(ph) * 2.0, cover = mix(clamp((w - tri) / max(fw, 1e-3) + 0.5, 0.0, 1.0), w, smoothstep(0.7, 1.8, fw));
        cover = max(cover, clamp((0.028 - across) / max(fwidth(across), 1e-4) + 0.5, 0.0, 1.0));
        #ifdef SMOOTH_EDGE
        if (cover < 0.04) discard;
        #else
        if (cover < 0.42) discard;
        cover = 1.0;
        #endif
        vec3 n = normalize(vNormal), V = normalize(cameraPosition - vWorld);
        if (dot(n, V) < 0.0) n = -n;
        vec3 alb = vColor * (0.78 + 0.4 * hash12(vec2(id, 3.0))) * mix(1.0, 1.22, k);
        float vis = sunVis(vWorld.xz);
        vec3 col = lightSurface(alb, n, vWorld, vis, mix(0.5, 1.0, vBend));
        float back = pow(max(dot(-V, uKeyDir), 0.0), 3.0);
        col += alb * vec3(1.15, 1.0, 0.45) * uKeyColor * uKeyI * (back * 1.1 + max(dot(-n, uKeyDir), 0.0) * 0.3) * vis * (1.0 - vLeaf.w * 0.6);
        gl_FragColor = vec4(applyFog(col, vWorld), cover);
      }`,
    vertexColors: true,
  });
}

const waterFragment = (refl: boolean) => /* glsl */ `
  ${GLSL_COMMON}
  ${refl ? 'uniform sampler2D tDiffuse; varying vec4 vRefl;' : ''}
  varying vec3 vW; varying vec2 vL; varying float vRim;
  void main() {
    vec3 V = normalize(cameraPosition - vW);
    float dist = distance(cameraPosition, vW);
    // two trains of small ripples and calm patches between the cat's-paws of wind
    vec2 q = vW.xz, r1 = vec2(vnoise(q * vec2(0.9, 2.6) + uTime * vec2(0.22, 0.5)), vnoise(q.yx * vec2(1.3, 2.2) - uTime * vec2(0.4, 0.18))) - 0.5;
    vec2 r2 = vec2(vnoise(q * 5.1 + uTime * 0.9), vnoise(q.yx * 5.7 - uTime * 0.8)) - 0.5;
    float calm = mix(0.35, 1.0, smoothstep(0.35, 0.7, fbm3(q * 0.06 + uTime * 0.012))) * (0.6 + 0.4 * uWind.y);
    vec2 rip = (r1 + r2 * 0.45) * calm;
    vec3 n = normalize(vec3(rip.x * 0.06, 1.0, rip.y * 0.06));
    vec3 r = reflect(-V, n); r.y = abs(r.y);
    vec3 sky = skyColor(r, 0.35);
    float open = 1.0;
    ${refl ? 'vec4 pr = vRefl; pr.xy += vec2(rip.x * 0.012, rip.y * 0.055) * pr.w; vec3 scene = textureProj(tDiffuse, pr).rgb; open = smoothstep(0.25, 0.7, dot(scene, vec3(0.33)) / max(dot(sky, vec3(0.33)), 1e-3)); sky = mix(sky, scene, 0.94);' : ''}
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, vec3(0.0, 1.0, 0.0)), 0.0), 5.0);
    vec3 deep = vec3(0.035, 0.055, 0.05) * (uAmb + uKeyColor * uKeyI * 0.3);
    vec3 col = mix(deep, sky * 0.9, clamp(fres * 1.15 + 0.06, 0.0, 1.0));
    // the sun's road across the water: sparks, not a sheet, and none where a palm stands in the way
    vec2 az = normalize(uSunDir.xz + vec2(1e-5)); float lane = pow(max(dot(normalize(-V.xz), az), 0.0), 900.0);
    float spark = smoothstep(0.62, 0.95, vnoise(q * vec2(2.6, 9.0) + uTime * vec2(0.6, 1.9)) * 0.6 + vnoise(q * vec2(7.0, 19.0) - uTime * 1.6) * 0.4);
    col += uSunColor * uSunI * lane * spark * open * 1.5 * smoothstep(-0.03, 0.02, uSunDir.y);
    // shallows over mud, wet sand at the lip
    float edge = smoothstep(0.86, 1.0, vRim + (vnoise(q * 0.8) - 0.5) * 0.12);
    col = mix(col, mix(vec3(0.2, 0.135, 0.085) * (uAmb + uKeyColor * uKeyI * 0.45), sky, 0.25), edge * 0.9);
    gl_FragColor = vec4(applyFog(col, vW), 1.0);
  }`;

/**
 * The pond, with a real mirror in it: the world is drawn once more, upside down, into a picture of its own. That is
 * worth doing only while the water is in view, and only as often as somebody could tell the difference.
 */
export class Pond {
  readonly mesh: Reflector;
  readonly level = WATER_LEVEL();
  readonly at: THREE.Vector3;
  /** How many times the mirror has been drawn (for tests and diagnostics). */
  drawn = 0;
  private due = true; private wait = 0;
  constructor(width: number, samples: number, private before: () => void) {
    const { x, z } = SITES.oasis(), geo = new THREE.RingGeometry(0, 1, 128, 6), p = geo.attributes.position as THREE.BufferAttribute, rim = new Float32Array(p.count);
    this.at = new THREE.Vector3(x, this.level, z);
    // aRim runs from 0 in the middle to 1 at the shore
    for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i), r = Math.hypot(px, py), k = 1 + (shore(Math.atan2(py, px)) - 1) * r * r; p.setXY(i, px * k, py * k); rim[i] = r; }
    geo.setAttribute('aRim', new THREE.BufferAttribute(rim, 1));
    const m = this.mesh = new Reflector(geo, {
      textureWidth: width, textureHeight: Math.round(width * 0.5625), clipBias: 0.02, multisample: samples,
      shader: {
        name: 'OasisWater',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
        vertexShader: /* glsl */ `uniform mat4 textureMatrix; attribute float aRim; varying vec4 vRefl; varying vec3 vW; varying vec2 vL; varying float vRim;
          void main() { vL = position.xy; vRim = aRim; vRefl = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: waterFragment(true),
      },
    });
    // Reflector clones what it is given: link the shared ones here, so the water follows the time of day
    const ru = (m.material as THREE.ShaderMaterial).uniforms;
    for (const key of Object.keys(U)) ru[key] = (U as unknown as Record<string, THREE.IUniform>)[key];
    m.userData.noCast = true; m.rotation.x = -Math.PI / 2; m.scale.set(30, 19, 1); m.position.copy(this.at);
    const cam = (m as Reflector & { getReflectionCamera(c: THREE.Camera): THREE.Camera }), draw = m.onBeforeRender;
    m.onBeforeRender = (r, s, c, g, mat, group) => {
      if (!(c as THREE.PerspectiveCamera).isPerspectiveCamera || !this.due) return;
      this.due = false; this.drawn++; cam.getReflectionCamera(c).layers.set(LAYER.mirror);
      this.before(); draw.call(m, r, s, c, g, mat, group);
    };
  }
  /** Once per picture: does the mirror need drawing? `moved`: the camera has, since the last picture. */
  tick(moved: boolean) {
    // far off the water is a thin line, and beyond 600 m less than that: then only its colour has to follow the hour; and what is still only sways
    const d = view.eye.distanceTo(this.at), every = d > 600 ? 60 : d > 250 ? 4 : moved ? 1 : 2;
    if (++this.wait >= every) { this.wait = 0; this.due = true; }
  }
  now() { this.due = true; }
  resize(width: number, samples: number) {
    const t = this.mesh.getRenderTarget(); t.setSize(width, Math.round(width * 0.5625)); if (t.samples !== samples) { t.samples = samples; t.dispose(); } this.due = true;
  }
  dispose() { this.mesh.dispose(); this.mesh.geometry.dispose(); }
}

/* ---------------- the two results ---------------- */

/** Soft light round each lamp, so they read as lamps with or without the film pass's bloom. */
function halos(lamps: { x: number; y: number; phase: number }[], size: number): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(l => [l.x, l.y, 0.12]), 3));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(lamps.map(l => l.phase), 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uSize: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true,      // light only: alpha 0 leaves the sky mask of the light shafts alone
    vertexShader: /* glsl */ `uniform vec2 uRes; uniform float uSign, uSize, uTime; attribute float aPhase; varying float vOn;
      void main() { vOn = smoothstep(aPhase, aPhase + 0.05, uSign * 1.06) * (0.93 + 0.07 * sin(uTime * 3.1 + aPhase * 61.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(uSize * projectionMatrix[1][1] * uRes.y * 0.5 / max(gl_Position.w, 0.1), 240.0); }`,
    fragmentShader: /* glsl */ `varying float vOn; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float g = (exp(-d * d * 34.0) * 1.1 + exp(-d * d * 5.0) * 0.11) * (1.0 - smoothstep(0.7, 1.0, d)); if (g * vOn < 0.002) discard; gl_FragColor = vec4(vec3(1.0, 0.5, 0.18) * g * vOn, 0.0); }`,
  }));
  p.frustumCulled = false; p.renderOrder = 4;
  return p;
}

/** What the rider stands before: where it is, which way it faces, how tall it is and where the eye should be. */
export type Stand = {
  at: THREE.Vector3;             // centre of the letters
  normal: THREE.Vector3;         // towards the reader
  up: THREE.Vector3;
  h: number;                     // cap height in metres
  eye: number;                   // the reader's eye, relative to the centre
  arc: number;                   // how far the walk swings out
  round?: number;                // when the road goes on behind it, the way leads round its end: so many metres to the right, minus to the left
  /** Openings between the trees (x, z) for the way back to the road, once the road lies further on than `past`. */
  out?: { past: number; by: [number, number][] };
};
export const standOf = (s: Pick<Sign, 'at' | 'yaw' | 'h' | 'eye' | 'arc'>): Stand => ({ at: new THREE.Vector3(s.at[0], s.at[1] + s.h / 2, s.at[2]), normal: new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), up: new THREE.Vector3(0, 1, 0), h: s.h, eye: s.eye, arc: s.arc });

/** "2ND" beside the road, "1ST" with its lamps in the pond (shapes/letters.ts). */
export function putUpSign(s: Sign, wear: Wardrobe): THREE.Group {
  const group = wear.put(s.parts); group.name = 'sign';
  if (s.lamps.length) group.add(halos(s.lamps, 1.5));
  group.position.set(...s.at); group.rotation.y = s.yaw;
  return group;
}
