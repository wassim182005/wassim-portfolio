/**
 * The one place that reads the layout.
 *
 * The page is long, and laying all of it out at once holds a slow phone up for half a second. So every chapter below
 * the opening starts folded (content-visibility, base.css): the browser knows what is in it, finds its words and
 * follows links into it, but lays it out only when it comes near the window. After the first picture the chapters are
 * laid out for good, one to a task, the nearest first, and what the visitor looks at never moves while it happens.
 *
 * What the scroll-driven things need to know about a chapter is read once, when it opens or changes size, in terms
 * that stay true while the page scrolls. A frame is then arithmetic and asks the browser nothing.
 */
export type Chapter = { el: HTMLElement; id: string; top: number; height: number; open: boolean; /** laid out since the last reading */ fresh: boolean };
/** Something that stays in the window while its frame, the element around it, scrolls by (position: sticky, marked data-pin), measured from its chapter's top. */
export type Held = { from: number; to: number; stick: number; left: number; h: number };
/** A box on the page: still in its chapter, or riding in something held. */
export type Spot = { in: Chapter; held: Held | null; x: number; y: number; w: number; h: number };

/** Where a held thing stands in the window: it rides up with its frame, rests at `stick`, and leaves with the frame's end. */
export const heldTop = (b: Held, chapterTop: number, y: number) => { const at = chapterTop - y; return Math.max(at + b.from, Math.min(b.stick, at + b.to - b.h)); };
/** Top and left edge of a spot in the window when the page is scrolled to `y`. */
export const spotTop = (s: Spot, y: number) => (s.held ? heldTop(s.held, s.in.top, y) : s.in.top - y) + s.y;
export const spotLeft = (s: Spot) => (s.held ? s.held.left : 0) + s.x;

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** When the browser has nothing better to do, but soon. */
export const spareMoment = (within = 160) => new Promise<void>(r => (typeof window.requestIdleCallback === 'function' ? void window.requestIdleCallback(() => r(), { timeout: within }) : void setTimeout(r, 24)));
/** After the first picture is on the glass. */
export const painted = () => Promise.race([new Promise<void>(r => requestAnimationFrame(() => setTimeout(r, 0))), wait(1500)]);        // a hidden tab paints nothing
/** When pictures follow one another at their own pace again: nothing large is being painted any more. Soon in any case. */
export const evenly = (within = 900) => new Promise<void>(done => {
  const late = performance.now() + within; let last = 0, even = 0;
  const look = (t: number) => { even = last && t - last < 40 ? even + 1 : 0; last = t; if (even > 2 || t > late) done(); else requestAnimationFrame(look); };
  requestAnimationFrame(look); setTimeout(done, within + 100);          // a hidden tab paints nothing
});
/** Every face the chapters are set in: asked for before they are laid out, so none is laid out twice. */
const FACES = ['400 1em "League Gothic Variable"', '400 1em "Newsreader Variable"', 'italic 400 1em "Newsreader Variable"', '400 1em "Special Elite"', '400 1em "Holtwood One SC"'];
const faces = () => (document.fonts?.load ? Promise.all(FACES.map(f => document.fonts.load(f).catch(() => []))) : Promise.resolve([]));

/** Run `start` once, a little before `el` comes into view. */
export function nearing(el: Element, start: () => void, margin = '110% 0px') {
  const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: margin });
  io.observe(el);
}

/** A row that runs on past the edge of a small screen can be walked along with the arrow keys as well. */
export function sideways(row: HTMLElement) {
  const look = () => { if (row.scrollWidth > row.clientWidth + 4) row.tabIndex = 0; else row.removeAttribute('tabindex'); };
  look(); window.addEventListener('resize', look, { passive: true });
}

export class Page {
  readonly chapters: Chapter[];
  vw = 0;
  vh = 0;
  /** The page has been read at least once. */
  known = false;
  /** Everything is laid out for good. */
  settled = false;
  /** Moves the page without the visitor noticing (main.ts gives it the smooth scroller's own way). */
  shift: (dy: number, from?: number) => void = (dy, from = window.scrollY) => window.scrollTo({ top: from + dy, behavior: 'instant' });
  /** True while a link carries the page somewhere: nothing may change under it then. */
  steered: () => boolean = () => false;
  /** True while the page moves or the landscape is being raised: chapters far from the window wait until that is over. */
  busy: () => boolean = () => false;
  private want = 0;                     // where the visitor is meant to be, and
  private got = 0;                      // where the browser put them: at a whole pixel in Safari, and never past the end of a page that is too short for the moment
  private watching = false;
  private readers: ((changed: Chapter[]) => void)[] = [];
  private early = new Map<Chapter, (() => void)[]>();
  private late = new Map<Chapter, (() => void)[]>();

