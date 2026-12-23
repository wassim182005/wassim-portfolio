import * as THREE from 'three';
import { DOMAIN } from './layout';

/**
 * One uniforms object shared by every material: updating it once per frame moves
 * the whole world to the same time of day (sky, fog, light, fire).
 */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 0.1, -1).normalize() },
  uMoonDir: { value: new THREE.Vector3(-0.4, 0.5, -0.75).normalize() },
  uKeyDir: { value: new THREE.Vector3(0, 0.1, -1).normalize() },
  uKeyColor: { value: new THREE.Color() },
  uKeyI: { value: 1 },
  uZenith: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uHaze: { value: new THREE.Color() },
  uArch: { value: new THREE.Color(0, 0, 0) },               // bends the sky's gradient half way up (keys.ts, mid)
  uSunColor: { value: new THREE.Color() },
  uSunI: { value: 1 },
  uGlow: { value: 1 },
  uSide: { value: 0 },                                      // at a low sun: how much darker the sky is away from it
  uAmb: { value: new THREE.Color() },
  uStars: { value: 0 },
  uMoon: { value: 0 },
  uCloud: { value: 0.3 },
  uFogDensity: { value: 0.00055 },
  uFire: { value: 0 },
  uFirePos: { value: new THREE.Vector3() },
  uFireColor: { value: new THREE.Color('#ffa65c') },
  uFlicker: { value: 1 },
  uLamp: { value: new THREE.Vector4() },                    // the lantern at the last pasture: its flame, and how brightly it burns
  uWind: { value: new THREE.Vector3(0.83, 1, 0.56) },      // xz: direction, y: strength
  uDomain: { value: new THREE.Vector4(DOMAIN.x0, DOMAIN.z0, DOMAIN.xs, DOMAIN.zs) },
  tShadow: { value: null as THREE.Texture | null },        // soft sun/moon visibility, top-down
  tAO: { value: null as THREE.Texture | null },            // ambient occlusion, top-down
  tHeight: { value: null as THREE.Texture | null },        // ground + rock height, top-down
  tFire: { value: null as THREE.Texture | null },          // how much of the campfire each spot of ground round it cannot see
  // material maps, baked at start-up (textures.ts): RG slope, B tone, A height or mask
  tRipple: { value: null as THREE.Texture | null },
  tSand: { value: null as THREE.Texture | null },
  tReg: { value: null as THREE.Texture | null },
  tRock: { value: null as THREE.Texture | null },
  tWood: { value: null as THREE.Texture | null },
  tSky: { value: null as THREE.Texture | null },
  uTile: { value: [3.4, 4.3, 1.9, 1, 1.7, 0.62] },          // metres per tile: ripple, reg, sand, rock, wood along and across the grain (textures.ts TILES)
  // cast shadows around the rider (castshadow.ts): a crisp near map and a wider one
  tCastA: { value: null as THREE.Texture | null },
  tCastB: { value: null as THREE.Texture | null },
  uCastA: { value: new THREE.Matrix4() },
  uCastB: { value: new THREE.Matrix4() },
  uCastInfo: { value: new THREE.Vector4(0, 0, 0, 0) },      // on, texel A, texel B, B on
  uFogStart: { value: 60 },                                 // metres of clear air before the haze begins
  uMist: { value: 0 },                                      // ground mist in the hollows (dawn, dusk)
  uHeat: { value: 0 },                                      // midday shimmer
  uNight: { value: 0 },
  uSign: { value: 0 },                                      // the lamps of the lit sign: 0 dark, 1 all burning (monument.ts)
  uTracks: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(1e6, 1e6, 1e6, 1e6)) },   // worn vehicle tracks (x0, z0, x1, z1)                                    // 0 by day → 1 deep night: moonlight carries little colour
  uRes: { value: new THREE.Vector2(1, 1) },                 // framebuffer size in pixels
  uDebug: { value: 0 },                                    // 1: show shadow map, 2: show occlusion
};

/** The tints of the loose sand: three on the open plain, two on the dunes. */
const tint = (h: string) => ({ value: new THREE.Color(h) });
export const SAND = { a: tint('#d2ab80'), b: tint('#bd9061'), c: tint('#dcc39d'), duneA: tint('#d9a05c'), duneB: tint('#c38549') };

