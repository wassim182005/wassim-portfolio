/**
 * Story time: scroll position → 0..1, anchored on each chapter and on the moments inside it.
 * A chapter can hold the camera still while it is being read (data-hold, in viewport heights), so the
 * landscape stops where the chapter is staged instead of sliding past it.
 */
import type { Chapter, Page } from './page';

export type Anchor = { y: number; t: number };
/** An hour on the page: `dy` below its chapter's top, reached `lead` screens before it, held for `hold` screens while `drift` goes by. */
type Hour = { el: HTMLElement; dy: number; t: number; lead: number; hold: number; drift: number };

const hour = (el: HTMLElement): Hour => ({ el, dy: 0, t: parseFloat(el.dataset.time || '0'), lead: parseFloat(el.dataset.lead || '0.3'), hold: parseFloat(el.dataset.hold || '0'), drift: parseFloat(el.dataset.holdDrift || '0.002') });

export class Story {
  anchors: Anchor[] = [];
  private hours = new Map<Chapter, { own: Hour | null; inside: Hour[] }>();

  constructor(private page: Page) {
    for (const c of page.chapters) this.hours.set(c, { own: c.el.dataset.time ? hour(c.el) : null, inside: Array.from(c.el.querySelectorAll<HTMLElement>('[data-time]')).map(hour) });
    page.onRead(changed => {
      const y = window.scrollY;
      for (const c of changed) for (const h of this.hours.get(c)!.inside) h.dy = h.el.getBoundingClientRect().top + y - c.top;
      this.anchor();
    });
  }

  private anchor() {
    const vh = this.page.vh, out: Anchor[] = [];
    const put = (c: Chapter, h: Hour) => { const y = Math.max(0, c.top + h.dy - vh * h.lead); out.push({ y, t: h.t }); if (h.hold > 0) out.push({ y: y + vh * h.hold, t: h.t + h.drift }); };
    // the moments inside a chapter join when it has been laid out; until then its own hour stands for it
    for (const c of this.page.chapters) { const h = this.hours.get(c)!; if (h.own) put(c, h.own); if (c.open) h.inside.forEach(i => put(c, i)); }
    if (out.length) out[0].y = 0;
    // anchors must rise together, whatever the layout does
    for (let i = 1; i < out.length; i++) { out[i].y = Math.max(out[i].y, out[i - 1].y); out[i].t = Math.max(out[i].t, out[i - 1].t); }
    this.anchors = out;
  }

  time(y: number): number { return storyTime(this.anchors, y); }
}

export function storyTime(anchors: Anchor[], y: number): number {
  if (!anchors.length) return 0;
  if (y <= anchors[0].y) return anchors[0].t;
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i], b = anchors[i + 1];
    if (y <= b.y) return a.t + (b.t - a.t) * ((y - a.y) / Math.max(1, b.y - a.y));
  }
  return anchors[anchors.length - 1].t;
}