  constructor(els: HTMLElement[]) {
    const folds = typeof CSS !== 'undefined' && !!CSS.supports?.('content-visibility', 'auto');
    this.chapters = els.map((el, i) => ({ el, id: el.id, top: 0, height: 0, open: !folds || !i, fresh: true }));
    if (!folds) this.settled = true;
    // whoever moves the page before it has been read is held to the place all the same: this first reading is what later ones are compared with
    const moved = () => {
      if (this.settled && this.known) { window.removeEventListener('scroll', moved); return; }
      if (!this.known) { this.read(true); this.watch(); this.above(); return; }
      this.moved();
    };
    window.addEventListener('scroll', moved, { passive: true });
  }

  /** The visitor has not moved since the last reading. The browser may have: a page that gets shorter cuts the position off at its new end. */
  private stayed(y: number) { return Math.abs(y - this.got) < 1 || (y < this.got && y + window.innerHeight >= document.documentElement.scrollHeight - 2); }

  /**
   * Take note of where the visitor has gone. By a step they go on from what they saw: whatever has changed above it since
   * the last reading is still to be made good. By more than a window at once they were put there (the browser's search, a
   * focus, an address), and that place was worked out on the page as it is now: this is what counts from here on. So it is
   * also asked before the page changes anything itself: the message that somebody has moved comes only with the next picture.
   */
  private moved() {
    const y = window.scrollY; if (this.stayed(y)) return;
    if (Math.abs(y - this.got) > this.vh) { this.read(false, false); this.above(); } else this.want = this.got = y;
  }
  /**
   * Right above the place somebody was put there may be chapters that are still folded. The browser unfolds them with the next
   * picture anyway, but Firefox shows that picture before it tells anybody how tall they are. What lies below moves nothing.
   */
  private above() {
    for (;;) {
      const y = window.scrollY, c = this.chapters.find(c => !c.open && c.el.style.contentVisibility !== 'visible' && c.top + c.height > y - this.vh && c.top + c.height <= y + this.vh * 0.4);
      if (!c) return;
      c.el.style.contentVisibility = 'visible'; this.read();
    }
  }

  of(el: Element): Chapter | undefined { return this.chapters.find(c => c.el.contains(el)); }

  /** Told after every reading, with the open chapters whose insides have to be read again. */
  onRead(f: (changed: Chapter[]) => void) { this.readers.push(f); }

  /** Set something up in the chapter `el` belongs to: `early` when it changes the page (so it is laid out once), otherwise when the layout is ready. */
  setUp(el: Element | null, f: () => void, early = false) {
    if (!el) return;
    const c = this.of(el);
    if (!c || c.open) { f(); return; }
    const m = early ? this.early : this.late; m.set(c, [...(m.get(c) ?? []), f]);
  }

  /**
   * Read where every chapter stands. `all`: the window or the fonts changed, so nothing read earlier holds.
   * While the page unfolds, what the chapters above have gained or lost since, for whatever reason (laid out here, or by
   * the browser because they came near), is made good by scrolling, so what the visitor looks at stays where it is. Not
   * while a link carries the page: it lands exactly anyway (nav.ts). Afterwards the browser does it (overflow-anchor).
   */
  read(all = false, keep = !all) {
    if (!this.known) [this.vw, this.vh] = this.screen();                                     // asking for them lays the page out: not before the first picture
    const y = window.scrollY, boxes = this.chapters.map(c => c.el.getBoundingClientRect()), changed: Chapter[] = [];
    const hold = keep && this.known && !this.settled && !this.steered(), from = !this.settled && this.stayed(y) ? this.want : y, line = from + this.vh * 0.4;
    let by = 0;
    this.chapters.forEach((c, i) => {
      const h = boxes[i].height;
      if (hold && c.top + c.height <= line) by += h - c.height;
      if (c.open && (all || c.fresh || Math.abs(h - c.height) > 0.5)) changed.push(c);
      c.top = boxes[i].top + y; c.height = h; c.fresh = false;
    });
    this.known = true;
    if (hold && Math.abs(from + by - y) > 0.5) this.shift(by, from);
    this.want = from + by; this.got = window.scrollY;
    this.readers.forEach(f => f(changed));
  }

  /** How large the picture behind the page is: the window, but as tall as it gets without a phone's own bars (chrome.css). */
  private screen(): [number, number] {
    const b = document.querySelector('.backdrop');
    return [b?.clientWidth || window.innerWidth, b?.clientHeight || window.innerHeight];
  }

  /**
   * Change the page while somebody looks at it: what they look at stays where it is. That is the chapter's heading as long
   * as it can be read (the open country behind it is longer before a held shot), otherwise the part of the chapter nearest
   * to the line they read by. `goal` may name another place for it, and `all` says that every chapter has to be read again.
   */
  change(f: () => void, all = false, goal: (el: Element, top: number) => number = (_, top) => top) {
    this.read();                                                          // what has happened before is made good first
    const from = window.scrollY, line = this.vh * 0.4, c = this.at(from, 0.4);
    if (!c.open) c.el.style.contentVisibility = 'visible';                // inside a folded chapter Firefox measures what was there before
    const here = Array.from(c.el.children, el => {
      const box = el.getBoundingClientRect(), title = el.querySelector('.chapter__title')?.getBoundingClientRect();
      return { el, box, off: title && title.top > -4 && title.bottom < this.vh ? -1 : Math.max(box.top - line, line - box.bottom, 0) };
    }).filter(k => k.box.height).sort((a, b) => a.off - b.off)[0];
    f();
    if (here) { const by = here.el.getBoundingClientRect().top - goal(here.el, here.box.top) + window.scrollY - from; if (Math.abs(by) > 1) this.shift(by, from); }          // most browsers have moved the page by now
    this.read(all, false);                                                // (takes the new heights as they are)
  }

