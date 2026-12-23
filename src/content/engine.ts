/**
 * Fig. 1: the assistant deployed at Sonatrach, engraved as a works in five buildings. A question comes in at the
 * gate and leaves the workshop as a document. Wide screens see the whole works in one drawing; on phones each building
 * stands above the step that happens in it, so nothing has to be read at three pixels.
 */
const n1 = (v: number) => +v.toFixed(1);
const deg = Math.PI / 180;

/** Shared hatchings; kept apart from the drawings because only one kind is shown at a time. */
export const engravingDefs = `<svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
  <pattern id="e-hatch" width="4.6" height="4.6" patternUnits="userSpaceOnUse" patternTransform="rotate(42)"><path d="M0 0v5" stroke="#2a1d14" stroke-width=".9"/></pattern>
  <pattern id="e-cross" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0v4M0 0h4" stroke="#2a1d14" stroke-width=".95"/></pattern>
  <pattern id="e-brick" width="20" height="13" patternUnits="userSpaceOnUse"><path d="M0 .4h20M0 6.9h20M5 .4v6.5M15 6.9V13" stroke="#2a1d14" stroke-width=".8" fill="none"/></pattern>
  <pattern id="e-shingle" width="13" height="12" patternUnits="userSpaceOnUse"><path d="M0 .4h13M0 6.4h13M3 .4v6M9.6 6.4V12" stroke="#2a1d14" stroke-width=".85" fill="none"/><path d="M4 2v3M6 1.6v3M10 8v3M12 7.6v2.6" stroke="#2a1d14" stroke-width=".5"/></pattern>
  <pattern id="e-dusk" width="6" height="3.4" patternUnits="userSpaceOnUse"><path d="M0 .5h6" stroke="#2a1d14" stroke-width=".7"/></pattern>
  <pattern id="e-ground" width="22" height="16" patternUnits="userSpaceOnUse"><path d="M0 4l7-4M4 12l9-6M14 6l8-5M12 16l10-7M0 15l4-3" stroke="#2a1d14" stroke-width=".9"/></pattern>
</defs></svg>`;

/** Lines that round a cylinder: evenly spaced on its surface, so they crowd towards the edges, heavier in the shade. */
function drum(x: number, y: number, w: number, h: number, cap: number, n = 15): string {
  let light = '', heavy = '';
  for (let i = 1; i < n; i++) {
    const a = (-90 + (180 * i) / n) * deg, v = Math.sin(a), yy = n1(y + h / 2 + (v * h) / 2), ins = cap * (1 - Math.sqrt(Math.max(0, 1 - v * v)));
    if (v > -0.62 && v < -0.22) continue;                                                    // the highlight stays paper
    const s = `M${n1(x + ins + 2)} ${yy}H${n1(x + w - ins - 2)}`;
    if (v > 0.35) heavy += s; else light += s;
  }
  return `<path d="${light}" class="e-fine"/><path d="${heavy}" class="e-mid"/>`;
}
/* What repeats is one path, not one element each: a page has to carry every element, seen or not. */
const times = <T,>(list: T[], d: (v: T) => string) => list.map(d).join('');
/** A row of rivets: lines of no length with round ends. */
const rivets = (x0: number, x1: number, y: number, step: number) => `<path d="${Array.from({ length: Math.floor((x1 - x0) / step) + 1 }, (_, i) => `M${n1(x0 + i * step)} ${y}h.01`).join('')}" class="e-dots"/>`;
const ring = (x: number, y: number, r: number) => `M${n1(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0-${2 * r} 0z`;
const cap = (x: number, y: number, title: string, lines: string[], anchor = 'middle') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" class="e-t">${title}</text>${lines.map((l, i) => `<text x="${x}" y="${y + 24 + i * 21}" text-anchor="${anchor}" class="e-s">${l}</text>`).join('')}`;

/* Each building stands on y = 0 and is drawn upwards; x runs to the right from its left edge. What is drawn and what is written on it are kept
   apart: when another building has its turn, the drawing steps back and the words stay readable (engine.css). */
type Building = [drawn: string, written?: string];
const sign = (at: string, name: string, kind = 'e-sign') => `<text ${at} text-anchor="middle" class="${kind}">${name}</text>`;

