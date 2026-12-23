/**
 * Text that sits straight on the landscape (no paper, no panel) tells the renderer where it is. The film pass
 * then takes light away from the country around it, like a graduated filter on a bright sky (scene/post.ts), so
 * words keep their contrast at any hour without boxes and without darkening the whole picture. A soft seat of
 * shadow under the letters (base.css) does the rest.
 *
 * data-nd="title"  display type, 3:1    data-nd="large"  24 px and up on every screen, 3:1    data-nd="text"  running text, 4.5:1
 * data-pin  what stays in the window while its frame scrolls by (a held shot, the poster beside the case file); see page.ts
 * data-reach="0.2"  a tighter filter, where something close by should keep its light; data-reach-tall the same on upright screens,
 *                   and there from edge to edge, so that it has no sides to show
 */
import { spotLeft, spotTop, type Chapter, type Held, type Page, type Spot } from './page';

export type Area = { cx: number; cy: number; hx: number; hy: number; ceiling: number; feather: number };
/** Brightest average background (linear luminance) our light inks can stand on, with their shadow under them. */
const CEILING = { title: 0.23, large: 0.2, text: 0.132 } as const;
const SOFT = [28, 44];                       // and never quicker than about two lines of text, in px (three once the page moves and the sky comes up behind them): on a low window a tight filter would end like a panel
const REACH = 0.3, REACH_WIDE = 0.24;       // how softly the filter fades, in screen heights; beside a title on a wide screen it can be quicker, and the land keeps its light

type Kind = keyof typeof CEILING;
type Words = { at: Spot; kind: Kind; reach: number; across: boolean };

export class Legibility {
  private words = new Map<Chapter, Words[]>();
  /** Somebody goes through the opening's links by keyboard: nothing fades from under them. */
  held = false;

  constructor(private page: Page, private max: number) {
    page.onRead(changed => { for (const c of changed) this.words.set(c, this.read(c)); });
  }

  /** Once per layout change, and only for the chapter it happened in; per frame it is only arithmetic. */
  private read(c: Chapter): Words[] {
    const out: Words[] = [], holds = new Map<HTMLElement, Held>(), range = document.createRange(), tall = this.page.vh > this.page.vw;
    for (const el of c.el.querySelectorAll<HTMLElement>('[data-nd]')) {
      // titles rise into place: count from where they come to rest, not from where they wait
      const rising = el.querySelector('.tc-inner'), moved = rising ? getComputedStyle(rising).transform : 'none', dy = moved === 'none' ? 0 : new DOMMatrix(moved).m42;
      // the ink, not the block: a title's box is as wide as its column, its words are not
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent?.trim() || n.parentElement?.closest('.visually-hidden, button, .btn')) continue;
        range.selectNodeContents(n);
        // a line's box is taller than its letters, by a lot in display type: the filter follows the letters
        for (const q of range.getClientRects()) if (q.width > 1 && q.height > 1) { l = Math.min(l, q.left); r = Math.max(r, q.right); t = Math.min(t, q.top - dy + q.height * 0.14); b = Math.max(b, q.bottom - dy - q.height * 0.14); }
      }
      if (r <= l) continue;
      const kind = (el.dataset.nd as Kind) in CEILING ? (el.dataset.nd as Kind) : 'text';
      out.push({ at: this.page.spot(el, c, { left: l, top: t, width: r - l, height: b - t }, holds), kind, reach: parseFloat((tall && el.dataset.reachTall) || el.closest<HTMLElement>('[data-reach]')?.dataset.reach || '') || 0, across: tall && !!el.dataset.reachTall });
    }
    return out;
  }

  /**
   * How much of the opening's words is still on stage, 1 to 0. On a wide screen they stand at its foot, over dark ground, and are
   * gone before the bright sky comes up behind them: the sunrise has the stage to itself for a moment, then the paper comes.
   * On upright screens they fill the width, and the darkness they take along looks like that of a cloud.
   */
  stay(y: number): number {
    const { vw, vh } = this.page; if (vw <= vh || this.held) return 1;
    const t = Math.min(1, Math.max(0, (y / vh - 0.24) / 0.22)); return 1 - t * t * (3 - 2 * t);
  }

  /** What the film pass has to protect when the page is scrolled to `y`. */
  areas(y: number): Area[] {
    const { vw, vh } = this.page, far = REACH * 1.3 * vh, near: { w: Words; top: number; least: number; stay: number }[] = [];
    // The opening sets its words with tight filters, which nobody sees over dark ground. When they leave across the sky a tight
    // one would be a dark patch there: on the way it spreads out, as wide as elsewhere.
    const away = Math.min(1, Math.max(0, (y / vh - 0.1) / 0.35)), spread = REACH_WIDE * away * away * (3 - 2 * away), stays = this.stay(y), soft = (SOFT[0] + (SOFT[1] - SOFT[0]) * Math.min(1, y / 32)) / vh;
    for (const [c, words] of this.words) {
      if (c.top > y + vh + far || c.top + c.height < y - far) continue;
      const opening = c.top < 1;
      for (const w of words) {
        const top = spotTop(w.at, y), stay = opening && w.kind !== 'title' ? stays : 1;
        if (stay > 0 && top < vh + far && top + w.at.h > -far) near.push({ w, top, least: opening ? spread : 0, stay });
      }
    }
    return near
      .sort((a, b) => Math.abs(a.top + a.w.at.h / 2 - vh / 2) - Math.abs(b.top + b.w.at.h / 2 - vh / 2))
      .slice(0, this.max)
      .map(({ w: { at, kind, reach, across }, top, least, stay }) => {
        const feather = Math.max(least, soft, reach || (kind === 'title' && vw > vh ? REACH_WIDE : REACH)), room = across ? Infinity : feather * vh * 1.2;
        // where the window ends close by, there is no room for the filter to fade out in: it runs on to the edge, or the strip beside the words would light up
        let l = spotLeft(at) - 14, r = l + at.w + 28; if (l < room) l = Math.min(l, 0); if (vw - r < room) r = Math.max(r, vw);
        return { cx: (l + r) / 2 / vw, cy: 1 - (top + at.h / 2) / vh, hx: (r - l) / 2 / vw, hy: (at.h / 2 + 10) / vh, ceiling: CEILING[kind] ** stay, feather };
      });
  }
}
