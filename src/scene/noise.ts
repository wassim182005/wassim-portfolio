import { pathX, formationsNear, ergAt, keepOpen, padAt, rideOffAt, SITES, STATION } from './layout';
export { pathX };

/** Seeded 2D gradient noise + fbm, and the terrain height field shared by every prop placement. */

const perm = new Uint8Array(512);
(() => {
  const p = new Uint8Array(256);
  let s = 1337;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
})();

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function grad(h: number, x: number, y: number) {
  switch (h & 7) {
    case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
    case 4: return x; case 5: return -x; case 6: return y; default: return -y;
  }
}

export function noise2(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const X = xi & 255, Y = yi & 255;
  const xf = x - xi, yf = y - yi;
  const u = fade(xf), v = fade(yf);
  const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1], ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
  return lerp(lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u), lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u), v) * 0.7;
}

export function fbm(x: number, y: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}

export function ridged(x: number, y: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise2(x * f, y * f) * 1.4); s += a * n * n; f *= 2.1; a *= 0.5; }
  return s;
}

export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const PAD_LEVEL = -0.6;

/** The dense strip of ground the rider travels on (land.ts makeRoadStrip): half width and extent. */
export const STRIP = { half: 48, z0: 170, z1: -2990 };
const inStrip = (z: number) => smoothstep(STRIP.z0, STRIP.z0 - 10, z) * smoothstep(STRIP.z1, STRIP.z1 + 10, z);

/** Where the wheel ruts run, measured from the road centre; the ground shader draws the same line. */
export const rutLine = (z: number) => 0.92 + 0.10 * Math.sin(z * 0.11) + 0.07 * Math.sin(z * 0.047 + 1.1);

/**
 * Sand the wind has banked up round a bush, as beside every track in the Sahara: steep towards the wind, with a long
 * tail behind. They come in groups with open ground between, and keep off the road, the well pad and the sites.
 */
export type Mound = { x: number; z: number; r: number; h: number };
const WIND = [0.829, 0.559], BIN = 16, bin = (z: number) => Math.floor(z / BIN);
let banked: { all: Mound[]; near: Map<number, Mound[]> } | null = null;
export function mounds() {
  if (banked) return banked;
  let s = 90210; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, o = SITES.oasis(), c = SITES.camp(), all: Mound[] = [], near = new Map<number, Mound[]>();
  for (let row = 76; row > STRIP.z1 + 60; row -= 6.5) for (const side of [-1, 1]) {
    const lat = 8 + Math.pow(rnd(), 0.85) * 34, z = row - rnd() * 6.5, r = 2 + lat * 0.085 + rnd() * 2.6, h = r * (0.18 + rnd() * 0.17), x = pathX(z) + side * lat, keep = rnd();
    const group = noise2(x * 0.016 + 4.1, z * 0.016 - 7.3) + 0.4 * noise2(x * 0.05, z * 0.05 + 3);
    if (group < keep * 0.2 || lat - r < 5.4 || Math.abs(side * lat - rideOffAt(z)) < r + 2.5 || lat + r > 42 || padAt(x, z) > 0.02 || ergAt(x, z).m > 0.05 || keepOpen(x, z, true)) continue;
    if (Math.hypot(x - o.x, z - o.z) < 120 || Math.hypot(x - c.x, z - c.z) < 60 || Math.hypot(x - STATION.x, z - STATION.z) < 16 || formationsNear(x, z).some(f => Math.hypot(x - f.x, z - f.z) < f.r * 1.7 + r)) continue;
    const m = { x, z, r, h }; all.push(m);
    for (let b = bin(z - r * 2); b <= bin(z + r * 2); b++) (near.get(b) ?? near.set(b, []).get(b)!).push(m);
  }
  return (banked = { all, near });
}
function moundAt(x: number, z: number): number {
  let h = 0;
  for (const m of mounds().near.get(bin(z)) ?? []) {
    const dx = x - m.x, dz = z - m.z, along = dx * WIND[0] + dz * WIND[1], across = dz * WIND[0] - dx * WIND[1], a = along / (m.r * (along > 0 ? 1.9 : 0.95)), b = across / (m.r * (along > 0 ? 1 - 0.3 * Math.min(1, a) : 1)), q = Math.sqrt(a * a + b * b) * (1 + 0.22 * noise2(x * 0.42, z * 0.42));
    if (q < 1) { const k = 1 - q; h = Math.max(h, m.h * k * k * (3 - 2 * k) * 1.15); }
  }
  return h;
}

/**
 * Relief you can see from the saddle: wheel ruts pressed into the bed, thrown-up shoulders, hummocks and mounds of
 * blown sand beside the road. Fades out before the edge of the strip, so it meets the broad land cleanly.
 */
