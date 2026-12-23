import { BufferGeometry, Float32BufferAttribute, Matrix4, SphereGeometry, Vector3 } from 'three';
import { SITES } from '../layout';
import { heightAt } from '../noise';
import { Kit, MAT, part, WATER_LEVEL, type Props } from './kit';

/**
 * The two December results, built the way a frontier town would announce them: letters sawn from boards, nailed to
 * studs, propped from behind. "2ND" is pale paint on bare timber beside the road; "1ST" is red, edged in iron and
 * set with lamps, and it stands on a trestle in the oasis pond, with the sun going down behind it.
 */
export type Sign = Props & { at: [number, number, number]; yaw: number; h: number; eye: number; arc: number; lamps: { x: number; y: number; phase: number }[] };

type Pt = [number, number];
const S = 0.17, C = 0.1, I = 0.032;                 // stroke, outer chamfer, inner chamfer, in cap heights

/* Condensed block letters with cut corners. `parts` are convex (so boards can be sawn from them); `rings` are the
   outlines, interior on the left. */
type Glyph = { w: number; parts: Pt[][]; rings: Pt[][]; studs: number[] };
const GLYPHS: Record<string, Glyph> = (() => {
  const s = 0.5, R = s - S, top = 1 - S, mid0 = 0.5 - S / 2, mid1 = 0.5 + S / 2, end = 0.3;
  const capTL: Pt[] = [[0, 1 - C], [S, top - I], [S + I, top], [C, 1]], capTR: Pt[] = [[R - I, top], [R, top - I], [s, 1 - C], [s - C, 1]];
  const bar: Pt[] = [[S + I, top], [R - I, top], [s - C, 1], [C, 1]];
  const footL: Pt[] = [[0, C], [C, 0], [S + I, S], [S, S + I]], footR: Pt[] = [[R - I, S], [s - C, 0], [s, C], [R, S + I]];
  const base: Pt[] = [[C, 0], [s - C, 0], [R - I, S], [S + I, S]];
  return {
    '1': {
      w: 0.36, studs: [0.26],
      parts: [[[0.16, 0], [0.36, 0], [0.36, 1], [0.16, 1]], [[0, 0.72], [0.16, 0.8], [0.16, 1], [0, 0.89]]],
      rings: [[[0.16, 0], [0.36, 0], [0.36, 1], [0.16, 1], [0, 0.89], [0, 0.72], [0.16, 0.8]]],
    },
    S: {
      w: s, studs: [S / 2, s - S / 2],
      parts: [
        capTL, bar, capTR, [[R, 1 - end], [s, 1 - end], [s, 1 - C], [R, top - I]],
        [[0, mid0 + C], [S, mid1 + I], [S, top - I], [0, 1 - C]], [[0, mid0 + C], [C, mid0], [S + I, mid1], [S, mid1 + I]],
        [[C, mid0], [R - I, mid0], [s - C, mid1], [S + I, mid1]], [[R - I, mid0], [R, mid0 - I], [s, mid1 - C], [s - C, mid1]],
        [[R, S + I], [s, C], [s, mid1 - C], [R, mid0 - I]], footR, base, footL, [[0, C], [S, S + I], [S, end], [0, end]],
      ],
      rings: [[[C, 0], [s - C, 0], [s, C], [s, mid1 - C], [s - C, mid1], [S + I, mid1], [S, mid1 + I], [S, top - I], [S + I, top], [R - I, top], [R, top - I], [R, 1 - end], [s, 1 - end], [s, 1 - C], [s - C, 1], [C, 1], [0, 1 - C], [0, mid0 + C], [C, mid0], [R - I, mid0], [R, mid0 - I], [R, S + I], [R - I, S], [S + I, S], [S, S + I], [S, end], [0, end], [0, C]]],
    },
    T: {
      w: 0.48, studs: [0.24],
      parts: [[[0, top], [0.48, top], [0.48, 1], [0, 1]], [[0.14, 0], [0.34, 0], [0.34, top], [0.14, top]]],
      rings: [[[0.14, 0], [0.34, 0], [0.34, top], [0.48, top], [0.48, 1], [0, 1], [0, top], [0.14, top]]],
    },
    '2': {
      w: s, studs: [S / 2, s - S / 2],
      parts: [capTL, bar, capTR, [[0, 1 - end], [S, 1 - end], [S, top - I], [0, 1 - C]], [[R, 0.6], [s, 0.53], [s, 1 - C], [R, top - I]], [[0, S], [0.21, S], [s, 0.53], [R, 0.6]], [[0, 0], [s, 0], [s, S], [0, S]]],
      rings: [[[0, 0], [s, 0], [s, S], [0.21, S], [s, 0.53], [s, 1 - C], [s - C, 1], [C, 1], [0, 1 - C], [0, 1 - end], [S, 1 - end], [S, top - I], [S + I, top], [R - I, top], [R, top - I], [R, 0.6], [0, S]]],
    },
    N: {
      w: 0.53, studs: [S / 2, 0.53 - S / 2],
      parts: [[[0, 0], [S, 0], [S, 1], [0, 1]], [[0.53 - S, 0], [0.53, 0], [0.53, 1], [0.53 - S, 1]], [[S, 0.64], [0.53 - S, 0], [0.53 - S, 0.36], [S, 1]]],
      rings: [[[0, 0], [S, 0], [S, 0.64], [0.53 - S, 0], [0.53, 0], [0.53, 1], [0.53 - S, 1], [0.53 - S, 0.36], [S, 1], [0, 1]]],
    },
    D: {
      w: s, studs: [S / 2, s - S / 2],
      parts: [[[0, 0], [S, 0], [S, 1], [0, 1]], [[S, top], [R - I, top], [s - C, 1], [S, 1]], capTR, [[R, S + I], [s, C], [s, 1 - C], [R, top - I]], footR, [[S, 0], [s - C, 0], [R - I, S], [S, S]]],
      rings: [[[0, 0], [s - C, 0], [s, C], [s, 1 - C], [s - C, 1], [0, 1]], [[S, S], [S, top], [R - I, top], [R, top - I], [R, S + I], [R - I, S]]],
    },
  };
})();

