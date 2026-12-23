import * as THREE from 'three';
import { U, SAND, GLSL_COMMON } from './shaders';

export function formationMaterial(): THREE.ShaderMaterial {
  const col = (h: string) => ({ value: new THREE.Color(h) });
  return new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      // Tassili / Tadrart sandstone: ochre and umber beds, cream bands, near-black desert varnish
      uLavaA: col('#5b4c45'), uLavaB: col('#8d7566'),                                    // trachyte of the Hoggar
      uRockA: col('#9c5e3a'), uRockB: col('#bd834e'), uRockC: col('#d4b189'), uRockD: col('#5a4030'), uSandC: col('#d0a677'),
      uPlainA: SAND.a, uPlainB: SAND.b, uPlainC: SAND.c, uDuneA: SAND.duneA, uDuneB: SAND.duneB,
    },
    vertexShader: /* glsl */ `
      attribute float aH, aTile; attribute vec2 aGround;
      varying vec3 vWorld, vNormal; varying float vH, vTile; varying vec2 vGround;
      void main() { vWorld = position; vNormal = normal; vH = aH; vTile = aTile; vGround = aGround; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec3 uLavaA, uLavaB, uRockA, uRockB, uRockC, uRockD, uSandC, uPlainA, uPlainB, uPlainC, uDuneA, uDuneB;
      varying vec3 vWorld, vNormal; varying float vH, vTile; varying vec2 vGround;
      vec3 strata(vec3 p, float warp, float stain) {
        float b = (p.y + warp) * 0.3;
        float id = floor(b), f = fract(b), t = hash12(vec2(id, 3.1));
        vec3 c = mix(uRockA, uRockB, smoothstep(0.12, 0.55, t));
        c = mix(c, uRockC, smoothstep(0.72, 0.93, t) * mix(0.75, 0.22, smoothstep(0.32, 0.68, stain)));        // pale beds, stained by what washed down over them
        c = mix(c, uRockD, step(0.95, t) * 0.7);
        float w = fwidth(b) + 0.02;
        float seam = smoothstep(0.0, 0.05 + w, f) * (1.0 - smoothstep(0.95 - w, 1.0, f));
        return c * (0.72 + 0.28 * seam);
      }
      void main() {
        vec3 p = vWorld;
        // which rock (rocks.ts, aTile): bedded sandstone, the dark carved sandstone of the Tassili, or lava
        float kind = floor((vTile + 1.0) / 100.0), tile = vTile - 100.0 * kind, carved = kind == 1.0 ? 1.0 : 0.0; bool lava = kind > 1.5;
        vec3 n0 = normalize(vNormal), n = n0;
        float dist = distance(p, cameraPosition);
        vec3 w = pow(abs(n0), vec3(4.0)); w /= w.x + w.y + w.z;
        float warp = (texture(tSky, p.xz * 0.0024).a - 0.5) * 9.0 + (texture(tSky, p.xz * 0.016).r - 0.5) * 1.6;
        float y = p.y + warp * 0.5;

        // the baked sandstone, projected on each face: hand-sized relief, and the same rock again at cliff scale
        float S = tile * uTile[3];
        vec2 ux = vec2(p.z, y) / S, uz = vec2(p.x, y) / S, uy = p.xz / S;
        if (lava) { ux = vec2(y * 0.45, p.z) / S; uz = vec2(y * 0.45, p.x) / S; }                    // its joints stand upright
        vec4 a = texture(tRock, ux), b = texture(tRock, uz + 0.37), A = texture(tRock, ux * 0.21 + 0.2), B = texture(tRock, uz * 0.21 + 0.61);
        vec4 t = texture(tRock, uy * 0.7 + 0.13);
        vec2 sx = slopeOf(a) * 0.8 + slopeOf(A) * 0.75, sz = slopeOf(b) * 0.8 + slopeOf(B) * 0.75, sy = slopeOf(t) * 0.6;
        if (lava) { sx = sx.yx; sz = sz.yx; }
        n = normalize(n0 - vec3(0.0, sx.y, sx.x) * w.x - vec3(sz.x, sz.y, 0.0) * w.z - vec3(sy.x, 0.0, sy.y) * w.y);
        float tone = (a.b * w.x + b.b * w.z + t.b * w.y) * 0.5 + (A.b * w.x + B.b * w.z + 0.5 * w.y) * 0.5;
        float cav = mix(1.0, (a.a * w.x + b.a * w.z + t.a * w.y), 0.75) * mix(1.0, (A.a * w.x + B.a * w.z + w.y), 0.8);

        float wall = 1.0 - smoothstep(0.35, 0.75, n0.y);
        // desert varnish: dark water-drawn streaks that start under the ledges and fade down the face, and the
        // near-black patina of faces that have stood in the sun for ages, broken where rock has come away since
        float along = p.x * 0.8 + p.z * 0.6;
        float streak = texture(tSky, vec2(y * 0.0032, along * 0.0062)).b * 0.62 + texture(tSky, vec2(y * 0.011, along * 0.021)).b * 0.38;
        float old = texture(tSky, vec2(along * 0.0091, y * 0.019)).r * 0.6 + texture(tSky, vec2(along * 0.031, y * 0.06) + 0.4).a * 0.4;
        vec3 bare = strata(p, warp, streak * 0.55 + old * 0.45);
        bare = mix(bare, mix(uRockA * 0.94, uRockB, smoothstep(0.35, 0.7, old)) * (0.86 + 0.14 * smoothstep(0.2, 0.5, bare.r)), carved * 0.78);           // one thick bed all the way up
        if (lava) bare = mix(uLavaA, uLavaB, smoothstep(0.3, 0.72, old * 0.6 + streak * 0.4));
        vec3 alb = bare * (0.6 + 1.08 * tone) * mix(0.42, 1.0, cav);
        float varnish = max(smoothstep(0.5, 0.8, streak) * 0.75, smoothstep(0.5 - 0.09 * carved, 0.68, old + (tone - 0.5) * 0.35) * mix(0.62, 0.88, carved));
        alb = mix(alb, alb * vec3(0.46, 0.4, 0.38), wall * varnish * (lava ? 1.0 : smoothstep(0.25, 0.45, vH)));

        // talus: fallen blocks of every size lying in their own sand
        float talus = (1.0 - smoothstep(0.32, 0.5, vH)) * smoothstep(0.2, 0.45, n0.y);
        if (lava) talus = step(-1e3, vGround.x);                        // whatever lies in its scree is scree, however steep; the rock itself stays bare
        // laid on from above, but from the side where the face itself is steep: there it would smear into stripes
        vec3 face = abs(cross(dFdx(p), dFdy(p)));
        vec2 q = face.y > 0.45 * length(face) ? p.xz : face.x > face.z ? p.zy : p.xy;
        if (talus > 0.01) {
          vec4 g1 = texture(tReg, q / (tile * 2.4)), g2 = texture(tReg, (R37 * q) / (tile * 0.8) + 0.4);
          float soft = mix(0.08, 0.7, smoothstep(40.0, 300.0, dist));
          float c1 = smoothstep(0.16, 0.16 + soft, g1.a), c2 = smoothstep(0.22, 0.22 + soft, g2.a) * (1.0 - c1);
          vec3 bed = mix(uRockA * 0.85, uSandC * 0.8, 0.5 + 0.5 * texture(tSky, p.xz * 0.02).r) * (0.6 + 0.8 * texture(tSand, q * 0.4).b);
          if (lava) bed = mix(uLavaA, uSandC * 0.8, 0.35 + 0.4 * texture(tSky, p.xz * 0.02).r) * (0.6 + 0.8 * texture(tSand, q * 0.4).b);
          vec3 rub = bed, r0 = lava ? uLavaA * 0.8 : uRockD, r1 = lava ? uLavaB : uRockB;
          rub = mix(rub, mix(r0, r1, g1.b) * 0.95, c1); rub = mix(rub, mix(r0, r1, g2.b), c2);
          vec2 gs = mix(slopeOf(g2) * R37 * c2, slopeOf(g1), c1);
          alb = mix(alb, rub, talus * 0.9);
          n = normalize(mix(n, normalize(n0 - vec3(gs.x, 0.0, gs.y) * 0.95), talus * 0.9));
          cav = mix(cav, 1.0 - clamp(texture(tReg, q / (tile * 2.4), 3.0).a - g1.a, 0.0, 1.0) * 0.6, talus);
        }
        // sand blown onto ledges and tops
        float ledge = smoothstep(0.62, 0.9, n0.y + (t.b - 0.5) * 0.25) * (1.0 - talus) * mix(0.82, 0.42, smoothstep(150.0, 900.0, dist));
        ledge *= lava ? 0.35 : 1.0 - 0.45 * carved;
        alb = mix(alb, uSandC * (0.7 + 0.6 * texture(tSand, p.xz * 0.5).b), ledge);
        n = normalize(mix(n, n0, ledge * 0.7));

        // and sand the wind has banked against the foot, further up in some places than in others
        float above = p.y - vGround.x, bank = 0.0;
        if (above < 7.0) {
          vec4 m1 = texture(tSky, p.xz * 0.00173), m2 = texture(tSky, p.zx * 0.0121 + 0.37), m3 = texture(tSky, p.xz * 0.031 + 0.11);
          float reach = (0.5 + 3.6 * smoothstep(0.3, 0.75, m2.g * 0.35 + m1.r * 0.3 + m3.r * 0.35)) * min(1.0, tile / 6.0), fray = (m3.b - 0.5) * 0.5 + (texture(tSky, p.xz * 0.23).r - 0.5) * 0.22;
          bank = 1.0 - smoothstep(0.62, 1.0, above / reach + fray);
          vec4 sA = texture(tSand, p.xz / uTile[2]), sB = texture(tSand, R37 * p.xz / (uTile[2] * 4.6));
          vec3 sand = mix(plainSand(m1, m2, uPlainA, uPlainB, uPlainC) * landTint(country(p.z, m1)), duneSand(m2, uDuneA, uDuneB), vGround.y) * (0.56 + 0.88 * (sA.b * 0.58 + sB.b * 0.42));
          float lies = smoothstep(0.2, 0.5, n0.y);              // sand slides off steep rock and leaves its dust there
          alb = mix(alb, sand * (0.75 + 0.5 * tone), bank * (1.0 - lies) * 0.45);
          bank *= lies;
          alb = mix(alb, sand, bank * 0.94);
          vec2 s = slopeOf(sA) * 0.42 + (slopeOf(sB) * R37) * 0.36;
          n = normalize(mix(n, normalize(vec3(n0.x * 0.55 - s.x, 1.0, n0.z * 0.55 - s.y)), bank));
          cav = mix(cav, 1.0, bank);
        }

        float vis = mix(1.0, sunVis(p.xz), max(smoothstep(0.4, 0.85, n0.y), bank));
        float ao = mix(mix(0.5, 1.0, smoothstep(0.0, 0.3, vH)) * mix(0.78, 1.0, smoothstep(-0.2, 0.6, n0.y)), aoAt(p.xz), bank) * cav;
        vec3 col = lightSurface(alb, n, p, vis, ao);
        gl_FragColor = vec4(applyFog(col, p), 1.0);
      }`,
  });
}
