/**
 * Single source of truth for every claim on the site.
 * Each fact traces to one of SOURCES (CV, GitHub, official leaderboards, organizer posts,
 * or statements the owner confirmed directly). Do not add a number that is not in a source.
 */

export const SOURCES = {
  cv: { label: 'CV (December 2026)', url: './cv/Belguenbour_Mohamed_Wassim_CV.pdf' },
  github: { label: 'GitHub profile', url: 'https://github.com/wassim182005' },
  gsmRepo: { label: 'GSM Dead-Zone Intelligence repository', url: 'https://github.com/wassim182005/gsm-dead-zone-intelligence' },
  haickBoard: { label: 'HAICK 26 official final private leaderboard', url: 'https://haick.leaderboard.soai-algiers.me/#private' },
  haickSite: { label: 'HAICK 26 event site (School of AI Algiers)', url: 'https://haick.soai-algiers.me/' },
  haickPost: { label: 'School of AI Algiers winners post, 21 Dec 2026', url: 'https://www.instagram.com/p/DhOSX3PjV3d/' },
  exaiBoard: { label: 'EXAI 2026 official live ranking', url: 'https://exai.etclub.online/live' },
  exaiSite: { label: 'EXAI 2026 event site (ENSIA Tech Community)', url: 'https://exai.etclub.online/' },
  exaiInsta: { label: 'ENSIA Tech Community on Instagram', url: 'https://www.instagram.com/etc_.club/' },
  kaggle: { label: 'Official challenge statements and leaderboards on Kaggle (invite-only competitions)', url: 'https://www.kaggle.com/' },
  owner: { label: 'Confirmed by Wassim (role and contributions)', url: '' },
} as const;

export const person = {
  name: 'Belguenbour Mohamed Wassim',
  shortName: 'Wassim',
  role: 'AI engineering student',
  focus: 'Agentic AI, deep learning and LLM infrastructure',
  location: 'Algiers, Algeria',
  email: 'nw_belguenbour@esi.dz',
  github: 'https://github.com/wassim182005',
  linkedin: 'https://www.linkedin.com/in/belguenbour-mohamed-wassim-4bbb1a303/',
  cv: './cv/Belguenbour_Mohamed_Wassim_CV.pdf',
  languages: [
    { name: 'Arabic', level: 'Native' },
    { name: 'French', level: 'C1' },
    { name: 'English', level: 'C1, fluent' },
  ],
};

export const education = {
  school: 'École nationale Supérieure d’Informatique (ESI, ex-INI)',
  place: 'Algiers',
  degree: 'State Engineer’s degree in Computer Science',
  years: '2023 – 2028',
  status: '4th year, Information Systems specialty',
  specialty: 'Information-systems analysis and design, ERP-based systems (Odoo), organisational systems, decision support (data analysis, optimisation)',
  courses: 'Advanced algorithms, mathematical optimisation, probability and statistics, advanced databases (PL/SQL), operating systems',
};

export const sonatrachAI = {
  org: 'Sonatrach',
  unit: 'Innovation Centre (DC Digitalisation & SI)',
  title: 'AI Engineering Intern',
  dates: 'Sept – Oct 2026',
  place: 'Algiers',
  summary:
    'Deployed, as a pair, a sovereign internal AI assistant on Sonatrach’s own GPU server. The model runs in a pilot for selected users and the data never leaves the company’s infrastructure.',
  model: 'Qwen3.5-122B-A10B-FP8',
  replaced: 'Qwen3-235B-A22B',
  serving: 'vLLM on 4 × NVIDIA H200',
  parallelism: ['Tensor parallelism (TP4)', 'Expert parallelism', 'FP8 KV cache', 'Prefix caching', 'Tool calling'],
  rag: ['Open WebUI, customised', 'Hybrid RAG: PostgreSQL + pgvector, BGE-M3, reranker, BM25', 'LDAP / Keycloak SSO (OpenID Connect)'],
  tools: ['Jupyter', 'FastAPI file server', 'OfficeCLI via mcpo', 'Word, PDF, PowerPoint and Excel skills'],
  study:
    'Compared open-source models (MoE and dense, multimodal) on a PCIe interconnect without NVLink; the study led to replacing Qwen3-235B-A22B with Qwen3.5-122B-A10B.',
  load: {
    tool: 'GuideLLM',
    users: '1 to 64 concurrent users (up to 128 for Qwen3.5)',
    failed: 0,
    throughput: '+36 %',
    latency: '−23 %',
    note: 'At 64 users, against Qwen3-235B-A22B, end-to-end, synthetic load',
  },
  docs: 'Wrote the internship report and reproducible deployment documentation, extending earlier interns’ work.',
};

