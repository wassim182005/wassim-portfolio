import '@fontsource-variable/league-gothic/wdth.css';
import '@fontsource-variable/newsreader/wght.css';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource/holtwood-one-sc/latin-400.css';
import '@fontsource/special-elite/latin-400.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/chrome.css';
import './styles/chapters.css';
import './styles/props.css';
import './styles/tracks.css';
import './styles/engine.css';
import './styles/table.css';
import './styles/cases.css';
import './styles/saddlebag.css';
import './styles/camp.css';

import { initHands } from './ui/hands';
import { initCopy, initInstagram, putUpTelegram } from './ui/contact';
import { bringIn, initNav, initChapterMenu } from './ui/nav';
import { initSound } from './ui/soundToggle';
import { initSheets, initWorks } from './ui/sheets';
import { initPicture } from './ui/picture';
import { initPoster } from './ui/poster';
import { Page, nearing, painted, sideways, spareMoment, spotLeft, spotTop, type Spot } from './ui/page';
import { Scroller } from './ui/scroller';
import { Story } from './ui/story';
import { Legibility } from './ui/legibility';
import { Landscape, isStill } from './ui/landscape';
import { Stills } from './ui/stills';
import { onReturn, waitFor } from './ui/rest';
import { drawSamples } from './ui/samples';
import type { Focus, StandName } from './scene/world';

const root = document.documentElement;
root.classList.add('js');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const all = <T extends HTMLElement>(s: string) => Array.from(document.querySelectorAll<T>(s));

/* Inspection for art direction and visual tests: ?cinema hides the interface, &p=0.75 parks the ride,
   &tier=low|mid|high forces a quality tier (none: the stills), &cam=x,y,z,yaw,pitch frees the camera, &post=-sharpen,-grain drops passes,
   &stand=poster|second|first|camp walks up to one of the standing things (&at=x,y,h in fractions of the screen) */
const params = new URLSearchParams(location.search);
const cinema = params.has('cinema');
const forcedP = params.has('p') ? Math.min(1, Math.max(0, parseFloat(params.get('p') || '0'))) : null;
if (cinema) root.classList.add('cinema');

/* ------------------------------------------------------------------ */
/* The page, the hour it is at every place on it, and the stills       */
/* ------------------------------------------------------------------ */
const page = new Page(all('main > section, .credits'));
const story = new Story(page);
const legibility = new Legibility(page, 8);
const stills = new Stills(document.querySelector<HTMLElement>('.backdrop')!);

/** Where the layout wants the poster or a result; the camera walks up to the real one to put it there. */
const stands = new Map<HTMLElement, Spot>();
page.onRead(changed => { for (const c of changed) for (const el of c.el.querySelectorAll<HTMLElement>('[data-stand]')) stands.set(el, page.spot(el, c)); });
/** The camera turns to the poster as soon as it comes up; the two results wait until the chapter's title has had its own shot. */
const COMING: Record<string, [number, number]> = { poster: [1.45, 0.86], camp: [1.45, 0.86], second: [1.2, 0.75], first: [1.2, 0.75] };
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function standFocus(y: number): Focus {
  const { vw, vh } = page;
  if (cinema) {
    const [x, at, h] = (params.get('at') || '0.5,0.36,0.42').split(',').map(Number);
    return { stand: (params.get('stand') || 'poster') as StandName, x: x * vw, y: at * vh, h: h * vh, weight: params.has('stand') ? 1 : 0 };
  }
  let best: Focus = { stand: 'poster', x: 0, y: 0, h: 1, weight: -1 };
  for (const [el, s] of stands) {
    if (!s.h) continue;
    const mid = spotTop(s, y) + s.h / 2, c = mid / vh, last = el.dataset.stand === 'camp';                    // nobody rides on from the fire
    const weight = ramp(...COMING[el.dataset.stand!], c) * (last ? 1 : ramp(-0.5, -0.06, c));
    if (weight > best.weight) best = { stand: el.dataset.stand as StandName, x: spotLeft(s) + s.w / 2, y: last ? Math.max(mid, -0.2 * vh) : mid, h: s.h, weight };
  }
  best.weight = Math.max(0, best.weight);
  return best;
}

/* ------------------------------------------------------------------ */
/* Chrome: chapter marker, day dial, subtitles, title cards            */
/* ------------------------------------------------------------------ */
const navLinks = all<HTMLAnchorElement>('.chapters__list a[href^="#"]');
const dial = document.querySelector<HTMLElement>('.dial'), sun = document.querySelector<SVGCircleElement>('.dial__sun');
const subtitle = document.querySelector<HTMLElement>('.subtitle'), marker = document.querySelector<HTMLElement>('.chapters__now');
let currentId = '', subTimer = 0, toldTimer = 0;

