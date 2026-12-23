import * as THREE from 'three';
import { U, GLSL_COMMON } from './shaders';

/** Sky dome: gradient, sun, two layers of lit cloud, stars, Milky Way, crescent moon, distant ranges. */
export function makeSky(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 48, 24);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position * 4000.0, 1.0);
        gl_Position = p.xyww;                 // as far away as anything can be: drawn last, it fills only what is left open
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      varying vec3 vDir;

      // one cloud deck: billows broken up by finer edges, from the baked weather map
      float deck(vec2 uv, float cover) {
        float b = texture(tSky, uv).r, e = texture(tSky, uv * 3.7 + 0.31).g, f = texture(tSky, uv * 11.0 + 0.7).g;
        return smoothstep(1.0 - cover, 1.0 - cover + 0.42, b * 0.86 + (e - 0.5) * 0.34 + (f - 0.5) * 0.14);
      }
      float ridge(float a, float seed) { return fbm(vec2(a * 9.0 + seed, seed)) * 0.6 + fbm(vec2(a * 31.0 + seed * 2.0, 3.0)) * 0.3 + vnoise(vec2(a * 170.0, seed)) * 0.06; }

      void main() {
        vec3 dir = normalize(vDir);
        vec3 col = skyColor(dir, 1.0);
        float h = dir.y, cs = dot(dir, uSunDir);
        float px = fwidth(h) + 1e-5, side = sunSide(cs);

        // stars and the Milky Way, under the clouds
        if (uStars > 0.001 && h > -0.02) {
          vec3 nMW = normalize(vec3(0.42, 0.55, 0.72));
          float across = dot(dir, nMW) / 0.17, band = exp(-across * across);
          vec2 g = vec2(dot(dir, normalize(cross(nMW, vec3(0.0, 1.0, 0.0)))), across * 0.17);
          // star clouds with dark rifts through the middle, thinning out in the thick air low down
          float clouds = texture(tSky, g * vec2(0.42, 0.8) + 0.2).r * 0.55 + texture(tSky, g * vec2(1.7, 2.6) + 0.6).g * 0.45;
          float rift = smoothstep(0.44, 0.66, texture(tSky, g * vec2(0.55, 1.9) + 0.43).r * 0.7 + texture(tSky, g * vec2(2.1, 5.0)).g * 0.3) * exp(-across * across * 4.0);
          float milk = band * smoothstep(0.3, 0.72, clouds) * (1.0 - rift * 0.88) * smoothstep(0.03, 0.42, h);
          col += mix(vec3(0.27, 0.32, 0.5), vec3(0.52, 0.42, 0.38), exp(-across * across * 5.0) * 0.6) * milk * (0.87 + 0.26 * hash13(floor(dir * 760.0))) * 0.2 * uStars;
          for (int k = 0; k < 2; k++) {
            float dens = k == 0 ? 210.0 : 430.0;
            vec3 p = dir * dens; vec3 id = floor(p);
            float r = hash13(id + float(k) * 19.0);
            float thr = (k == 0 ? 0.9962 : 0.9935) - band * (k == 0 ? 0.003 : 0.03);
            if (r > thr) {
              vec3 f = fract(p) - 0.5;
              float s = 1.0 - smoothstep(0.0, k == 0 ? 0.26 : 0.34, length(f));
              float mag = pow((r - thr) / (1.0 - thr), 2.0);
              float tw = 0.78 + 0.22 * sin(uTime * (1.0 + r * 3.0) + r * 60.0);
              vec3 tint = mix(vec3(1.0, 0.86, 0.7), vec3(0.76, 0.86, 1.0), hash13(id + 7.0));
              col += tint * s * (0.5 + 5.0 * mag) * (k == 0 ? 1.0 : 0.42) * tw * uStars * smoothstep(-0.02, 0.14, h);
            }
          }
        }

        // the sun: a clean disc with a slightly darker limb
        float ang = acos(clamp(cs, -1.0, 1.0)), aa = fwidth(ang) + 1e-5;
        float disc = 1.0 - smoothstep(0.0185 - aa, 0.0185 + aa, ang);
        float limb = sqrt(max(1.0 - pow(ang / 0.0185, 2.0), 0.0));
        float behind = 1.0;                                             // how much cloud stands in front of it

        if (h > 0.004) {
          vec2 q = dir.xz / (h + 0.085);
          vec2 drift = vec2(uTime * 0.0011, uTime * 0.0007);
          vec2 sd = normalize(uSunDir.xz + vec2(1e-5));
          float up = clamp(uSunDir.y * 2.2, 0.0, 1.0);
          float near = pow(max(cs, 0.0), 6.0), rim = pow(max(cs, 0.0), 28.0);
          float lowS = 1.0 - smoothstep(0.02, 0.4, uSunDir.y);
          float day = clamp(uKeyI / 1.6, 0.0, 1.0) * (1.0 - uNight);
          // after sundown only the clouds over the glow stay lit; the rest go to slate
          float set = smoothstep(-0.01, 0.075, -uSunDir.y);
          vec3 slate = mix(uZenith, uHorizon, 0.16) * 1.15 + uArch * 0.25;
          vec3 ember = uSunColor * uGlow * 0.55 * pow(max(cs, 0.0), 10.0) * exp(-h * 5.0);

          // high cirrus, combed by the wind
          vec2 cu = mat2(0.94, 0.34, -0.34, 0.94) * q * vec2(0.05, 0.085) + drift * 0.6;
          float ci = texture(tSky, cu).b * 0.62 + texture(tSky, cu * vec2(2.3, 1.9) + 0.4).b * 0.38;
          ci = smoothstep(0.5, 0.86, ci) * smoothstep(0.02, 0.2, h) * uCloud * 1.15;
          vec3 ciCol = mix(uHorizon * 0.95 + 0.04, uSunColor * (0.9 + uGlow * 0.55), 0.25 + 0.6 * near) * mix(0.32, 1.0, day);
          ciCol = mix(ciCol, max(slate * 1.35, 0.0) + ember, set) * side;
          col = mix(col, ciCol, clamp(ci, 0.0, 1.0) * 0.62);
          behind *= 1.0 - ci * 0.4;

          // a lower deck of broken cloud with its own light and shade: sample again a step towards the sun, and
          // whatever thickness lies in between shades this point; thin edges near the sun glow
          vec2 u = q * 0.036 + drift + 0.17;
          float cover = 0.26 + uCloud * 0.5;
          float d0 = deck(u, cover);
          if (d0 > 0.002) {
            float d1 = deck(u + sd * 0.0065, cover), d2 = deck(u + sd * 0.017, cover);
            float shade = exp(-(d1 * 1.25 + d2 * 1.0) * (1.15 - 0.3 * up));
            float edge = d0 * (1.0 - d0) * 4.0;
            vec3 lit = uSunColor * (0.5 + 0.95 * day) * mix(1.0, 1.25, near) + uHorizon * 0.12;
            vec3 dark = mix(uZenith, uHorizon, 0.42 + 0.25 * lowS) * mix(0.7, 0.82, day) + uSunColor * 0.06 * lowS;
            vec3 cc = mix(dark, lit, shade * 0.86) + uSunColor * uGlow * rim * edge * 0.8;
            cc = mix(cc, max(slate, 0.0) * mix(0.8, 1.15, shade) + ember * mix(0.5, 1.3, shade), set);
            cc = mix(cc, cc * 0.5, uNight * 0.85) * side + vec3(0.05, 0.06, 0.09) * uNight * uMoon * shade;
            float a = d0 * smoothstep(0.015, 0.13, h) * mix(0.96, 0.5, uNight);
            col = mix(col, mix(cc, skyColor(vec3(dir.x, 0.03, dir.z), 0.0), exp(-h * 16.0) * 0.6), a);
            behind *= 1.0 - a * 0.9;
          }
        }
        col += uSunColor * disc * (0.7 + 0.3 * limb) * uSunI * 4.5 * behind;

        // crescent moon
        if (uMoon > 0.001) {
          float cm = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0)), ma = fwidth(cm) + 1e-5;
          float m = 1.0 - smoothstep(0.0165 - ma, 0.0165 + ma, cm);
          float cut = 1.0 - smoothstep(0.0165 - ma, 0.0165 + ma, acos(clamp(dot(dir, normalize(uMoonDir + vec3(0.0105, 0.0055, 0.0))), -1.0, 1.0)));
          col += (vec3(1.0, 0.95, 0.85) * max(m - cut, 0.0) * 3.0 + vec3(0.05, 0.06, 0.08) * m) * uMoon * behind;
        }

        // two ranges on the horizon, the further one paler
        float a = atan(dir.x, -dir.z);
        float r2 = 0.010 + 0.034 * ridge(a, 11.0), r1 = 0.002 + 0.026 * ridge(a * 1.3, 4.0);
        vec3 air = skyColor(vec3(dir.x, 0.02, dir.z), 0.0);
        vec3 rock = mix(uZenith * 0.55 + uHaze * 0.25, uHaze * 0.5, 0.4) * mix(1.0, 0.55, uNight) * side;
        col = mix(col, mix(rock, air, 0.74), 1.0 - smoothstep(r2 - px, r2 + px, h));
        col = mix(col, mix(rock, air, 0.56), 1.0 - smoothstep(r1 - px, r1 + px, h));

        gl_FragColor = vec4(col, h > r2 ? 0.0 : 1.0);   // alpha 0 marks open sky for the light-shaft pass
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}
