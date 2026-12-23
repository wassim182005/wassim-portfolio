/**
 * The living landscape's comings and goings: who gets it, when it may start, and what the page shows without it.
 *
 * The page is complete with its stills. The landscape is a large download and a lot of work, so nobody gets it who
 * did not come for it: it starts when the story does, never for a visitor who opens the résumé or the short version.
 * The visitor has the last word (Automatic, Full cinematic, Lightweight), and the choice is remembered on this device.
 */
import { detect, rungOf, type TierName } from '../scene/quality';
import { Workshop } from '../scene/workshop';
import type { World, Focus } from '../scene/world';
import type { Area } from './legibility';
import { evenly } from './page';
import type { Stills } from './stills';

export type Choice = 'auto' | 'full' | 'light';
/** Why the page shows stills, or what is going on; the words for it are in ui/picture.ts. */
export type Reason = 'live' | 'building' | 'waiting' | 'light' | 'motion' | 'data' | 'machine' | 'unsupported' | 'slow' | 'failed';

/** The page will do without the live landscape. */
export const isStill = (r: Reason) => r !== 'live' && r !== 'building' && r !== 'waiting';

export type Machine = { reducedMotion: boolean; saveData: boolean; connection?: string; memory?: number; cores?: number };

/** What speaks against starting the landscape for somebody who has not asked for it; null when nothing does. */
export function objection(m: Machine): Reason | null {
  if (m.reducedMotion) return 'motion';
  if (m.saveData || /(^|-)2g$|^3g$/.test(m.connection ?? '')) return 'data';
  if ((m.memory ?? 8) < 4 || (m.cores ?? 8) < 4) return 'machine';
  return null;
}

const KEY = 'landscape';
const isChoice = (v: unknown): v is Choice => v === 'auto' || v === 'full' || v === 'light';
const remembered = (): Choice => { try { const v = localStorage.getItem(KEY); return isChoice(v) ? v : 'auto'; } catch { return 'auto'; } };

export function thisMachine(): Machine {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  return { reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, saveData: !!n.connection?.saveData, connection: n.connection?.effectiveType, memory: n.deviceMemory, cores: n.hardwareConcurrency };
}

type Deps = {
  reducedMotion: boolean; stills: Stills; params: URLSearchParams;
  /** The hour, the text to protect and the thing to walk up to, right now. */
  view: () => { p: number; areas: Area[]; focus: Focus };
  /** Everything that follows the scroll position has to look again. */
  refresh: () => void;
  /** The browser is building drawing programs for the page (samples.ts). */
  busy: () => boolean;
};

export class Landscape {
  world: World | null = null;
  /** The visitor has gone to a place that is not standing yet: the stills are up again for a moment. */
  covered = false;
  choice = remembered();
  reason: Reason = 'waiting';
  private asked = false;
  private run = 0;                      // each start has a number; an older one that finds a newer number gives up
  private retries = 0;
  private listeners: (() => void)[] = [];
  private root = document.documentElement;

  constructor(private d: Deps) {
    this.root.dataset.landscape = this.reason = this.forced || this.choice === 'full' ? 'waiting' : this.choice === 'light' ? 'light' : objection(thisMachine()) ?? 'waiting';
  }

  /** ?tier=… or ?cinema: tests and stills know what they want. */
  private get forced() { return this.d.params.has('tier') || this.d.params.has('cinema'); }
  onChange(f: () => void) { this.listeners.push(f); }
  private say(r: Reason) { this.reason = r; this.root.dataset.landscape = r; this.listeners.forEach(f => f()); }

  /** The story has begun, or the visitor is about to begin it. */
  request() {
    if (this.asked) return;
    if (!this.forced && this.choice === 'light') return;
    if (!this.forced && this.choice === 'auto') { const no = objection(thisMachine()); if (no) { this.say(no); this.root.dataset.world = 'fallback'; return; } }
    this.asked = true;
    void this.start();
  }