/** The part of a convex shape between two heights: one board's length of it. */
function band(poly: Pt[], y0: number, y1: number): Pt[] {
  const cut = (p: Pt[], keep: (y: number) => boolean, y: number) => {
    const out: Pt[] = [];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], ka = keep(a[1]), kb = keep(b[1]);
      if (ka) out.push(a);
      if (ka !== kb) { const t = (y - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, y]); }
    });
    return out;
  };
  const low = cut(poly, y => y >= y0, y0);
  return low.length ? cut(low, y => y <= y1, y1) : low;
}

function prism(poly: Pt[], z0: number, z1: number): BufferGeometry {
  let area = 0; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const p = area < 0 ? poly.slice().reverse() : poly, v: number[] = [], n = p.length;
  for (let i = 1; i < n - 1; i++) v.push(...p[0], z1, ...p[i], z1, ...p[i + 1], z1, ...p[0], z0, ...p[i + 1], z0, ...p[i], z0);
  p.forEach((a, i) => { const b = p[(i + 1) % n]; v.push(...a, z0, ...b, z0, ...b, z1, ...a, z0, ...b, z1, ...a, z1); });
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return g;
}

/** The outline moved into the letter by d: where the lamps sit. */
function inset(ring: Pt[], d: number): Pt[] {
  const n = ring.length;
  const line = (i: number) => { const a = ring[(i + n) % n], b = ring[(i + 1 + n) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { o: [a[0] - u[1] * d, a[1] + u[0] * d] as Pt, u }; };
  return ring.map((_, i) => {
    const p = line(i - 1), q = line(i), k = p.u[0] * q.u[1] - p.u[1] * q.u[0];
    if (Math.abs(k) < 1e-5) return q.o;
    const t = ((q.o[0] - p.o[0]) * q.u[1] - (q.o[1] - p.o[1]) * q.u[0]) / k;
    return [p.o[0] + p.u[0] * t, p.o[1] + p.u[1] * t] as Pt;
  });
}

type Look = { boards: string[]; timber: string[]; rim: string; lamps: boolean };

function letters(word: string, H: number, look: Look, seed: number) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const gap = 0.075, width = [...word].reduce((w, c, i) => w + GLYPHS[c].w + (i ? gap : 0), 0);
  const k = new Kit(MAT.wood), lamps: { x: number; y: number; phase: number }[] = [], studs: number[] = [];
  const rows = Math.round(H / 0.31), kind = look.lamps ? MAT.sign : MAT.painted;
  let x0 = -width / 2;
  for (const c of word) {
    const g = GLYPHS[c];
    for (let r = 0; r < rows; r++) {
      // every board sits a little proud of, or behind, its neighbours, with a dark line between
      const z = (rnd() - 0.5) * 0.026, col = look.boards[Math.floor(rnd() * look.boards.length)], y0 = r / rows, y1 = (r + 1) / rows;
      for (const part of g.parts) {
        const q = band(part, y0 + 0.0012, y1 - 0.0012); if (q.length < 3) continue;
        k.add(prism(q.map(([x, y]) => [(x + x0) * H, y * H] as Pt), z - 0.06, z), col, undefined, 0, kind, new Vector3(1, 0, 0));
      }
    }
    for (const ring of g.rings) {
      // a rim of sheet iron, standing proud of the boards
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), t = 0.03, out: Pt = [dy / l, -dx / l];
        k.box(l * H + t * 1.6, t, 0.3, look.rim, [(x0 + (a[0] + b[0]) / 2) * H + out[0] * t / 2, ((a[1] + b[1]) / 2) * H + out[1] * t / 2, 0.02], [0, 0, Math.atan2(dy, dx)], look.lamps ? MAT.signMetal : MAT.metal);
      });
      if (!look.lamps) continue;
      const run = inset(ring, 0.047);
      run.forEach((a, i) => {
        const b = run[(i + 1) % run.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 0.079));
        for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * j / n, y = a[1] + (b[1] - a[1]) * j / n; lamps.push({ x: (x + x0) * H, y: y * H, phase: ((x + x0) / width + 0.5) * 0.82 + rnd() * 0.12 }); }
      });
    }
    g.studs.forEach(u => studs.push((u + x0) * H));
    x0 += g.w + gap;
  }
  for (const u of studs) k.wood(0.17, H * 0.97, 0.14, look.timber[Math.floor(rnd() * look.timber.length)], [u, H * 0.485, -0.16]);
  for (const v of [0.2, 0.8]) k.wood(width * H * 0.985, 0.15, 0.09, look.timber[0], [0, H * v, -0.27], [0, 0, (rnd() - 0.5) * 0.006]);
  for (const l of lamps) k.add(new SphereGeometry(0.058, 8, 6), '#ffd49a', new Matrix4().setPosition(l.x, l.y, 0.075), l.phase, MAT.bulb);
  return { kit: k, width: width * H, studs, lamps, rnd };
}

