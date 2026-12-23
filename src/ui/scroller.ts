/**
 * How the page moves: with a little weight under a wheel, natively under a finger, at once when motion is not wanted.
 * One ticker serves everything that follows the scroll position. It runs while the page moves and sleeps when it stands.
 */
import Lenis from 'lenis';

/** A glide of the page's own: where to, until when on the ticker's clock, and what follows. */
type Way = { to: number; end: number; done: () => void };

export class Scroller {
  private lenis: Lenis | null = null;
  private raf = 0;
  private until = 0;
  private last = 0;
  private clock = 0;
  private put: number | null = null;          // where the last picture of a movement left the page

  constructor(readonly still: boolean, private follow: () => void) {}

  /** After the first picture: from here on the page follows the visitor. */
  start() {
    if (!this.still) this.lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.95, smoothWheel: true });
    for (const ev of ['wheel', 'scroll', 'touchstart', 'touchmove', 'keydown', 'resize'] as const) window.addEventListener(ev, this.wake, { passive: true });
    this.wake();
  }

  /** Something may be about to move: follow it for as long as it does. */
  wake = () => {
    this.until = performance.now() + 180;
    if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
  };

  private tick = (t: number) => {
    // the ticker sleeps between movements: its clock leaves those gaps out, or the first step would be a leap
    this.clock += this.last ? Math.min(50, t - this.last) : 16; this.last = t;
    // something above the window has changed its height, and the browser has kept the visitor's place: the movement goes on from there, or it would pull the page back
    const off = this.put === null || !this.gliding ? 0 : window.scrollY - this.put;
    if (Math.abs(off) > 2) this.shift(off, this.put!);
    this.lenis?.raf(this.clock);
    this.put = this.gliding ? window.scrollY : null;
    this.raf = this.moving || performance.now() < this.until ? requestAnimationFrame(this.tick) : 0;
    this.follow();
  };

  get moving() { return !!this.lenis?.isScrolling; }
  /** Moving with a weight of its own, not natively under a finger. */
  private get gliding() { return this.lenis?.isScrolling === 'smooth'; }

  /** The page changed its height. */
  measure() { this.lenis?.dimensions.resize(); }

  /** Be somewhere else, at once. */
  jump(y: number) {
    this.measure(); this.put = null;
    this.lenis?.scrollTo(y, { immediate: true, force: true });
    window.scrollTo({ top: y, behavior: 'instant' });
    this.wake();
  }

  /**
   * The page changed its height above the window by `dy`: what is in the window stays there, and a movement under way goes on to where it
   * was going. `from`: where the page stood before, for most browsers have moved it by now (overflow-anchor); Safari has not.
   */
  shift(dy: number, from = window.scrollY) {
    const l = this.lenis, way = l && this.gliding ? { to: l.targetScroll, ...(l.userData as Partial<Way>) } : null;      // a glide of ours says where it is going; Lenis would name the place it has reached
    this.jump(from + dy);
    if (way?.done) this.glide(way.to + dy, way.end! - this.clock, way.done);
    else if (way) l!.scrollTo(way.to + dy, { lerp: 0.1, force: true, programmatic: false });
  }

  /** Move there within `ms`. The visitor can take over at any time; then `done` is not called. */
  glide(y: number, ms: number, done: () => void) {
    if (!this.lenis || ms <= 0) { this.jump(y); requestAnimationFrame(done); return; }
    this.measure(); this.put = null;
    const way: Way = { to: y, end: this.clock + ms, done };
    this.lenis.scrollTo(y, { duration: ms / 1000, easing: x => 1 - (1 - x) ** 3, force: true, onComplete: done, userData: way });
    this.wake();
  }
}
