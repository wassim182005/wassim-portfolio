/**
 * Draws the Rescue Run illustration (rescue-sim.ts) as an expedition map that fills in as the drone looks round.
 * It plays once while it is on screen, can be paused, and starts still for visitors who prefer less motion.
 */
import { painted } from './page';
import { Sim, rng, WALL, UNKNOWN, RAYS, RANGE } from './rescue-sim';

const INK = '#2a1d14', BLUE = '#1f4468', RED = '#b2321e';
/** The drone moves a pixel or two in a sixtieth of a second: more pictures than that, nobody sees. Half as many where one takes longer than DEAR_MS. */
const TURN_MS = 13, SLOW_TURN_MS = 29, DEAR_MS = 5;

export async function initRescue(still: boolean, root: HTMLElement) {
  const canvas = root.querySelector('canvas'), ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const play = q<HTMLButtonElement>('[data-r=play]'), next = q<HTMLButtonElement>('[data-r=next]'), whole = q<HTMLButtonElement>('[data-r=whole]');
  const out = { done: q('[data-o=done]'), battery: q('[data-o=battery]'), plans: q('[data-o=plans]'), seen: q('[data-o=seen]') }, said = q('[data-o=said]');
  /** The track in squares: wide beside the text, upright on a phone. */
  const size = () => { const w = canvas.clientWidth; return w > 760 ? [56, 27] : w > 520 ? [40, 26] : [28, 31]; };

  let seed = 2026, sim = new Sim(seed, size()[0], size()[1]), cell = 10, dpr = 1, running = !still, visible = false, all = false, raf = 0, last = 0, told = 0, charted = 0, turn = TURN_MS, cost = 0;
  await painted();                                            // the track is one piece of work, the first chart another, and a picture may pass in between
  const layer = () => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d')! }; };
  // the chart as far as it is known: paper, ground, rock and grid on one sheet, put together when the drone has learnt something
  const ground = layer(), rock = layer(), ghost = layer(), chart = layer();
  let mass = new Uint8Array(0), grain = new Float32Array(0);

  /* The map is drawn the way a surveyor would: smooth outlines through the squares the drone has learnt, a line of
     bedding inside the rock and hachures on the side away from the light. FINE sample points to a square. */
  const FINE = 3;
  type Look = { fill: string; line?: string; at: number; bedding?: number; hatch?: boolean };
  const contour = (g: CanvasRenderingContext2D, has: (c: number) => boolean, look: Look) => {
    const { w, h } = sim, W = w * FINE + 1, H = h * FINE + 1, soft = new Float32Array(w * h), F = new Float32Array(W * H), k = cell / FINE;
    for (let y = 0, c = 0; y < h; y++) for (let x = 0; x < w; x++, c++) {
      let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = Math.min(h - 1, Math.max(0, y + j)) * w + Math.min(w - 1, Math.max(0, x + i)); if (has(q)) s += i && j ? 0.6 : i || j ? 1.5 : 4; }
      soft[c] = s / 12.4;
    }
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
      const u = Math.min(w - 1, Math.max(0, i / FINE - 0.5)), v = Math.min(h - 1, Math.max(0, j / FINE - 0.5)), x = Math.min(w - 2, Math.floor(u)), y = Math.min(h - 2, Math.floor(v)), a = u - x, b = v - y, c = y * w + x;
      F[n] = (soft[c] * (1 - a) + soft[c + 1] * a) * (1 - b) + (soft[c + w] * (1 - a) + soft[c + w + 1] * a) * b + grain[n];
    }
    const body = new Path2D(), rim = new Path2D(), bed = new Path2D(), ticks = new Path2D(), px = [0, 1, 1, 0], py = [0, 0, 1, 1];
    const walk = (T: number, paint: boolean) => {
      for (let j = 0; j < H - 1; j++) for (let i = 0, run = -1; i < W; i++) {
        const n = j * W + i, inside = i < W - 1 && F[n] >= T && F[n + 1] >= T && F[n + W] >= T && F[n + W + 1] >= T;
        if (paint) { if (inside && run < 0) run = i; else if (!inside && run >= 0) { body.rect(run * k, j * k, (i - run) * k, k); run = -1; } }
        if (i === W - 1 || inside) continue;
        const f = [F[n], F[n + 1], F[n + W + 1], F[n + W]]; if (f.every(q => q < T)) continue;
        const poly: number[] = [], cut: number[] = [];
        for (let e = 0; e < 4; e++) {
          const m = (e + 1) & 3; if (f[e] >= T) poly.push(i + px[e], j + py[e]);
          if (f[e] >= T !== f[m] >= T) { const t = (T - f[e]) / (f[m] - f[e]), x = i + px[e] + (px[m] - px[e]) * t, y = j + py[e] + (py[m] - py[e]) * t; poly.push(x, y); cut.push(x, y); }
        }
        if (paint) { body.moveTo(poly[0] * k, poly[1] * k); for (let q = 2; q < poly.length; q += 2) body.lineTo(poly[q] * k, poly[q + 1] * k); body.closePath(); }
        for (let q = 0; q + 3 < cut.length; q += 4) { const to = paint ? rim : bed; to.moveTo(cut[q] * k, cut[q + 1] * k); to.lineTo(cut[q + 2] * k, cut[q + 3] * k); }
        if (paint && look.hatch && cut.length === 4) {
          const gx = f[1] + f[2] - f[0] - f[3], gy = f[2] + f[3] - f[0] - f[1], d = Math.hypot(gx, gy) || 1, shade = -(gx * 0.5 + gy * 0.86) / d;      // light from the upper left
          if (shade > 0.1) { const x = (cut[0] + cut[2]) / 2 * k, y = (cut[1] + cut[3]) / 2 * k, l = cell * (0.28 + 0.5 * shade * (0.6 + grain[n] * 6)); ticks.moveTo(x, y); ticks.lineTo(x + (gx / d) * l, y + (gy / d) * l); }
        }
      }
    };
    walk(look.at, true); if (look.bedding) walk(look.bedding, false);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.restore();
    g.lineCap = g.lineJoin = 'round'; g.fillStyle = look.fill; g.fill(body);
    if (look.hatch) { g.strokeStyle = 'rgba(42,29,20,.6)'; g.lineWidth = Math.max(0.8, cell * 0.05); g.stroke(ticks); }
    if (look.bedding) { g.strokeStyle = 'rgba(42,29,20,.4)'; g.lineWidth = Math.max(0.7, cell * 0.045); g.stroke(bed); }
    if (look.line) { g.strokeStyle = look.line; g.lineWidth = Math.max(1.2, cell * 0.095); g.stroke(rim); }
  };
  const ROCK: Look = { fill: '#b98f5f', line: INK, at: 0.37, bedding: 0.86, hatch: true };
  /** Rock is drawn a little way in from the faces the rays have touched; nothing beyond that. */
  const learn = () => {
    const { w, h } = sim; if (!sim.fresh.length) return;
    for (const c of sim.fresh) if (sim.known[c] === WALL) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const x = (c % w) + i, y = Math.floor(c / w) + j; if (x >= 0 && y >= 0 && x < w && y < h && sim.walls[y * w + x]) mass[y * w + x] = 1; }
    contour(ground.g, c => sim.known[c] !== UNKNOWN || mass[c] === 1, { fill: '#f4ead0', line: 'rgba(42,29,20,.28)', at: 0.4 });
    contour(rock.g, c => mass[c] === 1, ROCK);
    sim.fresh.length = 0; compile();
  };
  const compile = () => {
    const g = chart.g, W = canvas.width / dpr, H = canvas.height / dpr, plate = (c: HTMLCanvasElement, a = 1) => { g.globalAlpha = a; g.drawImage(c, 0, 0, W, H); g.globalAlpha = 1; };
    // country nobody has looked at yet: darker paper, faint survey grid
    g.fillStyle = '#d6c193'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(42,29,20,.16)'; g.lineWidth = 0.7; g.beginPath();
    for (let x = -H; x < W; x += 7) { g.moveTo(x, H); g.lineTo(x + H, 0); } g.stroke();
    plate(ground.c); if (all) plate(ghost.c, 0.42); plate(rock.c);
    g.strokeStyle = 'rgba(42,29,20,.13)'; g.lineWidth = 1; g.beginPath(); for (let x = 4; x < sim.w; x += 4) { g.moveTo(x * cell, 0); g.lineTo(x * cell, H); } for (let y = 4; y < sim.h; y += 4) { g.moveTo(0, y * cell); g.lineTo(W, y * cell); } g.stroke();
  };
  /** The whole track, for whoever asks to see it. */
  const reveal = () => contour(ghost.g, c => sim.walls[c] === 1, { ...ROCK, bedding: undefined });

  const layout = () => {
    const w = canvas.clientWidth; if (!w) return;
    const [gw, gh] = size();
    dpr = Math.min(2, window.devicePixelRatio || 1); turn = TURN_MS; cost = 0;
    if (sim.w !== gw || sim.h !== gh) sim = new Sim(seed, gw, gh);
    cell = w / gw;
    for (const c of [canvas, ground.c, rock.c, ghost.c, chart.c]) { c.width = Math.round(w * dpr); c.height = Math.round(gh * cell * dpr); }
    canvas.style.aspectRatio = `${gw} / ${gh}`;
    for (const l of [ground, rock, ghost, chart]) l.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // a small irregularity in every line, always the same for the same track
    const r = rng(seed * 31 + gw), W = gw * FINE + 1, coarse = Float32Array.from({ length: (gw + 2) * (gh + 2) }, r); mass = new Uint8Array(gw * gh);
    grain = Float32Array.from({ length: W * (gh * FINE + 1) }, (_, n) => { const u = (n % W) / FINE, v = Math.floor(n / W) / FINE, x = Math.floor(u), y = Math.floor(v), a = u - x, b = v - y, c = y * (gw + 2) + x; return ((coarse[c] * (1 - a) + coarse[c + 1] * a) * (1 - b) + (coarse[c + gw + 2] * (1 - a) + coarse[c + gw + 3] * a) * b - 0.5) * 0.24; });
    if (all) reveal();
    sim.fresh = Array.from(sim.known.keys()).filter(c => sim.known[c]); learn();
    draw();
  };

  const draw = () => {
    const g = ctx, W = canvas.width / dpr, H = canvas.height / dpr, P = (p: { x: number; y: number }) => [p.x * cell, p.y * cell] as const;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.drawImage(chart.c, 0, 0, W, H);

    const [x, y] = P(sim.pos);
    if (!sim.finished) {
      const glow = g.createRadialGradient(x, y, 0, x, y, RANGE * cell); glow.addColorStop(0, 'rgba(178,50,30,.2)'); glow.addColorStop(1, 'rgba(178,50,30,.03)');
      g.fillStyle = glow; g.beginPath(); for (let i = 0; i < RAYS; i++) { const a = (i / RAYS) * Math.PI * 2, r = sim.rays[i] * cell; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill();
      g.strokeStyle = 'rgba(178,50,30,.34)'; g.lineWidth = 0.8; g.beginPath(); for (let i = 0; i < RAYS; i += 2) { const a = (i / RAYS) * Math.PI * 2, r = sim.rays[i] * cell; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.stroke();
      g.fillStyle = RED; for (let i = 0; i < RAYS; i++) if (sim.hits[i]) { const a = (i / RAYS) * Math.PI * 2, r = (sim.rays[i] + 0.12) * cell; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, Math.max(1.3, cell * 0.1), 0, 7); g.fill(); }
    }
    g.lineJoin = g.lineCap = 'round';
    if (sim.trail.length > 1) { g.strokeStyle = 'rgba(42,29,20,.78)'; g.lineWidth = Math.max(1.4, cell * 0.11); g.beginPath(); g.moveTo(...P(sim.base)); for (const p of sim.trail) g.lineTo(...P(p)); g.stroke(); }
    if (sim.path.length) { g.setLineDash([cell * 0.42, cell * 0.36]); g.strokeStyle = BLUE; g.lineWidth = Math.max(1.8, cell * 0.15); g.beginPath(); g.moveTo(x, y); for (const p of sim.path) g.lineTo(...P(p)); g.stroke(); g.setLineDash([]); }

    // where it set out from
    const [bx, by] = P(sim.base), R = Math.max(8.5, cell * 0.62);
    g.fillStyle = '#f4ead0'; g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(bx - R, by + R * 0.8); g.lineTo(bx, by - R); g.lineTo(bx + R, by + R * 0.8); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(bx, by - R); g.lineTo(bx, by + R * 0.8); g.stroke();
    // the calls, with the time each has left as a ring
    g.textAlign = 'center'; g.textBaseline = 'middle';
    sim.drops.forEach((d, i) => {
      const [dx, dy] = P(d), left = Math.max(0, 1 - sim.t / d.due), on = i === sim.target;
      g.fillStyle = d.done !== null ? '#c9b78c' : '#fffaf0'; g.beginPath(); g.arc(dx, dy, R, 0, 7); g.fill();
      g.strokeStyle = 'rgba(42,29,20,.35)'; g.lineWidth = 3.4; g.beginPath(); g.arc(dx, dy, R + 2.4, 0, 7); g.stroke();
      if (d.done === null) { g.strokeStyle = left < 0.3 ? RED : BLUE; g.beginPath(); g.arc(dx, dy, R + 2.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); g.stroke(); }
      if (on) { g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.arc(dx, dy, R + 6.4, 0, 7); g.stroke(); }
      g.strokeStyle = g.fillStyle = INK;
      if (d.done !== null) { g.lineWidth = 2.2; g.beginPath(); g.moveTo(dx - R * 0.45, dy); g.lineTo(dx - R * 0.08, dy + R * 0.38); g.lineTo(dx + R * 0.5, dy - R * 0.4); g.stroke(); }
      else { g.font = `600 ${Math.round(R * 1.35)}px "Newsreader Variable", Georgia, serif`; g.fillText(String(i + 1), dx, dy + 1); }
    });
    // the drone
    const s = Math.max(9, cell * 0.8); g.save(); g.translate(x, y); g.rotate(sim.heading + Math.PI / 4);
    g.strokeStyle = INK; g.lineWidth = Math.max(2, s * 0.2); g.beginPath(); g.moveTo(-s * 0.72, 0); g.lineTo(s * 0.72, 0); g.moveTo(0, -s * 0.72); g.lineTo(0, s * 0.72); g.stroke();
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.fillStyle = 'rgba(255,250,238,.9)'; g.lineWidth = 1.5; g.beginPath(); g.arc(u * s * 0.76, v * s * 0.76, s * 0.4, 0, 7); g.fill(); g.stroke(); const a = running ? sim.t * 40 : 0.6; g.lineWidth = 1.2; g.beginPath(); g.moveTo(u * s * 0.76 + Math.cos(a) * s * 0.32, v * s * 0.76 + Math.sin(a) * s * 0.32); g.lineTo(u * s * 0.76 - Math.cos(a) * s * 0.32, v * s * 0.76 - Math.sin(a) * s * 0.32); g.stroke(); }
    g.rotate(-Math.PI / 4); g.fillStyle = RED; g.beginPath(); g.arc(0, 0, s * 0.3, 0, 7); g.fill(); g.beginPath(); g.moveTo(s * 0.62, 0); g.lineTo(s * 0.28, -s * 0.2); g.lineTo(s * 0.28, s * 0.2); g.fill(); g.restore();
    report();
  };

  /** Even the same words, written again, have the browser lay the sheet out and paint it once more. */
  const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
  const report = () => {
    let known = 0; for (const k of sim.known) if (k) known++;
    write(out.done, `${sim.delivered} of ${sim.drops.length}`); write(out.battery, `${Math.round(sim.battery * 100)} %`);
    write(out.plans, String(sim.plans)); write(out.seen, `${Math.round(known / sim.known.length * 100)} %`);
  };
  const label = () => { play.textContent = sim.finished ? 'Fly it again' : running ? 'Pause' : 'Play'; };
  const tick = (now: number) => {
    raf = 0; if (!running || !visible || sim.finished) return;
    if (now - last < turn) { raf = requestAnimationFrame(tick); return; }
    const dt = Math.min(0.05, (now - last) / 1000), from = performance.now(); last = now;
    sim.step(dt); if (now - charted > 70 || sim.finished) { charted = now; learn(); } draw();
    cost += (performance.now() - from - cost) * 0.06; if (cost > DEAR_MS) turn = SLOW_TURN_MS;
    if (sim.finished) { said.textContent = `All ${sim.drops.length} delivered, ${sim.drops.filter(d => (d.done ?? 0) <= d.due).length} of them in time. Back at camp with ${Math.round(sim.battery * 100)} % battery.`; label(); return; }
    raf = requestAnimationFrame(tick);
  };
  const go = () => { if (!raf && running && visible && !sim.finished) { last = performance.now(); raf = requestAnimationFrame(tick); } label(); };
  const fresh = (s: number) => { seed = s; sim = new Sim(seed, sim.w, sim.h); said.textContent = ''; layout(); go(); };

  layout();
  if (still) { for (let i = 0; i < 4000 && sim.delivered < 3 && !sim.finished; i++) sim.step(1 / 30); learn(); draw(); }
  label();
  play.addEventListener('click', () => { if (sim.finished) { running = true; fresh(seed); return; } running = !running; go(); draw(); });
  next.addEventListener('click', () => { running = true; fresh(seed + 1 + (told++ % 3)); });
  whole.addEventListener('click', () => { all = !all; whole.setAttribute('aria-pressed', String(all)); if (all) reveal(); compile(); draw(); });
  let width = canvas.clientWidth;
  new ResizeObserver(() => { if (Math.abs(canvas.clientWidth - width) > 1) { width = canvas.clientWidth; layout(); go(); } }).observe(canvas);
  new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; go(); }, { threshold: 0.25 }).observe(canvas);
  void document.fonts?.ready.then(draw);
}
