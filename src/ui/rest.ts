/**
 * Whether anybody is there. Two and a half seconds after the last sign of the visitor, what moves by itself makes do
 * with half the pictures; then the wind dies down, and after five seconds the page and its landscape stand still, like
 * a photograph, and cost nothing (html.is-resting) until the next sign. By the fire the story waits a little longer.
 */
const QUIET_MS = 2500, REST_MS = 5000, DYING_MS = 1100, WAKING_MS = 700;
const root = document.documentElement, sleepers: (() => void)[] = [];
let last = performance.now(), woke = -1e9, timer = 0, patience = REST_MS;

const doze = () => {
  const left = patience - (performance.now() - last);
  if (left > 0) { timer = window.setTimeout(doze, left); return; }
  timer = 0; root.classList.add('is-resting');
};
export const stir = () => {
  last = performance.now(); if (timer) return;
  timer = window.setTimeout(doze, patience);
  if (resting()) { woke = last; root.classList.remove('is-resting'); sleepers.forEach(wake => wake()); }
};

/** Nobody has touched anything for a moment, though somebody may be reading. */
export const quiet = () => performance.now() - last > QUIET_MS;
export const resting = () => root.classList.contains('is-resting');
/** How hard the wind blows, 0..1: it dies down before the page rests and gets up again when somebody comes back. */
export const breath = () => {
  const now = performance.now(), ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  return resting() ? 0 : Math.min(ease((patience - (now - last)) / DYING_MS), ease((now - woke) / WAKING_MS + 0.12));
};
/** What to do when the visitor is back. */
export const onReturn = (wake: () => void) => { sleepers.push(wake); return () => { const i = sleepers.indexOf(wake); if (i >= 0) sleepers.splice(i, 1); }; };
/** Where something worth watching goes on by itself, it may go on for longer. */
export const waitFor = (ms = REST_MS) => { patience = ms; };

// a screen reader follows a link with a click alone, without pointer or key
for (const ev of ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown', 'scroll', 'click', 'focusin', 'resize']) window.addEventListener(ev, stir, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) stir(); });
stir();
