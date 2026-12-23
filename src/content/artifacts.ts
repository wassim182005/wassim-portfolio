/**
 * Chapter II: what each smaller job left behind, drawn as the thing it was. A blueprint for the portal, a page of
 * school paper for the quiz, a railway timetable for the client project, a rosette for the hackathon, a kraft
 * card for the agents, a CCTV print for the detector. Original drawings, in code.
 */
const deg = Math.PI / 180;
const n1 = (v: number) => +v.toFixed(1);
const hidden = 'aria-hidden="true" focusable="false"';
/* What repeats is one path, not one element each: a page has to carry every element, seen or not. */
const ring = (x: number, y: number, r: number) => `M${n1(x - r)} ${n1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0-${2 * r} 0z`;

/** A wooden clothes-peg, seen from the front. The first one on the line is drawn, the others are pictures of it. */
export const pegSVG = (first: boolean) => `<svg class="peg__clip" viewBox="0 0 22 62" ${hidden}>${first ? `<g id="clip">
  <path d="M3 2h7l1 24-2 34H4L2 26z" fill="#c89a62"/><path d="M12 2h7l1 24-2 34h-5l-2-34z" fill="#b98750"/>
  <path d="M3 2h2.4L4.6 26 6 60H4L2 26z" fill="#e3bd87"/><path d="M16.6 2H19l1 24-2 34h-2l1.6-34z" fill="#8a5f34"/>
  <rect x="1" y="22" width="20" height="5" rx="2.5" fill="#6b6a66"/><path d="M2 23.4h18" stroke="#b9b8b2" stroke-width="1"/>
  <path d="M6 8v9M6.6 33v18M15.6 9v7M15 34v15" stroke="#7d5327" stroke-width=".7" opacity=".55"/></g>` : '<use href="#clip"/>'}</svg>`;

/** The portal: one horseshoe gate, and every internal application behind it. */
export function portalSVG(): string {
  const cx = 170, cy = 92, r = 50, spring = cy + 30, half = Math.sqrt(r * r - 30 * 30);
  const stones = Array.from({ length: 17 }, (_, i) => {
    const a = (-217 + i * (254 / 16)) * deg;
    return `M${n1(cx + r * Math.cos(a))} ${n1(cy + r * Math.sin(a))}L${n1(cx + 64 * Math.cos(a))} ${n1(cy + 64 * Math.sin(a))}`;
  }).join('');
  const doors = ([[72, [150, 190]], [104, [134, 170, 206]], [142, [148, 192]], [174, [148, 192]]] as [number, number[]][]).flatMap(([y, xs]) => xs.map(x => [x, y])), every = (d: (x: number, y: number) => string) => doors.map(([x, y]) => d(x, y)).join('');
  const merlons = (x0: number, n: number) => Array.from({ length: n }, (_, i) => `M${x0 + i * 15} 66v-11h8v11`).join('');
  return `<svg class="art art--portal" viewBox="0 0 340 226" ${hidden}>
    <g class="fine">
      <path d="M170 8v204M40 ${spring}h260M170 ${cy}m-6 0h12" stroke-dasharray="9 3 2 3"/><circle cx="${cx}" cy="${cy}" r="70" stroke-dasharray="3 4"/>
      <path d="M12 66H84M256 66H328M12 90H84M256 90H328M12 114H84M256 114H328M12 138H84M256 138H328M12 162H84M256 162H328M36 66v24M60 90v24M28 114v24M66 138v24M44 162v26M280 66v24M304 90v24M272 114v24M312 138v24M290 162v26"/>
      <path d="M132 206h76M132 201v10M208 201v10"/>
    </g>
    <path d="${stones}" class="fine"/>
    <path d="M84 188V22h172v166M92 188V30h156v158"/>
    <path d="M${cx - half} 188V${spring}A${r} ${r} 0 1 1 ${cx + half} ${spring}V188" class="bold"/>
    <path d="M${cx - 48} 188v-${188 - spring - 6}M${cx + 48} 188v-${188 - spring - 6}" class="fine"/>
    <path d="${merlons(14, 5)}${merlons(262, 5)}M12 66v122M328 66v122"/>
    <path d="${every((x, y) => `M${x - 9} ${y + 13}v-15a9 9 0 0 1 18 0v15z`)}"/><path d="${every((x, y) => `M${x} ${y - 10}v23`)}" class="fine"/><path d="${every((x, y) => ring(x + 3, y + 2, 0.9))}" class="dot"/>
    <path d="M4 188h332" class="bold"/><path d="M8 194l6-6M26 194l6-6M44 194l6-6M62 194l6-6M80 194l6-6M98 194l6-6M116 194l6-6M224 194l6-6M242 194l6-6M260 194l6-6M278 194l6-6M296 194l6-6M314 194l6-6" class="fine"/>
    <text x="170" y="222">one way in</text>
  </svg>`;
}

