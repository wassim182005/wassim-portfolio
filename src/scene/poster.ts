import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';
import { BOOK, STATION } from './layout';
import { heightAt } from './noise';
import inkUrl from '../assets/poster/ink.avif?url';
import inkSmallUrl from '../assets/poster/ink-s.avif?url';
import inkPlainUrl from '../assets/poster/ink.webp?url';

/** The printed sheet, in metres, and where its centre hangs on the way station's board (station frame). */
export const SHEET = { w: 0.92, h: 0.92 * (2944 / 2048), x: -0.8, y: 1.72, z: 0.108 };
export const sheetCentre = () => {
  const c = Math.cos(STATION.yaw), s = Math.sin(STATION.yaw), y = heightAt(STATION.x, STATION.z);
  return { at: new THREE.Vector3(STATION.x + SHEET.x * c + SHEET.z * s, y + SHEET.y, STATION.z - SHEET.x * s + SHEET.z * c), normal: new THREE.Vector3(s, 0, c), up: new THREE.Vector3(0, 1, 0) };
};

const TILT = -0.017;                                        // nobody hangs a notice dead level
/** Where it is nailed, in fractions of the sheet. */
const NAILS: [number, number][] = [[0.5, 0.965], [0.05, 0.955], [0.93, 0.945], [0.05, 0.2], [0.95, 0.21]];
/** How far the paper stands off the boards, `q` in fractions of the sheet: held down at the nails, slack between them, the lower corners curled. */
const LIFT = /* glsl */ `
  uniform float uTime; uniform vec3 uWind; uniform vec2 uSheet;
  float lift(vec2 q) {
    vec2 e = abs(q - 0.5) * 2.0;
    float low = 1.0 - q.y, corner = smoothstep(0.62, 1.0, e.x) * smoothstep(0.80, 1.0, low);
    float gust = pow(0.5 + 0.5 * sin(uTime * 0.7 - 1.3), 3.0) * uWind.y;
    float h = 0.005 + 0.006 * sin(q.y * 9.0 + 0.6) * sin(q.x * 5.0 + 1.0) * smoothstep(0.0, 0.1, low);
    h += (exp(-pow((q.y - 0.735) * 20.0, 2.0)) + exp(-pow((q.y - 0.283) * 20.0, 2.0))) * 0.008;                               // the old folds still stand a little
    h += smoothstep(0.7, 1.0, e.x) * pow(sin(3.1416 * clamp((q.y - 0.2) / 0.75, 0.0, 1.0)), 1.4) * (q.x < 0.5 ? 0.008 : 0.013);   // the sides bow out between two nails
    float pin = 0.0; vec2 n[5] = vec2[5](${NAILS.map(([u, v]) => `vec2(${u}, ${v})`).join(', ')});
    for (int i = 0; i < 5; i++) { vec2 d = (q - n[i]) * uSheet; pin = max(pin, exp(-dot(d, d) * 230.0)); }
    h = mix(max(h, 0.002), 0.001, pin);
    h += corner * (0.085 + 0.03 * gust * sin(uTime * 9.0 + q.x * 5.0)) * (q.x < 0.5 ? 0.62 : 1.0);
    h += smoothstep(0.86, 1.0, low) * (0.012 + 0.012 * gust * sin(uTime * 7.0 + q.x * 7.0)) * (1.0 - e.x);
    return h;
  }`;

/**
 * The wanted poster as an object: a sheet of rag paper nailed to the boards, folded twice across before it was hung,
 * with edges the wind has been at. The print is the letterpress art of tools/poster.mjs, so ink, creases, nail shadows
 * and morning light all share one surface. The lower corners lift when a gust comes through.
 */
