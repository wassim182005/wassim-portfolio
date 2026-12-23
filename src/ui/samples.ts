/**
 * The first time a new kind of sheet rolls in, the browser builds the programs that draw it: one for a tilted sheet with a gradient, one for
 * leather under a soft shadow, one for the ruled lines of a form. Everything that moves waits for them, a tenth of a second at a time. So a small
 * one of every kind is drawn beforehand, too faint to be seen, while nothing moves: empty copies of the real sheets, hung in copies of what
 * the real ones hang in. The browser keeps the programs, and what it has built once it does not build again on the next visit.
 */
import { painted } from './page';

/** One of each, a few to a picture, so that no wait is a long one. */
const KINDS = [
  ['.slip__demo'], ['.casefile'], ['.thing--portal', '.thing--quiz', '.thing--client'], ['.thing--swarm', '.card-tag', '.thing--accident'], ['.plate', '.works', '.note', '.tally'],
  ['.card__face', '.beat__pic'], ['.case--rescue'], ['.case--gsm', '.ig'], ['.pocket h4'], ['.cert > div', '.telegram textarea'],
];
/** What the drawings on them are made of: hatching, strokes, a filled curve. */
const PEN = '<svg width="90" height="90"><rect x="3.3" y="3.3" width="60" height="60" fill="url(#e-ground)" opacity=".7"/><path d="M5 5Q40 60 80 20M20 40a20 20 0 1 0 40 0" fill="none" stroke="#2a1d14" stroke-width="3"/><path d="M5 50Q40 90 80 60Z"/></svg>';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** An empty copy of the first such sheet, in empty copies of all it hangs in up to its chapter: some of its looks come from there. */
function copy(kind: string) {
  let hung: HTMLElement | null = null;
  for (let e = document.querySelector<HTMLElement>(kind); e && !e.matches('main > *, footer'); e = e.parentElement) {
    const c = document.createElement(e.localName); c.className = e.className; c.style.cssText = e.style.cssText;
    if (hung) c.append(hung); hung = c;
  }
  return hung ?? '';
}

/** `busy`: something moves or is being built that must not wait. `tell`: the browser is at it, or done; the landscape puts off its own work meanwhile. */
export async function drawSamples(busy: () => boolean, tell: (drawing: boolean) => void) {
  let moved = -1e9; const note = () => { moved = performance.now(); };
  window.addEventListener('scroll', note, { passive: true });
  for (const kinds of [...KINDS, []]) {
    while (document.hidden || busy() || performance.now() - moved < 400) await wait(100);
    const box = document.createElement('div'); box.className = 'samples'; box.setAttribute('aria-hidden', 'true'); box.inert = true;
    if (kinds.length) box.append(...kinds.map(copy)); else box.innerHTML = PEN;
    tell(true); document.body.append(box); for (let i = 0; i < 3; i++) await painted();
    box.remove(); tell(false);
  }
  window.removeEventListener('scroll', note);
}
