/**
 * Chapter navigation: in-page links, the chapter menu, focus and history.
 * Landing is defined by the chapter's heading, never by the whole section: a chapter can be many screens
 * tall, so "fit the section" has no answer. Every landing ends with the heading just below the fixed band.
 *
 * Focus travels with the visitor. A link puts it on the heading it leads to before the page has finished moving,
 * so the next Tab always goes on from there; Back and Forward bring back the place on the page and the focus together.
 */
import type { Page } from './page';
import type { Scroller } from './scroller';

type Deps = { page: Page; scroller: Scroller; /** The picture jumps too: called when a link leads further than a glance. */ cut: (y: number) => void };

const root = document.documentElement;
/** The height of the band at the top, with what a phone's notch adds to it (tokens.css). */
const band = () => parseFloat(getComputedStyle(root).getPropertyValue('--band')) || 56;
const viewBottom = () => {
  const b = document.querySelector<HTMLElement>('.band--bottom');
  return b && getComputedStyle(b).display !== 'none' ? window.innerHeight - band() : window.innerHeight;
};
/** Top of a thing on the page as laid out: what is still rising into place counts from where it comes to rest. */
const pageTop = (el: HTMLElement) => { let y = 0; for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop; return y; };

export function headingOf(target: HTMLElement): HTMLElement {
  if (/^H[1-6]$/.test(target.tagName)) return target;
  const by = target.getAttribute('aria-labelledby');
  return (by && document.getElementById(by)) || target.querySelector<HTMLElement>('h1, h2, h3') || target;
}

/** The scroll position that puts a chapter's title card a breath below the fixed band. */
export function restingY(target: HTMLElement): number {
  if (target.id === 'prologue') return 0;
  const heading = headingOf(target);
  const card = heading.closest<HTMLElement>('.chapter__card, [data-rest]') ?? heading;
  const gap = card.hasAttribute('data-rest') ? 20 : Math.min(96, Math.max(16, window.innerHeight * 0.09));
  const max = root.scrollHeight - window.innerHeight;
  return Math.max(0, Math.min(max, Math.round(pageTop(card) - band() - gap)));
}

let placed = false;         // the focus is being put somewhere by the page itself
/** Focus for reading on: a heading is no control, so it takes focus without joining the tab order. The page stays where it is. */
function focusOn(el: HTMLElement) {
  if (!el.matches('a[href], button, input, textarea, select, [tabindex]')) el.setAttribute('tabindex', '-1');
  placed = true; el.focus({ preventScroll: true }); placed = false;
}
/** The heading over what the window shows, so that the next Tab goes on from there. */
function readingUnder(chapter: HTMLElement): HTMLElement {
  const line = (band() + viewBottom()) / 2; let last = headingOf(chapter);
  for (const h of chapter.querySelectorAll<HTMLElement>('h2, h3, h4')) { const r = h.getBoundingClientRect(); if (r.height > 1 && r.top < line) last = h; }
  return last;
}

/**
 * Something the visitor asked for has appeared at `what`: the page moves just far enough to show its first lines, and never
 * so far that the thing that was pressed leaves the window.
 */
export function bringIn(scroller: Scroller, what: HTMLElement, pressed: HTMLElement) {
  const at = what.getBoundingClientRect(), short = at.top + Math.min(at.height, 300) - (viewBottom() - 12), room = pressed.getBoundingClientRect().top - band() - 12;
  const by = Math.min(short, room);
  if (by > 4) scroller.glide(window.scrollY + by, 420, () => {});
}

/** How long a jump may take: a glance away the page glides there, any further is a cut. */
const GLANCE = 1.25, GLIDE_MS = 480, SETTLE_MS = 420;

