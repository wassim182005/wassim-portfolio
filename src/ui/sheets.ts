import { view } from './viewer';

/** Technical drawings on small screens: a button opens the drawing full size, so no label has to be read at three pixels. */
export function initSheets(fig: HTMLElement) {
  const art = fig.querySelector<HTMLElement>('.drawn');
  if (!art || typeof HTMLDialogElement === 'undefined') return;
  const button = document.createElement('button'); button.type = 'button'; button.className = 'enlarge'; button.textContent = 'Open the drawing full size';
  fig.append(button);
  button.addEventListener('click', () => {
    const copy = art.cloneNode(true) as HTMLElement, box = art.querySelector('svg')!.viewBox.baseVal;
    // ids must stay unique while both drawings are in the page
    copy.querySelectorAll('[id]').forEach(n => { const id = n.id; n.id = `v-${id}`; copy.querySelectorAll('*').forEach(u => { for (const a of Array.from(u.attributes)) if (a.value.includes(`#${id}`)) u.setAttribute(a.name, a.value.replace(`#${id}`, `#v-${id}`)); }); });
    view({ title: fig.dataset.enlarge || 'Drawing', opener: button, what: copy, ratio: box.width / box.height, start: 1280, most: 2600 });
  });
}

/**
 * Fig. 1 as a sequence, where the whole drawing fits the screen: the steps become buttons, and each lights the
 * building where that part of the work happens. The first time the drawing is in view one question runs through it by
 * itself, unless the visitor prefers less motion or picks a step first. Phones have a drawing beside every step instead.
 */
export function initWorks(still: boolean, works: HTMLElement) {
  const fig = works.querySelector('.works__fig'); if (!fig) return;
  const steps = Array.from(works.querySelectorAll<HTMLElement>('.works__step')), wide = matchMedia('(min-width: 1001px)');
  let timer = 0, taken = still;
  const show = (n: string | null) => { if (n) works.dataset.step = n; else delete works.dataset.step; steps.forEach(s => s.firstElementChild!.setAttribute('aria-pressed', String(s.dataset.step === n))); };
  const lay = () => {
    clearTimeout(timer); delete works.dataset.step;
    for (const s of steps) {
      const label = s.querySelector('b')!, button = s.querySelector('button');
      if (wide.matches && !button) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', 'false'); b.append(label); s.append(b); b.addEventListener('click', () => { taken = true; clearTimeout(timer); show(works.dataset.step === s.dataset.step ? null : s.dataset.step!); }); }
      else if (!wide.matches && button) button.replaceWith(label);
    }
  };
  lay(); wide.addEventListener('change', lay);
  new IntersectionObserver(e => works.classList.toggle('is-seen', e.at(-1)!.isIntersecting)).observe(works);      // its wheel turns while somebody can see it
  const io = new IntersectionObserver(e => {
    if (!wide.matches || !e.some(x => x.isIntersecting)) return;
    io.disconnect(); let n = 0;
    const next = () => { if (taken || !wide.matches) return; if (++n > steps.length) { show(null); return; } show(String(n)); timer = window.setTimeout(next, 900); };
    timer = window.setTimeout(next, 500);
  }, { threshold: 0.6 });
  io.observe(fig);
}