  /** Automatic, Full cinematic or Lightweight. */
  choose(c: Choice) {
    this.choice = c;
    try { if (c === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch { /* private mode: for this visit only */ }
    this.retries = 0;
    if (c === 'light') { this.stop(); this.say('light'); this.root.dataset.world = 'fallback'; return; }
    const no = c === 'auto' ? objection(thisMachine()) : null;
    if (no) { this.stop(); this.say(no); this.root.dataset.world = 'fallback'; return; }
    if (this.world || this.reason === 'building') { this.listeners.forEach(f => f()); return; }
    this.asked = true; void this.start();
  }

  /** Back to the stills; whatever is under way stops at its next step. */
  stop() {
    this.run++; this.asked = false;
    const w = this.world; this.fallBack(); w?.dispose();
  }

  private fallBack() {
    this.world = null; this.covered = false; this.lift(false); this.root.classList.remove('poster-live');
    this.d.stills.show(this.d.view().p); this.d.refresh();
  }
  /** The living landscape in front of the stills, or not. */
  private lift(up: boolean) { document.querySelector('canvas.world')?.classList.toggle('is-live', up); this.root.classList.toggle('world-live', up); }

  private async start(force: TierName | null = null) {
    const { params, reducedMotion } = this.d, mine = ++this.run, current = () => mine === this.run, asked = params.get('tier');
    const old = document.querySelector<HTMLCanvasElement>('canvas.world');
    if (!old || asked === 'none') { this.say('light'); this.root.dataset.world = 'fallback'; return; }
    this.say('building');
    // the workers, the code and a first look at the graphics card, side by side
    const shop = new Workshop(), code = import('../scene/world'); code.catch(() => {});
    let w: World | null = null;
    const over = (why: Reason) => { this.run++; this.fallBack(); w?.dispose(); shop.close(); this.say(why); this.root.dataset.world = 'fallback'; };
    try {
      // whoever asks the graphics card for something waits until it has painted what it is painting, and the page with it
      await evenly(); if (!current()) { shop.close(); return; }
      const found = await detect(asked, { w: old.clientWidth || window.innerWidth, h: old.clientHeight || window.innerHeight, dpr: window.devicePixelRatio || 1 });
      if (!current()) { shop.close(); return; }
      if (!found) { over('unsupported'); return; }
      // the visitor asked for all of it; or it was too much before, and the graphics card gave up
      const full = this.choice === 'full'; if (full) found.rung = rungOf(found.top, 60); if (force) found.rung = rungOf(force);
      shop.fine = found.rung.tier !== 'low';
      (['ground', 'rocks', 'dunes', 'flora', 'telegraph'] as const).forEach((n, i) => void shop.want(n, 100 - i));
      const { World } = await code;
      if (!current()) { shop.close(); return; }
      // a canvas that lost its context cannot be used again
      const canvas = old.dataset.used ? (old.cloneNode() as HTMLCanvasElement) : old;
      if (canvas !== old) { canvas.classList.remove('is-live'); old.replaceWith(canvas); }
      canvas.dataset.used = '1';
      const fixed = found.forced || full;
      w = new World(canvas, {
        reducedMotion, found, shop, fixed, wait: this.d.busy,
        onSlow: fixed ? undefined : () => { if (current()) over('slow'); },
        onLost: () => {
          if (!current()) return;
          if (this.retries++ >= 2) { over('failed'); return; }
          this.fallBack(); w?.dispose(); window.setTimeout(() => { if (current()) void this.start(w?.stats.tier === 'high' ? 'mid' : 'low'); }, 1500);
        },
        onCurtain: down => { if (!current()) return; this.covered = down; if (down) this.d.stills.show(this.d.view().p); this.lift(!down); this.d.refresh(); },
      });
      const v = this.d.view();
      if (!(await w.build(v.p, v.focus, v.areas))) { if (current()) over('slow'); else w.dispose(); return; }
      if (!current()) { w.dispose(); return; }
      const now = this.d.view();                                                 // the visitor may have gone on in the meantime
      w.protect(now.areas); w.frame(now.focus); w.snap(now.p);
      await this.inspect(w);
      this.world = w;
      Object.assign(window, { __world: w, __caps: found.caps });          // for tests and diagnostics
      w.begin();
      this.d.refresh();
      this.say('live');
      requestAnimationFrame(() => { if (this.world === w && !this.covered) this.lift(true); });
      void w.print.then(hangs => { if (hangs && this.world === w) this.root.classList.add('poster-live'); });
    } catch (err) {
      if (!current()) { try { w?.dispose(); } catch { /* half-built */ } shop.close(); return; }
      console.warn('WebGL world unavailable, keeping the stills.', err);
      over('failed');
    }
  }

  /** Inspection only: ?cam= frees the camera, ?post= drops passes of the film, ?debug= shows one part of the light. */
  private async inspect(w: World) {
    const p = this.d.params;
    if (p.has('cam')) { const [x, y, z, yaw, pitch] = (p.get('cam') || '').split(',').map(Number); w.debugCam = { x, y, z, yaw, pitch }; }
    if (p.has('post')) w.setPost(Object.fromEntries((p.get('post') || '').split(',').map(k => [k.replace(/^-/, ''), !k.startsWith('-')])));
    if (p.has('debug')) { const { U } = await import('../scene/shaders'); U.uDebug.value = ({ shadow: 1, ao: 2, flat: 3, albedo: 4, spec: 5, normal: 6 } as Record<string, number>)[p.get('debug') || 'shadow'] ?? 1; }
  }
}