export function makePoster(renderer: THREE.WebGLRenderer): { group: THREE.Group; print: (small: boolean) => Promise<void>; dispose: () => void } {
  const NX = 40, NY = 58, geo = new THREE.PlaneGeometry(1, 1, NX, NY);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 90, 255]), 1, 1); blank.needsUpdate = true;
  const size = { value: new THREE.Vector2(SHEET.w, SHEET.h) };
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, userData: { torn: true },
    uniforms: { ...U, tInk: { value: blank as THREE.Texture }, uSheet: size },
    vertexShader: /* glsl */ `
      ${LIFT}
      varying vec2 vUv; varying vec3 vWorld, vNormal, vTan; varying float vLift;
      void main() {
        vUv = uv; float e = 0.012;
        float h = lift(uv), hx = lift(uv + vec2(e, 0.0)), hy = lift(uv + vec2(0.0, e));
        vec3 p = vec3((uv - 0.5) * uSheet, h);
        vec3 n = normalize(vec3(-(hx - h) / (e * uSheet.x), -(hy - h) / (e * uSheet.y), 1.0));
        vec4 w = modelMatrix * vec4(p, 1.0);
        vWorld = w.xyz; vNormal = mat3(modelMatrix) * n; vTan = mat3(modelMatrix) * vec3(1.0, 0.0, 0.0); vLift = h;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform sampler2D tInk; uniform vec2 uSheet;
      varying vec2 vUv; varying vec3 vWorld, vNormal, vTan; varying float vLift;
      float fibre(vec2 q) { return texture(tSky, q * vec2(0.9, 5.0)).b * 0.5 + texture(tSky, q.yx * vec2(1.7, 3.0) + 0.3).g * 0.5; }
      float weight(vec3 i) { return max(i.r, i.g); }
      void main() {
        vec2 q = vUv * uSheet;                                                    // metres on the sheet
        float edge = min(min(q.x, uSheet.x - q.x), min(q.y, uSheet.y - q.y));
        float wear = texture(tSky, q * 0.55 + 0.2).r, tooth = texture(tSky, q * 3.7).g;
        // deckled, bitten edges, and one torn corner
        float nick = texture(tSky, q * 1.35 + 0.61).g;
        float bite = 0.003 + 0.013 * smoothstep(0.45, 0.95, wear) + 0.004 * nick + 0.0016 * tooth + 0.022 * smoothstep(0.80, 0.9, nick) * smoothstep(0.55, 0.8, wear);
        float tear = (vUv.x - vUv.y * -1.0) - 1.952 + (nick - 0.5) * 0.05;        // top right
        float keep = min(edge - bite, -tear * 0.6), cover = clamp(keep / max(fwidth(keep), 1e-5) + 0.5, 0.0, 1.0);
        #ifdef SMOOTH_EDGE
        if (cover < 0.01) discard;
        #else
        if (cover < 0.5) discard;
        cover = 1.0;
        #endif

        // the type was pressed into the sheet: every edge of ink has a lit side and a shaded one (one screen pixel wide at least)
        vec2 grain = fwidth(vUv), px = max(vec2(1.0 / 1365.0, 1.0 / 1963.0), grain * 0.9);
        vec3 ink = texture(tInk, vUv, -0.6).rgb;
        vec2 press = vec2(weight(texture(tInk, vUv + vec2(px.x, 0.0), -0.6).rgb), weight(texture(tInk, vUv + vec2(0.0, px.y), -0.6).rgb)) - weight(ink);
        press *= 1.0 - smoothstep(0.0022, 0.006, grain.x);
        float fib = fibre(q), blot = texture(tSky, q * 0.21 + 0.55).a;
        vec3 paper = mix(vec3(0.61, 0.51, 0.355), vec3(0.40, 0.275, 0.15), clamp(exp(-edge * 13.0) * 0.72 + (blot - 0.45) * 0.55, 0.0, 1.0));
        paper *= 0.88 + 0.24 * fib;
        // foxing, one tide mark where rain once reached, and the oil of the ink that has crept into the paper round the heavy letters
        paper *= 1.0 - 0.2 * smoothstep(0.7, 0.86, texture(tSky, q * 1.9 + 0.7).r) - 0.12 * exp(-pow((q.y - 0.29 - 0.05 * sin(q.x * 9.0) - 0.04 * blot) * 70.0, 2.0));
        paper *= mix(vec3(1.0), vec3(0.88, 0.82, 0.71), smoothstep(0.12, 0.75, weight(textureLod(tInk, vUv, 5.2).rgb)) * 0.6);
        // creases: a lit side, a shaded side, and ink rubbed off along the line
        // (it was rolled and folded twice across, so no crease runs through the face)
        vec2 f = vec2(q.y - uSheet.y * 0.735, q.y - uSheet.y * 0.283) + (vec2(wear, tooth) - 0.5) * 0.005;
        vec2 cr = exp(-pow(f / 0.0026, vec2(2.0))), soft = exp(-pow(f / 0.011, vec2(2.0)));
        float rub = max(cr.x, cr.y) * smoothstep(0.25, 0.75, tooth);
        vec3 n = normalize(vNormal), T = normalize(vTan), B = cross(n, T);
        if (!gl_FrontFacing) n = -n;
        vec2 s = vec2(0.0, -(f.x * cr.x + f.y * cr.y) / 0.0036 * 0.7 - (f.x * soft.x + f.y * soft.y) / 0.015 * 0.42) + (vec2(texture(tSky, q * 4.1).g, texture(tSky, q * 4.1 + 0.4).g) - 0.5) * 0.22;
        s -= press * 0.42;

        // nails: the sheet gives way under the head, a rust halo here, a short shadow away from the light; the heads themselves are geometry
        float nail = 1.0, halo = 0.0;
        vec3 Ls = vec3(dot(uKeyDir, T), dot(uKeyDir, B), max(dot(uKeyDir, n), 0.15));
        for (int i = 0; i < 5; i++) {
          vec2 c = i == 0 ? vec2(0.5, 0.965) : i == 1 ? vec2(0.05, 0.955) : i == 2 ? vec2(0.93, 0.945) : i == 3 ? vec2(0.05, 0.2) : vec2(0.95, 0.21);
          vec2 d = q - c * uSheet, sd = d + Ls.xy / Ls.z * 0.0032; float r = length(d);
          s += d / max(r, 1e-4) * 0.55 * smoothstep(0.004, 0.009, r) * exp(-r * r * 3600.0);
          nail *= 1.0 - 0.85 * (1.0 - smoothstep(0.0078, 0.0115, length(sd)));
          halo = max(halo, 1.0 - smoothstep(0.008, 0.03 + 0.01 * tooth, length(d * vec2(1.0, 0.72) + vec2(0.0, 0.005))));
        }
        n = normalize(n - T * s.x - B * s.y);
        float hold = 1.0 - rub * 0.5;
        vec3 alb = mix(paper, vec3(0.215, 0.014, 0.009) * (0.8 + 0.4 * fib), clamp(ink.g * 1.12 * hold, 0.0, 0.97));
        alb = mix(alb, vec3(0.012, 0.008, 0.006), clamp(ink.r * 1.16 * hold, 0.0, 0.985));
        if (!gl_FrontFacing) alb = paper * 0.86;
        alb = mix(alb, alb * vec3(0.70, 0.45, 0.28), halo * 0.55);

        float vis = sunVis(vWorld.xz) * nail;
        vec3 col = lightSurface(alb, n, vWorld, vis, 0.9);
        // thin paper lets some of the sun through where it lifts off the boards
        float back = max(dot(-n, uKeyDir), 0.0);
        col += alb * vec3(1.0, 0.74, 0.46) * uKeyColor * uKeyI * back * 0.35 * smoothstep(0.015, 0.06, vLift) * castVis(vWorld - n * 0.02, -n);
        // a torn edge shows the paler core of the sheet
        col = mix(col, col * 1.35 + 0.02 * uAmb, 1.0 - smoothstep(0.0, 0.0028, keep));
        gl_FragColor = vec4(applyFog(col, vWorld), cover);
      }`,
  });
  const sheet = new THREE.Mesh(geo, mat); sheet.rotation.z = TILT;
  sheet.frustumCulled = false; sheet.userData.noCast = true;
  const group = new THREE.Group();
  const c = sheetCentre();
  group.position.copy(c.at); group.rotation.y = STATION.yaw;
  group.add(sheet);

  /* What the sheet and the sketchbook below it keep the sun from, worked out from their shapes: a sheet a few millimetres
     off the wood throws a shadow far finer than the shadow maps can draw. Two quads, the boards and the ledge. */
  const card = new THREE.BufferGeometry(), face = -0.0075, low = BOOK.y - SHEET.y + 0.0022;
  card.setAttribute('position', new THREE.Float32BufferAttribute([-0.62, low, face, 0.62, low, face, 0.62, 0.74, face, -0.62, 0.74, face, 0.05, low, 0.083, 0.56, low, 0.083, 0.56, low, -0.011, 0.05, low, -0.011], 3));
  card.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const shade = new THREE.Mesh(card, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...U, uSheet: size, uBook: { value: new THREE.Vector4(BOOK.x - SHEET.x, BOOK.y - SHEET.y, BOOK.w, BOOK.h) }, uFoot: { value: BOOK.z - SHEET.z } },
    vertexShader: 'varying vec3 vP, vN, vWorld; void main() { vP = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${LIFT.replace('uniform float uTime; uniform vec3 uWind; ', '')}
      uniform vec4 uBook; uniform float uFoot; uniform mat4 modelMatrix; varying vec3 vP, vN, vWorld;
      float within(vec2 p, vec2 c, vec2 h, float soft) { vec2 d = abs(p - c) - h; return falling(-soft, soft, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0)); }
      void main() {
        float dist = length(vWorld - cameraPosition); if (dist > 34.0) discard;
        mat3 M = mat3(modelMatrix); vec3 L = uKeyDir * M; L.z = max(L.z, 0.12);
        // the book leans back against the boards; the way of the light crosses it t further on
        float lean = uFoot - 0.12 * clamp(vP.y - uBook.y, 0.0, 2.0 * uBook.w), t = max(lean - vP.z, 0.0) / L.z, dim;
        float s = within(vP.xy + L.xy * t, vec2(uBook.x, uBook.y + uBook.w), uBook.zw, 0.0015 + 0.03 * t) * step(vP.z, lean);
        if (vN.y > 0.5) {
          vec2 d = abs(vP.xz - vec2(uBook.x, uFoot - 0.006)) - vec2(uBook.z, 0.012); dim = 0.6 * exp(-length(max(d, 0.0)) / 0.009);
        } else {
          mat2 R = mat2(${Math.cos(TILT).toFixed(5)}, ${(-Math.sin(TILT)).toFixed(5)}, ${Math.sin(TILT).toFixed(5)}, ${Math.cos(TILT).toFixed(5)});
          vec2 q = R * vP.xy + uSheet * 0.5, run = R * L.xy / L.z, half_ = uSheet * 0.5 - 0.007;
          float h = lift(clamp(q / uSheet, 0.0, 1.0)) + ${(-face).toFixed(4)}; h = lift(clamp((q + run * h) / uSheet, 0.0, 1.0)) + ${(-face).toFixed(4)};
          s = max(s, within(q + run * h, uSheet * 0.5, half_, 0.0022 + 0.07 * h));
          vec2 d = abs(q - uSheet * 0.5) - half_; dim = 0.4 * exp(-length(max(d, 0.0)) / (0.006 + 0.45 * h));
          vec2 b = abs(vP.xy - vec2(uBook.x, uBook.y + uBook.w)) - uBook.zw; dim = max(dim, 0.34 * exp(-length(max(b, 0.0)) / 0.016));
        }
        vec3 n = normalize(M * vN), lit = lightSurface(vec3(1.0), n, vWorld, sunVis(vWorld.xz), 1.0), dark = lightSurface(vec3(1.0), n, vWorld, 0.0, 1.0) + lit * vec3(0.11, 0.09, 0.07);
        vec3 col = mix(vec3(1.0), min(dark / max(lit, vec3(1e-4)), vec3(1.0)), s) * (1.0 - dim);
        gl_FragColor = vec4(mix(col, vec3(1.0), smoothstep(16.0, 34.0, dist)), 1.0);
      }`,
  }));
  shade.renderOrder = 1; shade.userData.noCast = true; group.add(shade);

  // forged nails: a low head beaten to seven uneven faces
  const head = new THREE.LatheGeometry([[0.0086, -0.002], [0.0091, 0.0008], [0.0076, 0.0034], [0.0044, 0.0053], [0, 0.0058]].map(([r, y]) => new THREE.Vector2(r, y)), 7).toNonIndexed().rotateX(Math.PI / 2); head.computeVertexNormals();
  const nails = new THREE.InstancedMesh(head, new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: 'varying vec3 vW, vN; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${GLSL_COMMON} varying vec3 vW, vN; void main() { vec3 n = normalize(vN), V = normalize(cameraPosition - vW); float rust = smoothstep(0.42, 0.62, texture(tSky, vW.xy * 21.0).g); vec3 a = mix(vec3(0.05, 0.045, 0.042), vec3(0.15, 0.062, 0.03), rust * 0.75); float vis = sunVis(vW.xz); vec3 c = lightSurface(a, n, vW, vis, 0.9) + uKeyColor * uKeyI * vis * castSeen * pow(max(dot(n, normalize(V + uKeyDir)), 0.0), 26.0) * mix(0.3, 0.05, rust) + uAmb * 0.05 * pow(1.0 - max(dot(n, V), 0.0), 2.0); gl_FragColor = vec4(applyFog(c, vW), 1.0); }`,
  }), 5);
  NAILS.forEach(([u, v], i) => nails.setMatrixAt(i, new THREE.Matrix4().makeRotationZ(i * 0.7).scale(new THREE.Vector3(1 + 0.06 * Math.sin(i * 4), 1, 1)).setPosition((u - 0.5) * SHEET.w, (v - 0.5) * SHEET.h, 0.0042)));
  nails.frustumCulled = false; nails.userData.noCast = true; nails.rotation.z = TILT;
  group.add(nails);

  let ink: THREE.Texture | null = null;
  const print = async (small: boolean) => {
    const load = async (url: string) => {
      const r = await fetch(url); if (!r.ok) throw new Error(`poster art: ${r.status}`);
      return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' });
    };
    ink = new THREE.Texture(await load(small ? inkSmallUrl : inkUrl).catch(() => load(inkPlainUrl)));              // a browser without AVIF (Safari before 16), or a download that broke off
    ink.flipY = false; ink.generateMipmaps = true; ink.minFilter = THREE.LinearMipmapLinearFilter; ink.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); ink.needsUpdate = true;
    renderer.initTexture(ink);
    mat.uniforms.tInk.value = ink;
  };
  return { group, print, dispose: () => { for (const m of [sheet, shade, nails]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } nails.dispose(); blank.dispose(); ink?.dispose(); } };
}