export const sonatrachWeb = {
  org: 'Sonatrach',
  unit: 'Direction de Production',
  title: 'Full-Stack Engineering Intern',
  dates: 'Aug – Sept 2024',
  place: 'Algiers',
  summary: 'Built an enterprise web portal that centralises access to internal applications and essential system interfaces.',
};

/* ------------------------------------------------------------------ */
/* December 2026: two national AI competitions, thirteen days apart.   */
/* Overall rankings and per-challenge rankings are kept separate.     */
/* ------------------------------------------------------------------ */

export type Challenge = {
  name: string;
  field: string;
  brief: string;       // the task, from the official statement
  metric?: string;     // how it was scored, where the statement or the board says so
  rank: number;
  of: number;
  score: string;       // the challenge's own score, as published on its board
  weight: number;      // share of the overall score
  points: number;      // the team's points in the overall table, out of 100
  rival: number;       // the same for the team it is compared with (the winner at EXAI, the runner-up at HAICK)
  mine?: 'solved' | 'built' | 'helped' | 'contributed';
  mineNote?: string;
  kaggle?: string;
  story?: string;      // where the page tells it in full
};

export const exai = {
  name: 'EXAI 2026',
  kind: 'National AI datathon',
  organizer: 'ENSIA Tech Community',
  partner: 'Sonatrach (main partner)',
  dates: '3 – 6 Dec 2026',
  venue: 'Algerian Petroleum Institute, Boumerdès',
  format: 'Selected students, seven challenges, four days',
  team: 'blackwater',
  school: 'ESI Algiers',
  role: 'Team lead',
  overall: { rank: 2, of: 22, score: '96.251', leader: 'CORTISOL', leaderScore: '96.462', gap: '0.211' },
  // The overall table publishes every team's points per challenge. Weights are on the event site (10, 10, 16, 16, 20, 20 %);
  // Hamma Trees takes the remaining 8 %, and with it the weighted means reproduce both published totals to the last digit.
  challenges: [
    { name: 'Tarqim', field: 'Arabic NLP', brief: 'Put the punctuation back into Arabic passages: for every gap between two words, predict a period, comma, question mark, colon, or nothing.', rank: 1, of: 22, score: '0.81915', weight: 0.1, points: 100, rival: 99.47, kaggle: 'https://www.kaggle.com/competitions/exai-2026-arabic-punctuation' },
    { name: 'Blind Sky', field: 'Computer vision', brief: 'Classify galaxies in an open set: name one of five known classes, or answer “unknown” for types never seen in training.', metric: 'F1 on the unknowns × macro-F1 on the known classes', rank: 8, of: 22, score: '0.67738', weight: 0.1, points: 89.351, rival: 92.663, mine: 'helped', mineNote: 'Helped solve it', kaggle: 'https://www.kaggle.com/competitions/exai-2026-blind-sky' },
    { name: 'Pulse', field: 'Time-series forecasting', brief: 'From 30 seconds of a video player’s view and the server’s TCP view, forecast buffer level and throughput 10, 20 and 30 seconds ahead, on hostile networks.', metric: 'Lower is better', rank: 5, of: 22, score: '0.51981', weight: 0.16, points: 98.013, rival: 98.74, mine: 'contributed', mineNote: 'A small contribution', kaggle: 'https://www.kaggle.com/competitions/exai-2026-streaming-under-pressure' },
    { name: 'DroneRescue', field: 'Reinforcement learning', brief: 'The datathon’s reinforcement-learning challenge.', rank: 8, of: 22, score: '34.287907', weight: 0.16, points: 93.298, rival: 99.359 },
    { name: 'Miniature', field: 'Model compression', brief: 'The datathon’s model-compression challenge.', rank: 6, of: 22, score: '0.637694', weight: 0.2, points: 94.573, rival: 100 },
    { name: 'Harvest', field: 'Data collection and NLP', brief: 'No training set is given: collect one from a controlled review archive, then classify reviews in English, French, Arabic and Darija as negative, neutral or positive.', metric: '70 % data coverage, 30 % macro-F1', rank: 3, of: 22, score: '96.01', weight: 0.2, points: 98.959, rival: 98.701, mine: 'helped', mineNote: 'Helped solve it', kaggle: 'https://www.kaggle.com/competitions/exai-2026-review-heist' },
    { name: 'Hamma Trees', field: 'Computer vision', brief: 'Learn ten tree species of Algiers’ Jardin d’Essai du Hamma from video, then classify test photos, flag species never seen in training and name the three closest look-alikes, with at most 5 million parameters.', rank: 1, of: 22, score: '0.98755', weight: 0.08, points: 100, rival: 72.655, kaggle: 'https://www.kaggle.com/competitions/exai-2026-hamma-trees' },
  ] as Challenge[],
};