/** The quiz: a phone wired to a Raspberry Pi, in ballpoint. */
export function quizSVG(): string {
  const pins = Array.from({ length: 13 }, (_, i) => ring(184 + i * 7.6, 42, 1.7) + ring(184 + i * 7.6, 48.6, 1.7)).join('');
  const answer = (y: number, on: boolean) => `<path d="M31 ${y}h${on ? 57 : 56}c3 0 4 2 4 5s-1 6-4 6H31c-3 0-4-3-4-6s1-5 4-5z"${on ? ' class="wash"' : ''}/>${on ? `<path d="M76 ${y + 5}l3 4 7-9" class="bold"/>` : ''}`;
  return `<svg class="art art--quiz" viewBox="0 0 320 178" ${hidden}>
    <path d="M22 14c1-6 4-8 10-8l55 1c7 0 10 3 10 9l-1 134c0 7-3 9-10 9l-54-1c-7 0-10-3-10-9z" class="bold"/>
    <path d="M26 22l67 1M27 140l66 1M54 14h12M60 149a4 4 0 1 0 .1 0"/>
    <path d="M52 41c0-6 4-9 9-9 6 0 9 4 9 8 0 6-9 6-9 13M61 60v1" class="bold"/>
    ${answer(72, false)}${answer(88, true)}${answer(104, false)}${answer(120, false)}
    <path d="M97 86c14-1 12 40 30 40s8-54 24-54 8 14 21 14" class="bold"/><path d="M104 92l4 5M123 122l7 2M147 76l4-5"/>
    <path d="M174 34c0-4 2-5 5-5l122 1c4 0 5 2 5 5l-1 92c0 4-2 5-5 5l-121-1c-4 0-5-2-5-5z" class="bold"/>
    <circle cx="181" cy="124" r="3"/><circle cx="298" cy="124" r="3"/><circle cx="298" cy="37" r="3"/>
    <path d="M180 38h103v14H180z"/><path d="${pins}"/>
    <path d="M196 66l29-1 1 28-29 1z" class="wash"/><path d="M203 73l15-1v14l-15 1zM236 68h16v20h-16zM200 104h42v11h-42z"/>
    <path d="M204 107v5M210 107v5M216 107v5M222 107v5M228 107v5M234 107v5"/>
    <path d="M276 58h36v18h-36zM276 81h36v18h-36zM276 104h36v18h-36zM281 63h31M281 67h31M281 86h31M281 90h31M283 109h22v9h-22z"/>
    <text x="58" y="174" text-anchor="middle">the app</text><text x="240" y="152" text-anchor="middle">Raspberry Pi server</text>
    <path d="M176 157c30 4 90 3 128-1" class="fine"/>
  </svg>`;
}

/** The client project: six months, three lines that all had to run to time. */
export function timetableSVG(): string {
  const x = (i: number) => 34 + i * 54.4;
  const line = (y: number, name: string, cls: string) => `
    <text x="22" y="${y - 13}" class="name">${name}</text>
    <path d="M${x(0)} ${y}H${x(5)}" class="run ${cls}"/>
    <path d="${Array.from({ length: 6 }, (_, i) => ring(x(i), y, i === 0 || i === 5 ? 6.5 : 4)).join('')}" class="stop"/>`;
  return `<svg class="art art--time" viewBox="0 0 340 190" ${hidden}>
    <g class="grid"><path d="M10 30H330M10 34H330"/><path d="${Array.from({ length: 6 }, (_, i) => `M${n1(x(i))} 34V184`).join('')}"/></g>
    ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((m, i) => `<text x="${n1(x(i))}" y="22" text-anchor="middle" class="month">${m}</text>`).join('')}
    ${line(74, 'Deadlines', 'a')}${line(122, 'Resources', 'b')}${line(170, 'Team efficiency', 'c')}
  </svg>`;
}

