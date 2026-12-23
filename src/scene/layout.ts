/**
 * The geography of the ride, as pure data with no rendering dependencies:
 * the road, where the rider is at each point of the story, and where the rock formations stand.
 * Terrain height (talus skirts) and the formation meshes both read from here, so they always agree.
 */

export const Z0 = 120;
export const Z1 = -2880;

/** 0 at a, 1 at b, smoothly in between; a may lie above b. */
const smoothEdge = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much the road winds: it bends round the lie of the land on the way out and through the dusk, and runs straight at the pond and the camp. */
const winds = (z: number) => smoothEdge(-1900, -1700, z) + smoothEdge(-2420, -2520, z) * smoothEdge(-2800, -2700, z);
/** The road; the same function exists in GLSL (shaders.ts). */
export const pathX = (z: number) => 60 * Math.sin(z * 0.0016) + 25 * Math.sin(z * 0.0041 + 1.3) + 8 * Math.sin(z * 0.0151 + 2.4) * winds(z);

/** Where the rider is on the road for a story progress p (slows down as it reaches camp). */
export function zAt(p: number) {
  const e = p < 0.9 ? p : 0.9 + (1 - Math.pow(1 - (p - 0.9) / 0.1, 2)) * 0.1;
  return Z0 + (Z1 - Z0) * e;
}

/**
 * How far to the right of the road the rider keeps, over the story: beside it, looking across, where the view is better
 * from there. What grows in the way is left out (plants.ts).
 */
const RIDE: [number, number][] = [[0.2, 0], [0.285, -9], [0.32, -9], [0.37, -1], [0.4, 3], [0.44, 13], [0.475, 13], [0.55, 3], [0.6, 0], [0.845, 0], [0.872, 2.4], [0.888, 2.4], [0.925, 0]];
export function rideOff(p: number): number {
  let i = 0; while (i < RIDE.length - 1 && p > RIDE[i + 1][0]) i++;
  const [a, x] = RIDE[i], [b, y] = RIDE[Math.min(RIDE.length - 1, i + 1)];
  return x + (y - x) * (b > a ? smoothEdge(a, b, p) : 0);
}
/** The same by place: the rider's distance from the road's centre line where they pass `z` (up to the last tenth, where they slow down). */
export const rideOffAt = (z: number) => rideOff((Z0 - z) / (Z0 - Z1));

/** Where the road leads from `z` on, as an azimuth: what the camera's turns are measured from (world.ts). */
const heading = (z: number) => Math.atan2(pathX(z - 60) - pathX(z), 60);
/** A spot on the ground by how the rider sees it at `p`: `az` degrees to the right of where the road leads, `far` metres off. */
export function seenFrom(p: number, az: number, far: number): [number, number] {
  const z = zAt(p), a = heading(z) + (az * Math.PI) / 180;
  return [pathX(z) + rideOff(p) + Math.sin(a) * far, z - Math.cos(a) * far];
}

/** Telegraph line offset from the road: it goes round behind the arch, and swings out wide through the sundown, so no wire crosses the HAICK titles. */
export function telegraphOffset(z: number): number {
  const swing = (a: number, b: number, c: number, d: number) => smoothEdge(a, b, z) * (1 - smoothEdge(c, d, z));
  return 30 + 50 * swing(zAt(0.64), zAt(0.7), zAt(0.84), zAt(0.9)) + 104 * swing(-960, -1190, -1400, -1600);
}

/** Heightmap domain used by the shadow and occlusion maps (world units = metres). */
export const DOMAIN = { x0: -2400, z0: -3800, xs: 4800, zs: 4400 };

