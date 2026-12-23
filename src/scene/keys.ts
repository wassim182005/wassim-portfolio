import * as THREE from 'three';

/**
 * The day, as a film. Each key is a "shot" at a point of the story (0 = prologue, 1 = epilogue).
 * Angles in degrees; azimuth is relative to the direction of travel (negative = left).
 * mid: the sky about 15° up, where it must not be the plain average of horizon and zenith. Orange and blue
 * average to pink; a real desert dusk goes through straw and slate instead.
 * side: how much darker the sky is away from a low sun (0 = even).  tall: extra turn to the right on tall screens,
 * in degrees at an endlessly narrow one, so the sun stays in the slice they see.  dip: the same downwards, where the
 * page sets its words over the middle of a tall screen and the horizon has to stand clear above them.
 */
export type Key = {
  p: number;
  sunEl: number; sunAz: number;
  zenith: string; horizon: string; mid?: string; haze: string; sun: string;
  sunI: number; glow: number; amb: string; keyI: number;
  stars: number; moon: number; cloud: number; fog: number; mist: number; heat: number; wind: number; fire: number;
  exposure: number; lift: string; gain: string; sat: number; contrast: number; bloom: number; shafts: number;
  yaw: number; pitch: number; fov: number; camH: number;
  side?: number; tall?: number; dip?: number;
};