function onChapter(id: string) {
  if (id === currentId) return;
  currentId = id;
  const link = navLinks.find(a => a.getAttribute('href') === `#${id}`);
  navLinks.forEach(a => (a === link ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  if (marker) marker.textContent = link?.querySelector('.chapters__t')?.textContent ?? '';
  navLinks.forEach(a => a.classList.toggle('is-told', a === link)); clearTimeout(toldTimer); toldTimer = window.setTimeout(() => link?.classList.remove('is-told'), 2200);          // one name at a time
  waitFor(id === 'epilogue' ? 20000 : undefined);                                        // the fire may burn a little longer
  const sub = document.getElementById(id)?.dataset.sub;
  if (subtitle && sub) {
    subtitle.classList.remove('is-on');
    clearTimeout(subTimer);
    subTimer = window.setTimeout(() => { subtitle.textContent = sub; subtitle.classList.add('is-on'); }, 380);
  }
}

function paintDial(p: number) {
  if (!sun || !dial) return;
  const night = p > 0.82;
  dial.classList.toggle('is-night', night);
  let x: number, y: number;
  if (!night) {
    const f = Math.min(1, Math.max(0, (p - 0.02) / (0.77 - 0.02)));
    x = 32 - 28 * Math.cos(Math.PI * f); y = 32 - 28 * Math.sin(Math.PI * f);
  } else {
    const f = Math.min(1, (p - 0.82) / 0.18);
    x = 8 + 22 * f; y = 32 - 22 * Math.sin(Math.PI * 0.5 * f);
  }
  sun.setAttribute('cx', x.toFixed(2)); sun.setAttribute('cy', y.toFixed(2));
}

/** Things that arrive once, as they come into view: title cards, stamps, dealt cards, counters. */
function initReveals() {
  const io = new IntersectionObserver(entries => {
    // enough of it, or, for things taller than the screen, enough of the screen
    for (const e of entries) if (e.isIntersecting && (e.intersectionRatio >= 0.35 || e.intersectionRect.height > page.vh * 0.3)) { e.target.classList.add('is-shown'); io.unobserve(e.target); }
  }, { threshold: [0.05, 0.1, 0.15, 0.2, 0.28, 0.35, 0.5], rootMargin: '0px 0px -6% 0px' });
  document.querySelectorAll('.chapter__card, [data-reveal]').forEach(c => io.observe(c));
}

/* ------------------------------------------------------------------ */
/* What follows the scroll position                                   */
/* ------------------------------------------------------------------ */
let lastP = -1, lastY = -1, posterAway = false, stays = 1;
const poster = document.querySelector('.poster'), opening = all('.prologue__say, .proofs');
const hourAt = (y: number) => forcedP ?? story.time(y);

function frame() {
  const y = window.scrollY;
  if (y === lastY) return;
  lastY = y;
  const p = hourAt(y), world = landscape.world;
  if (Math.abs(p - lastP) > 1e-4) {
    lastP = p;
    world?.setProgress(p); if (!world || landscape.covered) stills.show(p);
    paintDial(p); sound.setProgress(p);
  }
  if (world) {
    const focus = standFocus(y), away = focus.stand !== 'poster' || focus.weight < 0.98;                  // the camera lets go of it: a hundredth is a step aside already
    world.protect(cinema ? [] : legibility.areas(y)); world.frame(focus);
    if (away !== posterAway) poster?.classList.toggle('is-away', posterAway = away);
  }
  const stay = legibility.stay(y);
  if (stay !== stays) { stays = stay; for (const e of opening) { e.style.opacity = stay < 1 ? stay.toFixed(3) : ''; e.style.pointerEvents = stay < 0.3 ? 'none' : ''; } }
  onChapter(page.at(y).id || currentId);
  begins(y);
}
const refresh = () => { lastP = lastY = -1; scroller.wake(); };
for (const e of opening) for (const t of ['focusin', 'focusout']) e.addEventListener(t, () => { legibility.held = opening.some(o => o.querySelector(':focus-visible')); refresh(); });

let sampling = false;
const landscape = new Landscape({
  reducedMotion, stills, params, refresh: () => refresh(), busy: () => sampling,
  view: () => { const y = window.scrollY; return { p: hourAt(y), areas: cinema ? [] : legibility.areas(y), focus: standFocus(y) }; },
});
const sound = initSound(() => Math.max(0, lastP));

/** A held shot needs a camera that moves. Where the landscape is a still, a result simply stands in its place (table.css). */
function holdShots() {
  const still = reducedMotion || isStill(landscape.reason);
  if (still === root.classList.contains('is-still')) return;
  // Asking where things stand before the first picture would lay the page out in the middle of the script, and nobody can have
  // moved yet. On a slow line there may have been one, long before this script came: then boot() asks again once it has read the page
  if (!page.known) { if (document.readyState !== 'complete' && !performance.getEntriesByType('paint').length) root.classList.toggle('is-still', still); return; }
  // the page changes its height under the visitor's eyes, and a result they are in the middle of stands before them
  page.change(() => root.classList.toggle('is-still', still), true, (el, top) => (still && el.classList.contains('beat') && top < 0 ? 0 : top));
}
holdShots(); landscape.onChange(holdShots);

/* ------------------------------------------------------------------ */
/* When the landscape may start                                       */
/* ------------------------------------------------------------------ */
/** The opening is a still, and so is the short version. The ride begins where the story does: when chapter I comes near. */
let begun = false;
function begin() { if (begun) return; begun = true; void spareMoment(1200).then(() => landscape.request()); }
function begins(y: number) { if (!begun && page.settled && page.chapters[2].top - y < page.vh * 0.7) begin(); }

/* ------------------------------------------------------------------ */
/* Start: listeners at once, whatever needs the layout after the first picture, everything else shortly before it is needed */
/* ------------------------------------------------------------------ */
const scroller = new Scroller(reducedMotion, frame);
page.busy = () => scroller.moving || landscape.reason === 'building';           // one large thing at a time
page.shift = (dy, from) => scroller.shift(dy, from);
page.onRead(() => { scroller.measure(); lastP = lastY = -1; scroller.wake(); });
if (forcedP) stills.show(forcedP);

initChapterMenu();
initCopy(document); initInstagram();
all('noscript[data-telegram]').forEach(t => page.setUp(t, () => putUpTelegram(t), true));
initPicture(landscape);
// a result in its picture: the lettering behind it was for as long as there is none
all<HTMLImageElement>('.beat__pic img').forEach(im => { const there = () => im.closest('.beat')!.classList.add('has-pic'); if (im.complete && im.naturalWidth) there(); else im.addEventListener('load', there, { once: true }); });
all('.poster').forEach(f => initPoster(f, g => landscape.onChange(g)));
all('[data-hand]').forEach(h => page.setUp(h, () => initHands(reducedMotion, h, (what, pressed) => bringIn(scroller, what, pressed)), true));
// on a phone the score sheets and the making of the dashboard are there for whoever wants them
all<HTMLDetailsElement>('.tally, .fold').forEach(d => page.setUp(d, () => { if (matchMedia('(max-width: 640px)').matches) d.open = false; }, true));
all('.rope, .works__steps, .roll__pockets').forEach(r => page.setUp(r, () => sideways(r)));
all('[data-enlarge]').forEach(f => page.setUp(f, () => initSheets(f), true));
all('[data-works]').forEach(w => page.setUp(w, () => initWorks(reducedMotion, w), true));
all('[data-rope]').forEach(r => page.setUp(r, () => void import('./ui/line').then(m => m.string(r, reducedMotion))));
all('[data-rescue]').forEach(r => nearing(r, () => void import('./ui/rescue').then(m => m.initRescue(reducedMotion, r)), '160% 0px'));

async function boot() {
  await painted();
  const next = (stage: string) => root.setAttribute('data-painted', stage);          // the band, the short version, then what comes after it: a picture each (chapters.css)
  next('first'); void painted().then(() => { next('more'); return painted(); }).then(() => next('all'));
  scroller.start();
  page.read(true, true); holdShots();
  initReveals();
  initNav({ page, scroller, cut: y => { landscape.world?.cutTo(hourAt(y)); } });
  page.observe(); onReturn(scroller.wake);
  root.setAttribute('data-ready', '');         // the inline fallback in index.html watches for this
  Object.assign(window, { __story: story, __page: page });
  await page.unfold();
  if (!cinema) await drawSamples(page.busy, on => { sampling = on; });
}
const ready = boot().catch(err => { console.error(err); if (!root.hasAttribute('data-ready')) root.classList.remove('js'); });

// the button that begins the story also begins the landscape, wherever it is; so does any link into a chapter
document.addEventListener('click', e => { if ((e.target as Element).closest('a[href^="#chapter-"], a[href="#epilogue"]')) begin(); });
const onArrival = () => {
  if (cinema || params.has('tier') || landscape.choice === 'full') begin();
  // with a mouse and a proper screen the opening itself comes to life, unless the visitor goes straight for the short version or the résumé
  else if (!matchMedia('(pointer: coarse)').matches && location.hash !== '#brief') void Promise.all([ready, new Promise(r => setTimeout(r, 1400))]).then(() => { if (!document.hidden && page.at(window.scrollY).id !== 'brief') begin(); });
};
if (document.readyState === 'complete') onArrival(); else window.addEventListener('load', onArrival, { once: true });
