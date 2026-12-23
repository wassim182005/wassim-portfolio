import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';
import { heightAt, pathX } from './noise';
import { ERGS, ergMask, duneShape, zAt } from './layout';
import type { State } from './keys';

/**
 * What moves in an empty land: sand smoking off the dune crests and running low across the road when the wind is up,
 * and a few kites turning over the well site. Everything here is quiet by default and answers to the hour's wind.
 */
export type Life = {
  group: THREE.Group;
  /** How much of it this device gets, 1 = all. */
  share: (k: number) => void;
  update: (time: number, cam: THREE.PerspectiveCamera, s: State, still: boolean) => void;
  dispose: () => void;
};

function rng(seed: number) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

/** Long soft ribbons: each one lies along the wind, anchored where it leaves the ground, and streams downwind. */
function ribbons(items: { x: number; y: number; z: number; len: number; h: number; dx: number; dz: number; a: number }[], crest: boolean): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [], NX = 10;
  for (let i = 0; i <= NX; i++) pos.push(i / NX, 0, 0, i / NX, 1, 0);
  for (let i = 0; i < NX; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const a = new Float32Array(items.length * 4), b = new Float32Array(items.length * 4);
  items.forEach((s, i) => { a.set([s.x, s.y, s.z, s.len], i * 4); b.set([s.dx, s.dz, s.h, s.a], i * 4); });
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aDir', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = items.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, uGust: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, defines: crest ? { CREST: '' } : {},
    vertexShader: /* glsl */ `
      uniform float uTime; attribute vec4 aAt, aDir; varying vec2 vQ; varying vec3 vW; varying float vA, vS;
      void main() {
        float u = position.x, v = position.y, seed = fract(aAt.x * 0.137 + aAt.z * 0.071);
        vec3 p = vec3(aAt.x + aDir.x * u * aAt.w, aAt.y, aAt.z + aDir.y * u * aAt.w);
        #ifdef CREST
          p.y += (0.15 + 0.85 * u) * aDir.z * v + sin(u * 5.0 + uTime * 0.9 + seed * 20.0) * aDir.z * 0.12 * u - u * u * aDir.z * 0.35;
        #else
          p.y += aDir.z * v * (0.55 + 0.45 * sin(u * 3.1415)) + 0.02;
        #endif
        vQ = vec2(u, v); vW = p; vA = aDir.w; vS = seed;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uGust; varying vec2 vQ; varying vec3 vW; varying float vA, vS;
      void main() {
        #ifdef CREST
          vec2 q = vec2(vQ.x * 1.1 - uTime * 0.16, vQ.y * 0.2 + vS * 7.0);
          float n = texture(tSky, q).r * 0.6 + texture(tSky, q * vec2(2.3, 2.9) - vec2(uTime * 0.09, 0.0)).g * 0.4;
          float body = exp(-vQ.x * 2.4) * smoothstep(0.0, 0.03, vQ.x) * (1.0 - smoothstep(0.1, 0.95, vQ.y + (n - 0.5) * 0.7)) * smoothstep(0.0, 0.1, vQ.y + 0.05);
        #else
          vec2 q = vec2(vQ.x * 2.2 - uTime * 0.42, vQ.y * 0.35 + vS * 5.0);
          float n = texture(tSky, q).b * 0.65 + texture(tSky, q * vec2(1.9, 3.1)).g * 0.35;
          float body = sin(vQ.x * 3.1415) * exp(-vQ.y * 4.2) * (1.0 - smoothstep(0.75, 1.0, vQ.y));
        #endif
        float a = body * smoothstep(0.34, 0.78, n) * vA * uGust;
        float d = distance(vW, cameraPosition); a *= smoothstep(2.5, 9.0, d);
        if (a < 0.004) discard;
        vec3 V = normalize(vW - cameraPosition);
        float fwd = pow(max(dot(V, uKeyDir), 0.0), 5.0);                          // airborne sand glows when the sun is behind it
        vec3 c = vec3(0.70, 0.50, 0.31) * (uAmb * 0.8 + uKeyColor * uKeyI * (0.32 + 1.5 * fwd) * sunVis(vW.xz));
        gl_FragColor = vec4(applyFog(c, vW), a);
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.userData.noCast = true;
  return mesh;
}

/** Points along the crest lines of the dune fields, found by walking up the wind from trough to brink. */
function crestLines(count: number, rnd: () => number) {
  const fields = ERGS.map(e => {
    const out: Parameters<typeof ribbons>[0] = []; let got = 0;
    for (let t = 0; t < count * 14 && got < count; t++) {
      const z = e.z0 + (e.z1 - e.z0) * rnd(), lat = e.a + (e.b - e.a) * rnd(); let x = pathX(z) + lat, zz = z;
      if (ergMask(e, x, zz) < 0.55) continue;
      const H = (a: number, b: number) => duneShape(a, b, e.wl, e.h, e.c, e.wx, e.wz);
      let best = H(x, zz), bx = x, bz = zz;
      for (let k = 0; k < 60; k++) { x += e.wx * e.wl * 0.02; zz += e.wz * e.wl * 0.02; const h = H(x, zz); if (h > best) { best = h; bx = x; bz = zz; } }
      if (best < e.h * 0.42) continue;
      out.push({ x: bx, y: heightAt(bx, bz) - 0.25, z: bz, len: 16 + rnd() * 26, h: 2.2 + rnd() * 3.4, dx: e.wx, dz: e.wz, a: 0.5 + rnd() * 0.5 });
      got++;
    }
    return out;
  });
  // by turns, so any first part of the list has some of every field
  return Array.from({ length: count }, (_, i) => fields.flatMap(f => f[i] ?? [])).flat();
}

/** Black kites (common over the Algerian high plains): long wings held level, a forked tail, lazy circles. */
function kites(n: number): { mesh: THREE.InstancedMesh; seeds: { r: number; w: number; h: number; ph: number }[] } {
  const p: number[] = [];
  const tri = (...v: number[]) => p.push(...v);
  for (const s of [-1, 1]) {
    tri(0, 0, -0.16, s * 0.42, 0.05, -0.2, 0, 0, 0.12); tri(s * 0.42, 0.05, -0.2, s * 0.4, 0.04, 0.08, 0, 0, 0.12);
    tri(s * 0.42, 0.05, -0.2, s * 0.98, 0.09, 0.02, s * 0.4, 0.04, 0.08); tri(s * 0.98, 0.09, 0.02, s * 0.86, 0.08, 0.12, s * 0.4, 0.04, 0.08);
    tri(0, 0, 0.1, s * 0.13, 0, 0.5, 0, 0, 0.42);
  }
  tri(-0.045, 0, -0.1, 0, 0.02, -0.36, 0.045, 0, -0.1); tri(-0.05, 0, -0.12, 0.05, 0, -0.12, 0, 0, 0.3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U }, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime; varying vec3 vW; void main() { vec3 q = position; float id = float(gl_InstanceID); float beat = smoothstep(0.72, 0.9, sin(uTime * 0.33 + id * 2.1)); q.y += abs(q.x) * abs(q.x) * (0.14 + 0.42 * beat * sin(uTime * 8.0 + id)); vec4 w = instanceMatrix * vec4(q, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${GLSL_COMMON} varying vec3 vW; void main() { vec3 c = vec3(0.075, 0.05, 0.035) * (uAmb * 1.4 + uKeyColor * uKeyI * 0.22); gl_FragColor = vec4(applyFog(c, vW), 1.0); }`,
  }), n);
  mesh.frustumCulled = false; mesh.userData.noCast = true;
  const r = rng(51);
  return { mesh, seeds: Array.from({ length: n }, () => ({ r: 26 + r() * 46, w: 0.09 + r() * 0.06, h: 34 + r() * 30, ph: r() * 6.28 })) };
}

