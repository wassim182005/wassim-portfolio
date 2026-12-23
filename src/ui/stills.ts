/**
 * Stills of the ride (tools/stills.mjs), one per chapter. They hold the first frame while the 3D world loads,
 * and they are the landscape, cross-fading with the hour, wherever WebGL is not available. Each is fetched only
 * when the story comes near it; until it arrives, a gradient in its own colours stands in.
 */
const urls = import.meta.glob<string>('../assets/stills/*', { eager: true, query: '?url', import: 'default' });
type Kind = 'wide' | 'mid' | 'tall';
const url = (kind: Kind, i: number, type: string) => urls[`../assets/stills/${kind}-${i}.${type}`];

/** Hour of each still, then its average colours: top of the sky, middle, horizon, ground. */
const HOURS: [number, string, string, string, string][] = [
  [0, '#35425b', '#ac8473', '#a4765c', '#7a4f3a'],
  [0.152, '#90a2ba', '#b3b2b7', '#a1856c', '#c39460'],
  [0.3, '#7594b3', '#9c9b9e', '#dba059', '#e9ae64'],
  [0.45, '#6b8aae', '#939ca6', '#e1b57d', '#e1ac68'],
  [0.59, '#99a298', '#a79175', '#94653a', '#b5783f'],
  [0.761, '#da8b5f', '#eea75d', '#da954f', '#944d2d'],
  [0.88, '#325b79', '#586478', '#785d5a', '#3a292c'],
  [1, '#0f1627', '#0e1629', '#231b25', '#36262a'],
];
const VARS = ['--sky-top', '--sky-mid', '--sky-low', '--sky-ground'];
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, f: number) => `rgb(${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * f)).join(',')})`;

/** Which two stills a story time lies between, and how far the second has faded in. */
export function blend(p: number): { i: number; f: number } {
  let i = 0;
  while (i < HOURS.length - 2 && p >= HOURS[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, ((p - HOURS[i][0]) / (HOURS[i + 1][0] - HOURS[i][0]) - 0.3) / 0.4));
  return { i, f: t * t * (3 - 2 * t) };
}

export class Stills {
  private imgs: (HTMLImageElement | undefined)[] = [];
  /** Which framing fits the window; index.html asks the same for the opening. A phone is told by its width: its own bars change its proportions. */
  private mid = matchMedia('(min-width: 600px) and (max-aspect-ratio: 1)');
  private tall = matchMedia('(max-aspect-ratio: 3/4)');

  /** `host` holds the opening still, already in the page. */
  constructor(private host: HTMLElement) {
    this.imgs[0] = host.querySelector('img') ?? undefined;
    for (const q of [this.mid, this.tall]) q.addEventListener('change', () => this.imgs.forEach((im, i) => { if (im && i) im.src = url(this.kind(), i, this.type()); }));
  }
  private kind(): Kind { return this.mid.matches ? 'mid' : this.tall.matches ? 'tall' : 'wide'; }
  /** The opening still is offered in both formats; what the browser took there, it gets for the others. */
  private type() { return /\.webp/.test(this.imgs[0]?.currentSrc ?? '') ? 'webp' : 'avif'; }

  show(p: number) {
    const { i, f } = blend(p), a = HOURS[i], b = HOURS[i + 1];
    VARS.forEach((n, k) => this.host.style.setProperty(n, mix(a[k + 1] as string, b[k + 1] as string, f)));
    if (i) this.need(i);
    if (f > 0) this.need(i + 1);
    this.imgs.forEach((im, k) => { if (im) im.style.opacity = k === i ? '1' : k === i + 1 ? f.toFixed(3) : '0'; });
  }

  private need(i: number) {
    if (this.imgs[i]) return;
    const im = new Image();
    im.className = 'still'; im.alt = ''; im.decoding = 'async'; im.src = url(this.kind(), i, this.type());
    this.imgs[i] = im;
    const next = this.imgs.slice(i + 1).find(Boolean);                 // later hours lie on top
    if (next) next.before(im); else this.host.append(im);
  }
}
