import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';

/** Tongues of flame: noise that climbs, narrows and tears, coloured by how dense the burning gas is. */
export const FLAME = /* glsl */ `
  float flameBody(vec2 q, float t, float seed) {
    float sway = fbm3(vec2(q.x * 1.3 + seed, q.y * 1.5 - t * 1.25)) - 0.44;
    q.x += sway * (0.12 + q.y * 1.15);
    float w = 0.66 * pow(max(1.0 - q.y, 0.0), 0.72) * (0.55 + 0.45 * smoothstep(0.0, 0.16, q.y));
    float body = 1.0 - smoothstep(w * 0.2, w, abs(q.x));
    float lick = fbm3(vec2(q.x * 3.4 + seed * 3.1, q.y * 2.3 - t * 2.5));
    float torn = smoothstep(0.06 + q.y * 0.5, 0.36 + q.y * 0.62, lick);
    return body * torn * smoothstep(-0.02, 0.07, q.y);
  }
  vec3 flameColor(float d) {
    vec3 c = mix(vec3(0.42, 0.035, 0.004), vec3(1.0, 0.24, 0.028), smoothstep(0.04, 0.42, d));
    c = mix(c, vec3(1.0, 0.56, 0.14), smoothstep(0.36, 0.78, d));
    return mix(c, vec3(1.0, 0.84, 0.5), smoothstep(0.78, 1.25, d));
  }`;

/** Something made of many small things. `share`: how many of them this device gets, 1 = all. `points`: the materials that have to know how large a pixel is. */
export type Air = { group: THREE.Object3D; share: (k: number) => void; points: THREE.ShaderMaterial[] };

/** The campfire: flames, embers that climb and wander, and the glow they leave in the dusty air. */
export function makeFire(pos: THREE.Vector3): Air {
  const group = new THREE.Group();
  const flames = new THREE.Mesh(new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    uniforms: { ...U, uOrigin: { value: pos.clone() } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec3 uOrigin; varying vec2 vQ;
      void main() {
        vec3 f = cameraPosition - uOrigin; f.y = 0.0; f = normalize(f);
        vQ = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(uOrigin + vec3(f.z, 0.0, -f.x) * position.x * 0.78 + vec3(0.0, 0.1 + position.y * 1.75, 0.0), 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${FLAME}
      varying vec2 vQ;
      void main() {
        // three sheets of flame, one behind the other, each with a life of its own
        float a = flameBody(vQ * vec2(1.0, 1.0), uTime, 1.7);
        float b = flameBody(vQ * vec2(1.35, 1.22) + vec2(0.16, 0.0), uTime * 1.13, 6.3);
        float c = flameBody(vQ * vec2(1.3, 1.42) - vec2(0.2, 0.0), uTime * 0.94, 11.9);
        float d = a * 0.72 + b * 0.6 + c * 0.55;
        gl_FragColor = vec4(flameColor(d) * d * (1.5 + 2.4 * smoothstep(0.5, 1.3, d)) * uFire * uFlicker, 1.0);
      }`,
  }));
  flames.frustumCulled = false; flames.renderOrder = 4;

  const count = 84, seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = (0.5 / count + i * 0.6180339) % 1;                    // the first few of them are as good a sample as any
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  const embers = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uOrigin: { value: pos.clone() }, uPx: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uFire, uPx; uniform vec3 uOrigin, uWind;
      attribute float aSeed;
      varying float vHeat;
      float h(float n) { return fract(sin(n * 91.7) * 43758.5); }
      void main() {
        // each ember lives a few seconds: thrown up fast, slowed by the air, carried off by the wind as it cools
        float rate = 0.16 + 0.22 * h(aSeed + 1.0), life = uTime * rate + h(aSeed) * 9.0, t = fract(life), n = floor(life) + aSeed * 57.0;
        float a = h(n) * 6.2831, up = (2.2 + 4.6 * h(n + 3.0)) * (1.0 - exp(-t * 2.6));
        vec3 p = uOrigin + vec3(cos(a) * 0.22, 0.45 + up, sin(a) * 0.22);
        p.xz += vec2(sin(uTime * 1.9 + n) + sin(uTime * 3.7 + n * 2.0) * 0.4, cos(uTime * 1.6 + n * 1.7)) * (0.08 + t * 0.42) + uWind.xz * uWind.y * t * t * 2.2;
        vHeat = (1.0 - smoothstep(0.35, 1.0, t)) * (0.55 + 0.45 * sin(uTime * (7.0 + 9.0 * h(n + 5.0)) + n)) * step(0.02, uFire);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((0.012 + 0.022 * h(n + 7.0)) * uPx * 1000.0 / -mv.z, 1.5 * uPx, 6.0 * uPx);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFire; varying float vHeat;
      void main() {
        float a = 1.0 - smoothstep(0.12, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(mix(vec3(1.0, 0.16, 0.015), vec3(1.0, 0.42, 0.08), vHeat) * a * vHeat * 2.1 * uFire, 1.0);
      }`,
  }));
  embers.frustumCulled = false; embers.renderOrder = 5;

  // the lit air round it, always facing the camera
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { ...U },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * 7.5;
        gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `uniform float uFire, uFlicker; varying vec2 vUv;
        void main() { float d = length(vUv - 0.5) * 2.0, edge = 1.0 - smoothstep(0.7, 1.0, d); float a = (exp(-d * d * 6.0) * 0.16 + exp(-d * 11.0) * 0.2) * edge;
          gl_FragColor = vec4(vec3(1.0, 0.37, 0.1) * a * uFire * uFlicker, 1.0); }`,
    }),
  );
  glow.position.copy(pos).add(new THREE.Vector3(0, 0.8, 0));
  glow.frustumCulled = false; glow.renderOrder = 3;
  group.add(glow, flames, embers); group.traverse(o => { o.userData.noCast = true; });
  return { group, share: k => g.setDrawRange(0, Math.round(count * k)), points: [embers.material] };
}

