// Composes and "prints" the wanted poster: an original two-ink letterpress design around the owner's engraved portrait.
// Every line of text is a verified fact from src/content/facts.ts.
//   src/assets/poster/ink.avif     R = black ink, G = red ink (used by the 3D poster, scene/poster.ts); ink.webp for browsers without AVIF
// The finished sheet on paper, for the page without WebGL and for the close look, is photographed from the 3D poster itself: tools/print.mjs.
// Usage: .venv/Scripts/python tools/engrave.py assets-src/cv_photo_6.png tests/out/portrait.png && node tools/poster.mjs
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const W = 2048, H = 2944, OUT = 'src/assets/poster';
fs.mkdirSync(OUT, { recursive: true });
const f = p => pathToFileURL(`node_modules/${p}`).href;
const fist = fs.readFileSync('src/assets/poster/fist.svg', 'utf8').match(/ d="([^"]+)"/)[1];                 // the pointing hand, shared with the page
const portrait = `data:image/png;base64,${fs.readFileSync('tests/out/portrait.png').toString('base64')}`;

/** An engraver's corner flourish: a few spirals of parallel strokes. */
const spiral = (x, y, r, a0, turns, dir, w) => { let d = ''; const n = 90; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + dir * t * turns * Math.PI * 2, q = r * Math.pow(1 - t, 0.85); d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; } return `<path d="${d}" stroke-width="${w}"/>`; };
const corner = () => `<g fill="none" stroke="#fff" stroke-linecap="round">${spiral(92, 92, 84, Math.PI, 1.6, 1, 9)}${spiral(92, 92, 68, Math.PI, 1.3, 1, 3)}${spiral(236, 60, 46, Math.PI / 2, 1.3, -1, 6)}${spiral(60, 236, 46, 0, 1.3, 1, 6)}
  <path d="M176 30 C280 6 360 70 468 34 M30 176 C6 280 70 360 34 468" stroke-width="6"/><path d="M190 48 C290 30 360 86 440 58 M48 190 C30 290 86 360 58 440" stroke-width="2.5"/>
  ${Array.from({ length: 9 }, (_, i) => `<path d="M${300 + i * 17} ${38 + Math.sin(i / 2.2) * 9} l7 ${20 - i * 1.6}" stroke-width="3"/><path d="M${38 + Math.sin(i / 2.2) * 9} ${300 + i * 17} l${20 - i * 1.6} 7" stroke-width="3"/>`).join('')}</g><circle cx="92" cy="92" r="11" fill="#fff"/>`;