/** Beside the road in the afternoon: EXAI, second of twenty-two. */
export function second(): Sign {
  const { x, z, yaw, h: H } = SITES.second(), y = heightAt(x, z) - 0.05;
  const T = ['#7d7468', '#6b6358', '#8a8175'], { kit: k, width, studs } = letters('2ND', H, { boards: ['#ddd8cb', '#d4cec0', '#e4e0d5', '#cbc4b5', '#d9d3c5'], timber: T, rim: '#8d857a', lamps: false }, 311);
  const c = Math.cos(yaw), s = Math.sin(yaw), ground = (lx: number, lz: number) => heightAt(x + lx * c + lz * s, z - lx * s + lz * c) - y;
  // a sill on the sand, posts dug in, props pegged behind
  k.wood(width + 0.7, 0.24, 0.3, T[1], [0, 0.06, -0.12]);
  for (const u of studs) {
    k.wood(0.16, 1.1, 0.15, T[0], [u, -0.35, -0.3]);
    const g = ground(u, -2.5), a = new Vector3(u, H * 0.74, -0.3), b = new Vector3(u, g - 0.1, -2.5), l = a.distanceTo(b);
    k.wood(0.11, l, 0.11, T[2], [u, (a.y + b.y) / 2, (a.z + b.z) / 2], [Math.atan2(2.2, a.y - b.y), 0, 0]);
    k.wood(0.09, 0.7, 0.09, T[1], [u, g + 0.12, -2.56], [0.25, 0, 0]);
  }
  const splats = [-0.4, -0.2, 0, 0.2, 0.4].map(t => ({ x: x + t * width * c, z: z - t * width * s, r: 2.6, s: 0.34 }));
  return { parts: [part(k.build())], splats, shadows: [], lamps: [], at: [x, y + 0.14, z], yaw, h: H, eye: 1.66 - H / 2, arc: 1.2 };
}