/** Dust motes around the rider, bright when backlit by the sun. */
export function makeDust(): Air {
  const count = 520, p = new Float32Array(count * 3), at = (k: number) => { const v = Math.sin(k * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < count * 3; i++) p[i] = at(i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, uPx: { value: 1 }, uCam: { value: new THREE.Vector3() }, uDrift: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uPx, uDrift, uFire; uniform vec3 uCam, uSunDir, uFirePos;
      varying float vA; varying float vScatter; varying float vFireL;
      void main() {
        vec3 box = vec3(70.0, 18.0, 70.0);
        vec3 wind = vec3(0.9, 0.05, 0.4) * uTime * uDrift;
        vec3 p = mod(position * box + wind - uCam + box * 0.5, box) - box * 0.5 + uCam;
        p.y += sin(uTime * 0.6 + position.x * 30.0) * 0.4 * uDrift;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dist = -mv.z;
        vA = smoothstep(6.0, 11.0, dist) * (1.0 - smoothstep(22.0, 34.0, dist));
        vScatter = pow(max(dot(normalize(p - cameraPosition), uSunDir), 0.0), 6.0);
        float fd = distance(p, uFirePos + vec3(0.0, 1.0, 0.0));
        vFireL = uFire * 14.0 / (1.0 + fd * fd * 0.15);      // motes drifting near the fire catch its light
        gl_PointSize = min(uPx * 3.5, uPx * (1.2 + fract(position.z * 91.0) * 1.8) * 26.0 / max(dist, 1.0));
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      varying float vA; varying float vScatter; varying float vFireL;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.0, 0.5, d)) * vA;
        vec3 c = uSunColor * uSunI * (0.03 + vScatter * 0.5) + uAmb * 0.04 + uFireColor * uFlicker * vFireL * 0.05;
        gl_FragColor = vec4(c * a, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false; pts.userData.noCast = true;
  return { group: pts, share: k => g.setDrawRange(0, Math.round(count * k)), points: [m] };
}

/**
 * Sand on the move at midday: low veils that run downwind over the flats, past the machines and across the road,
 * and one dust devil far out on the plain. All of it is a handful of soft quads; `veil` fades them with the hour.
 */
export function makeBlowingSand(all: { x: number; z: number; tall?: number }[], devil: { x: number; z: number }, ground: (x: number, z: number) => number, wind: THREE.Vector3): Air & { veil: { value: number } } {
  const group = new THREE.Group(), n = all.length, uVeil = { value: 0 };
  const from = new Float32Array(n * 4), to = new Float32Array(n * 2);
  // dealt out like cards, so the first part of the list is spread over the whole field
  const places = all.map((p, i) => ({ p, k: (i * 0.6180339) % 1 })).sort((a, b) => a.k - b.k).map(({ p }) => p);
  places.forEach((p, i) => {
    const seed = (i * 0.6180339) % 1, run = 16 + 14 * ((i * 0.7548776) % 1);
    from.set([p.x, ground(p.x, p.z), p.z, seed], i * 4); to.set([ground(p.x + wind.x * run, p.z + wind.z * run), p.tall ?? 1], i * 2);
  });
  const quad = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), g = new THREE.InstancedBufferGeometry();
  g.index = quad.index; g.setAttribute('position', quad.attributes.position);
  g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 4)); g.setAttribute('aTo', new THREE.InstancedBufferAttribute(to, 2));
  g.instanceCount = n;
  const LIT = /* glsl */ `vec3 sandAir(vec3 p) { return applyFog(vec3(0.96, 0.78, 0.57) * (uKeyColor * uKeyI * 0.6 + uAmb * 0.8), p); }`;
  const veils = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uVeil }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime, uVeil; uniform vec3 uWind;
      attribute vec4 aFrom; attribute vec2 aTo;       // start and seed; height of the ground where it ends, how tall it grows
      varying vec2 vQ; varying vec3 vP; varying float vA, vS, vW;
      float h(float k) { return fract(sin(k * 91.7) * 43758.5); }
      void main() {
        float s = aFrom.w, t = fract(uTime * (0.045 + 0.04 * h(s)) + s * 7.3), run = 16.0 + 14.0 * h(s + 3.0);
        vec3 c = vec3(aFrom.x + uWind.x * run * t, mix(aFrom.y, aTo.x, t) - 0.12, aFrom.z + uWind.z * run * t);
        vec3 f = cameraPosition - c; f.y = 0.0; float dist = length(f); f /= max(dist, 1e-3);
        vW = mix(6.0, 17.0, t) * (0.7 + 0.7 * h(s + 5.0));
        vQ = position.xy; vS = s * 37.0;
        vP = c + vec3(f.z, 0.0, -f.x) * position.x * vW + vec3(0.0, position.y * mix(1.0, 3.2, t) * (0.7 + 0.7 * h(s + 9.0)) * aTo.y, 0.0);
        vA = uVeil * smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.5, 1.0, t)) * smoothstep(7.0, 20.0, dist);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON} ${LIT}
      varying vec2 vQ; varying vec3 vP; varying float vA, vS, vW;
      void main() {
        float edge = (1.0 - smoothstep(0.3, 1.0, abs(vQ.x))) * smoothstep(0.0, 0.16, vQ.y) * (1.0 - smoothstep(0.12, 1.0, vQ.y));
        float s = fbm3(vec2(vQ.x * vW * 0.3 - uTime * 0.55 + vS, vQ.y * 2.6 + vS * 1.7));
        float a = vA * edge * smoothstep(0.24, 0.66, s) * 0.8;
        if (a < 0.004) discard;
        gl_FragColor = vec4(sandAir(vP), a);
      }`,
  }));
  veils.frustumCulled = false; veils.renderOrder = 3;

  const W = 26, H = 58, at = new THREE.Vector3(devil.x, ground(devil.x, devil.z) - 1, devil.z);
  const column = new THREE.Mesh(quad.clone(), new THREE.ShaderMaterial({
    uniforms: { ...U, uVeil, uAt: { value: at } }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform vec3 uAt, uKeyDir; uniform float uTime; varying vec2 vQ; varying vec3 vP; varying float vSun;
      void main() {
        vec3 c = uAt + vec3(sin(uTime * 0.021) * 46.0, 0.0, cos(uTime * 0.016) * 20.0), f = cameraPosition - c; f.y = 0.0; f = normalize(f);
        vec3 side = vec3(f.z, 0.0, -f.x);
        vQ = position.xy; vP = c + side * position.x * ${W.toFixed(1)} + vec3(0.0, position.y * ${H.toFixed(1)}, 0.0); vSun = dot(side, uKeyDir);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON} ${LIT}
      uniform float uVeil; varying vec2 vQ; varying vec3 vP; varying float vSun;
      // strands of dust wound round the column: a = angle round it, y = height; they climb as they turn
      float strands(float a, float y, float spin) {
        vec2 q = vec2(a * 0.9 - uTime * spin, y * 15.0 - a * 1.5 - uTime * 0.55);
        float n = fbm3(q), m = vnoise(q * vec2(2.6, 3.4) + 7.0);
        return smoothstep(0.26, 0.66, n) * 0.75 + (1.0 - abs(m * 2.0 - 1.0)) * 0.3;
      }
      void main() {
        float y = vQ.y, sway = 0.3 * y * y + (sin(y * 5.2 + uTime * 0.42) - 0.3) * 0.1 * y + sin(y * 13.0 - uTime * 0.9) * 0.012;
        float ragged = fbm3(vec2(vQ.x * 9.0 - uTime * 0.7, y * 22.0 - uTime * 0.8)) - 0.44;
        float r = mix(0.05, 0.23, pow(y, 1.15)) * (1.0 + ragged * 0.7), x = (vQ.x - sway) / r, in_ = clamp(1.0 - x * x, 0.0, 1.0), a = asin(clamp(x, -1.0, 1.0));
        // what the eye looks through: the near wall, the far wall turning the other way, the haze between them
        float near = strands(a, y, 1.5), soft = smoothstep(0.0, 0.55, in_);
        float dust = (sqrt(in_) * 0.3 + near * (0.55 + 0.5 * abs(x)) + strands(3.1416 - a, y, 1.5) * 0.25) * soft;
        float torn = fbm3(vec2(vQ.x * 5.0 - uTime * 0.4, y * 6.0 - uTime * 0.35));
        dust *= (1.0 - smoothstep(0.3, 0.95, y + (torn - 0.44) * 0.7)) * mix(1.9, 0.9, smoothstep(0.0, 0.35, y));
        // the skirt it drags along the ground
        float s1 = fbm3(vec2(vQ.x * 7.0 - uTime * 0.9, y * 24.0 - uTime * 0.2)), low = y / (0.06 + 0.12 * s1);
        float skirt = exp(-pow(vQ.x / 0.38, 2.0) - low * low) * smoothstep(0.2, 0.6, s1) * 2.4; dust += skirt;
        float alpha = (1.0 - exp(-dust * 1.15)) * smoothstep(0.0, 0.03, y) * uVeil;
        if (alpha < 0.004) discard;
        float lit = 0.5 + 0.5 * clamp(x, -1.0, 1.0) * sign(vSun) * min(abs(vSun) * 1.6, 1.0);
        float relief = mix(0.66 + 0.5 * near, 1.0, smoothstep(0.2, 1.0, skirt));
        gl_FragColor = vec4(sandAir(vP) * vec3(1.0, 0.92, 0.8) * mix(0.58, 1.02, lit) * relief, min(alpha, 0.88));
      }`,
  }));
  column.frustumCulled = false; column.renderOrder = 2;
  group.add(column, veils); group.traverse(o => { o.userData.noCast = true; });
  return { group, veil: uVeil, share: k => { g.instanceCount = Math.round(n * k); }, points: [] };
}