export function initNav({ page, scroller, cut }: Deps) {
  let token = 0;            // the latest navigation wins; anything the visitor does cancels it
  let travelling = false;
  page.steered = () => travelling;

  const goTo = (id: string, opts: { instant?: boolean; focus?: boolean } = {}): boolean => {
    const target = document.getElementById(id);
    if (!target) return false;
    const mine = ++token;
    page.openFor(target);
    const y = restingY(target), way = y - window.scrollY, screens = Math.abs(way) / page.vh;
    const land = () => {
      if (mine !== token) return;
      travelling = false;
      // content may have changed height on the way: one exact correction, then hands off
      const now = restingY(target);
      if (Math.abs(window.scrollY - now) > 1) scroller.jump(now);
    };
    travelling = true;
    if (opts.focus ?? true) focusOn(headingOf(target));
    if (opts.instant || scroller.still) { if (screens > 0.02) cut(y); scroller.jump(y); requestAnimationFrame(land); }
    else if (screens <= GLANCE) scroller.glide(y, GLIDE_MS, land);
    // like a cut in a film: the next shot begins just before its place and settles into it
    else { cut(y); scroller.jump(y - Math.sign(way) * page.vh * 0.16); scroller.glide(y, SETTLE_MS, land); }
    return true;
  };

  // the visitor takes over: stop steering
  const release = () => { if (travelling) { token++; travelling = false; } };
  for (const ev of ['wheel', 'touchmove'] as const) window.addEventListener(ev, release, { passive: true });
  window.addEventListener('keydown', e => { if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End', ' '].includes(e.key)) release(); });

  const past = entries(page);
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    const id = decodeURIComponent(a.getAttribute('href')!.slice(1));
    if (!id || !document.getElementById(id)) return;
    e.preventDefault();
    if (location.hash !== `#${id}`) past.push(`#${id}`, a);       // Back returns to where the visitor was, and to this link
    goTo(id);
  });

  /** Go back to a remembered place, with the focus it had: the link that led away if it is in view, else the heading over it. */
  const restore = (at: Place, focus: boolean) => {
    const c = page.chapters.find(k => k.id === at.c) ?? page.chapters[0];
    page.open(c); page.read();          // (where it is now: a chapter above may have changed since the last reading)
    const y = c.top + at.dy;
    if (Math.abs(y - window.scrollY) > page.vh * 0.5) cut(y);
    scroller.jump(y);
    if (!focus) return;
    const el = at.f ? find(at.f) : null, r = el?.getBoundingClientRect();
    if (el && r && r.height && r.bottom > band() && r.top < viewBottom()) focusOn(el);
    else focusOn(readingUnder(page.at(y, 0.3).el));
  };
  window.addEventListener('popstate', () => {
    token++; travelling = false;
    const at = past.current(), target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    // an entry without a record is one the visitor made by editing the address; the browser first does its own part of that
    if (at) restore(at, true); else if (target) requestAnimationFrame(() => goTo(target.id, { instant: true })); else restore({ c: page.chapters[0].id, dy: 0 }, true);
  });

  // a link straight to a chapter (#chapter-4): land on its heading, and hold it while fonts and images settle
  const id = decodeURIComponent(location.hash.slice(1));
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const back = entry?.type === 'back_forward', returning = entry?.type === 'reload' || back ? past.current() : null;
  if (returning) { restore(returning, back); window.addEventListener('load', () => { if (!travelling) restore(returning, false); }, { once: true }); }
  else if (id && document.getElementById(id)) {
    let touched = false;
    for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) window.addEventListener(ev, () => { touched = true; }, { once: true, passive: true });
    const settle = () => { if (!touched) goTo(id, { instant: true }); };
    settle();
    document.fonts?.ready.then(settle);
    window.addEventListener('load', () => requestAnimationFrame(settle), { once: true });
  }

  initFocusClearance(() => travelling, y => scroller.jump(y));
  return { goTo };
}

/* ------------------------------------------------------------------ */
/* History                                                            */
/* ------------------------------------------------------------------ */
/** A place on the page that survives a change of layout: so far into this chapter, with the focus on that. */
type Place = { c: string; dy: number; f?: string };

// only what is a control by nature: a tabindex comes and goes (headings that took the focus, rows that run past the edge) and would move the numbers of all that follow
const CONTROLS = 'a[href], button, input, textarea, select, summary';
/** A name for a control: its own id, or its number under the nearest thing that has one. */
function nameOf(el: Element): string | undefined {
  if (el.id) return el.id;
  const host = el.closest('[id]'); if (!host) return undefined;
  const n = Array.from(host.querySelectorAll(CONTROLS)).indexOf(el);
  return n < 0 ? undefined : `${host.id}/${n}`;
}
function find(key: string): HTMLElement | null {
  const [id, n] = key.split('/'), host = document.getElementById(id);
  return n === undefined ? host : (host?.querySelectorAll<HTMLElement>(CONTROLS)[+n] ?? null);
}

/**
 * Where the visitor was, per history entry. The browser's own restoration races with smooth scrolling, so the page
 * keeps the record itself: updated as the visitor scrolls and tabs, kept in the session for reloads.
 */