/** The hackathon: first place; twenty-four pleats for the hours, five stars for the challenges. */
export function rosetteSVG(): string {
  const N = 24, C = 130;
  const p = (r: number, a: number) => `${n1(C + r * Math.cos(a))} ${n1(C + r * Math.sin(a))}`;
  const pleat = ['', '', '', ''];                                                          // light and dark, outside and inside
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 - Math.PI / 2, b = ((i + 0.5) / N) * Math.PI * 2 - Math.PI / 2, c = ((i + 1) / N) * Math.PI * 2 - Math.PI / 2;
    pleat[0] += `M${p(62, a)}L${p(116, a)}L${p(121, (a + b) / 2)}L${p(118, b)}L${p(62, b)}z`; pleat[1] += `M${p(62, b)}L${p(118, b)}L${p(115, (b + c) / 2)}L${p(116, c)}L${p(62, c)}z`;
    pleat[2] += `M${p(50, a)}L${p(86, a)}L${p(88, b)}L${p(50, b)}z`; pleat[3] += `M${p(50, b)}L${p(88, b)}L${p(86, c)}L${p(50, c)}z`;
  }
  const star = (x: number, y: number, r: number) => `M${Array.from({ length: 10 }, (_, k) => { const q = -Math.PI / 2 + k * Math.PI / 5, s = k % 2 ? r * 0.42 : r; return `${n1(x + s * Math.cos(q))} ${n1(y + s * Math.sin(q))}`; }).join('L')}z`;
  return `<svg class="art art--rosette" viewBox="0 0 260 338" ${hidden}>
    <defs>
      <radialGradient id="ro-a" gradientUnits="userSpaceOnUse" cx="${C}" cy="${C}" r="122"><stop offset=".5" stop-color="#7d2016"/><stop offset=".86" stop-color="#bf4431"/><stop offset="1" stop-color="#d9624a"/></radialGradient>
      <radialGradient id="ro-b" gradientUnits="userSpaceOnUse" cx="${C}" cy="${C}" r="122"><stop offset=".5" stop-color="#4b0f09"/><stop offset="1" stop-color="#8a2519"/></radialGradient>
      <linearGradient id="ro-t" x1="0" x2="1"><stop offset="0" stop-color="#6e1a11"/><stop offset=".3" stop-color="#b53d2b"/><stop offset=".62" stop-color="#8f2b1e"/><stop offset="1" stop-color="#5c140c"/></linearGradient>
      <radialGradient id="ro-c" cx=".4" cy=".32" r=".8"><stop offset="0" stop-color="#fdf6e2"/><stop offset=".7" stop-color="#eddcb3"/><stop offset="1" stop-color="#cfb27a"/></radialGradient>
    </defs>
    <path d="M92 190 60 326l30-16 18 26 26-128z" fill="url(#ro-t)"/><path d="M168 190 200 326l-30-16-18 26-26-128z" fill="url(#ro-t)"/>
    <path d="M100 196 74 312M160 196l26 116" stroke="#e8c27c" stroke-width="5" opacity=".9"/>
    ${['url(#ro-a)', 'url(#ro-b)', '#ead6a8', '#c7a763'].map((ink, i) => `<path d="${pleat[i]}" fill="${ink}"/>`).join('')}
    <circle cx="${C}" cy="${C}" r="56" fill="#8a6a2c"/><circle cx="${C}" cy="${C}" r="53" fill="url(#ro-c)"/>
    <path d="${Array.from({ length: 24 }, (_, i) => { const a = i * 15 * deg; return `M${p(i % 6 ? 47.5 : 45.5, a)}L${p(50.5, a)}`; }).join('')}" stroke="#7a4b23" stroke-width="1.3" fill="none"/>
    <text x="${C}" y="${C + 13}" text-anchor="middle" class="place">1st</text>
    <path d="${[-2, -1, 0, 1, 2].map(i => star(C + i * 14, C + 29 - Math.abs(i) * 2.4, i === 0 ? 6.4 : 5.4)).join('')}" fill="#8f2b1e"/>
  </svg>`;
}

/** The swarm: agents working round and round on one piece of code. */
export function swarmSVG(): string {
  const C: [number, number] = [160, 102], R = 74, at = (d: number, r = R): [number, number] => [n1(C[0] + r * 1.32 * Math.cos(d * deg)), n1(C[1] + r * Math.sin(d * deg))];
  const nodes: [number, string, string][] = [
    [-90, 'analyse', '<circle cx="-2" cy="-2" r="8"/><path d="M4 4l8 8" class="bold"/>'],
    [30, 'fix', '<path d="M-10 10 3-3M-3-9a8 8 0 0 1 11-3l-5 5 1 4 4 1 5-5a8 8 0 0 1-10 9L-7 13a4 4 0 0 1-6-5z"/>'],
    [150, 'suggest', '<path d="M-11 11l3-9L5-11l6 6L-2 8zM2-8l6 6M-8 2l6 6"/>'],
  ];
  const arc = (a: number, b: number) => { const [x0, y0] = at(a), [x1, y1] = at(b), [ex, ey] = at(b - 4), t = Math.atan2(y1 - ey, x1 - ex);
    const h = (o: number) => `${n1(x1 - 11 * Math.cos(t + o))} ${n1(y1 - 11 * Math.sin(t + o))}`;
    return `<path d="M${x0} ${y0}A${n1(R * 1.32)} ${R} 0 0 1 ${x1} ${y1}" class="bold"/><path d="M${h(0.5)}L${x1} ${y1}L${h(-0.5)}" class="bold"/>`; };
  return `<svg class="art art--swarm" viewBox="0 0 320 204" ${hidden}>
    ${arc(-66, 2)}${arc(56, 122)}${arc(178, 246)}
    <g transform="translate(160 100)"><path d="M-28-36h42l14 14v58h-56z" class="paper"/><path d="M14-36v14h14"/>
      <path d="M-20-20h18M-20-10h30M-13 0h26M-13 10h16M-20 20h34M-20 29h12" class="code"/><path d="M-13 0h26" class="mend"/></g>
    ${nodes.map(([a, name, g]) => { const [x, y] = at(a); return `<g transform="translate(${x} ${y})"><circle r="21" class="disc"/>${g}<text y="${a < 0 ? -28 : 39}" text-anchor="middle">${name}</text></g>`; }).join('')}
  </svg>`;
}