const rosette = (cx, cy, R, k, n = 5) => Array.from({ length: n }, (_, j) => { let d = ''; for (let i = 0; i <= 360; i++) { const a = i / 180 * Math.PI, r = R * (0.74 + 0.05 * j) + R * 0.11 * Math.sin(k * a + j * 0.7); d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`; } return `<path d="${d}Z" fill="none" stroke="#fff" stroke-width="2.6"/>`; }).join('');
const star = (cx, cy, r) => `<path fill="#fff" d="M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.42 : r; return `${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z"/>`;

/** Shaded wood-type: solid face, inline, and a hatched drop shade like engraved lettering. */
const wood = (id, text, x, y, size, len, inline = true) => `
  <text class="wd" x="${x + size * 0.035}" y="${y + size * 0.035}" font-size="${size}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="url(#shade)" stroke="url(#shade)" stroke-width="${size * 0.028}">${text}</text>
  <text class="wd" x="${x}" y="${y}" font-size="${size}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="#000" stroke="#000" stroke-width="${size * 0.045}">${text}</text>
  <text class="wd" x="${x}" y="${y}" font-size="${size}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="#fff">${text}</text>
  ${inline ? `<text class="wd" x="${x}" y="${y}" font-size="${size}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="none" stroke="#000" stroke-width="${size * 0.008}" clip-path="url(#band-${id})">${text}</text>` : ''}`;

const cart = (x, y, w, h, big, l1, l2, red) => `<g class="${red ? 'red' : 'blk'}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#fff" stroke-width="7"/><rect x="${x + 13}" y="${y + 13}" width="${w - 26}" height="${h - 26}" fill="none" stroke="#fff" stroke-width="2.5"/></g>
  <g class="${red ? 'red' : 'blk'}">${rosette(x + w / 2, y + 128, 104, 14)}<circle cx="${x + w / 2}" cy="${y + 128}" r="78" fill="#fff"/><text class="wd" x="${x + w / 2}" y="${y + 149}" font-size="58" text-anchor="middle" fill="#000">${big}</text></g>
  <g class="blk"><text class="lg" x="${x + w / 2}" y="${y + 314}" font-size="82" text-anchor="middle" fill="#fff" letter-spacing="1">${l1}</text>
  ${l2.map((t, i) => `<text class="lg" x="${x + w / 2}" y="${y + 378 + i * 58}" font-size="56" text-anchor="middle" fill="#fff" letter-spacing=".6">${t}</text>`).join('')}</g>`;

const PX = 536, PY = 800, PW = 976, PH = 1243;       // the portrait's window
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <pattern id="shade" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="9" height="9" fill="#000"/><rect width="9" height="4.6" fill="#fff"/></pattern>
  <pattern id="tint" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="2.2" fill="#fff"/></pattern>
  <g id="corner">${corner()}</g>
  <clipPath id="win"><path d="M${PX} ${PY + 210} Q${PX} ${PY} ${PX + PW / 2} ${PY} T${PX + PW} ${PY + 210} V${PY + PH} H${PX} Z"/></clipPath>
</defs>
<rect width="${W}" height="${H}" fill="#000"/>
<g class="blk">
  <rect x="86" y="86" width="${W - 172}" height="${H - 172}" fill="none" stroke="#fff" stroke-width="16"/>
  <rect x="112" y="112" width="${W - 224}" height="${H - 224}" fill="none" stroke="#fff" stroke-width="4"/>
  ${[[128, 128, ''], [W - 128, 128, 'scale(-1 1)'], [128, H - 128, 'scale(1 -1)'], [W - 128, H - 128, 'scale(-1 -1)']].map(([x, y, t]) => `<use href="#corner" transform="translate(${x} ${y}) ${t} scale(.62)"/>`).join('')}
  <text class="nr it" x="${W / 2}" y="222" font-size="58" text-anchor="middle" fill="#fff">Algiers, December 2026</text>
  ${star(W / 2 - 420, 203, 24)}${star(W / 2 + 420, 203, 24)}
</g>
<g class="red">${wood('w', 'WANTED', 176, 596, 372, W - 352, false)}</g>
<g class="blk">
  <rect x="190" y="652" width="${W - 380}" height="92" fill="#fff"/>
  <text class="lg" x="${W / 2}" y="722" font-size="80" text-anchor="middle" fill="#000" letter-spacing="7">FOR SERVING LARGE LANGUAGE MODELS ON H200 GPUS</text>
  <path d="M${PX - 26} ${PY + 210} Q${PX - 26} ${PY - 30} ${PX + PW / 2} ${PY - 30} T${PX + PW + 26} ${PY + 210} V${PY + PH + 26} H${PX - 26} Z" fill="none" stroke="#fff" stroke-width="12"/>
  <path d="M${PX - 8} ${PY + 210} Q${PX - 8} ${PY - 10} ${PX + PW / 2} ${PY - 10} T${PX + PW + 8} ${PY + 210} V${PY + PH + 8} H${PX - 8} Z" fill="none" stroke="#fff" stroke-width="4"/>
  <image href="${portrait}" x="${PX}" y="${PY}" width="${PW}" height="${PH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#win)"/>
</g>
${cart(160, 1010, 322, 470, '1st', 'HAICK 2026', ['out of 11 teams', 'with BlackWater'], true)}
${cart(W - 482, 1010, 322, 470, '2nd', 'EXAI 2026', ['out of 22 teams', 'as team lead'], false)}
<g class="blk">
  <text class="nr it" x="321" y="1590" font-size="42" text-anchor="middle" fill="#fff">Last seen</text><text class="lg" x="321" y="1662" font-size="66" text-anchor="middle" fill="#fff" letter-spacing="2">OUED SMAR</text>
  <text class="nr it" x="${W - 321}" y="1590" font-size="42" text-anchor="middle" fill="#fff">Rides with</text><text class="lg" x="${W - 321}" y="1662" font-size="66" text-anchor="middle" fill="#fff" letter-spacing="2">BLACKWATER</text>
  <path d="M196 1712 h250 M${W - 446} 1712 h250" stroke="#fff" stroke-width="4"/>
  <text class="nr it" x="321" y="1782" font-size="42" text-anchor="middle" fill="#fff">Studies at</text><text class="lg" x="321" y="1854" font-size="66" text-anchor="middle" fill="#fff" letter-spacing="2">ESI ALGIERS</text>
  <text class="nr it" x="${W - 321}" y="1782" font-size="42" text-anchor="middle" fill="#fff">Known trade</text><text class="lg" x="${W - 321}" y="1854" font-size="66" text-anchor="middle" fill="#fff" letter-spacing="2">AI ENGINEERING</text>
  <text class="lg" x="${W / 2}" y="2292" font-size="236" text-anchor="middle" fill="#fff" textLength="${W - 380}" lengthAdjust="spacingAndGlyphs">BELGUENBOUR MOHAMED WASSIM</text>
  <path d="M190 2344 H${W - 190} M190 2356 H${W - 190}" stroke="#fff" stroke-width="5"/>
  <text class="nr it" x="${W / 2}" y="2434" font-size="60" text-anchor="middle" fill="#fff">Fourth-year engineering student. Co-deployed a</text>
  <text class="nr it" x="${W / 2}" y="2506" font-size="60" text-anchor="middle" fill="#fff">122-billion-parameter model on four H200s at Sonatrach.</text>
</g>
<g class="red">${wood('r', 'REWARD', 330, 2728, 168, 680)}</g>
<g class="blk"><text class="nr it" x="1072" y="2650" font-size="84" fill="#fff">your hardest</text><text class="nr it" x="1072" y="2730" font-size="84" fill="#fff">problem</text>
  <g transform="translate(1570 2599) scale(1.12)"><path fill="#fff" d="${fist}"/><path fill="none" stroke="#000" stroke-width="2.6" d="M0 28h42M0 39h42M0 50h42M0 61h42M0 72h42M0 83h42M0 93h42M150 36.5h64M158 32.3h46M70 88c8 2 14 5 21 7M70 82c6 1.5 11 3 17 5.5M70 76c5 1 8 2 13 3.5M172 50.5c8-1 13 1 13 4M103 62c3-7 8-11 14-13"/></g></g>
</svg>`;
const html = `<style>
@font-face{font-family:LG;src:url(${f('@fontsource-variable/league-gothic/files/league-gothic-latin-wdth-normal.woff2')});font-stretch:75% 100%}
@font-face{font-family:NR;src:url(${f('@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2')});font-weight:200 800}
@font-face{font-family:NR;font-style:italic;src:url(${f('@fontsource-variable/newsreader/files/newsreader-latin-wght-italic.woff2')});font-weight:200 800}
@font-face{font-family:HW;src:url(${f('@fontsource/holtwood-one-sc/files/holtwood-one-sc-latin-400-normal.woff2')})}
*{margin:0}body{background:#000}.wd{font-family:HW}.lg{font-family:LG}.nr{font-family:NR;font-weight:560}.it{font-style:italic}
.only-red .blk,.only-blk .red{display:none}</style><body>${svg}</body>`;
fs.writeFileSync('tests/out/poster.html', html);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.goto(pathToFileURL('tests/out/poster.html').href); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
const plate = async cls => { await page.evaluate(c => { document.body.className = c; }, cls); return sharp(await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H } })).greyscale().raw().toBuffer(); };
const K = await plate('only-blk'), R = await plate('only-red');
await browser.close();

/* The press. Ink squeezed out to the rim of every letter leaves the rim darkest; broad solids take the paper's tooth and
   show pits where the roller ran dry; small type prints whole. The red plate lies a hair out of register. */
const rnd = (() => { let s = 90210; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const one = s => s.toColourspace('b-w').raw().toBuffer(), of = b => sharp(b, { raw: { width: W, height: H, channels: 1 } });
const field = async (w, h, blur) => { const b = Buffer.alloc(w * h); for (let i = 0; i < b.length; i++) b[i] = rnd() * 255; let s = sharp(b, { raw: { width: w, height: h, channels: 1 } }).resize(W, H, { fit: 'fill', kernel: 'cubic' }); if (blur) s = s.blur(blur); return one(s.normalise()); };
const [cloud, tooth, pit, ...soft] = await Promise.all([field(9, 13, 40), field(410, 589, 0), field(820, 1178, 0.8), ...[K, R].flatMap(p => [one(of(p).blur(3)), one(of(p).blur(16))])]);
if ([cloud, tooth, pit, ...soft].some(b => b.length !== W * H)) throw new Error('a plate has more than one channel');
const out = Buffer.alloc(W * H * 3), sh = 5 * W + 4;                                     // register: 4 px right, 5 down
const lay = (p, near, wide, i) => {
  const body = wide[i] / 255, rim = Math.max(0, 1 - near[i] / 255), dry = 0.35 + 1.3 * Math.max(0, cloud[i] / 255 - 0.45);
  const bare = Math.max(0, pit[i] / 255 * 0.62 + tooth[i] / 255 * 0.38 - (0.82 - 0.09 * dry * body)) * 9 * body * body;       // only where there is a broad face of ink to break
  return p[i] / 255 * (0.95 - 0.10 * body * (tooth[i] / 255) + 0.12 * rim) * Math.max(0.2, 1 - bare);
};
for (let i = 0; i < W * H; i++) { const j = Math.max(0, i - sh); out[i * 3] = Math.min(255, lay(K, soft[0], soft[1], i) * 268); out[i * 3 + 1] = Math.min(255, lay(R, soft[2], soft[3], j) * 262); }
const ink = () => sharp(out, { raw: { width: W, height: H, channels: 3 } });
await Promise.all([
  ink().avif({ quality: 58, chromaSubsampling: '4:4:4', effort: 6 }).toFile(`${OUT}/ink.avif`),
  ink().resize(1024, 1472).avif({ quality: 58, chromaSubsampling: '4:4:4', effort: 6 }).toFile(`${OUT}/ink-s.avif`),
  ink().resize(1536, 2208).webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(`${OUT}/ink.webp`),
]);
console.log(fs.readdirSync(OUT).map(n => `${n} ${(fs.statSync(`${OUT}/${n}`).size / 1024) | 0} kB`).join(', '));