function gate(): Building {
  const at = [0, 120], pier = times(at, x => `M${x}-150h30V0h-30z`);
  const piers = `<path d="${pier}" class="e-paper"/><path d="${pier}" fill="url(#e-brick)"/><path d="${times(at, x => `M${x + 19}-150h11V0h-11z`)}" fill="url(#e-hatch)"/><path d="${pier}" class="e-line"/>
    <path d="${times(at, x => `M${x - 5}-150h40v-9h-40z${ring(x + 15, -169, 9.5)}`)}" class="e-paper e-line"/><path d="${times(at, x => `M${x + 13}-161a9.5 9.5 0 0 0 11-8`)}" class="e-mid"/>`;
  const bars = Array.from({ length: 9 }, (_, i) => { const x = 37 + i * 9.5, t = -112 - 16 * Math.sin((i / 8) * Math.PI); return `M${n1(x)}-4V${n1(t)}M${n1(x - 2.6)} ${n1(t + 1)}l2.6-9 2.6 9z`; }).join('');
  return [`${piers}
    <path d="M30-184c30-28 60-28 90 0" class="e-line"/><path d="M30-177c30-28 60-28 90 0" class="e-fine"/><path d="M42-187v7M53-194v7M64-198v7M75-200v7M86-198v7M97-194v7M108-187v7" class="e-fine"/>
    <path d="${bars}" class="e-mid"/><path d="M30-100h90M30-18h90" class="e-line"/><path d="M75-112V-2" class="e-line"/>
    <g transform="translate(75-62)"><path d="M-9-4v-8a9 9 0 0 1 18 0v8" class="e-heavy"/><rect x="-15" y="-5" width="30" height="25" rx="3" class="e-paper e-line"/><path d="M-13 16h26M-13 13h26M-13 10h26" class="e-fine"/><circle cy="5" r="3" class="e-dot"/><path d="M0 5v8" class="e-heavy"/></g>`];
}

function office(): Building {
  const boards = Array.from({ length: 13 }, (_, i) => `M0 ${-8 - i * 8.4}h176`).join('');
  return [`<rect y="-116" width="176" height="116" class="e-paper"/><path d="${boards}" class="e-fine"/><rect y="-116" width="176" height="116" class="e-line"/>
    <path d="M136-138v-70h17v78" class="e-paper e-line"/><rect x="146" y="-206" width="7" height="72" fill="url(#e-hatch)"/><path d="M132-208h25" class="e-line"/><path d="M145-214c-9-12 7-18-2-32s9-16 1-30" class="e-smoke"/>
    <path d="M-14-112 88-186l102 74z" class="e-paper"/><path d="M-14-112 88-186l102 74z" fill="url(#e-shingle)"/><path d="M-14-112 88-186l102 74z" class="e-line"/><path d="M-18-112h212" class="e-heavy"/>
    <rect x="16" y="-108" width="144" height="26" class="e-paper e-line"/>
    <rect x="18" y="-72" width="76" height="46" class="e-paper e-line"/><rect x="18" y="-72" width="76" height="46" fill="url(#e-cross)" opacity=".72"/>
    <path d="M56-61a7.500 7.500 0 1 1 .1 0M42-26c0-18 4-27 14-27s14 9 14 27z" class="e-paper e-line"/><path d="M48-66h16" class="e-heavy"/>
    <path d="M12-26h88v6H12z" class="e-paper e-line"/><path d="M26-72v46M86-72v46" class="e-fine"/>
    <path d="M116-68h38V0h-38z" class="e-paper e-line"/><path d="M121-63h28v24h-28zM121-34h28v29h-28z" class="e-mid"/><path d="M121-63h28v24h-28zM121-34h28v29h-28z" fill="url(#e-hatch)" opacity=".6"/><circle cx="147" cy="-36" r="1.800" class="e-dot"/>
    <path d="M108 0v-5h54v5" class="e-line"/>`, sign('x="88" y="-88.500"', 'Open WebUI')];
}