/** Tables, buttes and towers of bedded sandstone; `pillar`: a wind-carved column of the Tassili; `neck`: a volcanic plug of the Hoggar. */
export type FormationKind = 'mesa' | 'butte' | 'spire' | 'wall' | 'pillar' | 'neck';
export type Formation = { x: number; z: number; r: number; h: number; kind: FormationKind; seed: number; rot: number; ell: number; layers: number };

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points of interest that formations must keep clear of. */
export const SITES = {
  oilField: () => ({ z: zAt(0.5), side: -1, from: 30, to: 260 }),   // left: the Engine House copy sits on the right
  oasis: () => { const z = zAt(0.79); return { x: pathX(z) - 40, z, r: 150 }; },   // left: the sun sets behind it, clear of the HAICK copy
  camp: () => { const z = Z1 - 19; return { x: pathX(z) + 4.2, z }; },
  /** The two results, built as standing letters (monument.ts): beside the road in the afternoon, in the pond at sundown. */
  second: () => { const z = zAt(0.6) - 36; return { x: pathX(z) - 16.5, z, yaw: 1.47, h: 4.6 }; },
  first: () => { const o = SITES.oasis(); return { x: o.x + 11, z: o.z - 6, yaw: 0.15, h: 6.6 }; },
  /** A hill town of the M'zab, left of the road: on the horizon at dawn, behind the notice board in the morning. */
  town: () => { const z = -545; return { x: pathX(z) - 112, z, r: 62, h: 15 }; },
  /** A sandstone arch, right of the road beyond the telegraph line. */
  arch: () => { const z = -1262; return { x: pathX(z) + 62, z, yaw: 0.34, span: 31, h: 25 }; },
  /** The last pasture before the dunes, with a fence somebody is mending. `at`: a spot by its distance to the right of
      and ahead of the rider who stops there; `lamp`: where the lantern hangs on the corner post, and how high. */
  ranch: () => {
    const p = 0.88, z = zAt(p), x = pathX(z) + rideOff(p), turn = heading(z), c = Math.cos(turn), s = Math.sin(turn), at = (right: number, ahead: number): [number, number] => [x + c * right + s * ahead, z + s * right - c * ahead];
    return { turn, at, lamp: { at: at(1.2, 2.87), up: 1.05 } };
  },
};
/** Where chapter I's way station stands, turned a little towards the road. */
export const STATION = (() => { const z = zAt(0.16) - 19; return { x: pathX(z) - 6.2, z, yaw: 0.42 }; })();
/** The sketchbook on the ledge of the station's board, in the board's own frame: the middle of its foot, and half its width and height. */
export const BOOK = { x: -0.5, y: 0.876, z: 0.142, w: 0.126, h: 0.086 };
/** Small things left by the way where chapters III and IV open (places.ts), beside the words and never behind them. */
export const WAYSIDE = { crate: seenFrom(0.451, -36, 7.2), hat: seenFrom(0.5785, -18, 7.4) };
/** The ground before the rider where a chapter opens: its words stand over it, so nothing big may lie there. */
const OPENINGS = ([[0.3, -43], [0.45, -52], [0.578, -44], [0.88, 6]] as const).map(([p, az]) => { const [x, z] = seenFrom(p, 0, 0), [a, b] = seenFrom(p, az, 1); return { x, z, nx: a - x, nz: b - z }; });
/** Ground that must stay open. Round the roadside letters and beside them, where the page sets its words: nothing at
    all. In front of the letters in the pond: nothing tall, as far back as the narrowest screen makes the rider stand. */
export function keepOpen(x: number, z: number, tall: boolean): boolean {
  const s = SITES.second(), dx = x - s.x, dz = s.z - z;
  if (Math.hypot(dx, dz) < 6 || (dx > -13 && dx < 14 && dz > -6 && dz < 17)) return true;
  for (const [wx, wz] of Object.values(WAYSIDE)) if (Math.hypot(x - wx, z - wz) < 1.7) return true;
  if (!tall) return false;
  for (const o of OPENINGS) { const ox = x - o.x, oz = z - o.z, d = Math.hypot(ox, oz); if (d < 17 && ox * o.nx + oz * o.nz > d * 0.7) return true; }
  const f = SITES.first(), nx = Math.sin(f.yaw), nz = Math.cos(f.yaw), out = (x - f.x) * nx + (z - f.z) * nz, side = (x - f.x) * nz - (z - f.z) * nx;
  return out > -4 && out < 100 && Math.abs(side) < 12 + out * 0.34;
}

/** Ground levelled by people: how strongly a point belongs to the well site (0..1), which is graded flat. */
export function padAt(x: number, z: number): number {
  const o = SITES.oilField(), lat = (x - pathX(z)) * o.side;
  return smoothEdge(4, 26, lat) * (1 - smoothEdge(170, 250, lat)) * (1 - smoothEdge(150, 250, Math.abs(z - (o.z - 40))));
}