export function nearRelief(x: number, z: number, d: number): number {
  if (d > 46) return 0;
  const on = inStrip(z) * (1 - smoothstep(38, 46, d));
  if (on <= 0) return 0;
  const off = smoothstep(2.4, 5, d);
  // ruts are never clean channels: they deepen and fade and shift sideways
  // (only what rows a metre apart can carry: the crumbling itself is drawn by the ground shader)
  const wob = noise2(z * 0.31, x > pathX(z) ? 3.1 : 8.7) * 0.08;
  const r = Math.abs(d - rutLine(z) + wob), deep = 0.1 + 0.9 * smoothstep(-0.2, 0.34, noise2(z * 0.13, x > pathX(z) ? 1.7 : 5.3) + 0.4 * noise2(z * 0.33, x > pathX(z) ? 9.1 : 2.6));
  let h = d < 2.2 ? -0.036 * deep * (1 - smoothstep(0.1, 0.36, r)) + 0.014 * deep * (1 - smoothstep(0.0, 0.17, Math.abs(r - 0.42))) * (0.5 + noise2(x * 3.1, z * 2.3)) : 0;
  const b = (d - 3.35 - noise2(z * 0.35, x * 0.2) * 0.5) / 0.6;
  h += Math.exp(-b * b) * (0.05 + 0.05 * noise2(x * 0.6, z * 0.6));
  h += off * (noise2(x * 0.42 + 3, z * 0.42) * 0.1 + noise2(x * 1.25, z * 1.25 + 9) * 0.035 * (1 - smoothstep(14, 24, d)));
  if (d > 5) h += moundAt(x, z);
  return h * on;
}

/**
 * Ground height everywhere: the base land plus the sharp dune fields (layout.ts ERGS) and the small
 * relief beside the road. Everything that sits on the ground (camera, props, flora) uses this.
 */
export function heightAt(x: number, z: number): number {
  return baseHeight(x, z) + ergAt(x, z).h + nearRelief(x, z, Math.abs(x - pathX(z)));
}

/**
 * Height for the broad terrain mesh: under the dune fields and the road strip it is pushed down and out
 * of sight, because those have their own finer meshes (land.ts) whose shapes it could not carry.
 */
export function terrainMeshHeight(x: number, z: number): number {
  const d = Math.abs(x - pathX(z));
  return baseHeight(x, z) - 4 * ergAt(x, z).m - 0.9 * inStrip(z) * (1 - smoothstep(34, 47, d));
}

/**
 * Base land: broad swells and hummocks, old rounded dune trains, a flat compacted road bed, far
 * ranges, and talus skirts rising to the foot of each rock formation (see layout.ts). The formations
 * themselves are meshes with vertical walls (formations.ts), not part of this field.
 */
export function baseHeight(x: number, z: number): number {
  // the pond lies in a shallow bowl with level banks, so no ridge cuts through the water
  pond ??= (() => { const o = SITES.oasis(); return { x: o.x, z: o.z, y: landHeight(o.x, o.z) }; })();
  const e = Math.hypot((x - pond.x) / 30, (z - pond.z) / 19);
  if (e > 2.4) return landHeight(x, z);
  const h = lerp(landHeight(x, z), pond.y + 0.42 + noise2(x * 0.16, z * 0.16) * 0.22, 1 - smoothstep(1.15, 2.4, e));
  return h - 1.5 * (1 - smoothstep(0.55, 1.22, e));
}
let pond: { x: number; z: number; y: number } | null = null;

function landHeight(x: number, z: number): number {
  const d = Math.abs(x - pathX(z));
  let h = fbm(x * 0.0021, z * 0.0021, 3) * 16 + fbm(x * 0.011 + 3.3, z * 0.011 - 1.1, 3) * 4.2 + noise2(x * 0.05, z * 0.05) * 0.6;

  // ergs: transverse dunes perpendicular to the prevailing wind, sharp crests and wide troughs
  const erg = smoothstep(0.02, 0.22, fbm(x * 0.0007 + 9.1, z * 0.0007 - 4.3, 2));
  if (erg > 0) {
    const w = fbm(x * 0.0019 + 11.7, z * 0.0019 - 7.2, 2);
    const ph = (x * 0.83 + z * 0.56) * 0.0105 + w * 4.2;
    const c = 0.5 + 0.5 * Math.sin(ph * 6.2831853);
    h += erg * (Math.pow(c, 2.4) * 17 + fbm(x * 0.0065, z * 0.0065, 2) * 3);
  }

  // the well site: scraped level, sitting a little proud of the plain so the machines stand clear
  const pad = padAt(x, z);
  if (pad > 0) h = lerp(h, PAD_LEVEL + noise2(x * 0.03, z * 0.03) * 0.5, pad * 0.94);

  // the hill the town climbs
  { const t = SITES.town(), q = Math.hypot(x - t.x, z - t.z) / (t.r * 1.5); if (q < 1) { const k = 1 - q * q; h = lerp(h, t.h * smoothstep(0.02, 1, k) + noise2(x * 0.06, z * 0.06) * 0.8, smoothstep(0, 0.35, k)); } }

  // the road: a compacted bed, natural ground again within ~35 m
  const corridor = smoothstep(4, 34, d);
  h = h * (0.2 + 0.8 * corridor) - (1 - corridor) * 0.12;

  // distant ranges
  const far = smoothstep(450, 1300, d);
  if (far > 0) h += far * (ridged(x * 0.0012, z * 0.0012, 4) * 230 + 20);

  // talus skirts at the foot of each formation
  for (const f of formationsNear(x, z)) {
    const t = 1 - smoothstep(f.r * 0.85, f.r * 2.0, Math.hypot(x - f.x, z - f.z));
    if (t > 0) h += t * t * f.h * 0.16;
  }
  return h;
}
