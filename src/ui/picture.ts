/**
 * The visitor's say in the landscape: Automatic, Full cinematic or Lightweight. One small sheet, opened from the
 * band or from the chapter menu, that also tells what the page is showing at the moment and why.
 */
import type { Choice, Landscape, Reason } from './landscape';

const NOW: Record<Reason, string> = {
  live: 'Now showing: the live landscape.',
  building: 'Now showing: still pictures, while the live landscape is being prepared.',
  waiting: 'Now showing: still pictures. The live landscape starts with the story.',
  light: 'Now showing: still pictures.',
  motion: 'Now showing: still pictures, because your system asks for less motion.',
  data: 'Now showing: still pictures, to save your data.',
  machine: 'Now showing: still pictures, which suit this device better.',
  slow: 'Now showing: still pictures, because the live landscape ran too slowly here.',
  unsupported: 'Now showing: still pictures. This browser cannot draw the live landscape.',
  failed: 'Now showing: still pictures. The live landscape could not start.',
};

export function initPicture(landscape: Landscape) {
  const sheet = document.getElementById('picture'), buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-picture]'));
  if (!sheet || !buttons.length) return;
  const radios = Array.from(sheet.querySelectorAll<HTMLInputElement>('input[type="radio"]')), now = sheet.querySelector<HTMLElement>('.picture__now')!, close = sheet.querySelector<HTMLButtonElement>('.picture__close')!;
  let from: HTMLButtonElement | null = null;

  const paint = () => {
    radios.forEach(r => { r.checked = r.value === landscape.choice; });
    if (now.textContent !== NOW[landscape.reason]) now.textContent = NOW[landscape.reason];
  };
  const set = (open: boolean, focus = true) => {
    if (open !== !!sheet.hidden) return;
    sheet.hidden = !open;
    buttons.forEach(b => b.setAttribute('aria-expanded', String(open)));
    if (open) { paint(); (radios.find(r => r.checked) ?? radios[0]).focus({ preventScroll: true }); } else if (focus) (from && getComputedStyle(from).visibility !== 'hidden' && from.offsetParent ? from : document.querySelector<HTMLElement>('.chapters__toggle'))?.focus({ preventScroll: true });
  };
  buttons.forEach(b => b.addEventListener('click', e => { e.stopPropagation(); from = b.offsetParent ? b : from; set(!!sheet.hidden); }));
  close.addEventListener('click', () => set(false));
  radios.forEach(r => r.addEventListener('change', () => { if (r.checked) landscape.choose(r.value as Choice); }));
  sheet.addEventListener('focusout', e => { const to = e.relatedTarget as Node | null; if (to && !sheet.contains(to) && !buttons.some(b => b.contains(to))) set(false, false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) { e.stopPropagation(); set(false); } }, true);
  document.addEventListener('pointerdown', e => { if (!sheet.hidden && !sheet.contains(e.target as Node) && !buttons.some(b => b.contains(e.target as Node))) set(false, false); });
  landscape.onChange(paint);
  paint();
}