/** Cues hold only what changes between two full shots: after sundown the light moves faster than the camera. */
export const KEYS: (Key | ({ p: number } & Partial<Key>))[] = [
  // the opening: the sun has just come over the end of the road. The name stands in the part of the sky that is still night
  { p: 0.0, sunEl: 2, sunAz: 0.8, zenith: '#0f1f3d', horizon: '#f29a5e', mid: '#4d5f7c', haze: '#b0744e', sun: '#ffbe78', sunI: 2.2, glow: 1.1, amb: '#566590', keyI: 2.3, stars: 0, moon: 0.08, cloud: 0.38, fog: 0.00034, mist: 0.16, heat: 0, wind: 0.3, fire: 0, exposure: 1.04, lift: '#0b0a14', gain: '#ffeedd', sat: 1.02, contrast: 1.08, bloom: 0.5, shafts: 0.7, yaw: -10, pitch: 3.6, fov: 48, camH: 4.0, side: 0.9, tall: 13, dip: 14 },
  { p: 0.1, sunEl: 9, sunAz: 64, zenith: '#2d5492', horizon: '#e6c29c', haze: '#d6b08c', sun: '#ffcf94', sunI: 2.2, glow: 0.8, amb: '#868ca4', keyI: 2.9, stars: 0, moon: 0, cloud: 0.46, fog: 0.00036, mist: 0.14, heat: 0, wind: 0.25, fire: 0, exposure: 0.98, lift: '#0a0910', gain: '#fff2e4', sat: 1.06, contrast: 1.1, bloom: 0.4, shafts: 0.45, yaw: 3, pitch: 1.8, fov: 49, camH: 2.8, side: 0.25, tall: 0, dip: 0 },
  { p: 0.16, sunEl: 17, sunAz: 104, zenith: '#2a62ad', horizon: '#b9cfe0', haze: '#d9bd98', sun: '#ffdeb2', sunI: 2.3, glow: 0.7, amb: '#8c9bb8', keyI: 2.3, stars: 0, moon: 0, cloud: 0.44, fog: 0.00028, mist: 0.05, heat: 0, wind: 0.3, fire: 0, exposure: 0.8, lift: '#090809', gain: '#fff7ee', sat: 1.0, contrast: 1.08, bloom: 0.3, shafts: 0.3, yaw: 1, pitch: 1.4, fov: 46, camH: 2.6, side: 0 },
  { p: 0.24, sunEl: 21, sunAz: 96, zenith: '#2461b0', horizon: '#aecbe2', haze: '#d8c3a2', sun: '#ffe0b4', sunI: 2.4, glow: 0.6, amb: '#8fa0be', keyI: 2.4, stars: 0, moon: 0, cloud: 0.4, fog: 0.00024, mist: 0, heat: 0, wind: 0.22, fire: 0, exposure: 0.76, lift: '#070606', gain: '#fff8f0', sat: 1.0, contrast: 1.08, bloom: 0.22, shafts: 0.15, yaw: -12, pitch: 0.8, fov: 48, camH: 2.6 },
  // chapter II looks left across the sand at the stone forest, the sun coming in from the right
  { p: 0.3, sunEl: 26, sunAz: 66, zenith: '#185097', horizon: '#a5c6e2', haze: '#dcbd96', sun: '#ffe2b8', keyI: 2.6, amb: '#7f94ba', cloud: 0.32, fog: 0.00027, exposure: 0.73, yaw: -43, pitch: -2.4, fov: 46, camH: 2.9, tall: 28, dip: 12 },
  { p: 0.365, sunEl: 40, sunAz: 78, cloud: 0.3, yaw: 2, pitch: 1, fov: 46, camH: 2.5, tall: 0, dip: 0 },
  { p: 0.4, sunEl: 50, sunAz: 84, yaw: 9, pitch: 2.4, camH: 2.4 },
  // chapter III, noon: low beside the track, the machines standing over the horizon
  { p: 0.45, sunEl: 58, sunAz: 88, zenith: '#164a9c', horizon: '#9fc2df', haze: '#dfceb0', sun: '#fff3e0', sunI: 3.0, glow: 0.4, amb: '#8ea1c2', keyI: 1.7, stars: 0, moon: 0, cloud: 0.36, fog: 0.00022, mist: 0, heat: 1, wind: 0.3, fire: 0, exposure: 0.64, lift: '#080706', gain: '#fffaf4', sat: 0.98, contrast: 1.1, bloom: 0.14, shafts: 0, yaw: -52, pitch: -2, fov: 45, camH: 1.9, tall: 20, dip: 0 },
  { p: 0.52, sunEl: 40, sunAz: 66, zenith: '#2a5c9c', horizon: '#ccd0c0', mid: '#8fa9bd', yaw: -10, pitch: 1.8, camH: 2.4, tall: 0, dip: 0 },
  // chapter IV, the afternoon turns to brass: the volcanic needle to the right of the words
  { p: 0.578, sunEl: 17, sunAz: 46, zenith: '#1f4f86', horizon: '#f0c48a', mid: '#8fa3ab', haze: '#d9a066', sun: '#ffcf8e', keyI: 3.0, amb: '#7384ad', cloud: 0.42, fog: 0.00033, exposure: 0.82, sat: 1.0, contrast: 1.12, yaw: -44, pitch: -1.8, fov: 46, camH: 2.5, tall: 45, dip: 1 },
  { p: 0.61, sunEl: 15, sunAz: 36, zenith: '#2a5488', horizon: '#efc48e', mid: '#a2a8a2', haze: '#dca568', sun: '#ffcf8e', sunI: 2.6, glow: 0.85, amb: '#8488a2', keyI: 2.8, stars: 0, moon: 0, cloud: 0.5, fog: 0.00031, mist: 0, heat: 0.2, wind: 1.0, fire: 0, exposure: 0.82, lift: '#0e0806', gain: '#fff0d8', sat: 0.98, contrast: 1.12, bloom: 0.28, shafts: 0.35, yaw: 4, pitch: 1, fov: 46, camH: 2.5, tall: 0, dip: 0 },
  { p: 0.76, sunEl: 2.4, sunAz: -10.5, zenith: '#3b3f78', horizon: '#ff9a48', haze: '#d98352', sun: '#ffa048', sunI: 3.4, glow: 1.05, amb: '#7a6a8e', keyI: 2.5, stars: 0, moon: 0, cloud: 0.56, fog: 0.00036, mist: 0.12, heat: 0, wind: 0.45, fire: 0, exposure: 1.02, lift: '#110a14', gain: '#ffeccf', sat: 0.98, contrast: 1.05, bloom: 0.55, shafts: 0.9, yaw: -2, pitch: 2.5, fov: 42, camH: 8.0, tall: -9 },
  { p: 0.8, yaw: -1.1, pitch: 3.51, fov: 43.35, camH: 6.87, sunEl: 0.2, zenith: '#33467a', horizon: '#fb9440', mid: '#cf9560', haze: '#c4764a', sun: '#ff9040', sunI: 3.0, glow: 1.0, amb: '#746a86', keyI: 1.2, stars: 0, mist: 0.14, exposure: 1.03, gain: '#ffecd4', sat: 0.96 },
  { p: 0.835, yaw: 0.46, pitch: 5.27, fov: 45.7, camH: 4.92, tall: 0, dip: 0, sunEl: -2.8, zenith: '#1f3a66', horizon: '#ee9340', mid: '#8b918c', haze: '#8c5c42', sun: '#ff8440', sunI: 1.0, glow: 0.8, amb: '#566182', keyI: 0.62, stars: 0.06, mist: 0.18, exposure: 1.02, gain: '#f8eee2', sat: 0.98 },
  // chapter VI, dusk: the rider has got off and stands at the fence somebody is mending
  { p: 0.876, yaw: 4, pitch: 3.6, fov: 48, camH: 1.7, tall: 22, dip: 12 },
  { p: 0.89, sunEl: -7, sunAz: 22, zenith: '#14253c', horizon: '#ae7434', mid: '#4a5e70', haze: '#5a443c', sun: '#ff6a30', sunI: 0.4, glow: 0.5, amb: '#3d4a68', keyI: 0.3, stars: 0.5, moon: 0.6, cloud: 0.42, fog: 0.00042, mist: 0.24, heat: 0, wind: 0.15, fire: 0.45, exposure: 1.06, lift: '#070a16', gain: '#eef0f4', sat: 0.95, contrast: 1.04, bloom: 0.45, shafts: 0, yaw: 4, pitch: 3.6, fov: 48, camH: 1.7, tall: 22, dip: 12 },
  { p: 0.94, yaw: 4, pitch: 6, camH: 2.2, tall: 0, dip: 0, sunEl: -12.5, zenith: '#0a1628', horizon: '#54423e', mid: '#22364a', haze: '#2b2d3a', sun: '#e05a2c', sunI: 0.1, glow: 0.2, amb: '#2a3850', keyI: 0.26, stars: 0.85, exposure: 1.1, gain: '#ebeef8', sat: 0.92 },
  { p: 1.0, sunEl: -22, sunAz: 26, zenith: '#050b16', horizon: '#1b263a', haze: '#141b2a', sun: '#000000', sunI: 0.0, glow: 0.0, amb: '#1f2a42', keyI: 0.28, stars: 1, moon: 1, cloud: 0.3, fog: 0.0005, mist: 0.16, heat: 0, wind: 0.08, fire: 1, exposure: 1.12, lift: '#03060e', gain: '#e8ecfa', sat: 0.92, contrast: 1.03, bloom: 0.55, shafts: 0, yaw: 9, pitch: 3.5, fov: 50, camH: 1.9 },
];