export const haick = {
  name: 'HAICK 2026',
  kind: 'National AI competition',
  organizer: 'School of AI Algiers (SOAI)',
  dates: '17 – 19 Dec 2026',
  venue: 'ESI Algiers, Oued Smar',
  format: 'Teams of four, five challenges, three days and two nights',
  team: 'BlackWater',
  overall: { rank: 1, of: 11, score: '77.90', runnerUp: 'Quantix', runnerUpScore: '74.81', publicScore: '79.94', gap: '3.09' },
  // Five challenges, a fifth each. The board gives other teams' points to one decimal.
  challenges: [
    { name: 'Token Diet', field: 'Vision-language model pruning', brief: 'Make InternVL3.5-1B cheaper to run without touching its weights: keep, merge or drop vision and text tokens anywhere from the vision encoder to the KV cache.', metric: 'Accuracy against the full model, compute and memory', rank: 5, of: 11, score: '62.06', weight: 0.2, points: 62.06, rival: 62.8, kaggle: 'https://www.kaggle.com/competitions/haick-2026-vlm-token-pruning-optimisation-challenge' },
    { name: 'Rescue Run', field: 'Autonomous drone control', brief: 'Write the controller for a search-and-rescue drone that delivers time-critical medical drops on tracks it has never seen, with 360° LiDAR and telemetry but no map.', story: '#case-rescue', metric: 'Composite cost J = 0.1283 on the private tracks, the lowest in the field (lower is better)', rank: 1, of: 11, score: '93.59', weight: 0.2, points: 93.59, rival: 85.6, mine: 'solved', mineNote: 'Solved it', kaggle: 'https://www.kaggle.com/competitions/haick-2026-drone-rescue-run' },
    { name: 'Have We Met Before?', field: 'Privacy attacks on generative models', brief: 'Membership inference against three latent diffusion models (faces, cars, objects): score how likely each image was to be in a model’s training set.', metric: 'Weighted ROC-AUC', rank: 1, of: 11, score: '82.45', weight: 0.2, points: 82.45, rival: 79.1, kaggle: 'https://www.kaggle.com/competitions/have-we-met-before-haick-26-challenge' },
    { name: 'Oasis Desk', field: 'LLM agents, attack and defence', brief: 'Train two models from Qwen3.5-4B: a service-desk agent for a fictional Saharan water cooperative that must hold its policy, and an attacker that makes the other teams’ agents break theirs.', metric: 'Every attacker plays every defender; the next best team scored 49.00', rank: 1, of: 11, score: '68.40', weight: 0.2, points: 68.4, rival: 49, kaggle: 'https://www.kaggle.com/competitions/haick27-oasis-arena' },
    { name: 'GSM Visualization', field: 'Spatio-temporal data visualisation', brief: 'Turn event-triggered fleet telemetry into a dashboard that exposes sampling bias, reveals temporal patterns and pinpoints network dead zones.', metric: 'Judged on the final presentation', story: '#case-gsm', rank: 5, of: 11, score: '83.00', weight: 0.2, points: 83, rival: 97.5, mine: 'built', mineNote: 'Built it', kaggle: 'https://www.kaggle.com/competitions/haick-2026-spatio-temporal-gsm-visualization' },
  ] as Challenge[],
};

