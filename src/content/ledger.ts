/** The résumé: one page in English, on A4 and on US Letter (checked by tests/resume.mjs). Facts come from ./facts. */
import { person, education, sonatrachAI, sonatrachWeb, exai, haick, gsm, bounties, papers, SOURCES } from './facts.ts';
import { esc, ord, ext } from './html.ts';

/** The month the résumé was last brought up to date; the French CV carries its own date. */
export const VERSION = 'December 2026';

const link = (href: string, text: string) => ext(href, text);
const of = (list: typeof exai.challenges, name: string) => { const c = list.find(x => x.name === name)!; return `${ord(c.rank)} of ${c.of}`; };

export function renderLedger(): string {
  const s = sonatrachAI, swarm = bounties.find(b => b.id === 'swarm')!, cctv = bounties.find(b => b.id === 'accident')!, m = (l: string) => cctv.metrics!.find(x => x.label === l)!.value;
  const item = (title: string, meta: string, body: string) => `<article class="lg-item"><h3>${title}</h3><p class="lg-meta">${meta}</p>${body}</article>`;
  const ul = (rows: string[]) => `<ul>${rows.map(r => `<li>${r}</li>`).join('')}</ul>`;
  return `
<header class="lg-head">
  <h1>${esc(person.name)}</h1>
  <p class="lg-role">AI engineering student: LLM infrastructure, agentic systems, applied machine learning</p>
  <ul class="lg-contact"><li>${esc(person.location)}</li><li><a href="mailto:${person.email}">${person.email}</a></li><li>${link(person.linkedin, 'linkedin.com/in/belguenbour-mohamed-wassim')}</li><li>${link(person.github, 'github.com/wassim182005')}</li></ul>
</header>

<section aria-labelledby="lg-exp"><h2 id="lg-exp">Experience</h2>
  ${item(`AI Engineering Intern, ${s.org}`, `${esc(s.unit)}, ${s.dates}`, ul([
    `Co-deployed, as a pair, a sovereign internal AI assistant on ${s.model}, served by vLLM on 4 × NVIDIA H200 (tensor parallelism, expert parallelism, FP8 KV cache, prefix caching, tool calling). In pilot with selected users; data stays on Sonatrach’s infrastructure.`,
    `Compared open-source models (MoE, dense, multimodal) over PCIe without NVLink; the study led to replacing ${s.replaced}.`,
    `Load-tested with GuideLLM up to 128 users with no failed request. At 64 users on synthetic load: ≈ ${s.load.throughput} throughput and ${s.load.latency} end-to-end latency against the previous model.`,
    'Customised Open WebUI with hybrid RAG (PostgreSQL + pgvector, BGE-M3, BM25, reranker), Keycloak / LDAP single sign-on, and document tools (FastAPI file server, OfficeCLI via mcpo).',
    'Wrote the internship report and a reproducible deployment guide.',
  ]))}
  ${item(`Full-Stack Engineering Intern, ${sonatrachWeb.org}`, `${esc(sonatrachWeb.unit)}, ${sonatrachWeb.dates}`, ul([esc(sonatrachWeb.summary)]))}
</section>

<section aria-labelledby="lg-comp"><h2 id="lg-comp">Competitions</h2>
  ${item(`HAICK 2026: 1st of ${haick.overall.of} teams`, 'National AI competition, team BlackWater, Dec 2026', ul([
    `Solved Rescue Run, autonomous drone control by LiDAR with no map: ${of(haick.challenges, 'Rescue Run')}, lowest cost in the field (J = 0.1283) on 24 unseen tracks.`,
    `Built the GSM dead-zone dashboard: ${of(haick.challenges, 'GSM Visualization')}, judged on the final presentation.`,
  ]))}
  ${item(`EXAI 2026: 2nd of ${exai.overall.of} teams`, 'National AI datathon, team lead, Dec 2026', ul([
    `Led team blackwater over seven challenges to ${exai.overall.score} points of 100, ${exai.overall.gap} behind the winner. Helped solve Harvest (${of(exai.challenges, 'Harvest')}) and Blind Sky (${of(exai.challenges, 'Blind Sky')}); small contribution to Pulse (${of(exai.challenges, 'Pulse')}).`,
  ]))}
  ${item('AI Camp Hackathon: 1st place', 'Team lead, Feb 2026', ul(['Five challenges in 24 hours: CNNs, NLP and predictive analytics.']))}
</section>

<section aria-labelledby="lg-proj"><h2 id="lg-proj">Projects</h2>
  <ul class="lg-list">
    <li><strong>${link(gsm.repo, esc(gsm.title))}</strong>, Dec 2026. Dashboard over 16.1 M weak-signal events: H3 maps from country to street, hotspot tests with FDR control, LightGBM next-week forecast with calibrated intervals and SHAP. Dash, Plotly, Parquet.</li>
    <li><strong>${link(swarm.link, esc(swarm.title))}</strong>, ${swarm.when}. LangGraph multi-agent system that analyses, fixes and suggests improvements for any Python project.</li>
    <li><strong>${link(cctv.link, esc(cctv.title))}</strong>, ${cctv.when}. MobileNetV3-Large, two-phase fine-tuning. Validation: ${m('recall')} recall, ${m('accuracy')} accuracy, ${m('precision')} precision. TensorFlow, Streamlit.</li>
    <li><strong>Client project manager</strong>, Jan – Jun 2026 (deadlines, resources, team efficiency, MS Project). <strong>${link(bounties.find(b => b.id === 'quiz')!.link, 'Embedded quiz system')}</strong>, 2025 (React Native front end, Raspberry Pi server).</li>
  </ul>
</section>

<section aria-labelledby="lg-edu"><h2 id="lg-edu">Education</h2>
  ${item(esc(education.school) + ', Algiers', education.years, ul([`${esc(education.degree)}; ${esc(education.status)}. Advanced algorithms, optimisation, probability and statistics, databases, operating systems, ERP, decision support.`]))}
</section>

<section aria-labelledby="lg-skills"><h2 id="lg-skills">Skills</h2>
  <dl class="lg-skills">
    <div><dt>LLM and MLOps</dt><dd>vLLM, Ollama, multi-GPU parallelism (tensor, expert, NCCL), FP8 quantisation, RAG, LangChain, LangGraph, MCP, GuideLLM</dd></div>
    <div><dt>Machine learning</dt><dd>Python, PyTorch, TensorFlow, scikit-learn, LightGBM, CNNs, NLP, reinforcement learning</dd></div>
    <div><dt>Software</dt><dd>FastAPI, Django, Next.js, React Native, C / C++, PostgreSQL, MySQL</dd></div>
    <div><dt>Infrastructure</dt><dd>Docker, Compose, NVIDIA Container Toolkit, Keycloak / LDAP (OIDC), Linux, Git</dd></div>
    <div><dt>Certificates</dt><dd>${papers.map(p => `${esc(p.title)} (${esc(p.issuer)})`).join('; ')}</dd></div>
    <div><dt>Languages</dt><dd>${person.languages.map(l => `${l.name} (${l.level.toLowerCase().replace('c1', 'C1')})`).join(', ')}</dd></div>
  </dl>
</section>
<p class="lg-note">Competition results: official ${link(SOURCES.haickBoard.url, 'HAICK leaderboard')} and ${link(SOURCES.exaiBoard.url, 'EXAI live ranking')}. This version: ${VERSION}.</p>`;
}