function tower(): Building {
  const staves = Array.from({ length: 19 }, (_, i) => { const a = (-84 + i * 9.33) * deg, v = Math.sin(a); return v < -0.15 && v > -0.6 ? '' : `M${n1(84 + 62 * v)}-216v86`; }).join('');
  return [`<path d="M34-130 18 0M134-130l16 130M62-130l-6 130M106-130l6 130" class="e-heavy"/><path d="M28-84h112M23-42h122M34-130l106 46M134-130 28-84M28-84l117 42M140-84 23-42M23-42 150 0M145-42 18 0" class="e-mid"/>
    <path d="M84-130v44" class="e-pipe"/><path d="M66-88h36l-10 26H76z" class="e-paper e-line"/><path d="M69-82h30M71-76h26M73-70h22" class="e-fine"/><path d="M84-62V0" class="e-pipe"/>
    <rect x="22" y="-218" width="124" height="88" class="e-paper"/><path d="${staves}" class="e-fine"/><rect x="118" y="-218" width="28" height="88" fill="url(#e-hatch)" opacity=".8"/><rect x="22" y="-218" width="124" height="88" class="e-line"/>
    <path d="M20-204h128M20-144h128" class="e-heavy"/>${rivets(26, 142, -210, 9)}${rivets(26, 142, -137, 9)}
    <path d="M12-218 84-266l72 48z" class="e-paper"/><path d="M12-218 84-266l72 48z" fill="url(#e-shingle)"/><path d="M12-218 84-266l72 48z" class="e-line"/><path d="M84-266v-16M84-282h18l-5 5 5 5H84" class="e-line"/>
    <path d="M30-193h108v38H30zM44-54h80v24H44z" class="e-paper e-line"/>`, sign('x="84" y="-168"', 'pgvector') + sign('x="84" y="-36.500"', 'reranker', 'e-s')];
}

function hall(): Building {
  const W = 470, H = 214, bx = 54, bw = 362, by = -190, bh = 74;
  const at = [62, 154, 246, 338], wall = times(at, x => `M${x}-92h70v80h-70z`);
  const furnaces = `<path d="${wall}" class="e-paper"/><path d="${wall}" fill="url(#e-brick)"/><path d="${times(at, x => `M${x + 52}-92h18v80h-18z`)}" fill="url(#e-hatch)" opacity=".7"/><path d="${wall}" class="e-line"/>
      <path d="${times(at, x => `M${x + 14}-14v-26a21 21 0 0 1 42 0v26z`)}" class="e-dark"/><path d="${times(at, x => `M${x + 21}-16c1-10 5-11 5-20 6 4 6 9 9 9 2-3 1-7 0-11 7 3 13 12 14 22z`)}" class="e-fire"/>
      <path d="${times(at, x => `M${x + 1}-91h68v25h-68z`)}" class="e-paper e-line"/>
      <path d="${times(at, x => `M${x + 35}-92v-24`)}" class="e-pipe"/><path d="${times(at, x => `M${x + 27}-104h16`)}" class="e-line"/>`;
  const dial = [-150, -70, -30, -110, -55].map((a, i) => ({ x: bx + 42 + i * 69.5, a: a * deg })), tick = (x: number, t: number, r: number) => `${n1(x + r * Math.cos(t))} ${n1(-212 + r * Math.sin(t))}`;
  const dials = `<path d="${times(dial, ({ x }) => `M${x}-190v-8`)}" class="e-heavy"/><path d="${times(dial, ({ x }) => ring(x, -212, 15))}" class="e-paper e-line"/>
      <path d="${times(dial, ({ x }) => Array.from({ length: 7 }, (_, k) => { const t = (-210 + k * 40) * deg; return `M${tick(x, t, 11)}L${tick(x, t, 14)}`; }).join(''))}" class="e-fine"/><path d="${times(dial, ({ x, a }) => `M${x}-212L${tick(x, a, 10)}`)}" class="e-mid"/><path d="${times(dial, ({ x }) => ring(x, -212, 2))}" class="e-dot"/>`;
  return [`<rect y="${-H - 32}" width="${W}" height="${H + 32}" class="e-paper"/><rect y="${-H - 32}" width="${W}" height="${H + 32}" fill="url(#e-dusk)" opacity=".5"/>
    <path d="M-16-246 235-330l251 84z" class="e-paper"/><path d="M40-250 235-316l195 66z" fill="url(#e-dusk)" opacity=".5"/>
    <path d="M-16-246 235-330l251 84" class="e-roof"/><path d="M24-246h422M235-316v70M130-281l0 35M340-281v35M130-246l105-70M340-246 235-316M70-261l60 15M400-261l-60 15" class="e-mid"/>
    <path d="M364-288v-62h26v71" class="e-paper e-line"/><rect x="379" y="-350" width="11" height="66" fill="url(#e-hatch)"/><path d="M358-352h38v-7h-38z" class="e-paper e-line"/><path d="M377-366c-14-14 10-24-3-42s14-22 2-40" class="e-smoke"/>
    <path d="M176-306h118v44H176z" class="e-paper e-line"/>
    <rect x="0" y="-246" width="20" height="246" class="e-paper"/><rect x="0" y="-246" width="20" height="246" fill="url(#e-brick)"/><rect x="0" y="-246" width="20" height="246" class="e-line"/>
    <rect x="${W - 20}" y="-246" width="20" height="246" class="e-paper"/><rect x="${W - 20}" y="-246" width="20" height="246" fill="url(#e-brick)"/><rect x="${W - 20}" y="-246" width="20" height="246" fill="url(#e-hatch)" opacity=".7"/><rect x="${W - 20}" y="-246" width="20" height="246" class="e-line"/>
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="34" class="e-paper"/>${drum(bx, by, bw, bh, 34)}<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="34" class="e-line"/>
    <path d="M${bx + 34} ${by}v${bh}M${bx + bw - 34} ${by}v${bh}" class="e-line"/>${rivets(bx + 44, bx + bw - 44, by + 6, 12)}${rivets(bx + 44, bx + bw - 44, by + bh - 6, 12)}
    <rect x="${bx + 52}" y="${by + 21}" width="${bw - 104}" height="33" class="e-paper e-line"/>
    ${dials}
    ${furnaces}
    <path d="M24-7h422" class="e-pipe"/><path d="${times([42, 144, 236, 328, 428], x => `M${x - 6}-12h12v11h-12z`)}" class="e-paper e-line"/>`,
  sign('x="235" y="-273"', 'vLLM', 'e-big') + sign(`x="${bx + bw / 2}" y="${by + 45}"`, 'Qwen3.5-122B-A10B', 'e-sign e-sign--l') + times(at, x => sign(`x="${x + 35}" y="-72"`, 'H200', 'e-sign e-sign--l'))];
}