const LAYERS: Record<FormationKind, [number, number]> = { mesa: [4, 5], butte: [4, 6], spire: [5, 7], wall: [3, 4], pillar: [5, 8], neck: [3, 4] };

function build(): Formation[] {
  const rnd = mulberry32(1871);
  const list: Formation[] = [];
  const add = (x: number, z: number, r: number, h: number, kind: FormationKind) => {
    const [a, b] = LAYERS[kind];
    list.push({ x, z, r, h, kind, seed: Math.floor(rnd() * 1e9), rot: rnd() * Math.PI, ell: kind === 'spire' ? 0.85 + rnd() * 0.15 : 0.55 + rnd() * 0.4, layers: a + Math.floor(rnd() * (b - a + 1)) });
  };
  const at = (p: number, ahead: number, side: number, off: number) => { const z = zAt(p) - ahead; return [pathX(z) + side * off, z] as const; };

  // Composed hero formations: each chapter gets its own silhouette
  const hero: [number, number, number, number, number, number, FormationKind][] = [
    // p, ahead, side, offset, radius, height, kind
    [0.0, 620, -1, 230, 52, 64, 'butte'],        // dawn: a butte left of the vanishing road
    [0.0, 900, 1, 330, 110, 80, 'mesa'],         // and a mesa to the right
    [0.16, 760, 1, 380, 160, 96, 'mesa'],        // chapter I: the long table mesa
    [0.3, 380, -1, 150, 15, 50, 'spire'],        // chapter II: twin spires
    [0.3, 470, -1, 196, 20, 63, 'spire'],
    [0.47, 1100, 1, 560, 230, 112, 'mesa'],      // chapter III: backdrop behind the oil field
    [0.6, 440, -1, 112, 42, 72, 'butte'],        // chapter IV: a gate of buttes
    [0.6, 560, 1, 158, 58, 66, 'butte'],
    [0.75, 1400, -1, 610, 210, 98, 'mesa'],      // chapter V: mesa left of the setting sun
  ];
  for (const [p, ahead, side, off, r, h, kind] of hero) { const [x, z] = at(p, ahead, side, off); add(x, z, r, h, kind); }

  // The camp shelters by a low, broken ledge (so the firelight has something to fall on);
  // it stays low so the night sky owns the top of the frame. Boulders are placed with the camp.
  const camp = SITES.camp();
  add(camp.x + 15, camp.z - 16, 12, 8, 'wall');

  // Procedural fill along the route
  const oasis = SITES.oasis();
  const oil = SITES.oilField();
  const sunsetCams = [zAt(0.72), zAt(0.76), zAt(0.8)];
  for (let z = 560; z > -3650; z -= 150 + rnd() * 130) {
    for (let k = 0; k < 2; k++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const off = 170 + Math.pow(rnd(), 1.5) * 1000;
      const r = (24 + rnd() * 70) * (0.7 + off / 1100);
      const kind: FormationKind = r < 34 ? 'spire' : r < 80 ? 'butte' : 'mesa';
      const h = kind === 'spire' ? r * (2.2 + rnd() * 1.2) : r * (0.5 + rnd() * 0.45);
      const fz = z - rnd() * 80, fx = pathX(fz) + side * off;
      if (off - r < 80) continue;
      if (list.some(f => Math.hypot(f.x - fx, f.z - fz) < (f.r + r) * 1.25)) continue;
      if (Math.hypot(fx - oasis.x, fz - oasis.z) < oasis.r + r) continue;
      if (side === oil.side && Math.abs(fz - oil.z) < 320 && off - r < oil.to + 80) continue;
      if (Math.hypot(fx - camp.x, fz - camp.z) < 120 + r) continue;
      // keep the setting sun clear during the HAICK sundown
      if (sunsetCams.some(cz => { const dz = cz - fz; if (dz <= 0) return false; const az = Math.atan2(fx - pathX(cz), dz) * 180 / Math.PI; return az > 2 && az < 32; })) continue;
      add(fx, fz, r, Math.min(h, 125), kind);
    }
  }
  // the opening shot is framed by a low ledge of bedded sandstone on the right: the words stand on the open ground at the left
  add(pathX(Z0 - 31) + 17.5, Z0 - 31, 7.2, 3.3, 'wall');

  /* From the station to the letters each chapter has a country of its own. What the scatter put there makes way: only the
     tables far out stay, and everything from the oasis on (its silhouettes frame the sundown). */
  const town = SITES.town(), kept = list.filter(f => f.z > -650 || f.z < -2200 || (Math.abs(f.x - pathX(f.z)) > 700 && f.kind === 'mesa') || (f.z > -800 && f.x > pathX(f.z)));
  list.length = 0; list.push(...kept.filter(f => Math.hypot(f.x - town.x, f.z - town.z) > town.r * 2 + f.r));
  const put = (z: number, lat: number, r: number, h: number, kind: FormationKind) => add(pathX(z) + lat, z, r, h, kind);

  // chapter II, the stone forest of the Tassili: towers close together, tall and short, with sand between them
  const forest = (z: number, lat: number, wide: number, deep: number, n: number, low: number, high: number) => {
    const own: Formation[] = [];
    for (let i = 0; own.length < n && i < n * 14; i++) {
      const u = rnd() * 2 - 1, v = rnd() * 2 - 1; if (u * u + v * v > 1) continue;
      const tall = 1 - 0.55 * Math.hypot(u, v), h = low + (high - low) * Math.pow(rnd(), 0.9) * tall, r = h * (0.1 + rnd() * rnd() * 0.2), pz = z + v * deep, px = pathX(pz) + lat + u * wide;
      if (own.some(f => Math.hypot(f.x - px, f.z - pz) < (f.r + r) * (0.72 + rnd() * 0.5))) continue;        // some still share a foot
      add(px, pz, r, h, 'pillar'); own.push(list[list.length - 1]);
    }
  };
  forest(-985, -100, 50, 44, 17, 12, 52);
  forest(-1110, -226, 78, 60, 13, 24, 78);
  forest(-1330, 232, 92, 60, 12, 16, 56);
  forest(-872, -50, 13, 16, 5, 4, 13);
  put(-836, -25, 6.4, 2.5, 'wall'); put(-1012, 27, 7.4, 3, 'wall');                          // slabs beside the track
  put(-1290, 640, 150, 74, 'mesa');

  // chapter IV, the Hoggar: necks of old volcanoes, the cones long gone, in a row ahead of the rider
  put(-2125, -150, 40, 134, 'neck'); put(-2112, -202, 27, 74, 'neck'); put(-2085, -108, 13, 30, 'neck');                                  // the needle, with its shoulders
  put(-2010, -430, 82, 112, 'neck'); put(-1965, -330, 36, 58, 'neck');                                                                   // the great tower behind it
  put(-2030, 250, 52, 88, 'neck'); put(-2075, 322, 46, 118, 'neck'); put(-1995, 318, 24, 52, 'neck'); put(-2130, 412, 74, 96, 'neck');   // and the massif across the road
  put(-1760, -640, 88, 104, 'neck'); put(-1640, 690, 74, 96, 'neck'); put(-1700, 790, 50, 120, 'neck');
  return list;
}

