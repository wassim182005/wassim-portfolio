/**
 * Renders the site's content to static HTML at build time (see vite.config.ts).
 * All facts come from ./facts; this file holds the narrative copy and markup only.
 */
import {
  person, education, sonatrachAI, sonatrachWeb, exai, haick, crew, gsm,
  bounties, pouch, carried, works, papers, SOURCES, type Challenge,
} from './facts.ts';
import { hexSurveySVG, hexSurveyKey, suitSymbol, pipsSVG } from './art.ts';
import { pegSVG, portalSVG, quizSVG, timetableSVG, rosetteSVG, swarmSVG, cctvSVG } from './artifacts.ts';
import { engravingDefs, engineWide, enginePart } from './engine.ts';
import { esc, ord, ext } from './html.ts';

const face = (rank: number) => (rank === 1 ? 'A' : String(rank));
const POSTER = '/src/assets/poster/print';
const RESUME = './ledger.html';

/* ---------------------------------------------------------------- */
/* Cards                                                            */
/* ---------------------------------------------------------------- */

type Dealt = Challenge & { suit: 'spade' | 'heart' | 'diamond' | 'club' };

const RED = new Set(['heart', 'diamond']);
/** Pips where a real deck puts them, in tenths of the card. */
const PIPS: Record<number, [number, number][]> = {
  2: [[5, 2.4], [5, 7.6]], 3: [[5, 2.2], [5, 5], [5, 7.8]], 4: [[3, 2.6], [7, 2.6], [3, 7.4], [7, 7.4]], 5: [[3, 2.4], [7, 2.4], [5, 5], [3, 7.6], [7, 7.6]],
  6: [[3, 2.2], [7, 2.2], [3, 5], [7, 5], [3, 7.8], [7, 7.8]], 7: [[3, 2.1], [7, 2.1], [5, 3.6], [3, 5], [7, 5], [3, 7.9], [7, 7.9]], 8: [[3, 2.1], [7, 2.1], [5, 3.6], [3, 5], [7, 5], [5, 6.4], [3, 7.9], [7, 7.9]],
};

function cardFace(c: Dealt): string {
  const pip = c.rank === 1 ? suitSymbol(c.suit, 'card__ace')
    : pipsSVG(c.suit, PIPS[c.rank] ?? []);
  const corner = (at: string) => `<span class="card__corner card__corner--${at}"><span class="card__value">${face(c.rank)}</span>${suitSymbol(c.suit, 'card__suit')}</span>`;
  return `<span class="card__face${RED.has(c.suit) ? ' card--red' : ''}" aria-hidden="true">${corner('tl')}<span class="card__art">${pip}</span>${corner('br')}${c.mine ? '<span class="seal">W</span>' : ''}</span>`;
}

/** What a challenge brought to the final score: its points times its weight. */
const worth = (c: Challenge) => `${(c.points * c.weight).toFixed(2)} of ${Math.round(c.weight * 100)}`;

function hand(id: string, dealt: Dealt[], label: string, initial: number, outOf100: boolean): string {
  const tabs = dealt.map((c, i) => `
      <button class="card" role="tab" id="${id}-tab-${i}" aria-controls="${id}-panel-${i}" aria-selected="${i === initial}" tabindex="${i === initial ? 0 : -1}" style="--i:${i};--n:${dealt.length}">
        ${cardFace(c)}
        <span class="card__name">${esc(c.name)}</span> <span class="card__rank">${ord(c.rank)} of ${c.of}</span>${c.mine ? '<span class="visually-hidden">, Wassim worked on it</span>' : ''}
      </button>`).join('');
  const panels = dealt.map((c, i) => `
      <div class="note${c.mine ? ' note--mine' : ''}" role="tabpanel" id="${id}-panel-${i}" aria-labelledby="${id}-tab-${i}" tabindex="0">
        <h4 class="note__name">${esc(c.name)}</h4>
        <p class="note__field">${esc(c.field)}</p>
        <p class="note__brief">${esc(c.brief)}</p>
        <dl class="note__facts">
          <div class="note__part"><dt>Wassim’s part</dt><dd>${c.mine ? esc(c.mineNote || '') : 'His teammates’ work'}</dd></div>
          <div><dt>Team rank</dt><dd>${ord(c.rank)} of ${c.of}</dd></div>
          <div><dt>Challenge score</dt><dd>${esc(c.score)}${outOf100 ? ' of 100' : ''}${c.metric ? `<span class="note__fine">${esc(c.metric)}</span>` : ''}</dd></div>
          <div><dt>Worth in the final</dt><dd>${worth(c)} points</dd></div>
        </dl>
        ${c.story ? `<p class="note__more"><a href="${c.story}">Read the full case</a></p>` : ''}${c.kaggle ? `<p class="note__link">${ext(c.kaggle, 'Challenge on Kaggle')} <span class="note__fine">participants only</span></p>` : ''}
        <span class="note__index${RED.has(c.suit) ? ' note__index--red' : ''}" aria-hidden="true">${face(c.rank)}${suitSymbol(c.suit)}</span>
      </div>`).join('');
  return `
    <div class="hand" data-hand>
      <div class="hand__cards" role="tablist" aria-label="${esc(label)}">${tabs}</div>
      <div class="hand__notes">${panels}</div>
    </div>`;
}

