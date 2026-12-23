import * as THREE from 'three';
import { heightAt, pathX } from './noise';
import { STATION, Z0 } from './layout';
import { Things } from './rows';
import { castShadow } from './layers';
import { loadScan, type Scan } from './scans';
import type { Crowd } from './flora';

/** One scanned object: where, how big, which way round, how deep in the sand. */
type Put = { x: number; z: number; s: number; ry: number; rx?: number; rz?: number; sink?: number; y?: number };

const atStation = (lx: number, lz: number) => { const c = Math.cos(STATION.yaw), s = Math.sin(STATION.yaw); return { x: STATION.x + lx * c + lz * s, z: STATION.z - lx * s + lz * c }; };
const road = (ahead: number, lat: number) => { const z = Z0 - ahead; return { x: pathX(z) + lat, z }; };
type At = (dx: number, dz: number) => { x: number; z: number };

const STONES = ['boulder-a', 'boulder-b', 'boulder-c'] as const;
const boulders = (camp: At): Record<(typeof STONES)[number], Put[]> => ({
  'boulder-a': [
    { ...road(25.5, 9.8), s: 0.82, ry: 1.2, sink: 0.16 }, { ...road(52, -6.6), s: 0.62, ry: 2.6, sink: 0.14 }, { ...road(34, 8.7), s: 0.5, ry: 4.1, sink: 0.1 },
    { ...camp(9.4, -9.6), s: 1.75, ry: 0.5, sink: 0.35 }, { ...camp(3.0, -12.6), s: 1.35, ry: 2.4, rz: 0.5, sink: 0.4 }, { ...camp(-15.5, -21.5), s: 1.0, ry: 3.6, sink: 0.25 }, { ...camp(-9.0, -11.5), s: 0.7, ry: 5.0, sink: 0.16 },
  ],
  'boulder-b': [
    { ...road(21.8, 11.6), s: 0.68, ry: 0.4, sink: 0.2 }, { ...road(30.4, 7.2), s: 0.34, ry: 2.2, sink: 0.1 },
    { ...camp(5.6, -7.3), s: 1.2, ry: 3.4, sink: 0.35 }, { ...camp(-6.6, -9.2), s: 0.92, ry: 1.0, sink: 0.25 }, { ...camp(-12.6, -17), s: 0.8, ry: 4.4, sink: 0.2 }, { ...camp(14.2, -7.0), s: 0.8, ry: 2.0, sink: 0.2 },
  ],
  'boulder-c': [
    { ...road(20.2, 9.0), s: 0.62, ry: 0.9, sink: 0.08 }, { ...road(23.6, 7.7), s: 0.5, ry: 2.9, sink: 0.08 }, { ...road(22.7, 8.3), s: 0.3, ry: 4.6, sink: 0.04 }, { ...road(28.4, 8.2), s: 0.9, ry: 1.9, sink: 0.12 },
    { ...road(49, -8.4), s: 0.8, ry: 0.3, sink: 0.1 }, { ...road(55, -5.4), s: 0.42, ry: 3.3, sink: 0.05 },
    { ...camp(-2.1, -2.3), s: 0.72, ry: 0.7, sink: 0.1 }, { ...camp(2.9, 1.9), s: 0.55, ry: 2.5, sink: 0.08 }, { ...camp(7.6, -5.4), s: 0.9, ry: 1.4, sink: 0.12 }, { ...camp(-4.6, -7.3), s: 0.62, ry: 4.0, sink: 0.08 }, { ...camp(1.2, -9.2), s: 0.8, ry: 5.2, sink: 0.12 },
  ],
});
/** What people left lying about: beside the notice board, and round the fire. */
const belongings = (camp: At): Record<'station' | 'camp', Record<string, Put[]>> => ({
  station: {
    barrel: [{ ...atStation(2.3, -0.5), s: 1.02, ry: 0.4, sink: 0.03 }], bucket: [{ ...atStation(-3.0, 0.35), s: 0.95, ry: 1.2, sink: 0.02 }], crate: [{ ...atStation(3.1, 0.25), s: 0.95, ry: -0.5, sink: 0.02 }],
  },
  camp: {
    bucket: [{ ...camp(-2.9, -0.4), s: 0.8, ry: 2.2, sink: 0.02 }], crate: [{ ...camp(-2.35, -1.35), s: 0.85, ry: 0.5, sink: 0.02 }],
    lantern: [{ ...camp(-1.75, 1.75), s: 0.78, ry: 0.5, sink: 0.01 }], pot: [{ ...camp(1.05, 0.62), s: 0.72, ry: 0.4, sink: 0.01 }],
  },
});