export const FORMATIONS: Formation[] = build();

/* Spatial buckets for fast lookups from the height function */
const CELL = 250;
const buckets = new Map<string, Formation[]>();
for (const f of FORMATIONS) {
  const reach = f.r * 2.2;
  for (let cx = Math.floor((f.x - reach) / CELL); cx <= Math.floor((f.x + reach) / CELL); cx++) {
    for (let cz = Math.floor((f.z - reach) / CELL); cz <= Math.floor((f.z + reach) / CELL); cz++) {
      const key = cx + ',' + cz;
      (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(f);
    }
  }
}
export function formationsNear(x: number, z: number): Formation[] {
  return buckets.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) ?? [];
}

/* ======================================================================== */
/* Dune fields (ergs)                                                       */
/* ======================================================================== */
/**
 * Sharp-crested transverse dunes across the prevailing wind, as in the Algerian ergs: a long convex
 * windward slope, a knife-edge brink and a steep slip face. Placed by design where they compose the
 * dawn, the afternoon and the sundown. Pure trigonometry (no noise tables) so the GLSL copy in land.ts
 * (used for per-pixel crest normals) matches the geometry exactly. Keep the two in step.
 */
export type Erg = {
  z0: number; z1: number;          // along the road (z0 > z1)
  a: number; b: number;            // lateral offset from the road centre, a < b
  fade: number;                    // edge softness
  wl: number; h: number; c: number; // wavelength, crest height, windward fraction of the wavelength
  wx: number; wz: number;          // unit wind direction: crests run across it, slip faces face downwind
  ex: [number, number, number, number][];   // circles kept clear: x, z, radius, fade
  road?: { z: number; half: number; fade: number };  // keep the road clear for z > road.z
};

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const ERGS: Erg[] = (() => {
  const oasis = SITES.oasis(), camp = SITES.camp();
  return [
    // dawn: big dunes under the sunrise, right of the road; the wind blows towards the rider, so the
    // dark slip faces face the camera and the crests stack across the view, ridge behind ridge
    { z0: Z0 - 120, z1: Z0 - 1350, a: 110, b: 700, fade: 150, wl: 240, h: 40, c: 0.76, wx: 0.26, wz: 0.966, ex: [] },
    // afternoon: closer dunes that hem in the road ahead, on a cross wind
    { z0: zAt(0.6) - 60, z1: -2150, a: 60, b: 520, fade: 90, wl: 140, h: 16, c: 0.76, wx: 0.83, wz: 0.557,
      ex: [[oasis.x, oasis.z, 175, 80]] },
    // chapter II: orange dunes that have drifted in among the towers of the stone forest
    { z0: -790, z1: -1330, a: -390, b: -26, fade: 62, wl: 74, h: 8.5, c: 0.74, wx: 0.55, wz: 0.835, ex: [] },
    // sundown and beyond the camp: the great erg, ridge behind ridge towards the setting sun
    { z0: -2300, z1: -3640, a: -640, b: 640, fade: 150, wl: 260, h: 38, c: 0.78, wx: 0.26, wz: 0.966,
      ex: [[oasis.x, oasis.z, 120, 60], [camp.x, camp.z, 105, 70]], road: { z: Z1 - 70, half: 45, fade: 50 } },
  ];
})();

