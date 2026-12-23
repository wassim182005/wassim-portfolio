import * as THREE from 'three';
import { U } from './shaders';
import { Stage, type StandName } from './stage';
import { caughtUp } from './prepare';
import { Film, ND_MAX, type PostSwitches } from './post';
import { sample, makeState } from './keys';
import { heightAt, pathX } from './noise';
import { Governor, GpuClock, Pace } from './governor';
import { costOf, qualityFor, rungAbove, rungBelow, rungFor, scaleFloor, scaleLimit, startScale, type Found, type Measured, type Quality, type Rung } from './quality';
import { rideOff, zAt } from './layout';
import type { Workshop } from './workshop';
import type { Area } from '../ui/legibility';
import { breath, onReturn, quiet, resting } from '../ui/rest';

export type { StandName };
export type WorldOptions = {
  reducedMotion: boolean;
  found: Found;
  /** Makes the shapes; it may have begun before this code arrived. */
  shop: Workshop;
  /** This landscape and no other, however slow (?tier=, Full cinematic). */
  fixed: boolean;
  onLost?: () => void;
  /** Not even the lightest landscape runs well here. */
  onSlow?: () => void;
  /** The visitor has come to a place that is not standing yet (true), or it is now (false). */
  onCurtain?: (down: boolean) => void;
  /** The browser is building something for the page in the graphics card's process: work in the background waits. */
  wait?: () => boolean;
};
/** Where the page wants one of the standing things, in CSS pixels, and how strongly (0 = ride on, 1 = stand before it). */
export type Focus = { stand: StandName; x: number; y: number; h: number; weight: number };

const DEG = Math.PI / 180;
const MOON = new THREE.Color(0.47, 0.53, 0.74);
/** While somebody only reads, thirty pictures a second are plenty for a little wind. */
const READING_MS = 1000 / 30;
/** Ramps up from a to b; with a > b it ramps up as x falls. */
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const later = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export { zAt };

/** The ride: the camera, the light of the hour, and when a picture is drawn at all. What stands in it is stage.ts. */
export class World {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(50, 1, 0.12, 6000);
  private film: Film;
  private stage: Stage;
  private q: Quality;
  private rung: Rung;
  private state = makeState();
  private gov: Governor;
  private gpu: GpuClock;
  private pace = new Pace();

  private target = 0;
  private progress = 0;
  private focus: Focus = { stand: 'poster', x: 0, y: 0, h: 1, weight: 0 };
  private focusW = 0;
  private current: StandName = 'poster';
  private gap: [number, number] | null | undefined;      // the opening the walk back leads through; undefined: not walking
  private lamps = 0;                      // how many of the sign's lamps are burning, 0..1
  private w = 0; private h = 0; private dpr = 0;      // the canvas as the page lays it out, and the screen's pixels
  private pointer = new THREE.Vector2();
  private pointerS = new THREE.Vector2();
  private ground = 0;
  private clock = 0;                      // the world's own time: it slows down and stops with the wind (ui/rest.ts)
  private last = -1;
  private raf = 0;
  private running = false;
  private started = false;
  private needsFrame = true;
  private curtain = false; private told = '';
  private changing = false;               // on the way to another rung of the ladder
  private lowest: Rung | null = null;     // a rung that was too much once is not tried again
  private dead = false;
  private lost = false;
  private pictures = 0;
  private leave: () => void;
  readonly timings: Record<string, number>;
  /** Inspection only (?cam=x,y,z,yaw,pitch): overrides the ride camera. */
  debugCam: { x: number; y: number; z: number; yaw: number; pitch: number } | null = null;

  private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private v3 = new THREE.Vector3(); private was = new THREE.Matrix4();
  private e1 = new THREE.Euler(0, 0, 0, 'YXZ'); private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion();