export const crew = {
  name: 'BlackWater',
  members: [
    'Belguenbour Mohamed Wassim',
    'Zitouni Ouailimadeddine',
    'Tayeb Boudjemaa Abderahmane',
    'Bourennane Mohamedzaheir',
    'Djili Samir',
  ],
};

/** GSM Dead-Zone Intelligence: numbers copied from the repository README / REPORT (aggregate only). */
export const gsm = {
  title: 'GSM Dead-Zone Intelligence',
  repo: 'https://github.com/wassim182005/gsm-dead-zone-intelligence',
  pitch: 'An interactive dashboard that turns one year of fleet telemetry into an honest picture of where, when and how badly the GSM signal fails, and how much is actually known about each place and hour.',
  stats: [
    { value: '16.1 M', label: 'weak-signal events, March 2023 to March 2024' },
    { value: '22 %', label: 'of all degraded time sits in one Algiers zone, 0.04 % of the country' },
    { value: '×3.9', label: 'hidden spike near Oran, found automatically: 889 → 3,500 drops in one week' },
    { value: '86 %', label: 'of test cell-weeks inside the forecast’s 80 % interval' },
  ],
  methods: [
    'H3 hexagons from national scale down to a street (r4 → r8), on a colour-blind-safe bivariate map',
    'Every r4–r6 hexagon tested on every pair of weeks: exact binomial test with Benjamini–Hochberg FDR',
    'LightGBM next-week hotspot forecast with calibrated intervals, each forecast explained by its two strongest SHAP drivers',
    'A measurement artefact found in the data: 97 % of GPS jumps fall in 8 days after a collector restart',
    '21 unit tests and 63 end-to-end checks of the running app',
  ],
  stack: ['Python', 'Dash / Plotly', 'H3', 'LightGBM', 'SHAP', 'Parquet'],
};

export const bounties = [
  {
    id: 'aicamp',
    title: 'AI Camp Hackathon',
    tag: '1st place',
    when: 'Feb 2026',
    text: 'Led the team through five challenges in 24 hours: CNNs, NLP and predictive analytics.',
    link: '',
  },
  {
    id: 'swarm',
    title: 'The Refactoring Swarm',
    tag: 'Multi-agent system',
    when: 'Feb – Mar 2026',
    text: 'An orchestrated multi-agent system that analyses, fixes and suggests improvements for any Python project. Built with LangGraph.',
    link: 'https://github.com/wassim182005/The-Refactoring-Swarm2',
  },
  {
    id: 'accident',
    title: 'Accident detection from CCTV',
    tag: 'Computer vision',
    when: 'June 2026',
    text: 'Finds accidents in CCTV images. MobileNetV3-Large trained in two phases, first with the backbone frozen and then with its upper layers released, with class weights for the imbalance, and served in a Streamlit app.',
    // validation results, from the repository's README
    metrics: [{ value: '95.56 %', label: 'recall' }, { value: '89.01 %', label: 'accuracy' }, { value: '84.31 %', label: 'precision' }],
    link: 'https://github.com/wassim182005/Car_Accident_Detection',
  },
  {
    id: 'client',
    title: 'Cross-functional client project',
    tag: 'Project manager',
    when: 'Jan – Jun 2026',
    text: 'Ran a client project end to end in MS Project: deadlines, resource allocation and team efficiency.',
    link: '',
  },
  {
    id: 'quiz',
    title: 'Embedded quiz system',
    tag: 'Mobile front end',
    when: 'Mar – Jun 2025',
    text: 'Front end of a React Native quiz app connected to a Raspberry Pi server.',
    link: 'https://github.com/wassim182005/2CP-Project',
  },
];

