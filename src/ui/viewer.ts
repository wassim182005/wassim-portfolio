/**
 * One thing on its own, as large as the visitor likes: the wanted poster, a technical drawing. A dialog over the page;
 * Escape or Close leads back to the button that opened it. + and - (or the buttons) change the size, 0 shows all of it,
 * a mouse can drag it about; a finger scrolls and pinches as anywhere else.
 */
export type Exhibit = {
  title: string; opener: HTMLElement; what: HTMLElement | SVGElement;
  /** Width by height; the width it opens at (0: all of it in the window); the widest that still shows anything new. */
  ratio: number; start?: number; most: number;
  dark?: boolean;
};

export function view({ title, opener, what, ratio, start = 0, most, dark }: Exhibit) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  const button = (cls: string, text: string, does: () => void, label = '') => { const b = make('button', cls, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', does); return b; };
  const d = make('dialog', `viewer${dark ? ' viewer--dark' : ''}`); d.setAttribute('aria-labelledby', 'viewer-title'); d.setAttribute('data-lenis-prevent', '');
  const name = make('h2', 'viewer__title', title); name.id = 'viewer-title';
  const pane = make('div', 'viewer__pane'); pane.tabIndex = 0; pane.setAttribute('role', 'group'); pane.setAttribute('aria-label', `${title}. Scroll to move about in it.`);
  const said = make('output', 'viewer__size');
  let width = 0, whole = true;
  /** All of it, whatever the window. */
  const fit = () => { const s = getComputedStyle(pane), w = pane.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), h = pane.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom); return Math.max(120, Math.min(w, h * ratio, most)); };
  /** Another width; the point `at` (by default the middle of the window) stays where it is. */
  const size = (to: number, at?: { x: number; y: number }) => {
    const least = fit(), box = pane.getBoundingClientRect(), p = at ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }, was = what.getBoundingClientRect();
    const fx = was.width ? (p.x - was.left) / was.width : 0.5, fy = was.height ? (p.y - was.top) / was.height : 0.5;
    width = Math.min(most, Math.max(least, to)); whole = width < least * 1.02; if (whole) width = least;
    what.style.width = `${width}px`;
    const now = what.getBoundingClientRect(); pane.scrollLeft += now.left + fx * now.width - p.x; pane.scrollTop += now.top + fy * now.height - p.y;
    pane.classList.toggle('is-large', !whole);
    less.setAttribute('aria-disabled', String(whole)); more.setAttribute('aria-disabled', String(width >= most - 1));
    said.textContent = whole ? 'All of it' : `${Math.round(width / least * 100)} %`;
  };
  const less = button('viewer__zoom', '−', () => size(width / 1.45), 'Smaller'), more = button('viewer__zoom', '+', () => size(width * 1.45), 'Larger');
  const close = button(`btn${dark ? '' : ' btn--ink'}`, 'Close', () => d.close()), tools = make('div', 'viewer__tools'), bar = make('div', 'viewer__bar');
  tools.append(less, said, more, close); bar.append(name, tools); pane.append(what); d.append(bar, pane); document.body.append(d);

  d.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') size(width * 1.45); else if (e.key === '-') size(width / 1.45); else if (e.key === '0') size(0); else return;
    e.preventDefault();
  });
  // a click looks closer at that very place, another shows all of it again; with the button held the mouse pulls it along
  let from: { x: number; y: number; l: number; t: number } | null = null, pulled = false;
  pane.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button || e.offsetX > pane.clientWidth || e.offsetY > pane.clientHeight && e.target === pane) return; from = { x: e.clientX, y: e.clientY, l: pane.scrollLeft, t: pane.scrollTop }; pulled = false; });
  d.addEventListener('pointermove', e => { if (!from) return; const x = e.clientX - from.x, y = e.clientY - from.y; if (!pulled && Math.hypot(x, y) < 5) return; pulled = true; pane.classList.add('is-pulled'); pane.scrollLeft = from.l - x; pane.scrollTop = from.t - y; });
  for (const over of ['pointerup', 'pointercancel', 'pointerleave'] as const) d.addEventListener(over, () => { from = null; pane.classList.remove('is-pulled'); });
  what.addEventListener('dragstart', e => e.preventDefault());
  what.addEventListener('click', e => { const { clientX: x, clientY: y } = e as MouseEvent; if (pulled) { pulled = false; return; } if (whole) size(Math.min(most, Math.max(width * 2.2, 900)), { x, y }); else size(0); });
  pane.addEventListener('click', e => { if (e.target === pane && !pulled) d.close(); });

  const again = () => size(whole ? 0 : width);
  window.addEventListener('resize', again);
  d.addEventListener('close', () => { window.removeEventListener('resize', again); d.remove(); opener.focus({ preventScroll: true }); });
  d.showModal(); close.focus({ preventScroll: true });
  size(start);
  if (!whole) { pane.scrollLeft = 0; pane.scrollTop = 0; }
}