function entries(page: Page) {
  history.scrollRestoration = 'manual';
  type State = { entry?: string } | null;
  let store: Record<string, Place> = {};
  try { store = JSON.parse(sessionStorage.getItem('places') || '{}'); } catch { /* private mode: memory only */ }
  const name = () => `${Date.now().toString(36)}${location.hash}`;
  /** Every entry carries its own name; one that has none yet (the first, or an address edited by hand) gets it here. */
  const key = () => { let k = (history.state as State)?.entry; if (!k) { k = name(); history.replaceState({ entry: k }, ''); } return k; };
  const keep = () => { try { sessionStorage.setItem('places', JSON.stringify(store)); } catch { /* as above */ } };
  const here = (): Place => { const y = window.scrollY, c = page.at(y, 0.3); return { c: c.id, dy: Math.round(y - c.top) }; };
  let timer = 0, now = key();
  const mark = (k: string) => { store[k] = { ...here(), f: store[k]?.f }; };
  // recorded under the entry that was current while scrolling, a moment after the page comes to rest
  window.addEventListener('scroll', () => { const k = now; clearTimeout(timer); timer = window.setTimeout(() => mark(k), 120); }, { passive: true });
  document.addEventListener('focusin', e => { const el = e.target as Element; if (el.closest('main, .credits')) store[now] = { ...(store[now] ?? here()), f: nameOf(el) }; });
  window.addEventListener('popstate', () => { clearTimeout(timer); now = key(); });
  window.addEventListener('pagehide', () => { mark(now); keep(); });
  return {
    current: (): Place | null => store[key()] ?? null,
    push(hash: string, from: Element) {
      clearTimeout(timer); mark(now);
      if (from.closest('main, .credits')) store[now].f = nameOf(from);
      history.pushState(null, '', hash); now = key();
    },
  };
}

/**
 * Keyboard focus never hides behind the fixed bands. Only controls that fit between them are moved:
 * a heading or panel taller than the view stays where the browser put it, and what lies over the page
 * (the bands themselves, the close look) does not move it.
 */
function initFocusClearance(busy: () => boolean, scrollTo: (y: number) => void) {
  document.addEventListener('focusin', e => {
    const el = e.target as HTMLElement | null;
    if (!el || placed || busy() || el.closest('.band, dialog') || !el.matches(':focus-visible')) return;
    const r = el.getBoundingClientRect();
    const top = band() + 12, bottom = viewBottom() - 12;
    if (!r.height || r.height > bottom - top) return;
    const dy = r.top < top ? r.top - top : r.bottom > bottom ? r.bottom - bottom : 0;
    if (Math.abs(dy) > 2) scrollTo(window.scrollY + dy);
  });
}

/* ------------------------------------------------------------------ */
/* The chapter menu                                                   */
/* ------------------------------------------------------------------ */
/** On small screens the chapters are a disclosure with arrow keys, always keeping the focused item in view. */
export function initChapterMenu() {
  const nav = document.querySelector<HTMLElement>('.chapters');
  const toggle = nav?.querySelector<HTMLButtonElement>('.chapters__toggle');
  const list = nav?.querySelector<HTMLElement>('.chapters__list');
  if (!nav || !toggle || !list) return;
  const items = () => Array.from(list.querySelectorAll<HTMLElement>('a, button')).filter(el => el.offsetParent !== null || nav.classList.contains('is-open'));
  const isOpen = () => nav.classList.contains('is-open');
  const reveal = (el: HTMLElement) => {
    el.focus({ preventScroll: true });
    // scroll the sheet only, never the page behind it
    const l = list.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < l.top + 6) list.scrollTop -= l.top + 6 - r.top;
    else if (r.bottom > l.bottom - 6) list.scrollTop += r.bottom - l.bottom + 6;
  };
  const set = (open: boolean, focus = true) => {
    if (open === isOpen()) return;
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open && focus) { const l = items(); reveal(l.find(a => a.getAttribute('aria-current')) || l[0]); }
  };
  toggle.addEventListener('click', () => set(!isOpen()));
  list.addEventListener('keydown', e => {
    if (!isOpen() || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const l = items(), i = l.indexOf(document.activeElement as HTMLElement);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length;
    e.preventDefault(); e.stopPropagation(); reveal(l[j]);
  });
  nav.addEventListener('focusout', e => { if (isOpen() && !nav.contains(e.relatedTarget as Node)) set(false); });
  list.addEventListener('click', e => { if ((e.target as HTMLElement).closest('a')) set(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) { set(false); toggle.focus(); } });
  document.addEventListener('click', e => { if (!nav.contains(e.target as Node)) set(false); });
}
