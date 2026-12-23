import large from '../assets/poster/print-l.avif?url';
import largePlain from '../assets/poster/print-l.webp?url';
import { nearing } from './page';
import { view } from './viewer';

/** 1 x 1, nothing in it: what the flat print shows while nobody needs it. */
const EMPTY = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1000' height='1438'/%3E";

/**
 * The wanted poster in the page. The landscape brings a sheet of its own and hangs it here (html.poster-live), so the
 * flat print is fetched only by somebody who gets here before it, or has no landscape. Whoever wants to read all of it
 * can have it up close, in a print large enough for the smallest line.
 *
 * Has to run before the chapter is laid out: the browser fetches a lazy picture well before anybody can see it.
 */
export function initPoster(fig: HTMLElement, changes: (f: () => void) => void) {
  const img = fig.querySelector('img')!, source = fig.querySelector('source'), src = img.src, set = source?.srcset ?? '', root = document.documentElement;
  let near = false, here = false, hung = !!(img.complete && img.naturalWidth);
  if (!hung) { source?.removeAttribute('srcset'); img.src = EMPTY; }
  // with a landscape the sheet on the board is on its way, so the flat one waits until it is really needed
  const hang = () => { if (hung || !(here || near && !root.classList.contains('world-live')) || root.classList.contains('poster-live')) return; hung = true; if (source) source.srcset = set; img.src = src; };
  nearing(fig, () => { near = true; hang(); }, '70% 0px'); nearing(fig, () => { here = true; hang(); }, '4% 0px'); changes(hang);

  if (typeof HTMLDialogElement === 'undefined') return;
  const look = document.createElement('button'); look.type = 'button'; look.className = 'btn poster__look'; look.textContent = 'See the poster up close';
  const open = () => {
    const big = document.createElement('picture'), avif = document.createElement('source'), sheet = document.createElement('img');
    avif.type = 'image/avif'; avif.srcset = large; sheet.src = largePlain; sheet.alt = img.alt; sheet.width = 1604; sheet.height = 2306;
    big.className = 'viewer__sheet'; big.append(avif, sheet); sheet.addEventListener('load', () => big.classList.add('is-in'));
    view({ title: 'The wanted poster', opener: look, what: big, ratio: 1604 / 2306, most: 1604, dark: true });
  };
  look.addEventListener('click', open); img.parentElement!.addEventListener('click', open);
  fig.append(look);
}
