/**
 * The card hands are ARIA tabs: each card turns up its own note on the table. All notes share one place, so choosing
 * another card never changes the page. On a phone the cards lie in one row that runs on past the edge: the chosen one
 * comes to the middle. Wherever the note would lie below the window, `show` moves the page just far enough to see it.
 * Without JavaScript every note stays visible under the cards.
 */
export function initHands(still: boolean, hand: HTMLElement, show: (what: HTMLElement, pressed: HTMLElement) => void) {
  const strip = hand.querySelector<HTMLElement>('.hand__cards')!, tabs = Array.from(hand.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map(t => document.getElementById(t.getAttribute('aria-controls') || '') as HTMLElement);
  let current = -1;

  const select = (i: number) => {
    const turned = current >= 0 && i !== current;
    current = i;
    tabs.forEach((t, k) => { const on = k === i; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (panels[k]) panels[k].hidden = !on; });
    // the new card turns over from its edge; it is readable from the first frame it is flat enough to read
    if (turned && !still) panels[i]?.animate([{ transform: 'rotateY(-88deg) translateY(-10px)' }, { transform: 'rotateY(7deg)', offset: 0.7 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' });
  };
  /** The visitor's choice: the card and its note are both in view when it is made. */
  const pick = (i: number, keys = false) => {
    const t = tabs[i];
    select(i);
    if (keys) t.focus({ preventScroll: true });
    if (strip.scrollWidth > strip.clientWidth + 2) strip.scrollTo({ left: t.offsetLeft + t.offsetWidth / 2 - strip.clientWidth / 2, behavior: still ? 'instant' : 'smooth' });
    if (panels[i]) show(panels[i], t);
  };
  select(Math.max(0, tabs.findIndex(t => t.getAttribute('aria-selected') === 'true')));

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(i));
    t.addEventListener('keydown', e => {
      const n = tabs.length;
      let j = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % n;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + n) % n;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = n - 1;
      if (j >= 0) { e.preventDefault(); pick(j, true); }
    });
  });
  // once the deal is over the cards answer at their own speed
  const felt = hand.closest('.felt');
  hand.querySelector('.card:last-child')?.addEventListener('transitionend', () => felt?.classList.add('is-dealt'), { once: true });
}