/** The detector: a junction from a high camera, and the bracket the model draws round the collision. Drawn, not footage. */
export function cctvSVG(): string {
  const car = (x: number, y: number, rot: number, s: number, tone: string) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
      <path d="M-29-10h58l5 6v17l-6 4h-56l-6-4V-4z" fill="#000" opacity=".4" transform="translate(6 8)"/>
      <path d="M-30-13c0-3 2-4 5-4h48c5 0 8 3 9 8v14c-1 5-4 8-9 8h-48c-3 0-5-1-5-4z" fill="${tone}"/>
      <path d="M-18-13h9v22h-9zM6-13c6 1 8 5 8 11s-2 10-8 11z" fill="#17191a"/><path d="M-6-13H4v22H-6z" fill="#fff" opacity=".16"/>
      <path d="M29-12l3 1v6l-3 1zM29 1l3 1v6l-3 1z" fill="#fff" opacity=".85"/></g>`;
  return `<svg class="art art--cctv" viewBox="0 0 340 212" ${hidden}>
    <defs>
      <filter id="cc-n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .9 0 0 0 -.36"/></filter>
      <pattern id="cc-l" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 .5h4" stroke="#000" stroke-width="1" opacity=".3"/></pattern>
      <radialGradient id="cc-v" cx=".5" cy=".48" r=".72"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>
      <linearGradient id="cc-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9b9d99"/><stop offset="1" stop-color="#6d6f6c"/></linearGradient>
    </defs>
    <rect width="340" height="212" fill="url(#cc-g)"/>
    <path d="M0 78 340 34v74L0 170zM118 0h56l62 212h-104z" fill="#4b4d4c"/>
    <path d="M0 78 126 62M168 56 340 34M0 170l130-24M204 132l136-24M118 0l8 62M130 146l2 66M174 0l16 54M212 130l24 82" stroke="#c9cbc6" stroke-width="2.4" fill="none"/>
    <path d="M8 124l26-4M50 117l26-4M92 111l22-3M232 90l24-4M272 84l24-4M312 78l24-4M147 8l4 16M154 36l3 12M170 156l5 18M179 188l5 18" stroke="#e6e7e2" stroke-width="3"/>
    <path d="M222 62l5 48M232 60l5 48M242 58l5 48M252 57l5 47" stroke="#dfe0db" stroke-width="5" opacity=".75"/>
    <path d="M196 0h144v26l-136 18zM0 0h104l6 56L0 70z" fill="#83867f"/><path d="M212 0h128v14l-122 16zM0 0h90l5 44L0 56z" fill="#5f625d"/>
    <path d="M10 8h22v14H10zM42 6h22v14H42zM10 30h22v13H10zM44 28h22v13H44zM230 4h18v10h-18zM262 2h18v10h-18z" fill="#2f3230"/>
    <path d="M0 212v-30l110-20 4 50zM246 212l-20-68 114-22v90z" fill="#7b7e77"/><circle cx="286" cy="176" r="20" fill="#494d45"/><circle cx="280" cy="170" r="14" fill="#5a5f55"/><circle cx="46" cy="198" r="16" fill="#494d45"/>
    <path d="M136 128c10-10 20-6 32-16" stroke="#222" stroke-width="2.5" fill="none" opacity=".7"/>
    ${car(150, 92, 22, 0.86, '#d8d9d5')}${car(193, 104, -118, 0.86, '#2b2d2e')}${car(300, 62, 172, 0.72, '#a9aba6')}
    <path d="M172 90l5-8 2 8 8-3-5 7 7 4-8 2 2 8-7-5-4 7-2-8-8 1 6-6z" fill="#f4f4ef" opacity=".85"/>
    <rect width="340" height="212" filter="url(#cc-n)" opacity=".34"/><rect width="340" height="212" fill="url(#cc-l)"/><rect width="340" height="212" fill="url(#cc-v)"/>
    <path d="M112 76V58h20M212 58h20v18M232 126v18h-20M132 144h-20v-18" class="box"/>
    <path d="M112 38h70v20h-70z" class="flag"/><text x="118" y="53" class="flagt">accident</text>
  </svg>`;
}