export const GLSL_COMMON = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir, uMoonDir, uKeyDir, uKeyColor, uZenith, uHorizon, uHaze, uArch, uSunColor, uAmb, uFirePos, uFireColor;
uniform float uKeyI, uSunI, uGlow, uSide, uStars, uMoon, uCloud, uFogDensity, uFogStart, uMist, uFire, uFlicker, uNight;
uniform vec3 uWind;
uniform vec4 uDomain, uCastInfo, uLamp;
uniform sampler2D tShadow, tAO, tRipple, tSand, tReg, tRock, tWood, tSky, tFire;
uniform highp sampler2DShadow tCastA, tCastB;
uniform mat4 uCastA, uCastB;
uniform float uTile[6];

vec2 domUV(vec2 xz) { return (xz - uDomain.xy) / uDomain.zw; }
/* LITE: the short versions, for small devices. */
#ifdef LITE
float sunVis(vec2 xz) { vec2 uv = domUV(xz); return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 1.0 : texture(tShadow, uv).r; }
#else
/* The terrain shadow map holds two metres to a texel: four weighted taps draw its edges as smooth curves (a cubic
   B-spline) where plain filtering shows steps on far slip faces. */
float sunVis(vec2 xz) {
  vec2 uv = domUV(xz);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  vec2 size = vec2(textureSize(tShadow, 0)), q = uv * size - 0.5, f = fract(q), i = floor(q);
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 0.5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
  return (texture(tShadow, a).r * g0.x + texture(tShadow, vec2(b.x, a.y)).r * g1.x) * g0.y + (texture(tShadow, vec2(a.x, b.y)).r * g0.x + texture(tShadow, b).r * g1.x) * g1.y;
}
#endif
float aoAt(vec2 xz) { vec2 uv = domUV(xz); return (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 1.0 : texture(tAO, uv).r; }

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
float fbm3(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
float winds(float z) { return smoothstep(-1900.0, -1700.0, z) + (1.0 - smoothstep(-2520.0, -2420.0, z)) * smoothstep(-2800.0, -2700.0, z); }
float pathX(float z) { return 60.0 * sin(z * 0.0016) + 25.0 * sin(z * 0.0041 + 1.3) + 8.0 * sin(z * 0.0151 + 2.4) * winds(z); }
/* material maps: surface slope from the RG channels */
vec2 slopeOf(vec4 t) { return t.rg * 2.0 - 1.0; }
const mat2 R37 = mat2(0.7986, 0.6018, -0.6018, 0.7986);
/* Loose sand as it varies over the open plain (m1, m2: the two slow maps of land.ts), and on the dunes. */
vec3 plainSand(vec4 m1, vec4 m2, vec3 a, vec3 b, vec3 c) { return mix(mix(a, b, smoothstep(0.28, 0.72, m1.a * 0.55 + m2.a * 0.45)), c, smoothstep(0.5, 0.8, m1.r * 0.7 + m2.r * 0.3) * 0.55); }
/* The countries of the ride, by how far along it the ground lies (m1: the slowest map, for a ragged border):
   x the orange sand of the Tassili, y the gravel plain of the oilfields, z the dark grit below the volcanoes. */
vec3 country(float z, vec4 m1) {
  z += (m1.a - 0.5) * 240.0;
  float a = smoothstep(-900.0, -740.0, z), b = smoothstep(-1420.0, -1260.0, z), c = smoothstep(-1790.0, -1650.0, z);
  return vec3((1.0 - a) * b, (1.0 - b) * c, (1.0 - c) * smoothstep(-2130.0, -1990.0, z));
}
vec3 landTint(vec3 land) { return vec3(1.0) - land.x * vec3(-0.04, 0.2, 0.42) - land.y * vec3(0.05, 0.05, 0.05) - land.z * vec3(0.1, 0.17, 0.26); }
vec3 duneSand(vec4 m2, vec3 a, vec3 b) { return mix(a, b, smoothstep(0.3, 0.7, m2.a)); }
/* 1 at or below a, 0 at or above b: the descending edge smoothstep() leaves undefined */
float falling(float a, float b, float x) { return 1.0 - smoothstep(a, b, x); }

/* Shadows cast by plants, stones, timber, machines and rock near the camera: crisp close by (map A),
   wider and softer further out (map B), 1 beyond both. */
float castPcf(highp sampler2DShadow t, vec3 c, float e) {
  #ifdef LITE
  vec2 d = vec2(0.4, 0.95) * e;
  return (texture(t, vec3(c.xy + d, c.z)) + texture(t, vec3(c.xy - d, c.z)) + texture(t, vec3(c.x + d.y, c.y - d.x, c.z)) + texture(t, vec3(c.x - d.y, c.y + d.x, c.z))) * 0.25;
  #else
  float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(t, vec3(c.xy + vec2(x, y) * e, c.z));
  return s / 9.0;
  #endif
}
/* How much deeper the surface gets across one filter tap, seen from the light: the depth slack that keeps a
   raking light from striping flat timber with its own shadow. */
float castSlack(mat4 M, vec3 n, float e, float most) {
  vec3 r = vec3(M[0][0], M[1][0], M[2][0]), u = vec3(M[0][1], M[1][1], M[2][1]), d = vec3(M[0][2], M[1][2], M[2][2]);
  float k = length(d), run = abs(dot(n, r)) / dot(r, r) + abs(dot(n, u)) / dot(u, u);
  return min(run / max(dot(n, uKeyDir), 0.05) * e * 3.2, most) * k * 0.5 + 0.00002;
}
float castInside(vec3 c) { vec2 e = abs(c.xy - 0.5) * 2.0; return 1.0 - smoothstep(0.84, 0.98, max(e.x, e.y)); }
float castVis(vec3 p, vec3 n) {
  if (uCastInfo.x < 0.5) return 1.0;
  float slope = 1.0 - clamp(dot(n, uKeyDir), 0.0, 1.0);
  vec3 a = (uCastA * vec4(p + n * (0.005 + 0.012 * slope), 1.0)).xyz * 0.5 + 0.5;
  float inA = castInside(a), near = 1.0, far = 1.0;
  if (inA > 0.0) near = castPcf(tCastA, vec3(a.xy, a.z - castSlack(uCastA, n, uCastInfo.y, 0.3)), uCastInfo.y);
  if (inA < 1.0 && uCastInfo.w > 0.5) {
    vec3 b = (uCastB * vec4(p + n * (0.03 + 0.06 * slope), 1.0)).xyz * 0.5 + 0.5;
    float inB = castInside(b);
    if (inB > 0.0) far = mix(1.0, castPcf(tCastB, vec3(b.xy, b.z - castSlack(uCastB, n, uCastInfo.z, 1.2)), uCastInfo.z), inB);
  }
  return mix(far, near, inA);
}
/* how far the cast maps reach: the painted long shadows (setpieces.ts) take over outside */
float castReach(vec3 p) {
  if (uCastInfo.x < 0.5) return 0.0;
  float a = castInside((uCastA * vec4(p, 1.0)).xyz * 0.5 + 0.5);
  return uCastInfo.w > 0.5 ? max(a, castInside((uCastB * vec4(p, 1.0)).xyz * 0.5 + 0.5)) : a;
}

/* The share of light the sky keeps in a direction, cs = cosine of the angle to the sun: all of it on the sun's side,
   about a third behind it. */
float sunSide(float cs) { return mix(1.0, 0.36 + 0.64 * pow(max(cs, 0.0), 7.0), uSide); }

/* Sky radiance for a direction. Also the fog colour (sharp = 0), so the land melts into the sky
   without painting a second sun on distant ground. */
vec3 skyColor(vec3 dir, float sharp) {
  float h = dir.y;
  float hc = max(h, 0.0);
  float up = pow(hc, 0.5);
  vec3 col = max(mix(uHorizon, uZenith, up) + uArch * 4.0 * up * (1.0 - up), 0.0);
  col = mix(col, uHaze, exp(-hc * 14.0) * 0.5);
  float cs = max(dot(dir, uSunDir), 0.0);
  col *= sunSide(cs);
  float low = exp(-hc * mix(3.5, 11.0, smoothstep(0.0, 0.12, -uSunDir.y)));     // once the sun is down its glow lies along the ground
  col += uSunColor * pow(cs, 6.0) * 0.24 * uGlow * low;                      // warm side of the sky
  col += uSunColor * pow(cs, 40.0) * 0.4 * uGlow * mix(0.4, 1.0, sharp);     // aureole
  col += uSunColor * pow(cs, 420.0) * 1.7 * uGlow * sharp;                   // tight glow round the disc
  float cm = max(dot(dir, uMoonDir), 0.0);
  col += vec3(0.55, 0.62, 0.8) * pow(cm, 60.0) * 0.08 * uMoon;
  if (h < 0.0) col = mix(col, uHaze * 0.92, smoothstep(0.0, 0.12, -h));
  return col;
}

/* Aerial perspective in three depths: clear air close by, a middle distance that keeps its materials,
   and a far distance that gives way to the sky. Tall things stand out of the haze. */
vec3 applyFog(vec3 col, vec3 worldPos) {
  vec3 V = worldPos - cameraPosition;
  float dist = length(V);
  vec3 vd = V / max(dist, 1e-3);
  float d = max(dist - uFogStart, 0.0) * uFogDensity;
  float high = mix(1.0, 0.55, smoothstep(12.0, 130.0, worldPos.y));
  float f = 1.0 - exp(-pow(d, 1.15) * high);
  float mist = uMist * (1.0 - exp(-max(dist - 40.0, 0.0) * 0.0035)) * exp(-max(worldPos.y + 2.0, 0.0) * 0.09);
  f = clamp(1.0 - (1.0 - f) * (1.0 - mist), 0.0, 1.0);
  vec3 fogCol = skyColor(normalize(vec3(vd.x, max(vd.y, 0.02), vd.z)), 0.0);
  float g = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, vec3(g), f * 0.35);                    // colour goes before contrast does
  return mix(col, fogCol, f);
}

/* The campfire: a pool of warm light a few metres across that is gone by ~23 m, so the camp
   reads as a warm island in the cool moonlit desert rather than a floodlight. */
float fireSeen = 1.0;                                     // the ground sets it from the baked shadows (lightmaps.ts bakeFire)
vec3 fireLight(vec3 worldPos, vec3 n) {
  if (uLamp.w > 0.0) {                                    // far from the camp there is only the lantern on the fence
    vec3 l = uLamp.xyz - worldPos; float q = dot(l, l);
    if (q < 100.0) return uFireColor * uLamp.w * mix(1.0, uFlicker, 0.35) * (max(dot(n, normalize(l)), 0.0) * 0.9 + 0.1) * (1.0 - smoothstep(16.0, 100.0, q)) * 5.0 / (1.0 + q * 1.5);
  }
  vec3 L = uFirePos + vec3(0.0, 0.9, 0.0) - worldPos;
  float d2 = dot(L, L);
  float ndl = max(dot(n, normalize(L)), 0.0) * 0.88 + 0.12;
  float reach = 1.0 - smoothstep(36.0, 520.0, d2);
  return uFireColor * uFire * uFlicker * ndl * reach * fireSeen * 13.0 / (1.0 + d2 * 0.24);
}

/* Diffuse lighting shared by terrain, rock and props: key light with soft terrain shadow and cast
   shadows, sky ambient with occlusion, a warm ground bounce and the campfire. By night the moon and
   sky light lose most of their colour (as the eye does in the dark) while firelight keeps all of it. */
float castSeen = 1.0;                                     // what castVis() found, for light that shines through leaves
vec3 lightSurface(vec3 albedo, vec3 n, vec3 p, float vis, float ao) {
  float ndl = max(dot(n, uKeyDir), 0.0);
  castSeen = vis > 0.002 ? castVis(p, n) : 1.0; vis *= castSeen;                 // nothing can darken what lies in the shadow of a mountain
  vec3 key = uKeyColor * uKeyI * ndl * vis;
  vec3 sky = uAmb * (0.6 + 0.4 * n.y) * ao;
  // sunlit sand throws a warm light back up into everything that stands on it
  vec3 bounce = uKeyColor * vec3(1.0, 0.78, 0.55) * uKeyI * 0.2 * clamp(-n.y * 0.5 + 0.5, 0.0, 1.0) * ao * clamp(uKeyDir.y * 1.6 + 0.1, 0.0, 1.0) * (1.0 - uNight);
  // the sky is brighter on the sun's side: at low sun, faces turned that way get a warm share of it
  float lowSun = (1.0 - smoothstep(0.08, 0.5, uSunDir.y)) * smoothstep(-0.12, 0.0, uSunDir.y);
  vec2 sd = normalize(uSunDir.xz + vec2(1e-5));
  float side = max(dot(normalize(n.xz + vec2(1e-5)), sd), 0.0) * (1.0 - abs(n.y));
  sky += uSunColor * uGlow * 0.05 * side * lowSun * ao;
  // rim light: lit edges seen against a low sun glow (silhouettes, crests, palm fronds)
  vec3 V = normalize(cameraPosition - p);
  float back = pow(max(dot(-V, uKeyDir), 0.0), 8.0);
  // (not on open ground: there it would pick out every sand ripple facing the sun)
  float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0) * back * smoothstep(0.0, 0.12, ndl) * (1.0 - smoothstep(0.05, 0.4, uKeyDir.y)) * (1.0 - smoothstep(0.6, 0.93, n.y));
  key += uKeyColor * uKeyI * rim * 0.55 * vis;
  vec3 albM = mix(albedo, vec3(dot(albedo, vec3(0.299, 0.587, 0.114))), uNight * 0.5);
  return albM * (key + sky + bounce) + albedo * fireLight(p, n) * mix(0.6, 1.0, ao);
}
`;