/**
 * Capabilities, each next to the work where it was used. Whatever the CV lists without a project on this page to
 * point to goes in `carried`, so nothing looks more proven than it is.
 */
export type Work = 'sonatrach' | 'swarm' | 'accident' | 'gsm' | 'quiz' | 'client' | 'aicamp';
export const works: Record<Work, { label: string; href: string }> = {
  sonatrach: { label: 'Sonatrach', href: '#chapter-3' },
  gsm: { label: 'GSM dashboard', href: '#case-gsm' },
  swarm: { label: 'Refactoring Swarm', href: '#job-swarm' },
  accident: { label: 'Accident detection', href: '#job-accident' },
  aicamp: { label: 'AI Camp', href: '#job-aicamp' },
  quiz: { label: 'Quiz system', href: '#job-quiz' },
  client: { label: 'Client project', href: '#job-client' },
};
export const pouch: { name: string; used: { at: Work; tools: string }[] }[] = [
  { name: 'Serving large models', used: [{ at: 'sonatrach', tools: 'vLLM on multi-GPU servers, tensor and expert parallelism, FP8 models and KV cache, load testing with GuideLLM' }] },
  { name: 'Retrieval and agents', used: [{ at: 'sonatrach', tools: 'Hybrid RAG with pgvector, BGE-M3 and BM25, tool calling and MCP' }, { at: 'swarm', tools: 'LangGraph agents' }] },
  { name: 'Learning and vision', used: [{ at: 'accident', tools: 'TensorFlow and Keras, transfer learning with MobileNetV3' }, { at: 'gsm', tools: 'LightGBM and SHAP' }, { at: 'aicamp', tools: 'CNNs and NLP' }] },
  { name: 'Data and maps', used: [{ at: 'gsm', tools: 'Python, Dash and Plotly, H3 hexagons, Parquet, statistical testing with FDR control' }] },
  { name: 'Applications', used: [{ at: 'sonatrach', tools: 'FastAPI, PostgreSQL' }, { at: 'quiz', tools: 'React Native' }, { at: 'accident', tools: 'Streamlit' }] },
  { name: 'Access and delivery', used: [{ at: 'sonatrach', tools: 'Keycloak and LDAP with OpenID Connect, reproducible deployment documentation' }, { at: 'client', tools: 'MS Project' }] },
];
export const carried = ['PyTorch', 'scikit-learn', 'reinforcement learning', 'LangChain', 'Ollama', 'NCCL', 'Docker and Compose', 'NVIDIA Container Toolkit', 'Next.js', 'Django', 'C / C++', 'MySQL', 'Linux', 'Git and GitHub', 'Odoo (ERP)', 'information-systems analysis and design'];

/** `link` only where a copy is public: the certificates repository holds this one. */
export const papers: { title: string; detail?: string; issuer: string; link?: string }[] = [
  { title: 'Machine Learning', detail: 'Supervised learning, neural networks, unsupervised and reinforcement learning', issuer: 'DeepLearning.AI and Stanford' },
  { title: 'LangChain & LangGraph', issuer: 'Coursera' },
  { title: 'Deep Learning', detail: 'NVIDIA-certified', issuer: 'GOMYCODE', link: 'https://github.com/wassim182005/Certificats' },
  { title: 'Certified AI Engineering Professional', issuer: 'NVIDIA-certified' },
];