  /** The chapter in the middle of the window. */
  at(y: number, share = 0.45): Chapter { const line = y + this.vh * share; let c = this.chapters[0]; for (const k of this.chapters) if (k.top <= line) c = k; return c; }

  /** Lay a chapter out for good. What stands in the window stays where it is. */
  open(c: Chapter) {
    if (c.open) return;
    if (this.known) this.moved();
    const work = () => { this.prepare(c); c.el.style.contentVisibility = 'visible'; c.open = c.fresh = true; };
    if (this.known && !this.settled && !this.steered() && this.at(window.scrollY, 0.4) === c) this.change(work); else { work(); this.read(); }
    this.late.get(c)?.forEach(f => f());
  }

  /** Whatever changes the page in there, once, while it is still folded. */
  private prepare(c: Chapter) { const f = this.early.get(c); this.early.delete(c); f?.forEach(f => f()); }

  /** Open the chapter a link leads into, before anybody asks where it is. */
  openFor(el: Element) { const c = this.of(el); if (c) this.open(c); }

  /** Everything still folded, one chapter to a task, from the window outwards. */
  async unfold() {
    await Promise.race([faces(), wait(2500)]);
    for (;;) {
      const mid = window.scrollY + this.vh / 2, far = (c: Chapter) => Math.max(c.top - mid, mid - c.top - Math.max(0, c.height), 0);
      const next = this.chapters.filter(c => !c.open).sort((a, b) => far(a) - far(b))[0];
      if (!next) break;
      if (this.steered() || (this.busy() && far(next) > this.vh * 1.6)) { await wait(60); continue; }          // a visitor who scrolls at once finds the next chapter ready
      await spareMoment();
      // further down nobody sees it happen: what changes there, its styles and its layout get a task each
      if (!this.steered() && next.top > window.scrollY + this.vh * 1.5) {
        this.moved(); this.prepare(next); await spareMoment();
        if (!this.steered()) { this.moved(); next.el.style.contentVisibility = 'visible'; void getComputedStyle(next.el.lastElementChild ?? next.el).color; await spareMoment(); }
      }
      if (!this.steered()) this.open(next);
    }
    this.settled = true;
    document.documentElement.classList.remove('is-unfolding'); document.documentElement.classList.add('is-laid-out');
  }

  /** Where `el` stands, in terms that stay true while the page scrolls. */
  spot(el: Element, c: Chapter, r: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'> = el.getBoundingClientRect(), holds = new Map<HTMLElement, Held>()): Spot {
    const pin = el.closest<HTMLElement>('[data-pin]'), y = window.scrollY;
    if (!pin) return { in: c, held: null, x: r.left, y: r.top + y - c.top, w: r.width, h: r.height };
    const at = pin.getBoundingClientRect();
    let held = holds.get(pin);
    if (!held) {
      const frame = pin.parentElement!.getBoundingClientRect(), css = getComputedStyle(pin);
      held = { from: frame.top + y - c.top, to: frame.bottom + y - c.top, stick: css.position === 'sticky' ? parseFloat(css.top) || 0 : -Infinity, left: at.left, h: at.height };
      holds.set(pin, held);
    }
    return { in: c, held, x: r.left - at.left, y: r.top - at.top, w: r.width, h: r.height };
  }

  /** From here on the page holds the visitor's place itself until everything is laid out. Before that, on a slow line, and afterwards the browser does. */
  private watch() {
    if (this.watching || typeof ResizeObserver !== 'function') return;
    this.watching = true; if (!this.settled) document.documentElement.classList.add('is-unfolding');
    const ro = new ResizeObserver(() => this.read()); this.chapters.forEach(c => ro.observe(c.el));
  }

  /** Keep all of it true while content changes height (cards, embeds, fonts, images) and the window changes shape. */
  observe() {
    let queued = false, whole = false, hold = true;
    const again = (all: boolean, keep = !all) => {
      whole ||= all; hold &&= keep; if (queued) return; queued = true;
      requestAnimationFrame(() => { const [w, h] = [whole, hold]; queued = whole = false; hold = true; this.read(w, h); });
    };
    this.watch();
    const touch = matchMedia('(pointer: coarse)');
    window.addEventListener('resize', () => {
      const [w, h] = this.screen(), turned = w !== this.vw;
      if (!turned && h === this.vh) return;                               // a phone's own bars came or went: they change the window, not the layout
      this.vw = w; this.vh = h; again(turned || !touch.matches);
    }, { passive: true });
    document.fonts?.addEventListener?.('loadingdone', () => again(true, true));          // (the window is as it was, so the visitor's place in it still holds)
  }
}