function workshop(): Building {
  const sheets = [[116, -96, -4, 'Word'], [162, -92, 4, 'PDF'], [117, -34, 3, 'Slides'], [163, -30, -3, 'Excel']] as const, lies = (x: number, y: number, r: number) => `transform="translate(${x} ${y}) rotate(${r})"`;
  const sheet = (x: number, y: number, r: number) => `<g ${lies(x, y, r)}><path d="M-22.500-27h32l13 12v43h-45z" class="e-paper e-line"/><path d="M9.500-27v12h13" class="e-mid"/><path d="M-16 6h32M-16 13h32M-16 20h24" class="e-fine"/></g>`;
  return [`<path d="M0 0v-132L96-176l96 44V0z" class="e-paper"/><path d="M0-132 96-176l96 44" class="e-roof"/><path d="M8-128V0M184-128V0" class="e-line"/><rect x="8" y="-128" width="176" height="128" fill="url(#e-dusk)" opacity=".42"/><path d="M0-132h192" class="e-mid"/>
    <path d="M18-64h72v8H18zM26-56V0M82-56V0" class="e-paper e-line"/><path d="M32-64v-40h44v40" class="e-paper e-line"/><path d="M38-104v-12h32v12M54-116v-14M36-130h36" class="e-line"/><path d="M32-88h44M32-80h44M32-72h44" class="e-mid"/><rect x="62" y="-104" width="14" height="40" fill="url(#e-hatch)"/>
    <circle cx="54" cy="-130" r="4" class="e-dot"/><path d="M90-60c14 0 18 6 30 6" class="e-line"/>
    ${sheets.map(([x, y, r]) => sheet(x, y, r)).join('')}`, sheets.map(([x, y, r, name]) => sign(`${lies(x, y, r)} y="-2"`, name, 'e-sign e-sign--xs')).join('')];
}

/**
 * The flywheel at the end of the engine hall. It lies on the drawing as a picture of its own, which the graphics card can turn: as a part
 * of the drawing, every step of it had the whole engraving laid out and painted again. x, y: where the hall stands in a drawing w by h.
 */