/** How many of the ribbons there are: they lie in no order, so the first few are as good a sample as any. */
const thin = (m: THREE.Mesh, share: number) => { const g = m.geometry as THREE.InstancedBufferGeometry; g.instanceCount = Math.round((g.attributes.aAt as THREE.InstancedBufferAttribute).count * share); };
const gust = (time: number, still: boolean) => (still ? 0.55 : 0.55 + 0.45 * Math.sin(time * 0.31) * Math.sin(time * 0.13 + 1));
const at = (m: THREE.Mesh) => (m.material as THREE.ShaderMaterial).uniforms;

/** Sand smoking off the dune crests, from the first picture on. */
export function crestSmoke(): Life {
  const crest = ribbons(crestLines(46, rng(733)), true);
  return {
    group: new THREE.Group().add(crest), share: k => thin(crest, k),
    update(time, _cam, s, still) { at(crest).uGust.value = s.wind * (0.45 + 0.55 * gust(time, still)); crest.visible = s.wind > 0.02; },
    dispose() { crest.geometry.dispose(); (crest.material as THREE.Material).dispose(); },
  };
}

/** Sand running low over the road through the afternoon, and the kites over the well site. */
export function afternoon(): Life {
  const rnd = rng(977), low: Parameters<typeof ribbons>[0] = [];
  for (let i = 0; i < 120; i++) {
    const z = zAt(0.53) + (zAt(0.72) - zAt(0.53)) * rnd(), lat = -34 + rnd() * 68, x = pathX(z) + lat;
    low.push({ x, y: heightAt(x, z), z, len: 9 + rnd() * 15, h: 0.22 + rnd() * 0.5, dx: 0.829, dz: 0.559, a: 0.35 + rnd() * 0.5 });
  }
  const run = ribbons(low, false), birds = kites(5);
  const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const cz = zAt(0.5) - 60, cx = pathX(cz) - 60;
  return {
    group: new THREE.Group().add(run, birds.mesh), share: k => { thin(run, k); birds.mesh.count = k > 0.5 ? 5 : 3; },
    update(time, cam, s, still) {
      at(run).uGust.value = Math.max(0, s.wind - 0.35) * 1.5 * gust(time, still); run.visible = s.wind > 0.36;
      birds.mesh.visible = s.sunEl > 6 && Math.abs(cam.position.z - cz) < 700;
      if (!birds.mesh.visible) return;
      birds.seeds.forEach((b, i) => {
        const a = b.ph + time * b.w * (i % 2 ? 1 : -1), dir = i % 2 ? 1 : -1;
        p.set(cx + Math.cos(a) * b.r * (1 + i * 0.12), heightAt(cx, cz) + b.h + Math.sin(a * 1.7) * 3, cz + Math.sin(a) * b.r);
        e.set(0, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir) + Math.PI, 0.3 * dir);
        m.compose(p, q.setFromEuler(e), one.setScalar(1.5)); birds.mesh.setMatrixAt(i, m);
      });
      birds.mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { for (const o of [run, birds.mesh]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}
