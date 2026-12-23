/**
 * Two drawings made in code (SVG strings): the suits on the cards and the survey map of the GSM report.
 */

/* ---------------------------------------------------------------- */
/* Suits and small engraved icons                                   */
/* ---------------------------------------------------------------- */

/** After the first point every step is relative, so an outline can be moved, shrunk and stood on its head by its numbers alone. */
const SUITS: Record<string, string> = {
  spade: 'M50 6c-12 22-40 36-40 58c0 13 10 22 22 22c7 0 12-3 15-7c-1 8-5 14-12 18h30c-7-4-11-10-12-18c3 4 8 7 15 7c12 0 22-9 22-22c0-22-28-36-40-58z',
  heart: 'M50 92c-14-16-42-34-42-58c0-14 11-24 24-24c9 0 15 5 18 12c3-7 9-12 18-12c13 0 24 10 24 24c0 24-28 42-42 58z',
  diamond: 'M50 4l36 46l-36 46l-36-46z',
  club: 'M50 8a17 17 0 0 0-16 23a17 17 0 1 0 10 32c-1 10-5 17-13 25h38c-8-8-12-15-13-25a17 17 0 1 0 10-32a17 17 0 0 0-16-23z',
};

export function suitSymbol(suit: string, cls = ''): string {
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="${SUITS[suit]}" fill="currentColor"/></svg>`;
}

/** All the pips of a card in one outline. Their places in tenths of the printed area, which is 270 by 560; the lower half stands on its head. */
export function pipsSVG(suit: string, places: [number, number][]): string {
  const [first, ...steps] = SUITS[suit].match(/[a-zA-Z][^a-zA-Z]*/g)!, numbers = (t: string) => (t.match(/-?[\d.]+/g) ?? []).map(Number), [x0, y0] = numbers(first);
  const d = places.map(([x, y]) => {
    const s = (y > 5 ? -1 : 1) * 0.729, n = (v: number) => String(+v.toFixed(2));
    return `M${n(x * 27 + (x0 - 50) * s)} ${n(y * 56 + (y0 - 50) * s)}` + steps.map(t => t[0] + numbers(t).map((v, i) => t[0] !== 'a' ? n(v * s) : i < 2 ? n(Math.abs(v * s)) : i < 5 ? String(v) : n(v * s)).join(' ').replace(/ -/g, '-')).join('');
  }).join('');
  return `<svg class="card__pips" viewBox="0 0 270 560" aria-hidden="true" focusable="false"><path d="${d}" fill="currentColor"/></svg>`;
}

/* ---------------------------------------------------------------- */
/* Fig. 2: hexagonal survey (synthetic illustration)                */
/* ---------------------------------------------------------------- */

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bivariate palette, frequency (x) × duration (y), tinted to inks of the period. */
const BIV = [
  ['#e8dcc2', '#9fb0b8', '#4f6a80'],
  ['#d8a77c', '#9c8c74', '#3f5566'],
  ['#b4552f', '#7c4630', '#2b231e'],
];

export function hexSurveySVG(): string {
  const rnd = mulberry32(2026);
  // smooth blobs as "hotspots": sum of gaussians
  const spots = Array.from({ length: 9 }, () => ({ x: 0.12 + rnd() * 0.76, y: 0.12 + rnd() * 0.76, s: 0.05 + rnd() * 0.09, f: rnd(), d: rnd() }));
  const r = 15, w = Math.sqrt(3) * r, h = 1.5 * r;
  const W = 560, H = 380;
  const cell = 'v13.8l-11.95 6.9-11.95-6.9v-13.8l11.95-6.9z', cells = new Map<string, string>();      // one outline for each ink, not one element for each cell
  for (let row = 0; row * h < H + r; row++) {
    for (let col = 0; col * w < W + w; col++) {
      const cx = col * w + (row % 2 ? w / 2 : 0) + 8;
      const cy = row * h + 10;
      const u = cx / W, v = cy / H;
      // country-ish mask: irregular blob
      const mask = 1 - Math.hypot((u - 0.5) * 1.25, (v - 0.52) * 1.5) + 0.12 * Math.sin(u * 9 + v * 4) + 0.08 * Math.cos(v * 11);
      if (mask < 0.38) continue;
      let f = 0, d = 0;
      for (const s of spots) {
        const g = Math.exp(-((u - s.x) ** 2 + (v - s.y) ** 2) / (2 * s.s * s.s));
        f += g * (0.4 + s.f); d += g * (0.3 + s.d);
      }
      f = Math.min(2, Math.floor(f * 1.25 + rnd() * 0.45));
      d = Math.min(2, Math.floor(d * 1.15 + rnd() * 0.45));
      const unobserved = rnd() < 0.08 && f === 0;
      const ink = unobserved ? 'url(#nodata)' : BIV[d][f];
      cells.set(ink, `${cells.get(ink) ?? ''}M${+(cx + 11.95).toFixed(1)} ${+(cy - 6.9).toFixed(1)}${cell}`);
    }
  }
  return `
<svg class="fig fig--hex" viewBox="0 0 640 400" role="img" aria-labelledby="fig2-t fig2-d">
  <title id="fig2-t">Fig. 2: how the dead-zone map encodes frequency and duration</title>
  <desc id="fig2-d">A synthetic illustration, not real data: hexagonal cells coloured on a three-by-three bivariate scale, blue for more frequent drops and rust for longer drops, with hatched cells for areas never observed.</desc>
  <defs>
    <pattern id="nodata" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="#efe6d2"/><path d="M0 0v6" stroke="#8a7a62" stroke-width="1"/>
    </pattern>
  </defs>
  ${[...cells].map(([ink, d]) => `<path d="${d}" fill="${ink}" class="hexl"/>`).join('')}
  <g transform="translate(586 74)">
    <circle r="34" class="thin"/><circle r="26" class="thin"/>
    <path d="M0-44 7-7 0 0-7-7zM0 44 7 7 0 0-7 7z" class="rosefill"/>
    <path d="M-44 0-7-6 0 0-7 6zM44 0 7-6 0 0 7 6z" class="rosefill2"/>
    <text y="-50" text-anchor="middle" class="micro">N</text>
  </g>
</svg>`;
}

/** The map's key, outside the drawing so that its words keep reading size on a phone. */
export function hexSurveyKey(): string {
  const cells = BIV.map((row, d) => row.map((c, f) => `<rect x="${12 + f * 20}" y="${42 - d * 20}" width="19" height="19" fill="${c}"/>`).join('')).join('');
  return `<div class="survey__key"><svg viewBox="0 0 76 76" aria-hidden="true" focusable="false">${cells}<path d="M6 62V6M2.500 11 6 4l3.500 7M12 69h58M65 65.500l7 3.500-7 3.500" class="axis"/></svg>
    <ul><li>Up, towards rust: drops last longer</li><li>Right, towards blue: they come more often</li><li><svg viewBox="0 0 26 16" aria-hidden="true" focusable="false"><rect width="26" height="16" fill="url(#nodata)"/></svg> Hatched: never observed</li></ul></div>`;
}