const flywheel = (x: number, y: number, w: number, h: number, s = 1) => {
  const spokes = Array.from({ length: 6 }, (_, i) => `M0 0L${n1(33 * Math.cos(i * 60 * deg))} ${n1(33 * Math.sin(i * 60 * deg))}`).join(''), pc = (v: number) => `${+(v * 100).toFixed(3)}%`;
  return `<svg class="e-draw e-wheel" data-part="4" viewBox="-36 -36 72 72" style="left:${pc((x + (432 - 36) * s) / w)};top:${pc((y - (152 + 36) * s) / h)};width:${pc(72 * s / w)}" aria-hidden="true" focusable="false"><circle r="33" class="e-heavy e-clear"/><circle r="27" class="e-fine e-clear"/><path d="${spokes}" class="e-line"/><circle r="6" class="e-paper e-line"/></svg>`;
};
const words = (n: number, body: string) => `<g class="e-read" data-part="${n}">${body}</g>`;
const part = (n: number, x: number, y: number, [drawn, written]: Building, s = 1) => `<g transform="translate(${x} ${y})${s === 1 ? '' : ` scale(${s})`}"><g id="works-${n}"><g class="e-draw" data-part="${n}">${drawn}</g>${written ? words(n, written) : ''}</g></g>`;
const flow = (n: number, d: string) => `<path d="${d}" class="e-flow" data-part="${n}"/>`;
const TITLE = 'Fig. 1. The assistant deployed at Sonatrach, drawn as a works in five buildings';
const DESC = 'From left to right: a gate with a padlock, Keycloak and LDAP single sign-on; a front office, the customised Open WebUI; a water tower, hybrid retrieval with PostgreSQL and pgvector, BM25 and BGE-M3, filtered by a reranker; an engine hall, where a vLLM boiler named Qwen3.5-122B-A10B is heated by four NVIDIA H200 furnaces on a PCIe rail with no NVLink bridge; and a workshop where tool calls produce Word, PDF, PowerPoint and Excel files.';

export function engineWide(): string {
  const G = 384;
  return `<div class="drawn"><svg class="fig fig--engine fig--wide" viewBox="0 0 1240 520" role="img" aria-labelledby="fig1-t fig1-d"><title id="fig1-t">${TITLE}</title><desc id="fig1-d">${DESC}</desc>
    <rect x="0" y="${G}" width="1240" height="26" fill="url(#e-ground)" opacity=".7"/><path d="M0 ${G}H1240" class="e-heavy"/>
    ${part(1, 14, G, gate())}${part(2, 212, G, office())}${part(3, 420, G, tower())}${part(4, 610, G, hall())}${part(5, 1108, G, workshop(), 0.68)}
    ${flow(1, `M4 ${G - 6}H188`)}${flow(2, `M188 ${G - 6}H300`)}${flow(3, `M388 ${G - 10}H504V${G - 40}`)}${flow(4, `M504 ${G - 6}H596V${G - 154}H664`)}${flow(5, `M1026 ${G - 154}H1092V${G - 8}H1122`)}
    ${words(1, cap(89, 440, 'Single sign-on', ['Keycloak, LDAP', 'OpenID Connect']))}${words(2, cap(300, 440, 'Front office', ['Open WebUI,', 'customised']))}${words(3, cap(504, 440, 'Hybrid retrieval', ['PostgreSQL + pgvector', 'BGE-M3, BM25, reranker']))}
    ${words(4, cap(845, 440, 'Four NVIDIA H200 on PCIe, no NVLink bridge', ['Tensor parallelism across four cards, expert parallelism', 'FP8 KV cache, prefix caching, tool calling']))}${words(5, cap(1172, 440, 'Workshop', ['Jupyter, FastAPI', 'OfficeCLI via mcpo']))}
  </svg>${flywheel(610, G, 1240, 520)}</div>`;
}

/** The same five buildings one by one, each on its own ground, for the steps of the story on phones: the very drawings of the wide one. */
export function enginePart(step: number): string {
  const [width, scale, height] = ([[150, 1, 208], [176, 1, 250], [178, 1, 262], [470, 0.72, 286], [192, 1, 184]] as const)[step];
  const x = (344 - width * scale) / 2;
  return `<div class="drawn works__part"><svg class="fig fig--engine" viewBox="0 0 344 ${height + 16}" aria-hidden="true" focusable="false"><rect y="${height}" width="344" height="16" fill="url(#e-ground)" opacity=".7"/><path d="M0 ${height}H344" class="e-heavy"/><use href="#works-${step + 1}" transform="translate(${n1(x)} ${height}) scale(${scale})"/></svg>${step === 3 ? flywheel(x, height, 344, height + 16, scale) : ''}</div>`;
}
