import * as THREE from 'three';
import { U, SAND, GLSL_COMMON } from './shaders';
import type { Erg } from './layout';

/**
 * Sand, gravel plains, the road and (with an erg) dunes: one shader so every ground surface matches.
 * Broad colour and zones come from slow variation; everything close comes from the baked maps, which keep
 * their own grain at any distance: wind ripples that fork, sorted sand, stones half buried in it.
 */
export function terrainMaterial(erg?: Erg): THREE.ShaderMaterial {
  const ex = (i: number) => { const c = erg?.ex[i]; return new THREE.Vector4(c?.[0] ?? 0, c?.[1] ?? 0, c?.[2] ?? -1, c?.[3] ?? 1); };
  const col = (h: string) => ({ value: new THREE.Color(h) });
  return new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uSandA: SAND.a, uSandB: SAND.b, uSandC: SAND.c, uDuneA: SAND.duneA, uDuneB: SAND.duneB,
      uBed: col('#b8946a'), uStoneA: col('#4d3a2e'), uStoneB: col('#a27c58'), uStoneC: col('#cbb89b'),
      uTalus: col('#94603f'), uRoadC: col('#c4a67f'),
      uErgA: { value: new THREE.Vector4(erg?.z0 ?? 0, erg?.z1 ?? 0, erg?.a ?? 0, erg?.b ?? 0) },
      uErgB: { value: new THREE.Vector4(erg?.fade ?? 1, erg?.wl ?? 1, erg?.h ?? 0, erg?.c ?? 0.8) },
      uErgEx0: { value: ex(0) }, uErgEx1: { value: ex(1) },
      uErgRoad: { value: new THREE.Vector4(erg?.road?.z ?? 0, erg?.road?.half ?? 0, erg?.road?.fade ?? 1, erg?.road ? 1 : 0) },
      uErgW: { value: new THREE.Vector2(erg?.wx ?? 0.829, erg?.wz ?? 0.559) },
    },
    defines: erg ? { ERG: '' } : {},
    vertexShader: /* glsl */ `
      varying vec3 vWorld; varying vec3 vNormal;
      #ifdef ERG
      attribute vec3 aBaseN; varying vec3 vBaseN;
      #endif
      void main() {
        vWorld = position; vNormal = normal;
        #ifdef ERG
        vBaseN = aBaseN;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uSandA, uSandB, uSandC, uBed, uStoneA, uStoneB, uStoneC, uTalus, uRoadC, uDuneA, uDuneB;
      uniform vec4 uTracks[4];
      uniform float uDebug;
      varying vec3 vWorld; varying vec3 vNormal;
      #ifdef ERG
      // the dune field of layout.ts, evaluated per pixel so crests stay knife-sharp at any distance
      uniform vec4 uErgA, uErgB, uErgEx0, uErgEx1, uErgRoad;
      uniform vec2 uErgW;
      varying vec3 vBaseN;
      float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
      float duneShape(vec2 p) {
        float u = uErgW.x * p.x + uErgW.y * p.y, v = -uErgW.y * p.x + uErgW.x * p.y;
        float s = (u + 24.0 * sin(v * 0.0119 + 1.3) + 12.0 * sin(v * 0.0297 + u * 0.0041 + 0.4) + 5.0 * sin(v * 0.067 - u * 0.0093 + 2.2)) / uErgB.y;
        float k = floor(s), f = s - k, c = uErgB.w;
        float prof = f < c ? pow(sin(f / c * 1.5707963), 1.5) : pow(max(1.0 - (f - c) / (1.0 - c), 0.0), 1.25);
        float amp = uErgB.z * (0.62 + 0.38 * sin(v * 0.0057 + k * 1.71)) * (0.85 + 0.15 * sin(u * 0.0031 + 0.5));
        return amp * prof;
      }
      float ergMask(vec2 p) {
        float lat = p.x - pathX(p.y);
        float wob = 36.0 * sin(p.y * 0.013 + lat * 0.004);
        float m = ss(uErgA.z, uErgA.z + uErgB.x, lat + wob) * ss(uErgA.w, uErgA.w - uErgB.x, lat - wob)
                * ss(uErgA.x, uErgA.x - uErgB.x, p.y + wob * 0.5) * ss(uErgA.y, uErgA.y + uErgB.x, p.y - wob * 0.5);
        if (uErgEx0.z > 0.0) m *= ss(uErgEx0.z, uErgEx0.z + uErgEx0.w, distance(p, uErgEx0.xy));
        if (uErgEx1.z > 0.0) m *= ss(uErgEx1.z, uErgEx1.z + uErgEx1.w, distance(p, uErgEx1.xy));
        if (uErgRoad.w > 0.5) m *= 1.0 - (1.0 - ss(uErgRoad.y, uErgRoad.y + uErgRoad.z, abs(lat))) * ss(uErgRoad.x - 60.0, uErgRoad.x + 20.0, p.y);
        return m;
      }
      float ergH(vec2 p) { return ergMask(p) * duneShape(p); }
      #endif

      vec3 stoneColor(float id) { return mix(mix(uStoneA, uStoneB, smoothstep(0.12, 0.62, id)), uStoneC, smoothstep(0.8, 0.95, id)); }
      float rutDepth(float d, float line) { return -falling(0.12, 0.32, abs(d - line)); }
      /* One pass of an iron tyre: a flat-bottomed groove, w wide each side of its line, with steep crumbling walls
         and a low ridge of sand squeezed up beside them. Gives the slope across it, and how deep we stand. */
      vec2 tyre(float x, float w) {
        float a = abs(x);
        float wall = smoothstep(w * 0.55, w * 0.78, a) * falling(w * 0.82, w * 1.12, a), ridge = smoothstep(w * 1.05, w * 1.3, a) * falling(w * 1.4, w * 2.4, a);
        return vec2(sign(x) * (wall - ridge * 0.3), falling(w * 0.62, w * 1.02, a));
      }
      #ifndef LITE
      /* The print of a shod hoof, toe towards -y: the wall where the sand broke, the iron's groove, the sole a
         little higher inside it, the heel open and shallow. */
      vec3 hoof(vec2 k, float r) {
        float l = length(k * vec2(1.0, 0.88)); vec2 dir = k / max(length(k), 1e-3);
        float heel = smoothstep(0.1, 0.9, dir.y);
        float wall = smoothstep(r * 0.72, r * 0.88, l) * falling(r * 0.96, r * 1.14, l), sole = smoothstep(r * 0.42, r * 0.54, l) * falling(r * 0.6, r * 0.76, l), rim = smoothstep(r * 1.1, r * 1.25, l) * falling(r * 1.35, r * 1.9, l);
        return vec3(dir * ((wall - rim * 0.3) * (1.0 - heel * 0.65) - sole * 0.55 * (1.0 - heel)), falling(r * 0.86, r * 1.06, l) * (0.55 + 0.45 * smoothstep(r * 0.46, r * 0.72, l) * (1.0 - heel)));
      }
      /* The print of a boot, toe towards +y: sole and heel pressed in, a little sand pushed up round them. */
      vec3 boot(vec2 k) {
        vec2 a = (k - vec2(0.0, 0.05)) / vec2(0.048, 0.1), b = (k + vec2(0.0, 0.098)) / vec2(0.037, 0.036);
        float l = min(length(a), length(b)); vec2 dir = length(a) < length(b) ? a / vec2(0.048, 0.1) : b;
        float wall = smoothstep(0.3, 0.86, l) * falling(0.94, 1.14, l), rim = smoothstep(1.06, 1.2, l) * falling(1.3, 1.9, l);
        return vec3(dir / max(length(dir), 1e-3) * (wall - rim * 0.22), falling(0.72, 1.04, l));
      }
      /* Somebody walked from a to b, left and right by turns. */
      vec3 walk(vec2 f, vec2 a, vec2 b, float seed) {
        float len = distance(a, b); vec2 d = (b - a) / len, r = vec2(-d.y, d.x), q = f - a; float t = dot(q, d), u = dot(q, r), i = floor(t / 0.37 + 0.5);
        if (i < 0.0 || i * 0.37 > len || abs(u) > 0.4) return vec3(0.0);
        float odd = mod(i, 2.0) * 2.0 - 1.0; vec2 h = vec2(hash12(vec2(i, seed)), hash12(vec2(seed, i + 7.0)));
        float turn = odd * 0.16 + (h.x - 0.5) * 0.3, co = cos(turn), si = sin(turn);
        vec2 c = vec2(u - odd * 0.1 - (h.x - 0.5) * 0.07, t - i * 0.37 - (h.y - 0.5) * 0.09);
        vec3 k = boot(vec2(co * c.x - si * c.y, si * c.x + co * c.y)); vec2 g = vec2(co * k.x + si * k.y, co * k.y - si * k.x);
        return vec3(g.x * r + g.y * d, k.z) * (0.55 + 0.45 * h.y);
      }
      #endif

      void main() {
        vec3 p = vWorld; vec2 xz = p.xz;
        vec3 n0 = normalize(vNormal);
        float ergM = 0.0; vec2 gd = vec2(0.0);
        vec2 wd = vec2(0.829, 0.559);
        #ifdef ERG
        {
          float e = 0.3, h0 = ergH(xz);
          gd = vec2(ergH(xz + vec2(e, 0.0)) - h0, ergH(xz + vec2(0.0, e)) - h0) / e;
          vec2 gb = -vBaseN.xz / max(vBaseN.y, 0.2);
          n0 = normalize(vec3(-(gb.x + gd.x), 1.0, -(gb.y + gd.y)));
          ergM = ergMask(xz);
          wd = normalize(mix(wd, uErgW, ergM));
        }
        #endif
        float dist = distance(p, cameraPosition);
        float lat = p.x - pathX(p.z), d = abs(lat);
        vec2 fireward = xz - uFirePos.xz; float camp = smoothstep(150.0, 260.0, dot(fireward, fireward));      // 0 at the camp, 1 away from it

        // slow variation of the land at three sizes, read from one map so it stays cheap
        vec4 m1 = texture(tSky, xz * 0.00173), m2 = texture(tSky, xz.yx * 0.0121 + 0.37), m3 = texture(tSky, xz * 0.071 + 0.11);
        float macro = m1.a * 0.6 + m2.a * 0.4;

        // the road: a compacted bed with worn, broken edges, two ruts that wander, gravel thrown to the sides
        float line = 0.92 + 0.10 * sin(p.z * 0.11) + 0.07 * sin(p.z * 0.047 + 1.1);
        float edge = d - 2.7 + (m3.r - 0.5) * 2.1 + (m2.g - 0.5) * 1.8;
        float road = falling(-0.5, 0.35, edge);
        float berm = smoothstep(-0.55, 0.1, edge) * falling(0.4, 2.2, edge);
        vec4 crumb = texture(tSky, xz * 0.43), grit = texture(tSky, xz * 1.9 + 0.3);
        // blown sand has filled the ruts here and there
        float side = lat > 0.0 ? 0.31 : 0.77;
        float open = 0.12 + 0.88 * smoothstep(0.4, 0.62, texture(tSky, vec2(p.z * 0.0117, side)).r * 0.55 + m3.b * 0.45);
        float rut = -rutDepth(d, line + (m3.g - 0.5) * 0.22 + (crumb.g - 0.5) * 0.16) * road * open;
        // carts have come by more than once, never on quite the same line
        vec2 pressed = vec2(0.0);
        if (road > 0.05 && d < 1.9 && dist < 120.0) {
          vec4 wander = textureLod(tSky, vec2(p.z * 0.0053, side + 0.09), 0.0), worn = textureLod(tSky, vec2(p.z * 0.0171, side + 0.21), 0.0);
          float ragged = (crumb.a - 0.5) * 0.03 + (grit.r - 0.5) * 0.02, w = max(0.036, dist * 0.0011) * (0.86 + 0.4 * grit.a), keep = min(0.036 / w, 1.0);
          for (int i = 0; i < 3; i++) {
            float there = smoothstep(0.34, 0.56, worn[i]) * (i == 0 ? 1.0 : 0.75);
            vec2 t = tyre(d - line - (wander[i] - 0.5) * 0.9 - ragged, w) * there * keep;
            pressed = vec2(pressed.x * (1.0 - t.y * 0.8) + t.x, max(pressed.y, t.y));
          }
          pressed *= road * (0.35 + 0.65 * open) * smoothstep(30.0, 120.0, dot(fireward, fireward));      // no cart has come as far as the fire
        }
        float track = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 ta = uTracks[i].xy, tb = uTracks[i].zw - ta;
          float th = clamp(dot(xz - ta, tb) / max(dot(tb, tb), 1e-3), 0.0, 1.0);
          float td = length(xz - ta - tb * th);
          track = max(track, falling(0.2, 0.62, abs(td - 0.95 - (m3.a - 0.5) * 0.5)) * (1.0 - road));
        }
        vec3 land = country(p.z, m1);
        float reg = smoothstep(0.44, 0.7, macro + (m3.a - 0.5) * 0.3 + (m3.r - 0.5) * 0.12 + dot(land, vec3(-0.05, 0.13, 0.08))) * (1.0 - road);     // gravel plains
        #ifdef ERG
        road *= 1.0 - ergM; rut *= 1.0 - ergM; berm *= 1.0 - ergM; reg *= 1.0 - ergM; track *= 1.0 - ergM;
        #endif
        float slope = 1.0 - n0.y;
        float scree = smoothstep(0.1, 0.32, slope) * (1.0 - ergM);                          // debris below the cliffs

        // loose sand, at two sizes and two orientations so no tile shows
        vec4 sA = texture(tSand, xz / uTile[2]), sB = texture(tSand, R37 * xz / (uTile[2] * 4.6));
        vec2 s = slopeOf(sA) * 0.42 + (slopeOf(sB) * R37) * 0.36;
        float tone = sA.b * 0.58 + sB.b * 0.42;

        // wind ripples: the wind bends round every hump, so direction and strength drift across the sand
        vec2 warp = (vec2(m3.a, m2.g) - 0.5) * vec2(3.0, 2.4) + (vec2(m2.r, m2.a) - 0.5) * 10.0;
        vec2 wp = vec2(-wd.y, wd.x), q = xz + warp;
        vec2 ruv = vec2(dot(q, wd), dot(q, wp));
        vec4 rp = texture(tRipple, ruv / uTile[0]);
        float ripples = smoothstep(0.38, 0.62, m2.r * 0.55 + m3.b * 0.45) * (1.0 - road) * (1.0 - reg * 0.8) * (1.0 - scree) * (1.0 - track * 0.8) * (1.0 - berm * 0.5);
        float mega = 0.35 + 0.65 * ripples;
        #ifdef ERG
        {
          float along = dot(gd, wd);
          float windward = smoothstep(-0.02, 0.09, along), slip = smoothstep(0.24, 0.5, -along);
          ripples = mix(ripples, 0.16 + 0.84 * windward, ergM) * (1.0 - slip * 0.94);
          mega = mix(mega, 0.55 * windward, ergM);
          // slip faces: smooth, with faint tongues where the sand has slid
          vec4 tongue = texture(tSand, vec2(dot(xz, wp) * 0.16, dot(xz, wd) * 0.018));
          s = mix(s, wp * (tongue.r * 2.0 - 1.0) * 0.5 + s * 0.3, slip * ergM);
        }
        #endif
        vec2 rs = slopeOf(rp);
        s = s * (1.0 - ripples * 0.35) + (rs.x * wd + rs.y * wp) * 0.62 * ripples;
        #ifndef LITE
        vec2 ms = slopeOf(texture(tRipple, ruv / (uTile[0] * 6.3) + 0.4));             // the same wind at a larger scale
        s += (ms.x * wd + ms.y * wp) * 0.2 * mega * (1.0 - road);
        #endif

        // stones: buried to a depth that depends on the ground, so plains, shoulders and road fade into each other
        vec2 u1 = xz / uTile[1], u2 = (R37 * xz) / (uTile[1] * 0.42) + 0.2;
        vec4 g1 = texture(tReg, u1), g2 = texture(tReg, u2);
        float scatter = smoothstep(0.55, 0.78, m3.g * 0.45 + m2.b * 0.55) * 0.3 * (1.0 - ergM);
        float a1 = clamp(reg * 0.95 + berm * 0.36 + scatter * (1.0 - road) + scree * 0.62, 0.0, 1.0);
        float a2 = clamp(reg * 0.92 + berm * 0.8 + road * (0.5 - rut * 0.42) + scatter + scree * 0.7 + track * 0.25, 0.0, 1.0) * (1.0 - ergM);
        float soft = mix(0.09, 0.9, smoothstep(10.0, 90.0, dist));       // the map averages out with distance: widen the cut to match
        float t1 = mix(1.03, 0.04, a1), t2 = mix(1.03, 0.04, a2);
        float c1 = smoothstep(t1, t1 + soft, g1.a) * step(0.001, a1), c2 = smoothstep(t2, t2 + soft, g2.a) * step(0.001, a2) * (1.0 - c1);
        // sand is darker where it is tucked in against a stone
        #ifdef LITE
        float tuck = 0.0;
        #else
        float tuck = clamp(texture(tReg, u1, 3.0).a - g1.a, 0.0, 1.0) * a1 + clamp(texture(tReg, u2, 2.5).a - g2.a, 0.0, 1.0) * a2 * 0.7;
        #endif
        s *= 1.0 - road * 0.45;
        s = mix(s, slopeOf(g1) * 0.95, c1);
        s = mix(s, (slopeOf(g2) * R37) * 0.8, c2);
        s *= 1.0 - pressed.y * 0.55 * (1.0 - c2);
        s.x += pressed.x * 0.85 * sign(lat) * (1.0 - c2) * (1.0 - smoothstep(35.0, 110.0, dist));
        // two horses have come this way, at a walk: left and right by turns, the hind foot almost where the forefoot stood
        float trod = 0.0;
        #ifndef LITE
        if (road > 0.3 && dist < 34.0 && d < 1.1) {
          vec2 rag = (grit.gb - 0.5) * 0.05 + (crumb.rb - 0.5) * 0.02; vec3 hp = vec3(0.0);
          for (int i = 0; i < 4; i++) {
            float T = float(i / 2), F = float(i - (i / 2) * 2), stride = 1.58 + T * 0.19;
            float z = p.z / stride + F * 0.5 + T * 0.31, k = floor(z + 0.5);
            vec2 r = vec2(hash12(vec2(k, T * 7.0 + F + 3.0)), hash12(vec2(T * 3.0 + F, k + 19.0)));
            vec2 c = vec2(lat - (T - 0.5) * 0.66 - 0.14 * sin(k * stride * 0.09 + T * 2.1) - (F * 2.0 - 1.0) * 0.125 - (r.y - 0.5) * 0.07, (z - k) * stride - (r.x - 0.5) * 0.18) + rag;
            float a = (F * 2.0 - 1.0) * 0.16 + (r.y - 0.5) * 0.3, co = cos(a), si = sin(a); mat2 turn = mat2(co, -si, si, co);
            float fresh = smoothstep(0.12, 0.5, r.x) * (0.55 + 0.45 * r.y);                     // the wind has half filled some, and taken a few
            hp += hoof(turn * c, 0.074) * fresh + hoof(turn * (c - vec2((r.x - 0.5) * 0.09, 0.15 + r.y * 0.09)), 0.069) * fresh * step(0.3, r.y);
          }
          hp *= (1.0 - smoothstep(16.0, 34.0, dist)) * road * (1.0 - c2);
          s = s * (1.0 - min(hp.z, 1.0) * 0.4) + hp.xy * 0.95; trod = min(hp.z, 1.0);
        }
        #endif

        // boulders in the scree
        vec4 g3 = vec4(0.5); float c3 = 0.0;
        if (scree > 0.01) {
          g3 = texture(tReg, (R37 * xz) / (uTile[1] * 3.4) + 0.6);
          c3 = smoothstep(0.35, 0.35 + max(soft, 0.12), g3.a) * scree;
          s = mix(s, (slopeOf(g3) * R37) * 1.0, c3);
        }

        #if !defined(ERG) && !defined(LITE)
        // the rider's own steps: down from the road to the fire, over to the saddle, across to the rug, and back for wood
        if (camp < 1.0 && dist < 40.0) {
          vec2 f = fireward + (grit.gb - 0.5) * 0.045 + (crumb.rb - 0.5) * 0.05;
          vec3 st = walk(f, vec2(-5.6, 13.4), vec2(-1.9, 6.2), 3.0) + walk(f, vec2(-1.7, 5.9), vec2(0.2, 2.6), 5.0) + walk(f, vec2(0.6, 2.4), vec2(2.7, 1.1), 9.0)
                  + walk(f, vec2(1.9, 2.2), vec2(-1.5, 3.1), 11.0) + walk(f, vec2(-1.3, 1.2), vec2(-2.0, -1.0), 15.0) + walk(f, vec2(3.4, 1.8), vec2(5.6, 5.4), 21.0);
          st *= (1.0 - c1) * (1.0 - c2 * 0.7) * (1.0 - smoothstep(24.0, 40.0, dist));
          s = s * (1.0 - min(st.z, 1.0) * 0.4) + st.xy * 1.15; trod = max(trod, min(st.z, 1.0) * 1.7);
        }
        #endif

        vec3 n = normalize(n0 - vec3(s.x, 0.0, s.y));

        // colour
        vec3 sand = plainSand(m1, m2, uSandA, uSandB, uSandC) * landTint(land);
        #ifdef ERG
        sand = mix(sand, duneSand(m2, uDuneA, uDuneB) * mix(vec3(1.0), landTint(land), 0.6), ergM);
        #endif
        sand *= 0.56 + 0.88 * tone;
        sand *= 1.0 + (rp.b - 0.5) * 0.42 * ripples;
        vec3 clay = uRoadC * mix(vec3(1.0), landTint(land), 0.6) * (0.66 + 0.68 * tone) * (1.0 - rut * mix(0.09, 0.24, smoothstep(14.0, 70.0, dist))) * (1.0 - max(pressed.y * 0.26, trod * 0.18)) * (0.92 + 0.16 * m3.r);
        vec3 grit0 = vec3(1.0) - land.y * vec3(0.16, 0.08, 0.0) - land.z * vec3(0.42, 0.4, 0.34);                 // the stones of each country
        vec3 alb = mix(sand, uBed * mix(vec3(1.0), grit0, 0.6) * (0.6 + 0.8 * tone), reg * 0.65);
        alb = mix(alb, clay, road * 0.86);
        alb = mix(alb, uRoadC * 0.8 * (0.66 + 0.68 * tone), track * 0.6);
        vec3 talus = uTalus * mix(vec3(1.0), vec3(0.62, 0.78, 1.0), land.z);
        alb = mix(alb, talus * (0.6 + 0.8 * tone), scree * 0.75);
        alb *= (1.0 - tuck * 0.62) * (1.0 - trod * 0.16 * (1.0 - road));
        vec3 varn = mix(vec3(1.0), talus * 1.25, scree * 0.7) * grit0;
        alb = mix(alb, stoneColor(g1.b) * varn, c1);
        alb = mix(alb, stoneColor(g2.b) * varn, c2);
        alb = mix(alb, talus * (0.55 + 0.9 * g3.b), c3);

        float vis = sunVis(xz), ao = aoAt(xz);
        if (max(abs(fireward.x), abs(fireward.y)) < 10.0) fireSeen = 1.0 - texture(tFire, fireward / 20.0 + 0.5).r * (1.0 - smoothstep(8.0, 10.0, max(abs(fireward.x), abs(fireward.y))));
        vec3 col = lightSurface(alb, n, p, vis, ao * (1.0 - tuck * 0.5));
        // desert varnish has a faint polish; loose sand only sheens on its smooth lie
        vec3 V = normalize(cameraPosition - p), Hh = normalize(uKeyDir + V);
        float stoneM = max(c1, max(c2, c3));
        float spec = pow(max(dot(n, Hh), 0.0), 36.0) * 0.16 * stoneM + pow(max(dot(n0, Hh), 0.0), 24.0) * 0.03 * (1.0 - stoneM) * (1.0 - smoothstep(30.0, 90.0, dist));
        col += uKeyColor * uKeyI * spec * vis * castSeen;
        gl_FragColor = vec4(applyFog(col, p), 1.0);
        if (uDebug > 0.5) {
          if (uDebug < 1.5) gl_FragColor = vec4(vec3(vis * castSeen), 1.0);
          else if (uDebug < 2.5) gl_FragColor = vec4(vec3(ao), 1.0);
          else if (uDebug < 3.5) gl_FragColor = vec4(applyFog(lightSurface(alb, n0, p, vis, ao), p), 1.0);
          else if (uDebug < 4.5) gl_FragColor = vec4(alb, 1.0);
          else if (uDebug < 5.5) gl_FragColor = vec4(vec3(spec * 8.0), 1.0);
          else gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
        }
      }`,
  });
}