const pose = (p: Put, m: THREE.Matrix4) => m.compose(new THREE.Vector3(p.x, (p.y ?? heightAt(p.x, p.z)) - (p.sink ?? 0) * p.s, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry, p.rz ?? 0)), new THREE.Vector3(p.s, p.s, p.s));

/**
 * Scanned rocks and belongings (scans.ts). They take over from the drawn ones, which carry the picture until then
 * and go on doing so if a scan never arrives.
 */
export class Dressing {
  private scans = new Map<string, Promise<Scan>>(); private kept: Scan[] = []; private fitted: THREE.BufferGeometry[] = [];
  private camp: At;
  constructor(private renderer: THREE.WebGLRenderer, fire: THREE.Vector3) { this.camp = (dx, dz) => ({ x: fire.x + dx, z: fire.z + dz }); }
  /** Have the files come, whenever they are going to be used. */
  scan(name: string): Promise<Scan> {
    let s = this.scans.get(name);
    if (!s) { s = loadScan(this.renderer, name).then(k => { this.kept.push(k); return k; }); this.scans.set(name, s); s.catch(() => this.scans.delete(name)); }
    return s;
  }
  fetchStones() { for (const n of STONES) this.scan(n).catch(() => {}); }

  /** The boulders of the opening and of the camp, close up and from afar. */
  async stones(): Promise<Things[]> {
    const all = boulders(this.camp), scans = await Promise.all(STONES.map(n => this.scan(n)));
    return STONES.map((n, k) => {
      const s = scans[k], puts = all[n], at = new Float32Array(puts.length * 16), ball = new Float32Array(puts.length * 4), m = new THREE.Matrix4(), c = new THREE.Vector3(), b = s.shapes[0].boundingSphere!, mat = s.material(true);
      puts.forEach((p, i) => { pose(p, m).toArray(at, i * 16); c.copy(b.center).applyMatrix4(m); ball.set([c.x, c.y, c.z, b.radius * p.s], i * 4); });
      return new Things([48, 14, 1.6].map((px, i) => ({ geo: s.shapes[i], mat, px })), at, ball);
    });
  }
  /** The stones scattered along the ride take the scanned shapes too, each at the size it already had. */
  async scatter(crowd: Crowd) {
    const scans = await Promise.all(STONES.map(n => this.scan(n)));
    scans.forEach((s, v) => {
      const old = crowd.stone(v); if (!old) return;
      old.computeBoundingBox(); const b = old.boundingBox!, k = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / Math.max(s.size.x, s.size.z), mat = s.material(true);
      // none of them is ever near enough for the finest shape
      for (const [level, from] of [[0, 1], [1, 1], [2, 2]]) { const g = s.shapes[from].clone().scale(k, k, k); this.fitted.push(g); crowd.replace(v, level, g, mat); }
    });
  }
  /** Barrel, crate and bucket by the notice board; crate, bucket, lantern and pot at the camp. */
  async belongings(where: 'station' | 'camp'): Promise<THREE.Group> {
    const group = new THREE.Group();
    await Promise.all(Object.entries(belongings(this.camp)[where]).map(async ([name, puts]) => {
      const s = await this.scan(name), mat = s.material(false);
      for (const p of puts) { const mesh = new THREE.Mesh(s.shapes[0], mat); mesh.matrixAutoUpdate = false; pose(p, mesh.matrix); mesh.renderOrder = -4; group.add(mesh); }
    }));
    return castShadow(group);
  }
  dispose() { this.kept.forEach(k => k.dispose()); this.fitted.forEach(g => g.dispose()); }
}
