/**
 * Adaptive resolution with a target-aware frame budget.
 *
 * - It judges the interval between *rendered* frames against the pace the world itself keeps, so a device
 *   intentionally limited to 30 fps is not mistaken for a slow one.
 * - Render cost (the slower of CPU submit time and measured GPU time) is tracked apart from frame pacing.
 * - Hysteresis: two consecutive slow windows to step down, four fast ones to step back up, and a step up
 *   that had to be undone is not tried again for a while, so the picture never see-saws.
 * - The further behind, the bigger the step down, so a device far too slow is helped in seconds.
 * - Gaps (hidden tab, idle pause, first frame) are ignored instead of read as slowness.
 * - When even the smallest picture comes too slowly, it says so (hopeless), and something lighter takes over.
 *   When the sharpest one has been easy for a good while, it says that too (ready), and the world may grow richer.
 */
export type Limits = { targetMs: number; minScale: number; maxScale: number; worstMs: number };

const WINDOW_MS = 1500;
/** So many easy windows in a row, 12 s of riding, before the landscape is allowed to cost more. */
const EASY = 8;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

export class Governor {
  scale: number;
  private intervals: number[] = [];
  private costs: number[] = [];
  private windowStart = -1;
  private lastT = -1;
  private slow = 0;
  private fast = 0;
  private easy = 0;
  private crawling = 0;
  private pace = 0;
  /** What a picture has cost lately, in ms (the slower of processor and graphics card); NaN before the first verdict. */
  cost = NaN;
  private lastUp = -1e9;
  private holdUntil = -1e9;
  readonly log: string[] = [];

  constructor(public limits: Limits, start = limits.maxScale) { this.scale = Math.min(limits.maxScale, Math.max(limits.minScale, start)); }

  /** Too slow at the smallest picture for three windows running: the time one takes, in ms; otherwise 0. */
  get hopeless() { return this.crawling >= 3 ? this.pace : 0; }
  /** The sharpest picture has cost less than a third of the time there is, without a break, for 12 s of riding. */
  get ready() { return this.easy >= EASY; }

  /** The window, the pixel budget or the landscape changed. The largest scale always wins over the smallest. Returns true when the scale had to move. */
  setLimits(limits: Limits, start = this.scale): boolean {
    const max = limits.maxScale, min = Math.min(limits.minScale, max);
    this.limits = { ...limits, minScale: min };
    const s = Math.min(max, Math.max(min, start)), moved = s !== this.scale;
    this.scale = s; return moved;
  }

  /** Record one rendered frame; `planned` is the interval the world aims at just now. Returns true when the resolution scale changed. */
  sample(t: number, costMs: number, planned = this.limits.targetMs): boolean {
    if (this.lastT >= 0) {
      const iv = t - this.lastT;
      if (iv > 0 && iv < 1500) { this.intervals.push(iv / Math.max(1, planned / this.limits.targetMs)); this.costs.push(costMs); }
    }
    this.lastT = t;
    if (this.windowStart < 0) this.windowStart = t;
    if (t - this.windowStart < WINDOW_MS || this.intervals.length < 4) return false;

    const iv = median(this.intervals), cost = median(this.costs);
    this.intervals = []; this.costs = []; this.windowStart = t;
    const { targetMs: budget, minScale, maxScale, worstMs } = this.limits;
    this.cost = cost; this.pace = iv; this.crawling = this.scale <= minScale && iv > worstMs ? this.crawling + 1 : 0;
    this.easy = this.scale >= maxScale && iv < budget * 1.12 && cost < budget * 0.33 ? this.easy + 1 : 0;
    if (iv > budget * 1.3 || cost > budget * 0.9) { this.slow++; this.fast = 0; }
    else if (iv < budget * 1.12 && cost < budget * 0.45) { this.fast++; this.slow = 0; }
    else { this.slow = 0; this.fast = 0; }

    if (this.slow >= 2 && this.scale > minScale) {
      // cost grows with the pixel count; the screen's own rhythm rounds the interval up, hence the 1.2
      this.scale = Math.max(minScale, +(this.scale * Math.min(0.87, 1.2 * Math.sqrt(budget / iv))).toFixed(3));
      this.slow = 0;
      if (t - this.lastUp < 12000) this.holdUntil = t + 60000;
      this.log.push(`down to ${this.scale} (interval ${iv.toFixed(1)} ms, cost ${cost.toFixed(1)} ms)`);
      return true;
    }
    if (this.fast >= 4 && this.scale < maxScale && t > this.holdUntil) {
      this.scale = Math.min(maxScale, +(this.scale * 1.1).toFixed(3));
      this.fast = 0; this.lastUp = t;
      this.log.push(`up to ${this.scale} (interval ${iv.toFixed(1)} ms, cost ${cost.toFixed(1)} ms)`);
      return true;
    }
    return false;
  }

  /** Another landscape now: every verdict on the old one is void. */
  restart(limits: Limits, start: number) { this.reset(); this.cost = NaN; this.lastUp = this.holdUntil = -1e9; this.setLimits(limits, start); }

  /** Forget timing after a pause so the gap is not read as a slow frame. */
  reset() { this.lastT = -1; this.windowStart = -1; this.intervals = []; this.costs = []; this.slow = 0; this.fast = 0; this.easy = 0; this.crawling = 0; }
}

/**
 * Which of the screen's refreshes get a picture. Sixty a second is enough for a landscape and thirty is steady on a
 * slow device, so a fast screen shows every second, third or sixth one, always the same number apart: an even
 * rhythm, where a plain time limit would stutter between two and three refreshes.
 */
export class Pace {
  private gaps: number[] = [];
  private last = -1;
  private count = 0;
  /** Milliseconds between two refreshes of this screen. */
  period = 1000 / 60;

  /** Call at every refresh. True when this one gets a picture. */
  tick(t: number, targetMs: number): boolean {
    const gap = this.last < 0 ? 0 : t - this.last; this.last = t;
    // no screen refreshes less than 48 times a second: longer gaps are a late picture, and say nothing about the screen
    if (gap > 2 && gap < 21) {
      this.gaps.push(gap); if (this.gaps.length > 40) this.gaps.shift();
      if (this.gaps.length >= 8) { const s = [...this.gaps].sort((a, b) => a - b); this.period = s[Math.floor(s.length * 0.3)]; }
    }
    if (++this.count < this.every(targetMs)) return false;
    this.count = 0; return true;
  }
  every(targetMs: number) { return Math.max(1, Math.round(targetMs / this.period + 1e-6)); }
  /** The interval that follows from it. */
  planned(targetMs: number) { return this.every(targetMs) * this.period; }
  reset() { this.last = -1; this.count = 1e9; }
}

/** GPU time of an occasional frame, where the browser allows it; NaN until a result arrives. */
export class GpuClock {
  ms = NaN;
  /** How many results have come in. */
  results = 0;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private open = false;
  private next = 0;
  constructor(private gl: WebGL2RenderingContext) { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); }
  get works() { return !!this.ext; }
  begin(t: number, rest = 400) {
    if (!this.ext || this.query || t < this.next) return;
    this.query = this.gl.createQuery(); if (!this.query) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.query); this.open = true; this.next = t + rest;
  }
  end() { if (this.open && this.ext) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.open = false; } }
  poll() {
    const gl = this.gl; if (!this.query || this.open || !this.ext) return;
    if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { this.ms = (gl.getQueryParameter(this.query, gl.QUERY_RESULT) as number) / 1e6; this.results++; }
    gl.deleteQuery(this.query); this.query = null;
  }
}