/** Dune height (before masking) at a world position. */
export function duneShape(x: number, z: number, wl: number, h: number, c: number, wx = 0.829, wz = 0.559): number {
  const u = wx * x + wz * z, v = -wz * x + wx * z;
  const s = (u + 24 * Math.sin(v * 0.0119 + 1.3) + 12 * Math.sin(v * 0.0297 + u * 0.0041 + 0.4) + 5 * Math.sin(v * 0.067 - u * 0.0093 + 2.2)) / wl;
  const k = Math.floor(s), f = s - k;
  const prof = f < c ? Math.pow(Math.sin((f / c) * Math.PI * 0.5), 1.5) : Math.pow(1 - (f - c) / (1 - c), 1.25);
  const amp = h * (0.62 + 0.38 * Math.sin(v * 0.0057 + k * 1.71)) * (0.85 + 0.15 * Math.sin(u * 0.0031 + 0.5));
  return amp * prof;
}

/** How much of an erg covers a position (0 outside, 1 inside), with irregular edges. */
export function ergMask(e: Erg, x: number, z: number): number {
  if (z > e.z0 + 30 || z < e.z1 - 30) return 0;
  const lat = x - pathX(z);
  const wob = 36 * Math.sin(z * 0.013 + lat * 0.004);
  let m = ss(e.a, e.a + e.fade, lat + wob) * ss(e.b, e.b - e.fade, lat - wob)
        * ss(e.z0, e.z0 - e.fade, z + wob * 0.5) * ss(e.z1, e.z1 + e.fade, z - wob * 0.5);
  if (m <= 0) return 0;
  for (const [cx, cz, r, f] of e.ex) m *= ss(r, r + f, Math.hypot(x - cx, z - cz));
  if (e.road) m *= 1 - (1 - ss(e.road.half, e.road.half + e.road.fade, Math.abs(lat))) * ss(e.road.z - 60, e.road.z + 20, z);
  return m;
}

/** Total dune height and coverage at a position. */
export function ergAt(x: number, z: number): { h: number; m: number } {
  let h = 0, m = 0;
  for (const e of ERGS) {
    const k = ergMask(e, x, z);
    if (k > 0) { h += k * duneShape(x, z, e.wl, e.h, e.c, e.wx, e.wz); m = Math.max(m, k); }
  }
  return { h, m };
}