/** On a trestle in the pond at sundown: HAICK, first of eleven. */
export function first(): Sign {
  const { x, z, yaw, h: H } = SITES.first(), y = WATER_LEVEL(), deck = 0.92;
  const T = ['#5f5448', '#544a3f', '#6b5f52'], { kit: k, width, studs, lamps, rnd } = letters('1ST', H, { boards: ['#8c1d12', '#7e180e', '#971f14', '#73150d', '#861b11'], timber: T, rim: '#3a332d', lamps: true }, 97);
  // the staging: everything below is measured down from the foot of the letters
  const w = width + 1.3, post = (px: number, pz: number) => k.wood(0.2, deck + 1.75, 0.2, T[1], [px, -(deck + 1.75) / 2 + 0.02, pz], [(rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.03]);
  for (let i = 0; i < 9; i++) k.wood(w + (rnd() - 0.5) * 0.3, 0.06, 0.27, T[Math.floor(rnd() * 3)], [(rnd() - 0.5) * 0.12, -0.03, 0.62 - i * 0.29], [0, (rnd() - 0.5) * 0.008, 0]);
  k.wood(w, 0.24, 0.1, T[0], [0, -0.2, 0.66]); k.wood(w, 0.24, 0.1, T[1], [0, -0.2, -1.66]);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const px = -w / 2 + 0.3 + (w - 0.6) * i / (n - 1);
    post(px, 0.5); post(px, -1.5);
    k.wood(0.1, 0.16, 2.3, T[2], [px, -0.16, -0.5]);
    if (i < n - 1) { const run = (w - 0.6) / (n - 1), l = Math.hypot(run, 0.95); for (const f of [1, -1]) k.wood(l, 0.1, 0.05, T[(i + (f > 0 ? 0 : 1)) % 3], [px + run / 2, -0.72, 0.62 + f * 0.03], [0, 0, f * Math.atan2(0.95, run)]); }
  }
  for (const u of studs) { const a = H * 0.7, l = Math.hypot(a, 1.35); k.wood(0.12, l, 0.12, T[2], [u, a / 2, -0.9], [Math.atan2(1.35, a), 0, 0]); }
  // the lamplighter's ladder
  const lx = width / 2 + 0.34, tilt = 0.16; for (const d of [-0.2, 0.2]) k.wood(0.06, H * 0.8, 0.07, T[0], [lx + d, H * 0.39, 0.3 - 0.4], [tilt * -1, 0, 0]);
  for (let i = 1; i < 14; i++) { const t = i / 14 - 0.5; k.wood(0.42, 0.045, 0.045, T[2], [lx, H * 0.39 + Math.cos(tilt) * t * H * 0.8, -0.1 - Math.sin(tilt) * t * H * 0.8]); }
  return { parts: [part(k.build())], splats: [], shadows: [], lamps, at: [x, y + deck, z], yaw, h: H, eye: 1.72 - deck - H / 2, arc: 2.4 };
}