  constructor(canvas: HTMLCanvasElement, private opts: WorldOptions) {
    const { rung, top, caps } = opts.found; this.look(canvas);
    this.rung = rung; this.q = this.qualityOf(rung);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    r.setClearColor(0x000000, 1); r.info.autoReset = true;
    r.debug.checkShaderErrors = false;                                                 // asks the driver, and waits; prepare() does it when that costs nothing
    this.gov = new Governor(this.limits());
    this.gpu = new GpuClock(r.getContext() as WebGL2RenderingContext);
    this.film = new Film(r, 2, 2, this.q.samples);
    this.stage = new Stage(r, this.camera, () => this.film.scene, this.q, top === 'high' && caps.maxTexture >= 8192, opts.shop, this.breathe, opts.reducedMotion);
    this.stage.onChange = this.wake;
    this.timings = this.stage.timings;
    canvas.addEventListener('webglcontextlost', this.onLost);
    this.resize();
    window.addEventListener('resize', this.onResize, { passive: true });
    if (!opts.reducedMotion) window.addEventListener('pointermove', this.onPointer, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.leave = onReturn(this.wake);
  }

  private qualityOf = (r: Rung) => qualityFor(r.tier, this.dpr, r.fps);
  private get screen() { return { w: this.w, h: this.h, dpr: this.dpr }; }
  /** True when the canvas has another size than before. A phone's own bars change the window and not the canvas (chrome.css). */
  private look(c: HTMLCanvasElement) {
    const w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight, dpr = window.devicePixelRatio || 1, same = w === this.w && h === this.h && dpr === this.dpr;
    this.w = w; this.h = h; this.dpr = dpr; return !same;
  }
  /** What the governor may do here. The pixel budget has the last word. */
  private limits(q = this.q) { const max = scaleLimit(q, this.w, this.h); return { targetMs: q.targetMs, worstMs: q.worstMs, maxScale: max, minScale: scaleFloor(q, max) }; }

  /* ---------------- building ---------------- */

  private since = performance.now();
  /** Hand the thread back often: every few milliseconds while the landscape is on its way, and only in idle moments once it is there. */
  private breathe = async () => {
    // a question to that process is answered when it gets to it, and until then the page would stand still
    while (this.opts.wait?.() && !this.dead) await later(16);
    if (performance.now() - this.since < (this.started ? 4 : 6)) return;
    const s = (globalThis as unknown as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (this.started && this.running && 'requestIdleCallback' in window) await new Promise<void>(r => { requestIdleCallback(() => r(), { timeout: 150 }); });
    else await (s?.yield ? s.yield() : later(0));
    if (this.dead) throw new Error('the landscape has been taken down');
    this.since = performance.now();
  };

  /**
   * Raise the opening, or whatever stands where the visitor is, behind the still that the page shows meanwhile. Then
   * time a few finished pictures and choose what this device can carry. False when not even the lightest will do.
   */
  async build(p: number, focus: Focus, areas: Area[]): Promise<boolean> {
    await later(0); this.protect(areas); this.focus = focus; this.snap(p); this.update(0); await later(0);
    await Promise.all([this.stage.open(p), this.film.prepare(this.breathe)]);
    const from = performance.now();
    this.resize(); this.update(0);
    const m = await this.measure(); this.timings.frameCost = +Math.max(m.ms, m.cpu ?? 0).toFixed(2);
    if (!this.opts.fixed) {
      const best = rungFor(m, this.opts.found.top, this.screen);
      if (!best && this.opts.onSlow) return false;
      // more than this device was thought to be good for: anything but new shaders can be had at once, those come later (consider)
      const to = best ?? this.rung, same = this.qualityOf(to).lite === this.q.lite;
      if (same || this.qualityOf(to).lite) await this.climb(to, m); else this.settle(m);
    } else this.settle(m);
    this.resize(); this.update(0); this.render();
    this.timings.probe = Math.round(performance.now() - from);
    return true;
  }

  /** The cost of a finished picture: the slower of processor and graphics card. Nobody waits for the card with the page held. */
  private async measure(): Promise<Measured> {
    const c = this.renderer.domElement, gl = this.renderer.getContext(), cpu: number[] = [], card: number[] = [], draw = () => { const t = performance.now(); this.update(0); this.render(); cpu.push(performance.now() - t); };
    const until = performance.now() + 1200;
    if (this.gpu.works) for (let i = 0; i < 4 && performance.now() < until; i++) {
      const had = this.gpu.results; this.gpu.begin(performance.now(), 0); draw(); this.gpu.end(); gl.flush();
      const by = performance.now() + 500; while (this.gpu.results === had && performance.now() < by) { await later(2); this.gpu.poll(); }
      if (this.gpu.results > had && i) card.push(this.gpu.ms);                          // the first one still finishes what the building left over
    } else {
      draw(); await caughtUp(this.renderer, 4); const n = 3, t = performance.now();
      for (let i = 0; i < n; i++) draw();
      await caughtUp(this.renderer, 2); card.push((performance.now() - t) / n);
    }
    if (this.dead) throw new Error('the landscape has been taken down');
    const most = Math.min(...cpu.slice(1));
    return { ms: card.length ? Math.min(...card) : most, cpu: most, pixels: c.width * c.height, tier: this.q.tier };
  }

  /** The first picture has been shown: ride on, and put up the rest of the landscape meanwhile. */
  begin() { this.started = true; this.wake(); void this.stage.work(); }

  /** Whether the print hangs on the board. */
  get print() { return this.stage.print; }

  /* ---------------- the ladder ---------------- */

  /** Go to another rung, in place. */
  private async climb(to: Rung, m: Measured) {
    const q = this.qualityOf(to);
    if (to.tier !== this.rung.tier) { this.changing = true; try { await this.stage.change(q); } finally { this.changing = false; } if (this.dead) return; }
    if (to.tier !== this.rung.tier || to.fps !== this.rung.fps) this.gov.log.push(`${this.rung.tier}@${this.rung.fps} to ${to.tier}@${to.fps} (${m.ms.toFixed(1)} ms for ${(m.pixels / 1e6).toFixed(2)} M pixels${m.cpu ? `, processor ${m.cpu.toFixed(1)} ms` : ''})`);
    this.rung = to; this.q = q; this.film.samples = q.samples; this.pace.reset();
    this.settle(m); this.resize();
  }
  /** The picture's size for the quality there is now, from what one has cost. */
  private settle(m: Measured) {
    const limits = this.limits(), s = limits.maxScale;
    this.gov.restart(limits, startScale(costOf(m, this.q.tier, this.w * this.h * s * s), s, s, this.q));
  }

  /** What the governor has found out while riding: too slow at the smallest picture, or easy at the sharpest for a good while. */
  private consider() {
    if (this.opts.fixed || this.changing || this.stage.busy) return;
    const c = this.renderer.domElement, seen = (ms: number): Measured => ({ ms, pixels: c.width * c.height, tier: this.q.tier });
    if (this.gov.hopeless) {
      const m = seen(this.gov.hopeless), to = rungBelow(this.rung, m, this.screen);
      this.lowest = this.rung; this.gov.reset();
      if (to) void this.climb(to, m); else if (this.opts.onSlow) { this.stop(); this.opts.onSlow(); }
    } else if (this.gov.ready) {
      const m = seen(this.gov.cost), to = rungAbove(this.rung, m, this.opts.found.top, this.screen); this.gov.reset();
      if (to && !(this.lowest && this.lowest.tier === to.tier && this.lowest.fps === to.fps)) void this.climb(to, m);
    }
  }

  /** For tests and diagnostics. */
  get stats() {
    const c = this.renderer.domElement, l = this.stage.lightmaps.drawn, s = this.stage.cast.drawn;
    return {
      scale: this.gov.scale, tier: this.q.tier, fps: this.rung.fps, width: c.width, height: c.height, paused: !this.running, log: this.gov.log, gpuMs: this.gpu.ms, cost: this.gov.cost,
      targetMs: this.gov.limits.targetMs, targets: this.film.sizes, timings: this.timings, pictures: this.pictures, bench: this.opts.found.benchMs, period: this.pace.period, every: this.pace.every(this.interval), curtain: this.curtain, busy: this.stage.busy, drawn: { sun: l, near: s.near, far: s.far },
    };
  }

  /* ---------------- what the page says ---------------- */

  /** Where text sits on the landscape this frame (ui/legibility.ts). */
  protect(areas: Area[]) {
    const g = this.film.grade;
    for (let i = 0; i < ND_MAX; i++) {
      const a = areas[i], at = g.uNd.value[i], how = g.uNdT.value[i], [x, y, hx, hy, c, f] = a ? [a.cx, a.cy, a.hx, a.hy, a.ceiling, a.feather] : [0, 0, -9, -9, 1, 0.08];
      if (at.x === x && at.y === y && at.z === hx && at.w === hy && how.x === c && how.y === f) continue;
      at.set(x, y, hx, hy); how.set(c, f); this.wake();
    }
  }
  /** The page tells the camera which of the standing things belongs where in the layout (main.ts). */
  frame(f: Focus) { const was = this.focus; if (f.stand !== was.stand || f.weight !== was.weight || f.y !== was.y || f.x !== was.x || f.h !== was.h) { this.focus = f; this.wake(); } }
  setProgress(p: number) { const t = Math.min(1, Math.max(0, p)); if (t === this.target) return; this.target = t; this.wake(); }
  /** Jump without easing (initial load at a deep link). */
  snap(p: number) { this.target = this.progress = Math.min(1, Math.max(0, p)); this.focusW = this.focus.weight; this.current = this.focus.stand; this.ground = 0; this.gap = undefined; this.wake(); }
  /** A cut: the next picture is taken somewhere else, without the ride in between. */
  cutTo(p: number) { this.target = this.progress = Math.min(1, Math.max(0, p)); this.focusW = 0; this.ground = 0; this.wake(); }
  /** Inspection: switch parts of the film pass on and off (?post=...). */
  setPost(s: Partial<PostSwitches>) { Object.assign(this.film.switches, s); this.wake(); }

  /* ---------------- picture by picture ---------------- */

  /** The page or the story has changed: there is something new to draw. */
  private wake = () => {
    this.needsFrame = true;
    if (this.running || !this.started || this.lost || this.dead || document.hidden) return;
    this.running = true; this.last = -1; this.pace.reset(); this.gov.reset(); this.raf = requestAnimationFrame(this.loop);
  };
  private stop() { this.running = false; cancelAnimationFrame(this.raf); }

  private get moving() { return Math.abs(this.target - this.progress) > 1e-4 || Math.abs(this.focus.weight - this.focusW) > 1e-3 || this.focus.stand !== this.current && this.focus.weight > 0 || this.pointer.distanceToSquared(this.pointerS) > 1e-5; }
  /** How far apart the pictures should be just now. */
  private get interval() { return !this.moving && quiet() ? Math.max(this.q.targetMs, READING_MS) : this.q.targetMs; }

  private loop = (t: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const every = this.interval;
    if (!this.pace.tick(t, every)) return;
    const still = this.opts.reducedMotion, moving = this.moving;
    // nobody there and nothing on its way: the last picture stays, and the loop ends until somebody is back
    if (!moving && !this.needsFrame && (still || resting())) { this.stop(); document.documentElement.dataset.world = 'paused'; return; }
    const dt = this.last < 0 ? 1 / 60 : Math.min(0.1, (t - this.last) / 1000), from = performance.now(); this.last = t;
    this.gpu.poll(); this.gpu.begin(t);
    this.update(dt); this.render();
    this.gpu.end();
    const cost = Math.max(performance.now() - from, this.gpu.ms || 0);
    document.documentElement.dataset.world = quiet() && !moving ? 'idle' : 'running';
    if (still || this.changing) this.gov.reset();
    else if (this.gov.sample(t, cost, this.pace.planned(every))) { this.resize(); this.update(0); this.render(); }       // resizing clears the canvas: redraw before anyone sees it
    if (this.gov.hopeless || this.gov.ready) this.consider();
  };

  private onVisibility = () => { if (document.hidden) this.stop(); else this.wake(); };
  private onPointer = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; this.pointer.set(e.clientX / window.innerWidth * 2 - 1, e.clientY / window.innerHeight * 2 - 1); this.wake(); };
  private onLost = (e: Event) => {
    // the graphics card was taken away: hand the page back to the painted sky; ui/landscape.ts may raise the world again
    e.preventDefault(); this.lost = true; this.stop(); document.documentElement.dataset.world = 'lost';
    this.opts.onLost?.();
  };
  private onResize = () => {
    if (!this.look(this.renderer.domElement)) return;
    this.q = this.qualityOf(this.rung);                                                // the window may be on another screen now
    this.gov.setLimits(this.limits()); this.resize();
    if (this.started && !this.lost) { this.update(0); this.render(); this.wake(); }
  };

  private resize() {
    const { w, h } = this, s = this.gov.scale;
    this.renderer.setPixelRatio(s);
    this.renderer.setSize(w, h, false);
    // every target takes its size from the canvas itself, so rounding can never make them disagree
    const c = this.renderer.domElement;
    this.film.setSize(c.width, c.height);
    U.uRes.value.set(c.width, c.height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.stage.pixel(s * (h / 900));
    this.needsFrame = true;
  }

  private update(dt: number) {
    const rm = this.opts.reducedMotion, time = this.clock += dt * breath();
    // ease the story progress towards the scroll position
    this.progress += (this.target - this.progress) * (rm ? 1 : 1 - Math.exp(-dt * 2.8));
    if (Math.abs(this.target - this.progress) < 1e-5) this.progress = this.target;
    const p = this.progress;
    const s = sample(p, this.state);

    // sun, moon and the key light
    const az = s.sunAz * DEG, el = s.sunEl * DEG;
    U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    U.uMoonDir.value.set(Math.sin(-34 * DEG) * Math.cos(38 * DEG), Math.sin(38 * DEG), -Math.cos(-34 * DEG) * Math.cos(38 * DEG)).normalize();
    // after sundown the bright western sky goes on lighting the land from low down, then hands over to the moon
    const sunKey = smooth(-9.5, -5.5, s.sunEl), key = this.v1.copy(U.uSunDir.value), floor = 0.05 + 0.13 * smooth(0.2, -3.5, s.sunEl);
    if (key.y < floor) { key.y = 0; key.normalize().multiplyScalar(Math.sqrt(1 - floor * floor)); key.y = floor; }
    U.uKeyDir.value.copy(U.uMoonDir.value).lerp(key, sunKey).normalize();
    U.uKeyColor.value.copy(MOON).lerp(s.sun, sunKey);
    U.uKeyI.value = s.keyI * (1 - 3 * sunKey * (1 - sunKey));                   // between the two there is hardly any direct light
    U.uNight.value = 1 - smooth(-14, -2, s.sunEl);
    U.uZenith.value.copy(s.zenith); U.uHorizon.value.copy(s.horizon); U.uHaze.value.copy(s.haze); U.uArch.value.copy(s.arch);
    U.uSunColor.value.copy(s.sun); U.uSunI.value = s.sunI; U.uGlow.value = s.glow; U.uSide.value = s.side; U.uAmb.value.copy(s.amb);
    U.uStars.value = s.stars; U.uMoon.value = s.moon; U.uCloud.value = s.cloud; U.uFogDensity.value = s.fog;
    U.uFire.value = s.fire; U.uLamp.value.w = smooth(-3.4, -5.8, s.sunEl); U.uMist.value = s.mist; U.uHeat.value = s.heat; U.uWind.value.y = 0.7 + 1.2 * s.wind;
    U.uTime.value = rm ? 12 : time;
    U.uFlicker.value = rm ? 1 : 0.86 + 0.09 * Math.sin(time * 13.1) + 0.06 * Math.sin(time * 27.3 + 1.7) + 0.05 * Math.sin(time * 4.1) + 0.03 * Math.sin(time * 61.0);

    this.moveCamera(dt, time, s);

    const cam = this.camera;
    // the sign lights up when the rider arrives, lamp by lamp, and burns from then on
    if (rm) this.lamps = 1; else if (this.lamps > 0 || (this.current === 'first' && this.focusW > 0.72)) this.lamps = Math.min(1, this.lamps + dt / 2.1);
    U.uSign.value = this.lamps;
    const moved = !this.was.equals(cam.matrixWorld); this.was.copy(cam.matrixWorld);
    this.stage.update(rm ? 12 : time, dt, s, moved || dt === 0);
    const covered = this.stage.near(this.target);
    if (this.started) {
      if (covered === this.curtain) { this.curtain = !covered; this.opts.onCurtain?.(this.curtain); }
      const c = this.stage.complete; if (c !== this.told) document.documentElement.dataset.scans = this.told = c;
    }

    // the film look follows the time of day
    const g = this.film.grade;
    g.uExposure.value = s.exposure; g.uLift.value.copy(s.lift); g.uGain.value.copy(s.gain);
    g.uSat.value = s.sat; g.uContrast.value = s.contrast; g.uBloom.value = s.bloom * 0.6; g.uTime.value = rm ? 0 : time; g.uShaftColor.value.copy(s.sun);
    g.uHeat.value = rm ? 0 : s.heat * (1 - this.focusW); g.uHorizonY.value = 0.5 - 0.5 * Math.tan(cam.rotation.x) / Math.tan(cam.fov * DEG / 2);
    g.uCap.value = 1.4 - 1.1 * U.uNight.value;
    // light shafts follow the sun across the frame and fade as it leaves it or sets
    const sp = this.v1.copy(cam.position).addScaledVector(U.uSunDir.value, 1000).project(cam);
    const front = cam.getWorldDirection(this.v2).dot(U.uSunDir.value);
    g.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    g.uAura.value = front > 0.05 ? smooth(-1.5, 1, s.sunEl) * (1 - smooth(8, 16, s.sunEl)) : 0;                     // a low sun in the picture
    g.uShafts.value = front > 0.05 ? s.shafts * (1 - smooth(1.0, 1.7, Math.max(Math.abs(sp.x), Math.abs(sp.y)))) * smooth(-2.5, 0.8, s.sunEl) : 0;
  }

  /** The ride along the road, and the stops where the rider walks up to something. */
  private moveCamera(dt: number, time: number, s: ReturnType<typeof makeState>) {
    const rm = this.opts.reducedMotion, cam = this.camera, p = this.progress;
    const z = zAt(p), road = pathX(z), x = road + rideOff(p), h = heightAt(x, z);
    this.ground += (h - this.ground) * (this.ground === 0 ? 1 : 1 - Math.exp(-dt * 6));
    const bob = rm ? 0 : Math.sin(time * 9.5) * Math.min(Math.abs(this.target - p) * 18, 1) * 0.06;
    this.pointerS.lerp(this.pointer, 1 - Math.exp(-dt * 3));
    cam.position.set(x, this.ground + s.camH + bob, z);                    // the key sets the eye height (a rise for the climax)
    const ahead = z - 60, yaw = Math.atan2(pathX(ahead) - road, 60) + (s.yaw + s.tall * Math.max(0, 1 - cam.aspect)) * DEG;
    this.q1.setFromEuler(this.e1.set((s.pitch - s.dip * Math.max(0, 1 - cam.aspect)) * DEG - this.pointerS.y * 1.4 * DEG, -yaw + this.pointerS.x * 2.2 * DEG, 0));
    let fov = s.fov;
    // portrait screens see a narrow slice of a wide land: open the lens a little so the staging still reads
    if (cam.aspect < 1) fov = Math.min(66, fov + (1 - cam.aspect) * 24);

    // walking up to something: the page's own layout says where it must land in the frame and how tall
    const f = this.focus, changing = f.stand !== this.current, goal = changing ? 0 : f.weight;                 // leave one before walking to the next
    this.focusW += (goal - this.focusW) * (rm ? 1 : 1 - Math.exp(-dt * (this.current === 'poster' ? 4.2 : 2.6)));
    if (Math.abs(goal - this.focusW) < 4e-4) this.focusW = goal;
    if (changing && this.focusW < 0.02) this.current = f.stand;
    const w = this.focusW * this.focusW * (3 - 2 * this.focusW), vw = this.w, vh = this.h;
    const c = this.stage.stands[this.current];
    if (w < 0.0005 || w > 0.995) this.gap = undefined;                        // settled when the walk begins, kept until it ends
    if (c && w > 0.0005 && !this.debugCam) {
      const lens = Math.tan(s.fov * DEG / 2), d = (c.h * vh) / (2 * Math.max(80, f.h) * lens), lean = c.h * 0.037;
      const right = this.v2.set(c.normal.z, 0, -c.normal.x);
      const at = this.v1.copy(c.at).addScaledVector(c.normal, d).addScaledVector(right, this.pointerS.x * lean).addScaledVector(c.up, c.eye - this.pointerS.y * lean * 0.6);
      const from = cam.position, way = this.v3.copy(from).lerp(at, w), away = (g: [number, number]) => Math.hypot(g[0] - at.x, g[1] - at.z);
      if (this.gap === undefined) this.gap = c.out && zAt(this.target) < c.out.past ? c.out.by.reduce((a, b) => (away(b) < away(a) ? b : a)) : null;
      if (this.gap) { const k = 4 * w * (1 - w); way.x += (this.gap[0] - (from.x + at.x) / 2) * k; way.z += (this.gap[1] - (from.z + at.z) / 2) * k; }      // half way it is in the opening
      else {
        way.addScaledVector(c.normal, Math.sin(w * Math.PI) * c.arc);          // an arc, not a slide
        const on = (at.x - way.x) * c.normal.x + (at.z - way.z) * c.normal.z;      // metres walked on, past the place where it is read
        if (c.round && on > 0) way.addScaledVector(right, c.round * smooth(0, d * 0.8, on) * (1 - smooth(d * 4, d * 16, on)));
      }
      cam.position.copy(way);
      this.q2.setFromEuler(this.e1.set(0, Math.atan2(c.normal.x, c.normal.z), 0));
      this.q1.slerp(this.q2, w);
      fov += (s.fov - fov) * w;
      // the lens shifts instead of the body turning, so the sheet stays square to the reader wherever it sits on the page
      const k = w ** 2.2;
      cam.setViewOffset(vw, vh, (vw / 2 - f.x) * k, (vh / 2 - f.y + c.eye * f.h / c.h) * k, vw, vh);
    } else if (cam.view?.enabled) cam.clearViewOffset();
    cam.quaternion.copy(this.q1);
    if (this.debugCam) { const d = this.debugCam; cam.position.set(d.x, d.y, d.z); cam.quaternion.setFromEuler(this.e1.set(d.pitch * DEG, -d.yaw * DEG, 0)); }
    cam.rotation.setFromQuaternion(cam.quaternion, 'YXZ');
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  private render() {
    this.stage.draw();
    this.renderer.setRenderTarget(this.film.scene);
    this.renderer.render(this.stage.scene, this.camera);
    this.film.render();
    this.needsFrame = false; this.pictures++;
  }

  /** For tests and diagnostics. */
  get scene() { return this.stage.scene; }
  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.stop(); this.leave();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    this.stage.dispose(); this.film.dispose();
    this.renderer.dispose();
  }
}