/** The score sheet: what each challenge won or lost against one other team, in points of the final score. */
function tally(o: { title: string; text: string; us: string; them: string; list: Challenge[]; total: string; fine: string }): string {
  const rows = o.list.map(c => ({ c, d: (c.points - c.rival) * c.weight })).sort((a, b) => b.d - a.d), top = Math.max(...rows.map(r => Math.abs(r.d)));
  const signed = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`, plain = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  return `
    <details class="tally" open>
      <summary>${o.title}</summary>
      <p class="tally__text">${o.text}</p>
      <table role="table">
        <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Challenge</th><th role="columnheader" scope="col" class="num">${o.us}</th><th role="columnheader" scope="col" class="num">${o.them}</th><th role="columnheader" scope="col" class="tally__diff">Final points</th></tr></thead>
        <tbody role="rowgroup">${rows.map(({ c, d }) => `
          <tr role="row"><th role="rowheader" scope="row">${esc(c.name)} <small>${Math.round(c.weight * 100)} %</small></th><td role="cell" class="num">${plain(c.points)}</td><td role="cell" class="num">${plain(c.rival)}</td>
            <td role="cell" class="tally__diff"><span class="tally__bar tally__bar--${d < 0 ? 'down' : 'up'}" style="--v:${(Math.abs(d) / top).toFixed(3)}"></span><b>${signed(d)}</b></td></tr>`).join('')}
        </tbody>
        <tfoot role="rowgroup"><tr role="row"><th role="rowheader" scope="row">Final score</th>${o.total}</tr></tfoot>
      </table>
      <p class="tally__fine">${o.fine}</p>
    </details>`;
}

/** Sorted by rank, as a hand is held: aces first. */
const deal = (list: Challenge[], suits: Record<string, Dealt['suit']>): Dealt[] => [...list].sort((a, b) => a.rank - b.rank).map(c => ({ ...c, suit: suits[c.name] }));
// aces and eights in black suits: the dead man's hand
const exaiDeal = () => deal(exai.challenges, { 'Tarqim': 'spade', 'Hamma Trees': 'club', 'Blind Sky': 'spade', 'DroneRescue': 'club', 'Pulse': 'diamond', 'Miniature': 'heart', 'Harvest': 'diamond' });
const haickDeal = () => deal(haick.challenges, { 'Token Diet': 'club', 'Rescue Run': 'spade', 'Have We Met Before?': 'heart', 'Oasis Desk': 'diamond', 'GSM Visualization': 'spade' });
const cardKey = `
    <ul class="key" aria-label="How to read the cards">
      <li><span class="key__ace" aria-hidden="true">A</span> The value is the team’s rank. An ace is first place.</li>
      <li><span class="seal" aria-hidden="true">W</span> Wassim worked on this one.</li>
      <li class="key__pick">Pick a card to read its challenge.</li>
    </ul>`;

/* ---------------------------------------------------------------- */
/* Sections                                                         */
/* ---------------------------------------------------------------- */

function chapterCard(num: string, title: string, id: string): string {
  return `<header class="chapter__card"><p class="chapter__num" data-nd="large" data-reach="0.15">${num}</p><h2 class="chapter__title" id="${id}" data-nd="title"><span class="tc-line"><span class="tc-inner">${title}</span></span></h2></header>`;
}

/** One line of the billing block at the foot of the opening: a figure, what it was won or done at, and the chapter that tells it. */
const proof = (href: string, figure: string, unit: string, title: string, text: string, tone: string) => `
      <li><a class="proof proof--${tone}" href="${href}"><span class="proof__fig"><b>${figure}</b> ${unit}</span> <strong>${title}</strong> <span class="proof__txt">${text}</span></a></li>`;

function prologue(): string {
  const o = haick.overall, x = exai.overall;
  return `
<section id="prologue" class="chapter chapter--prologue" data-time="0" data-sub="Algiers, first light." aria-labelledby="title">
  <h1 class="prologue__title" id="title" data-nd="title" data-reach-tall="0.1"><span class="ln">Belguenbour</span> <span class="ln">Mohamed Wassim</span></h1>
  <div class="prologue__foot">
    <div class="prologue__say">
      <p class="prologue__lede" data-nd="text" data-reach="0.1"><strong>AI engineering student in Algiers.</strong> Wassim makes AI fit its hardware: a 122B model on four GPUs, a winning drone controller&nbsp;on&nbsp;a&nbsp;CPU.</p>
      <div class="prologue__cta">
        <a class="btn btn--sun" href="#chapter-1">Begin the story</a>
        <a class="btn" href="#brief"><span>30-second version</span></a>
      </div>
    </div>
    <ul class="proofs" aria-label="Strongest results" data-nd="text" data-reach="0.06">
      ${proof('#chapter-5', ord(o.rank), `of ${o.of} teams`, 'HAICK 2026', 'National AI competition', 'gold')}
      ${proof('#chapter-4', ord(x.rank), `of ${x.of} teams`, 'EXAI 2026', 'National AI datathon, as team lead', 'silver')}
      ${proof('#chapter-3', '122B', 'parameters', 'Sonatrach', 'Model co-deployed on four H200 GPUs', 'brass')}
    </ul>
  </div>
</section>`;
}

/** A corner of the Rescue Run map, for the door to it: camp, three drops, the way round the rock. */
const mapCorner = `<svg class="slip__map" viewBox="0 0 230 104" aria-hidden="true"><path class="m-rock" d="M66 0c2 15 17 17 20 30s-7 22 2 31 27 4 32-9 0-23 11-30 12-13 9-22zM118 104c-6-14 5-26 21-27s23 5 32 12 9 9 12 15z"/><path class="m-bed" d="M80 0c3 12 15 17 18 31s-4 20 1 24 12 0 14-8 0-24 9-33 9-10 8-14M130 104c-2-9 4-17 14-17s17 4 23 10 4 4 6 7"/><path class="m-way" d="M20 78C36 46 44 84 76 88s54-2 74-30 26-34 58-32"/><path class="m-line" d="M8 88 20 68l12 20zM20 68v20"/><g class="m-drop"><circle cx="76" cy="88" r="9"/><circle cx="208" cy="26" r="9"/><text x="76" y="93">1</text><text x="208" y="31">2</text></g><g class="m-line" transform="translate(150 58) rotate(12)"><path d="M-9 0H9M0-9V9"/><circle cx="-9" r="4.500"/><circle cx="9" r="4.500"/><circle cy="-9" r="4.500"/><circle cy="9" r="4.500"/><circle class="m-red" r="3"/></g></svg>`;

/** The recruiter's route: who, how to get in touch, what is proven, and one thing to try, each line a door into the story. */
function brief(): string {
  const s = sonatrachAI, swarm = bounties.find(b => b.id === 'swarm')!, cctv = bounties.find(b => b.id === 'accident')!;
  return `
<section id="brief" class="chapter chapter--brief" data-time="0.06" data-sub="For those with a train to catch." aria-labelledby="brief-h">
  <div class="slip paper-doc" data-rest data-reveal>
    <header class="slip__head">
      <h2 class="slip__title" id="brief-h">The 30-second version</h2>
      <p class="slip__lede">Fourth-year engineering student at ESI Algiers who serves large models on GPU servers, builds retrieval and agents, and competes. Open to AI engineering roles and research collaborations.</p>
    </header>
    <nav class="slip__links" aria-label="Résumé, contact and profiles">
      <a class="btn btn--ink" href="${RESUME}">Résumé, one page</a>
      <span class="slip__mail copybox"><a class="btn btn--line" href="mailto:${person.email}">${person.email}</a><button class="copy copy--ink" type="button" data-copy="${person.email}" data-copy-name="Email address" aria-describedby="slip-copied">Copy<span class="visually-hidden"> the email address</span></button><span class="copy__status" id="slip-copied" role="status"></span></span>
      ${ext(person.linkedin, 'LinkedIn', 'btn btn--line')}
      ${ext(person.github, 'GitHub', 'btn btn--line')}
      <a class="btn btn--line" href="${person.cv}" hreflang="fr" download>CV in French</a>
    </nav>
    <div class="slip__grid">
      <section aria-labelledby="slip-a">
        <h3 id="slip-a">Results</h3>
        <ul class="slip__list">
          <li><a href="#chapter-5"><b>${ord(haick.overall.rank)} of ${haick.overall.of}</b> HAICK 2026, national AI competition, with team BlackWater</a></li>
          <li><a href="#chapter-4"><b>${ord(exai.overall.rank)} of ${exai.overall.of}</b> EXAI 2026, national AI datathon, as team lead</a></li>
          <li><a href="#job-aicamp"><b>1st</b> AI Camp Hackathon, February 2026, leading the team</a></li>
        </ul>
      </section>
      <section aria-labelledby="slip-b">
        <h3 id="slip-b">Internship at Sonatrach</h3>
        <ul class="slip__list">
          <li><a href="#chapter-3"><b>122B</b> model co-deployed on four NVIDIA H200 GPUs with vLLM, now in pilot</a></li>
          <li><a href="#chapter-3"><b>${s.load.throughput}</b> throughput and <b>${s.load.latency}</b> latency against the model it replaced</a></li>
          <li><a href="#chapter-3"><b>0</b> failed requests in load tests, up to 128 users</a></li>
        </ul>
      </section>
      <section aria-labelledby="slip-c">
        <h3 id="slip-c">Code and evidence</h3>
        <ul class="slip__list">
          <li>${ext(gsm.repo, `<b>GSM Dead-Zone Intelligence</b> 16.1 M signal events on one honest map`)}</li>
          <li>${ext(swarm.link, `<b>${esc(swarm.title)}</b> agents that repair Python projects`)}</li>
          <li>${ext(cctv.link, `<b>Accident detection</b> from CCTV, 95.56 % recall in validation`)}</li>
          <li>${ext(SOURCES.haickBoard.url, `<b>HAICK 2026 leaderboard</b> the official final scores`)}</li>
        </ul>
      </section>
    </div>
    <a class="slip__demo" href="#case-rescue">${mapCorner}<span><strong>Fly Rescue Run</strong> The drone challenge Wassim solved, first of eleven teams, as an illustration you can play, pause and restart on new ground.</span></a>
    <p class="slip__fine">Sonatrach figures are approximate, from synthetic load tests at 64 users. Competition ranks are from the official leaderboards.</p>
  </div>
</section>`;
}

function chapterWanted(): string {
  return `
<section id="chapter-1" class="chapter chapter--wanted" data-time="0.152" data-hold="0.9" data-hold-drift="0.012" data-sub="Fourth year at ESI. The questions get harder." aria-labelledby="c1">
  <div class="wanted">
    <div class="wanted__copy">
      ${chapterCard('Chapter I', 'The wanted man', 'c1')}
      <p class="wanted__lead" data-nd="text" data-reach="0.13">Wassim works where agentic AI meets the machines that serve it: multi-GPU inference, retrieval, enterprise sign-on.</p>
      <div class="casefile paper-doc" data-reveal>
        <p class="casefile__tab">Case file</p>
        <dl>
          <div><dt>Studies</dt><dd>${esc(education.degree)}, ESI Algiers, ${education.years}. ${esc(education.status)}.</dd></div>
          <div><dt>Specialty</dt><dd>${esc(education.specialty)}.</dd></div>
          <div><dt>Languages</dt><dd>${person.languages.map(l => `${l.name} (${l.level})`).join(', ')}</dd></div>
          <div><dt>Based in</dt><dd>${esc(person.location)}</dd></div>
        </dl>
      </div>
    </div>
    <div class="wanted__stage">
      <figure class="poster" data-stand="poster" data-pin>
        <picture><source type="image/avif" srcset="${POSTER}.avif"><img src="${POSTER}.webp" width="1000" height="1438" loading="lazy" decoding="async"
          alt="Wanted poster, printed in black and red. Algiers, December 2026. Wanted, for serving large language models on H200 GPUs: Belguenbour Mohamed Wassim. An engraved portrait shows him in a cap, chin on his fist, in front of the Maqam Echahid monument. First of 11 teams at HAICK 2026 with BlackWater; second of 22 teams at EXAI 2026 as team lead. Reward: your hardest problem."></picture>
      </figure>
    </div>
  </div>
</section>`;
}

/** Something on the rope. `body` is the thing itself; the pegs and the swing belong to the line. */
const hang = (id: string, tilt: number, body: string) => `
    <li class="peg" id="job-${id}" data-rest style="--tilt:${tilt}deg"><div class="peg__sway"><span class="peg__clips">${pegSVG(id === 'portal')}${pegSVG(false)}</span><article class="thing thing--${id}" aria-labelledby="job-${id}-h">${body}</article></div></li>`;

function chapterTracks(): string {
  const get = (id: string) => bounties.find(b => b.id === id)!;
  const quiz = get('quiz'), client = get('client'), camp = get('aicamp'), swarm = get('swarm'), cctv = get('accident');
  const h = (id: string, t: string) => `<h3 id="job-${id}-h">${esc(t)}</h3>`, repo = (href: string) => `<p class="thing__link">${ext(href, 'Code on GitHub')}</p>`;
  return `
<section id="chapter-2" class="chapter chapter--tracks" data-time="0.3" data-sub="Every rider starts with smaller jobs." aria-labelledby="c2">
  ${chapterCard('Chapter II', 'Tracks in the sand', 'c2')}
  <p class="chapter__intro" data-nd="text">Before the big jobs, the smaller ones, from 2024 to mid‑2026. This is what each of them left behind.</p>
  <ol class="rope" data-rope aria-label="Six smaller jobs">
    ${hang('portal', -0.8, `${portalSVG()}
      <div class="titleblock">${h('portal', 'Enterprise web portal')}<p class="thing__text">${esc(sonatrachWeb.summary)}</p><p class="thing__meta"><span>${esc(sonatrachWeb.org)}, ${esc(sonatrachWeb.unit)}. ${esc(sonatrachWeb.title)}</span><span>${esc(sonatrachWeb.dates)}</span></p></div>`)}
    ${hang('quiz', 0.9, `<p class="thing__meta">${esc(quiz.when)}, ${esc(quiz.tag.toLowerCase())}</p>${quizSVG()}${h('quiz', quiz.title)}<p class="thing__text">${esc(quiz.text)}</p>${repo(quiz.link)}`)}
    ${hang('client', -0.5, `<header>${h('client', client.title)}<p class="thing__meta">${esc(client.tag)}, ${esc(client.when)}</p></header>${timetableSVG()}<p class="thing__text">${esc(client.text)}</p>`)}
    ${hang('aicamp', 0, `${rosetteSVG()}<div class="card-tag">${h('aicamp', camp.title)}<p class="thing__meta">First place, team lead, ${esc(camp.when)}</p><p class="thing__text">${esc(camp.text)}</p></div>`)}
    ${hang('swarm', 0.7, `${h('swarm', swarm.title)}<p class="thing__meta">${esc(swarm.tag)}, ${esc(swarm.when)}</p><p class="thing__text">${esc(swarm.text)}</p>${swarmSVG()}${repo(swarm.link)}`)}
    ${hang('accident', -0.9, `${cctvSVG()}<div class="thing__body">${h('accident', cctv.title)}<p class="thing__meta">${esc(cctv.tag)}, ${esc(cctv.when)}</p><p class="thing__text">${esc(cctv.text)}</p>
      <dl class="scores">${(cctv.metrics ?? []).map(m => `<div><dt>${esc(m.label)}</dt><dd>${esc(m.value)}</dd></div>`).join('')}</dl><p class="thing__fine">Validation set. The picture is a drawing, not footage.</p>${repo(cctv.link)}</div>`)}
  </ol>
</section>`;
}

function chapterEngine(): string {
  const s = sonatrachAI;
  const index = (name: string, note: string, value: number) => `
        <dl class="bench__bars" aria-label="${name}, previous model set to 100">
          <div style="--v:100"><dt>${s.replaced}</dt><dd>100</dd></div>
          <div class="is-new" style="--v:${value}"><dt>Qwen3.5-122B-A10B</dt><dd>${value}</dd></div>
        </dl><p class="bench__note">${note}</p>`;
  const steps: [string, string][] = [
    ['Sign in', 'The user comes through the company’s own accounts: Keycloak and LDAP, over OpenID Connect.'],
    ['Ask', 'The question is typed into a customised Open WebUI.'],
    ['Look it up', 'Hybrid retrieval searches by keyword with BM25 and by meaning with BGE-M3 vectors in PostgreSQL and pgvector. A reranker puts the best passages first.'],
    ['Answer', 'vLLM runs the model across four H200 cards, with tensor and expert parallelism, an FP8 KV cache and prefix caching.'],
    ['Hand back a document', 'Through tool calls the assistant reaches Jupyter, a FastAPI file server and OfficeCLI (via mcpo), with skills for Word, PDF, PowerPoint and Excel.'],
  ];
  return `
<section id="chapter-3" class="chapter chapter--engine" data-time="0.45" data-hold="0.5" data-hold-drift="0.003" data-sub="Noon. Four engines, no bridge between them." aria-labelledby="c3">
  ${chapterCard('Chapter III', 'The engine house', 'c3')}
  <div class="plate" data-reveal>
    <header class="plate__head">
      <h3>A sovereign AI assistant on Sonatrach’s own GPUs</h3>
      <p>${s.title}, ${s.unit}, ${s.dates}. Deployed as a pair, and running as a pilot for selected users. The data never leaves the company’s infrastructure.</p>
    </header>
    <ul class="plate__facts">
      <li><b>122B</b><span>parameters in the model it serves, Qwen3.5-122B-A10B-FP8</span></li>
      <li><b>4 × H200</b><span>NVIDIA GPUs on PCIe, with no NVLink between them</span></li>
      <li><b>0 failed</b><span>requests in the load tests, up to 128 concurrent users</span></li>
    </ul>
    <div class="plate__bench">
      <section class="bench" aria-labelledby="b-t"><h4 id="b-t"><b>${s.load.throughput}</b> throughput</h4>${index('Throughput', 'What the server gets done in a given time: about a third more. Higher is better.', 136)}</section>
      <section class="bench" aria-labelledby="b-l"><h4 id="b-l"><b>${s.load.latency}</b> latency</h4>${index('Latency', 'How long one user waits for the whole answer: almost a quarter less. Lower is better.', 77)}</section>
    </div>
    <p class="plate__fine">Approximate figures, measured with ${s.load.tool} on synthetic load, end to end, at 64 concurrent users, against the model it replaced (set to 100). Tests ran from 1 to 64 users, and up to 128 for Qwen3.5. These are load tests of a pilot, not production figures.</p>
  </div>

  ${engravingDefs}
  <div class="works paper-doc" data-works>
    <h3 class="works__title">Follow one question through the works</h3>
    <figure class="works__fig" data-enlarge="Fig. 1. The assistant deployed at Sonatrach">${engineWide()}</figure>
    <ol class="works__steps" aria-label="The five steps">${steps.map(([t, d], i) => `
      <li>${enginePart(i)}<h4 class="works__step" data-step="${i + 1}"><b>${t}</b></h4><p>${d}</p></li>`).join('')}
    </ol>${sheet([
      ['Constraint', 'Four cards joined by PCIe alone. Without NVLink, everything they have to tell each other takes the slower road, so the model has to suit the machine.'],
      ['Decision', esc(s.study)],
      ['Shared work', `Deployed as a pair. ${esc(s.docs)}`],
      ['Evidence', `The system is internal, so its code is not public. The figures are those of the ${ext(person.cv, 'CV of December 2026')}.`],
    ])}
  </div>
</section>`;
}

/** What a reader wants to know about a project, always in the same words and the same order. */
const sheet = (rows: [string, string][]) => `
    <dl class="sheet">${rows.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;

/** A result as it stands in the landscape (tools/stills.mjs), for whoever has no live one. The sign in the picture falls on the box that is kept for it. */
const standing = (name: 'second' | 'first') => {
  const file = (kind: string, type: string) => `/src/assets/stills/${name}-${kind}.${type}`, stacked = '(max-width: 1000px) and (min-height: 521px), (max-width: 640px) and (max-aspect-ratio: 1)';          // as in table.css
  return `<picture class="beat__pic"><source type="image/avif" media="${stacked}" srcset="${file('tall', 'avif')}"><source type="image/avif" srcset="${file('wide', 'avif')}"><source media="${stacked}" srcset="${file('tall', 'webp')}"><img src="${file('wide', 'webp')}" alt="" loading="lazy" decoding="async"></picture>`;
};

const sources = (links: string) => `<p class="felt__sources">Sources: ${links}.</p>`;

function chapterHeist(): string {
  const o = exai.overall;
  return `
<section id="chapter-4" class="chapter chapter--heist" data-time="0.578" data-hold="0.35" data-hold-drift="0.0006" data-sub="Boumerdès, December. Two aces, two eights." aria-labelledby="c4">
  ${chapterCard('Chapter IV', 'The Boumerdès job', 'c4')}
  <div class="beat beat--second" data-time="0.604" data-lead="0.5" data-hold="0.7" data-hold-drift="0.003">
    <div class="beat__pin" data-pin>
      <div class="beat__sign" data-stand="second" aria-hidden="true"><span>${ord(o.rank)}</span>${standing('second')}</div>
      <div class="beat__say" data-reach="0.27">
        <h3 class="beat__big" data-nd="title">Second of ${o.of} teams<span class="visually-hidden"> at ${exai.name}</span></h3>
        <p data-nd="text">${exai.name}, the national AI datathon of ${exai.organizer} in Boumerdès: seven challenges, four days. <strong>Wassim led the team, blackwater,</strong> helped solve Harvest and Blind Sky, and made a small contribution to Pulse.</p>
        <figure class="margin" data-nd="text">
          <dl><div style="--v:${o.leaderScore}%"><dt>${o.leader}</dt><dd>${o.leaderScore}</dd></div><div class="is-us" style="--v:${o.score}%"><dt>blackwater</dt><dd>${o.score}</dd></div></dl>
          <figcaption><b>${o.gap} points</b> between first and second, drawn to scale.</figcaption>
        </figure>
      </div>
    </div>
  </div>
  <div class="felt felt--day" data-reveal>
    ${cardKey}
    ${hand('exai', exaiDeal(), 'EXAI 2026 challenges, one card each', 2, false)}
    ${tally({
      title: `Where ${o.gap} points went`, text: `Blackwater against the winners, ${o.leader}: points out of 100, and what each difference was worth in the final score.`,
      us: 'blackwater', them: o.leader, list: exai.challenges,
      total: `<td role="cell" class="num">${o.score}</td><td role="cell" class="num">${o.leaderScore}</td><td role="cell" class="tally__diff"><b>−${o.gap}</b></td>`,
      fine: 'The final score is a weighted mean; each challenge’s weight is next to its name.',
    })}
    <p class="felt__call">Aces and eights: the dead man’s hand of Western lore, and ${o.gap} points short of the pot.</p>
    ${sources(`${ext(SOURCES.exaiBoard.url, 'official live ranking')}, ${ext(SOURCES.exaiSite.url, 'event site')}, and the challenge statements on Kaggle`)}
  </div>
</section>`;
}

function chapterShowdown(): string {
  const o = haick.overall;
  const rr = haick.challenges.find(c => c.name === 'Rescue Run')!;
  return `
<section id="chapter-5" class="chapter chapter--showdown" data-time="0.748" data-hold="0.35" data-hold-drift="0.006" data-sub="Oued Smar, 19 December. Sundown." aria-labelledby="c5">
  ${chapterCard('Chapter V', 'Sundown at Oued Smar', 'c5')}
  <div class="beat beat--first" data-time="0.774" data-lead="0.5" data-hold="0.8" data-hold-drift="0.003">
    <div class="beat__pin" data-pin>
      <div class="beat__sign" data-stand="first" aria-hidden="true"><span>${ord(o.rank)}</span>${standing('first')}</div>
      <div class="beat__say beat__say--l">
        <h3 class="beat__big" data-nd="title">First of ${o.of} teams<span class="visually-hidden"> at ${haick.name}</span></h3>
        <p data-nd="text">${haick.name}, the national AI competition of School of AI Algiers. Five challenges in three days and two nights at ESI, won by BlackWater.</p>
      </div>
      <div class="beat__say beat__say--r">
        <p class="beat__big" data-nd="title">${o.gap} points clear</p>
        <p data-nd="text">${o.score} against ${o.runnerUpScore} for the runner-up, ${o.runnerUp}. Wassim solved <a href="#case-rescue">Rescue Run</a> and built the <a href="#case-gsm">GSM dashboard</a>.</p>
      </div>
    </div>
  </div>

  <article class="case case--rescue" id="case-rescue" aria-labelledby="case-rr">
    <header class="case__head"><h3 id="case-rr">Rescue Run</h3><p>Solved by Wassim. First of eleven teams.</p></header>
    <figure class="rescue" data-rescue>
      <canvas class="rescue__map" width="1120" height="540" role="img" aria-label="Illustration: a drone sets out from camp over ground it has never seen. Its rays uncover rock and open sand as it goes, its planned route bends round what it finds, and it visits six numbered drops before time and battery run out."></canvas>
      <figcaption class="rescue__bar">
        <dl class="rescue__read"><div><dt>Delivered</dt><dd data-o="done"></dd></div><div><dt>Battery</dt><dd data-o="battery"></dd></div><div><dt>Routes planned</dt><dd data-o="plans"></dd></div><div><dt>Ground seen</dt><dd data-o="seen"></dd></div></dl>
        <p class="rescue__buttons"><button type="button" class="btn btn--ink" data-r="play">Play</button><button type="button" class="btn btn--line" data-r="next">New track</button><button type="button" class="btn btn--line" data-r="whole" aria-pressed="false">Show the whole track</button></p>
        <p class="rescue__said" data-o="said" role="status"></p>
        <p class="rescue__fine"><strong>An illustration of the task, not the winning code.</strong> The ground is invented and the planner is a textbook one, written for this page. Rings show the time each drop has left; red lines are what the drone can sense.</p>
      </figcaption>
    </figure>${sheet([
      ['Problem', 'Deliver urgent medical drops over ground the drone has never seen. Which call to answer first, which way round the rock, when to turn for home: the controller decides it all from what it senses.'],
      ['Constraint', 'Offline, on a CPU. No map, only 360° LiDAR and telemetry, while the battery drains and every knock counts as damage.'],
      ['Judging', 'On 24 unseen tracks: 8 easy, 8 medium, 8 hard. The cost J weighs coverage, response time, energy, distance and accumulated urgency. Lower is better, and below 1.0 every mandatory delivery was made without a crash, a dead battery or leaving the ground.'],
      ['Result', `<b class="case__fig">J = 0.1283</b> on the private tracks, the lowest cost in the field, worth ${esc(rr.score)} points of 100.`],
      ['Wassim’s part', 'Solved it for team BlackWater.'],
      ['Evidence', `${ext(SOURCES.haickBoard.url, 'Official final leaderboard')}. ${ext(rr.kaggle!, 'The challenge on Kaggle')} is open to participants only.`],
    ])}
  </article>

  <article class="case case--gsm" aria-labelledby="case-gsm">
    <header class="case__head"><h3 id="case-gsm">${esc(gsm.title).replace('Dead-Zone', '<span class="nb">Dead-Zone</span>')}</h3><p>Built by Wassim. Fifth of eleven teams, judged on the final presentation.</p></header>
    <div class="survey">
      <figure class="survey__map">${hexSurveySVG()}${hexSurveyKey()}<figcaption>Fig. 2. How the map reads. Synthetic illustration: the competition data is confidential and is not shown.</figcaption></figure>
      <div class="survey__text">
        <p>${esc(gsm.pitch)}</p>
        <ul class="survey__finds">${gsm.stats.map(s => `<li><b>${esc(s.value)}</b><span>${esc(s.label)}</span></li>`).join('')}</ul>
      </div>
    </div>
    <details class="fold" open><summary>How it was made</summary>${sheet([
      ['Constraint', 'The telemetry is recorded only when an event triggers it, so it is biased by where and when the vehicles drive. A map of dead zones has to show how much is known as well as how bad it is.'],
      ['Decisions', `${esc(gsm.methods[0])}. ${esc(gsm.methods[1])}. ${esc(gsm.methods[2])}.`],
      ['Found on the way', `${esc(gsm.methods[3])}.`],
      ['Evidence', `${ext(gsm.repo, 'Code and full report on GitHub')}. ${esc(gsm.methods[4])}. Built with ${gsm.stack.join(', ')}.`],
    ])}
    </details>
  </article>

  <div class="felt felt--night" data-reveal>
    <h3 class="felt__title">The whole hand</h3>
    ${cardKey}
    ${hand('haick', haickDeal(), 'HAICK 2026 challenges, one card each', 0, true)}
    ${tally({
      title: `Where ${o.gap} points came from`, text: `BlackWater against the runner-up, ${o.runnerUp}: points out of 100, and what each difference was worth in the final score.`,
      us: 'BlackWater', them: o.runnerUp, list: haick.challenges,
      total: `<td role="cell" class="num">${o.score}</td><td role="cell" class="num">${o.runnerUpScore}</td><td role="cell" class="tally__diff"><b>+${o.gap}</b></td>`,
      fine: 'Five challenges, a fifth of the score each. The board gives other teams’ points to one decimal, so the rows add up to +3.10.',
    })}
    <p class="felt__call">Three aces and a pair of fives. Aces full takes the pot.</p>
    ${sources(`${ext(SOURCES.haickBoard.url, 'official final leaderboard')}, ${ext(SOURCES.haickSite.url, 'event site')}, and the challenge statements on Kaggle`)}
  </div>

  <figure class="ig" data-ig-src="https://www.instagram.com/p/DhOSX3PjV3d/embed/captioned/">
    <figcaption class="ig__title">The winners, as announced by School of AI Algiers on 21 December 2026</figcaption>
    <p class="ig__open">${ext(SOURCES.haickPost.url, 'Open the official post on Instagram', 'btn btn--ink')} <button class="btn btn--line ig__load" type="button">Load it here</button></p>
    <div class="ig__stage" hidden></div>
    <p class="ig__status" role="status"></p>
    <p class="ig__fine">Loading it here connects to Instagram, which may set cookies.</p>
  </figure>
</section>`;
}

function chapterKit(): string {
  return `
<section id="chapter-6" class="chapter chapter--kit" data-time="0.88" data-hold="0.45" data-hold-drift="0.0002" data-sub="Dusk. Check the saddlebag before the night." aria-labelledby="c6">
  ${chapterCard('Chapter VI', 'The saddlebag', 'c6')}
  <div class="roll" data-reveal>
    <h3 class="roll__title">Tools, and where Wassim has used them</h3>
    <div class="roll__pockets">${pouch.map(g => `
      <section class="pocket"><h4>${esc(g.name)}</h4><ul>${g.used.map(u => `<li>${esc(u.tools)} <a href="${works[u.at].href}">${esc(works[u.at].label)}</a></li>`).join('')}</ul></section>`).join('')}
    </div>
    <p class="roll__also"><strong>Also on the CV:</strong> ${carried.map(esc).join(', ')}.</p>
  </div>
  <div class="papers">
    <h3 class="papers__title" data-nd="title">Certificates</h3>
    <ul>${papers.map(p => `
      <li class="cert"><div><h4>${esc(p.title)}</h4><p class="cert__by">${esc(p.issuer)}</p>${p.detail ? `<p>${esc(p.detail)}</p>` : ''}<p class="cert__link">${p.link ? ext(p.link, 'See the certificate on GitHub') : `<a href="mailto:${person.email}?subject=${encodeURIComponent(`Certificate: ${p.title}`)}">Ask for a copy by email</a>`}</p></div></li>`).join('')}</ul>
  </div>
</section>`;
}

/** Ways to reach Wassim, for the end of the story and the end of the page. */
const profiles = (cls: string) => `${ext(person.linkedin, 'LinkedIn', cls)} ${ext(person.github, 'GitHub', cls)} <a class="${cls}" href="${RESUME}">Résumé, one page</a>`;

function epilogue(): string {
  return `
<section id="epilogue" class="chapter chapter--campfire" data-time="1" data-sub="Night. The fire is still warm." aria-labelledby="c7">
  ${chapterCard('Epilogue', 'Send word', 'c7')}
  <div class="campfire">
    <div class="campfire__copy" data-nd="text">
      <p class="campfire__for">For AI engineering roles, research collaborations or the next competition.</p>
      <p class="campfire__mail"><a href="mailto:${person.email}">${person.email}</a></p>
      <p class="campfire__do copybox"><a class="btn btn--sun" href="mailto:${person.email}">Write an email</a><button class="btn copy" type="button" data-copy="${person.email}" data-copy-name="Email address" aria-describedby="copy-status">Copy the address</button><span class="copy__status" id="copy-status" role="status"></span></p>
      <p class="campfire__more">${profiles('wire')}</p>
    </div>
    <div class="campfire__fire" data-stand="camp" aria-hidden="true"></div>
    <!-- complete without JavaScript; with it, ui/contact.ts puts the form up when the chapter opens: Chrome lays out every chapter with a form in it before it paints anything -->
    <noscript data-telegram><form class="telegram" action="mailto:${person.email}" method="post" enctype="text/plain" aria-labelledby="tg-h">
      <header class="telegram__top"><h3 class="telegram__head" id="tg-h">Telegram</h3><p class="telegram__to">To Belguenbour Mohamed Wassim, Algiers. Written here, sent from your own email.</p></header>
      <div class="telegram__field"><label for="tg-name">Your name</label>
        <input id="tg-name" name="name" autocomplete="name" required data-required="Please write your name." aria-describedby="tg-name-err">
        <p class="telegram__err" id="tg-name-err" role="alert" hidden></p></div>
      <div class="telegram__field"><label for="tg-msg">Your message</label>
        <textarea id="tg-msg" name="message" rows="5" required data-required="Please write a message." aria-describedby="tg-msg-err"></textarea>
        <p class="telegram__err" id="tg-msg-err" role="alert" hidden></p></div>
      <button class="btn btn--ink" type="submit">Open as an email draft</button>
      <p class="telegram__fine">This opens a draft in your email app with your words exactly as typed. Nothing is sent until you send it, and nothing is stored on this site.</p>
      <div class="telegram__after" hidden role="status">
        <p>If no email app opened, copy the message and send it to ${person.email}.</p>
        <span class="copybox"><button class="copy copy--ink" type="button" data-copy="" data-copy-name="Your message, ready to copy" aria-describedby="tg-copy-status">Copy the message</button></span>
        <p class="copy__status" id="tg-copy-status" role="status"></p>
      </div>
    </form></noscript>
  </div>
</section>`;
}

export function renderMain(): string {
  return [prologue(), brief(), chapterWanted(), chapterTracks(), chapterEngine(), chapterHeist(), chapterShowdown(), chapterKit(), epilogue()].join('\n');
}

export function renderCredits(): string {
  const mates = crew.members.filter(m => m !== person.name);
  return `
  <div class="credits__roll">
    <dl>
      <div><dt>With the BlackWater crew</dt><dd>${mates.map(esc).join('<span class="visually-hidden">,</span><br>')}</dd></div>
      <div><dt>Results published by</dt><dd class="credits__small">${ext(SOURCES.haickBoard.url, 'School of AI Algiers')} (HAICK 2026) and ${ext(SOURCES.exaiBoard.url, 'ENSIA Tech Community')} (EXAI 2026)</dd></div>
      <div><dt>Rock, timber and props</dt><dd class="credits__small">Scans by ${ext('https://polyhaven.com', 'Poly Haven')}, public domain (CC0)</dd></div>
      <div><dt>Made with</dt><dd class="credits__small">three.js, Lenis and Vite. Set in League Gothic, Newsreader, Holtwood One SC and Special Elite. Drawings, terrain, sky and sound were made for this page.</dd></div>
    </dl>
    <p class="credits__fin">Fin</p>
    <p class="credits__go"><a class="btn btn--sun" href="mailto:${person.email}">Write to Wassim</a> ${profiles('btn')} <a class="btn" href="#prologue">Back to the opening</a></p>
    <p class="credits__copy">© 2026 ${esc(person.name)}</p>
  </div>`;
}
