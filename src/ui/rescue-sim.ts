/**
 * A small stand-in for the Rescue Run problem, written for this page: an invented track, a drone that only knows
 * what its 360° rays have touched, and a textbook planner (A*, treating the unseen as passable and thinking again
 * whenever that turns out wrong). It shows what the challenge asks for. It is not Wassim's controller, and none of
 * its numbers come from the competition.
 */
export type Drop = { x: number; y: number; due: number; done: number | null };
type P = { x: number; y: number };
export const UNKNOWN = 0, FREE = 1, WALL = 2;
export const RANGE = 7.5, RAYS = 96, SPEED = 5.2;

export function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Sim {
  readonly walls: Uint8Array; readonly known: Uint8Array; readonly drops: Drop[] = []; readonly base: P;
  readonly rays = new Float32Array(RAYS); readonly hits = new Uint8Array(RAYS);
  readonly trail: P[] = []; path: P[] = []; pos: P; heading = 0;
  t = 0; flown = 0; capacity = 1; plans = 0; target = -1; finished = false;
  /** cells learnt since the last look, for whoever draws the map */
  fresh: number[] = [];

  constructor(readonly seed: number, readonly w: number, readonly h: number, count = 6) {
    this.walls = new Uint8Array(w * h); this.known = new Uint8Array(w * h);
    this.base = { x: 2.5, y: Math.round(h / 2) + 0.5 }; this.pos = { ...this.base };
    for (let k = 0; ; k++) if (this.lay(rng(seed + k * 7919), count) || k > 40) break;
    this.sense(); this.choose();
  }

  get battery() { return Math.max(0, 1 - this.flown / this.capacity); }
  get delivered() { return this.drops.filter(d => d.done !== null).length; }
  private at(x: number, y: number) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : Math.floor(y) * this.w + Math.floor(x); }

  /** Rocks from smoothed noise, then drops far apart; false if some place cannot be reached. */
  private lay(r: () => number, count: number): boolean {
    const { w, h, walls } = this, gw = Math.ceil(w / 4) + 2, gh = Math.ceil(h / 4) + 2, g = Float32Array.from({ length: gw * gh }, r), s = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / 4, v = y / 4, i = Math.floor(u), j = Math.floor(v), a = s(u - i), b = s(v - j), q = (m: number, n: number) => g[n * gw + m];
      const f = (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
      walls[y * w + x] = f + (r() - 0.5) * 0.05 > 0.605 ? 1 : 0;
    }
    const clear = (p: P, k: number) => { for (let y = -k; y <= k; y++) for (let x = -k; x <= k; x++) { const c = this.at(p.x + x, p.y + y); if (c >= 0) walls[c] = 0; } };
    clear(this.base, 2); this.drops.length = 0;
    for (let tries = 0; this.drops.length < count && tries < 900; tries++) {
      const p = { x: 3 + Math.floor(r() * (w - 6)) + 0.5, y: 2 + Math.floor(r() * (h - 4)) + 0.5 }, gap = Math.min(w, h) * (tries < 500 ? 0.36 : 0.24);
      if (walls[this.at(p.x, p.y)] || Math.hypot(p.x - this.base.x, p.y - this.base.y) < gap || this.drops.some(d => Math.hypot(d.x - p.x, d.y - p.y) < gap)) continue;
      clear(p, 1); this.drops.push({ ...p, due: 0, done: null });
    }
    if (this.drops.length < count) return false;
    // deadlines and battery from a tour over the true map: tight enough to matter, loose enough to be fair
    let here = this.base, length = 0; const left = [...this.drops];
    while (left.length) {
      const legs = left.map(d => this.route(here, d, c => walls[c] === 1)); let best = -1;
      legs.forEach((l, i) => { if (l && (best < 0 || l.length < legs[best]!.length)) best = i; });
      if (best < 0) return false;
      length += lengthOf([here, ...legs[best]!]); here = left[best]; left[best].due = (length / SPEED) * (1.3 + r() * 0.75) + 4; left.splice(best, 1);
    }
    const home = this.route(here, this.base, c => walls[c] === 1);
    if (!home) return false;
    this.capacity = (length + lengthOf([here, ...home])) * 1.75;
    return true;
  }

  /** A* on eight neighbours, no cutting of corners, keeping off the rock when there is room; then pulled straight. */
  private route(from: P, to: P, blocked: (c: number) => boolean): P[] | null {
    const { w, h } = this, start = this.at(from.x, from.y), goal = this.at(to.x, to.y), N = w * h;
    const g = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), shut = new Uint8Array(N), heap: [number, number][] = [[0, start]];
    const near = (c: number) => { const x = c % w, y = (c / w) | 0; let k = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.at(x + a, y + b); if (n >= 0 && blocked(n)) k++; } return k; };
    const push = (f: number, c: number) => { heap.push([f, c]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    g[start] = 0;
    while (heap.length) {
      const [, c] = pop(); if (shut[c]) continue; shut[c] = 1; if (c === goal) break;
      const x = c % w, y = (c / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const n = this.at(x + dx, y + dy); if (n < 0 || shut[n] || blocked(n)) continue;
        if (dx && dy && (blocked(this.at(x + dx, y)) || blocked(this.at(x, y + dy)))) continue;
        const cost = g[c] + Math.hypot(dx, dy) * (1 + near(n) * 0.35);
        if (cost < g[n]) { g[n] = cost; prev[n] = c; push(cost + Math.hypot((goal % w) - (n % w), ((goal / w) | 0) - ((n / w) | 0)), n); }
      }
    }
    if (goal !== start && prev[goal] < 0) return null;
    const cells: P[] = []; for (let c = goal; c !== start && c >= 0; c = prev[c]) cells.push({ x: (c % w) + 0.5, y: ((c / w) | 0) + 0.5 });
    cells.reverse();
    const out: P[] = []; let a = from;
    for (let i = 0; i < cells.length;) { let j = cells.length - 1; while (j > i && !this.sees(a, cells[j], blocked)) j--; out.push(cells[j]); a = cells[j]; i = j + 1; }
    return out;
  }

  /** Is the straight line between two places clear, with the drone's own width? */
  sees(a: P, b: P, blocked: (c: number) => boolean): boolean {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 0.2), nx = (-(b.y - a.y) / (d || 1)) * 0.34, ny = ((b.x - a.x) / (d || 1)) * 0.34;
    for (let i = 0; i <= n; i++) { const x = a.x + ((b.x - a.x) * i) / (n || 1), y = a.y + ((b.y - a.y) * i) / (n || 1); for (const s of [-1, 0, 1]) { const c = this.at(x + nx * s, y + ny * s); if (c >= 0 && blocked(c)) return false; } }
    return true;
  }

  private seen = (c: number) => this.known[c] === WALL;

  /** Look round: every ray opens the ground it crosses and marks what stopped it. */
  private sense() {
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a); let d = 0, hit = 0;
      for (; d < RANGE; d += 0.12) {
        const c = this.at(this.pos.x + dx * d, this.pos.y + dy * d); if (c < 0) break;
        const what = this.walls[c] ? WALL : FREE; if (this.known[c] !== what) { this.known[c] = what; this.fresh.push(c); }
        if (what === WALL) { hit = 1; break; }
      }
      this.rays[i] = d; this.hits[i] = hit;
    }
  }

  /** Which call next: near ones first, unless another is about to run out of time. */
  private choose() {
    let best = -1, low = Infinity;
    this.drops.forEach((d, i) => { if (d.done !== null) return; const eta = Math.hypot(d.x - this.pos.x, d.y - this.pos.y) / SPEED, slack = d.due - this.t - eta, score = eta + Math.max(-2, slack) * 0.45; if (score < low) { low = score; best = i; } });
    this.target = best; this.plan();
  }
  private plan() { this.path = this.route(this.pos, this.goal, this.seen) ?? []; this.plans++; }
  get goal(): P { return this.target < 0 ? this.base : this.drops[this.target]; }

  step(dt: number) {
    if (this.finished) return;
    this.t += dt; let go = SPEED * dt;
    while (go > 0 && this.path.length) {
      const p = this.path[0], dx = p.x - this.pos.x, dy = p.y - this.pos.y, d = Math.hypot(dx, dy), m = Math.min(d, go);
      if (d > 1e-6) { const want = Math.atan2(dy, dx); let turn = want - this.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); this.heading += turn * Math.min(1, dt * 9); this.pos = { x: this.pos.x + (dx / d) * m, y: this.pos.y + (dy / d) * m }; }
      this.flown += m; go -= m; if (d - m < 1e-4) this.path.shift(); if (m < 1e-6 && this.path.length === 0) break;
    }
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - this.pos.x, last.y - this.pos.y) > 0.3) this.trail.push({ ...this.pos });
    this.sense();
    if (Math.hypot(this.goal.x - this.pos.x, this.goal.y - this.pos.y) < 0.35) {
      if (this.target < 0) { this.finished = true; return; }
      this.drops[this.target].done = this.t; this.choose(); return;
    }
    // what it has just seen may stand in the way of what it had planned
    let a = this.pos; const clear = this.path.length > 0 && this.path.every(p => { const ok = this.sees(a, p, this.seen); a = p; return ok; });
    if (!clear) this.plan();
  }
}
const lengthOf = (p: P[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);
