/**
 * The rope in chapter II. The page lays the six things out in rows; this strings a rope from one edge of the frame
 * to the other through every row, lets it sag under what hangs on it, and lets each thing swing on its pegs with the
 * wind and with the visitor's own movement. On a phone the rope runs on past the edge and is walked along with a thumb
 * or the arrow keys. With reduced motion everything hangs still; without JavaScript there is simply no rope.
 */
import { breath, onReturn, quiet, resting } from './rest';

type Hung = { el: HTMLElement; sway: HTMLElement; tilt: number; a: number; v: number; seed: number; mass: number; seen: boolean };

export function string(list: HTMLElement, still: boolean) {
  const hung: Hung[] = Array.from(list.querySelectorAll<HTMLElement>('.peg')).map((el, i) => ({ el, sway: el.querySelector<HTMLElement>('.peg__sway')!, tilt: parseFloat(getComputedStyle(el).getPropertyValue('--tilt')) || 0, a: 0, v: 0, seed: i * 1.93 + 0.4, mass: 1, seen: false }));
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'rope__line'); svg.setAttribute('aria-hidden', 'true');
  list.prepend(svg);

  // everything is read first and written afterwards: one layout, however many things hang here
  let shape = '';
  const layout = () => {
    const first = hung[0].el, last = hung[hung.length - 1].el, end = last.offsetLeft + last.offsetWidth, long = end > list.clientWidth;
    const vw = long ? end + first.offsetLeft : document.documentElement.clientWidth, left = long ? 0 : list.getBoundingClientRect().left, high = list.offsetHeight, now = `${vw} ${left} ${high}`;
    if (now === shape) return; shape = now;
    const rows = new Map<number, { h: Hung; w: number; x: number }[]>();
    for (const h of hung) { const k = Math.round(h.el.offsetTop), it = { h, w: h.sway.offsetWidth, x: left + h.el.offsetLeft }; h.mass = Math.min(1.3, h.el.offsetHeight / 480); const row = rows.get(k); if (row) row.push(it); else rows.set(k, [it]); }
    let d = '';
    const drops: [HTMLElement, number][] = [];
    for (const [top, row] of rows) {
      // a light rope with heavy things on it runs straight from load to load: a funicular line under a shallow sag
      const sag = long ? 24 : Math.min(46, vw * 0.028), y = (x: number) => top + 16 - 30 + sag * 4 * (x / vw) * (1 - x / vw) + 14;
      const pts: [number, number][] = [[-20, y(0) - 10]];
      for (const { h, w, x } of row) {
        const cx = x + w / 2, r = w * 0.3, yc = y(cx);
        drops.push([h.el, yc - top - 16]);
        pts.push([cx - r, yc - 1.5], [cx + r, yc + 1.5]);
      }
      pts.push([vw + 20, y(vw) - 10]);
      d += pts.map((p, i) => {
        if (!i) return `M${p[0]} ${p[1].toFixed(1)}`;
        const q = pts[i - 1], slack = (p[0] - q[0]) * 0.03;                                      // its own weight bends each span a little
        return `Q${((p[0] + q[0]) / 2).toFixed(1)} ${((p[1] + q[1]) / 2 + slack).toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      }).join('');
    }
    const line = (more: string) => `<use href="#rope-line" ${more}/>`;
    for (const [el, drop] of drops) el.style.setProperty('--drop', `${drop.toFixed(1)}px`);
    svg.style.left = `${-left}px`; svg.style.width = `${vw}px`;                                // from edge to edge of the window, wherever the list stands in it
    svg.setAttribute('viewBox', `0 0 ${vw} ${Math.max(1, high)}`);
    svg.innerHTML = `<defs><path id="rope-line" d="${d}"/></defs>` + line('stroke="#1d1008" stroke-opacity=".38" stroke-width="5" transform="translate(2 5)"') + line('stroke="#6d4f2c" stroke-width="5.4"') + line('stroke="#c9a56b" stroke-width="3.6"') + line('stroke="#7c5a31" stroke-width="3.6" stroke-dasharray="2 5"') + line('stroke="#ecd09a" stroke-width="1" stroke-dasharray="3 4" transform="translate(0 -1.2)"');
  };
  layout();
  new ResizeObserver(layout).observe(list);
  window.addEventListener('resize', layout, { passive: true });
  if (still) return;

  let raf = 0, last = 0, y0 = window.scrollY;
  const step = (t: number) => {
    raf = 0; if (resting() || !hung.some(h => h.seen)) return;
    raf = requestAnimationFrame(step);
    if (t - last < (quiet() ? 31 : 9.5)) return;                                               // a screen faster than 100 Hz: every second picture will do
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016), s = t / 1000, y = window.scrollY, rush = Math.max(-60, Math.min(60, y - y0)); last = t; y0 = y;
    const gust = 0.5 + 0.5 * Math.sin(s * 0.31) * Math.sin(s * 0.13 + 2), air = breath();
    hung.forEach((h, i) => {
      if (!h.seen) return;
      const wind = (Math.sin(s * 0.9 + h.seed) + 0.5 * Math.sin(s * 2.3 + h.seed * 3)) * (1.6 + 3.4 * gust) * air, kick = rush * (i % 2 ? -1 : 1) * 0.9;
      h.v += ((-26 * h.a - (1.5 + 5 * (1 - air)) * h.v) / h.mass + (wind + kick) / h.mass) * dt; h.a += h.v * dt;
      // straight on the sheet, which has a layer of its own: a variable would make the browser restyle and repaint all that is written on it
      h.sway.style.transform = `rotate(${(h.tilt + h.a).toFixed(3)}deg)`;
    });
  };
  const go = () => { if (!raf) { last = performance.now(); y0 = window.scrollY; raf = requestAnimationFrame(step); } };
  const io = new IntersectionObserver(es => { for (const e of es) hung.find(h => h.el === e.target)!.seen = e.isIntersecting; go(); }, { rootMargin: '10% 0px' });
  hung.forEach(h => io.observe(h.el)); onReturn(go);
  // a passing hand sets it swinging
  hung.forEach(h => h.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') h.v += (e.offsetX < h.el.offsetWidth / 2 ? -1 : 1) * 5; }));
}