const NUM = ['sunEl', 'sunAz', 'sunI', 'glow', 'keyI', 'stars', 'moon', 'cloud', 'fog', 'mist', 'heat', 'wind', 'fire', 'exposure', 'sat', 'contrast', 'bloom', 'shafts', 'yaw', 'pitch', 'fov', 'camH', 'side', 'tall', 'dip'] as const;
const COL = ['zenith', 'horizon', 'haze', 'sun', 'amb', 'lift', 'gain'] as const;
/** arch: what has to be added half way up the sky to pass through "mid" (may be negative). */
export type State = Record<(typeof NUM)[number], number> & Record<(typeof COL)[number] | 'arch', THREE.Color>;

// one track per field, through the keys that mention it
const nums = NUM.map(name => { const k = KEYS.filter(c => c[name] !== undefined); return { name, p: k.map(c => c.p), v: k.map(c => c[name] as number) }; });
const cols: { name: (typeof COL)[number] | 'arch'; p: number[]; v: THREE.Color[] }[] = COL.map(name => { const k = KEYS.filter(c => c[name] !== undefined); return { name, p: k.map(c => c.p), v: k.map(c => new THREE.Color(c[name])) }; });
const skies = KEYS.filter(c => c.zenith && c.horizon);
cols.push({ name: 'arch', p: skies.map(c => c.p), v: skies.map(c => { const plain = new THREE.Color(c.zenith).add(new THREE.Color(c.horizon)).multiplyScalar(0.5); const m = new THREE.Color(c.mid ?? 0); return c.mid ? new THREE.Color().setRGB(m.r - plain.r, m.g - plain.g, m.b - plain.b, THREE.LinearSRGBColorSpace) : m; }) });

export function makeState(): State {
  const s: Record<string, number | THREE.Color> = {};
  for (const n of NUM) s[n] = 0;
  for (const c of cols) s[c.name] = new THREE.Color();
  return s as State;
}

let seg = 0, mix = 0;
function find(p: number[], t: number) {
  seg = 0; while (seg < p.length - 2 && t > p[seg + 1]) seg++;
  mix = Math.min(1, Math.max(0, (t - p[seg]) / (p[seg + 1] - p[seg]))); mix *= mix * (3 - 2 * mix);
}
export function sample(p: number, out: State): State {
  const t = Math.min(1, Math.max(0, p));
  for (const n of nums) { find(n.p, t); out[n.name] = n.v[seg] + (n.v[seg + 1] - n.v[seg]) * mix; }
  for (const c of cols) { find(c.p, t); out[c.name].copy(c.v[seg]).lerp(c.v[seg + 1], mix); }
  return out;
}
