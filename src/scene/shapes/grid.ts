import { ballOf, type PieceList } from './pack';

/**
 * A field of heights laid out as rows and columns, drawn in patches. Every patch exists at several levels of detail;
 * its edge keeps every vertex at every level, so neighbours of different detail meet without a gap.
 */
export type Field = { W: number; H: number; pos: Float32Array; nrm: Float32Array };

/** The kept rows or columns between two ends: every `step`th one, and all that must stay. */
export const every = (from: number, to: number, step: number, always: (i: number) => boolean = () => false) => {
  const out: number[] = [];
  for (let i = from; i <= to; i++) if (i === from || i === to || (i - from) % step === 0 || always(i)) out.push(i);
  // a sliver before the end is worse than one wider step
  if (out.length > 2 && !always(out[out.length - 2]) && out[out.length - 1] - out[out.length - 2] < step / 2) out.splice(out.length - 2, 1);
  return out;
};

/** Triangles of one patch; `cols` and `rows` are the kept lines, both ends included. Seen from above they turn left (rows run away from the rider). */
export function weave(f: Field, cols: number[], rows: number[], alive: ((i: number) => boolean) | null, out: number[]) {
  const { W } = f, c0 = cols[0], c1 = cols[cols.length - 1], r0 = rows[0], r1 = rows[rows.length - 1], loop: number[] = [];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < cols.length - 1; i++) {
    const ca = cols[i], cb = cols[i + 1], ra = rows[j], rb = rows[j + 1];
    if (alive) {
      let any = false;
      for (let r = ra; r <= rb && !any; r++) for (let c = ca; c <= cb; c++) if (alive(r * W + c)) { any = true; break; }
      if (!any) continue;
    }
    if (cb - ca === 1 && rb - ra === 1) {
      const a = ra * W + ca, b = a + 1, d = a + W, e = d + 1;
      out.push(a, b, d, b, e, d); continue;
    }
    // once round the cell, with every vertex along the sides that lie on the patch's own edge
    loop.length = 0; const turn = [0, 0, 0, 0];
    turn[0] = loop.length; if (ra === r0) for (let c = ca; c < cb; c++) loop.push(ra * W + c); else loop.push(ra * W + ca);
    turn[1] = loop.length; if (cb === c1) for (let r = ra; r < rb; r++) loop.push(r * W + cb); else loop.push(ra * W + cb);
    turn[2] = loop.length; if (rb === r1) for (let c = cb; c > ca; c--) loop.push(rb * W + c); else loop.push(rb * W + cb);
    turn[3] = loop.length; if (ca === c0) for (let r = rb; r > ra; r--) loop.push(r * W + ca); else loop.push(rb * W + ca);
    const n = loop.length;
    // fan out from a corner none of whose two sides carries extra vertices, if there is one
    const plain = [ra !== r0, cb !== c1, rb !== r1, ca !== c0];
    let from = 0; for (let k = 0; k < 4; k++) if (plain[k] && plain[(k + 3) % 4]) { from = turn[k]; break; }
    for (let k = 1; k < n - 1; k++) out.push(loop[from], loop[(from + k) % n], loop[(from + k + 1) % n]);
  }
}

/** How far the full surface strays from the coarser one, straight out from it, in metres. */
export function stray(f: Field, cols: number[], rows: number[], alive: ((i: number) => boolean) | null): number {
  const { W, pos, nrm } = f; let worst = 0;
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < cols.length - 1; i++) {
    const ca = cols[i], cb = cols[i + 1], ra = rows[j], rb = rows[j + 1];
    if (cb - ca === 1 && rb - ra === 1) continue;
    const a = (ra * W + ca) * 3, b = (ra * W + cb) * 3, d = (rb * W + ca) * 3, e = (rb * W + cb) * 3;
    for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) {
      const v = r * W + c, o = v * 3; if (alive && !alive(v)) continue;
      const u = (c - ca) / (cb - ca), w = (r - ra) / (rb - ra), k0 = (1 - u) * (1 - w), k1 = u * (1 - w), k2 = (1 - u) * w, k3 = u * w;
      let dist = 0;
      for (let x = 0; x < 3; x++) dist += (pos[o + x] - (pos[a + x] * k0 + pos[b + x] * k1 + pos[d + x] * k2 + pos[e + x] * k3)) * nrm[o + x];
      worst = Math.max(worst, Math.abs(dist));
    }
  }
  return worst;
}

/**
 * Cut a field into patches of `cw` columns by `rh` rows. Each gets coarser levels: for every share of the triangles in
 * `budgets`, the way of thinning out (`tries`: every so many columns and rows) that stays closest to the full surface.
 * `least`: a level never claims to stray less than this, for what is lost in the light rather than in the outline.
 */
export function cut(f: Field, list: PieceList, o: { cw: number; rh: number; tries: [number, number][]; budgets: number[]; col?: (i: number) => boolean; row?: (i: number) => boolean; alive?: (i: number) => boolean; least?: number[]; shift?: number }) {
  const alive = o.alive ?? null, shift = o.shift ?? 0, moved = (ix: number[]) => { if (shift) for (let i = 0; i < ix.length; i++) ix[i] += shift; return ix; };
  for (let r = 0; r < f.H - 1; r += o.rh) for (let c = 0; c < f.W - 1; c += o.cw) {
    const r1 = Math.min(f.H - 1, r + o.rh), c1 = Math.min(f.W - 1, c + o.cw), full: number[] = [];
    weave(f, every(c, c1, 1), every(r, r1, 1), alive, full);
    if (!full.length) continue;
    const ball = ballOf(f.pos, new Set(full));
    const ways = o.tries.map(([sc, sr]) => {
      const cols = every(c, c1, sc, o.col), rows = every(r, r1, sr, o.row), ix: number[] = [];
      weave(f, cols, rows, alive, ix);
      return { ix, stray: stray(f, cols, rows, alive) };
    });
    const levels = [{ ix: moved(full), stray: 0 }], n = full.length;
    o.budgets.forEach((share, k) => {
      const fit = ways.filter(w => w.ix.length <= n * share).sort((a, b) => a.stray - b.stray)[0], last = levels[levels.length - 1];
      if (fit && fit.ix.length < last.ix.length * 0.75) levels.push({ ix: moved([...fit.ix]), stray: Math.max(fit.stray, last.stray, o.least?.[k] ?? 0) });
    });
    list.add(ball, levels);
  }
}

/** Normals of a skewed grid from its own neighbours. `y` replaces the heights, if given. */
export function normals(W: number, H: number, pos: Float32Array, y: Float32Array | null = null): Float32Array {
  const out = new Float32Array(pos.length), h = (i: number) => (y ? y[i] : pos[i * 3 + 1]);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = r * W + c, a = r * W + Math.max(0, c - 1), b = r * W + Math.min(W - 1, c + 1), d = Math.max(0, r - 1) * W + c, e = Math.min(H - 1, r + 1) * W + c;
    const x1 = pos[b * 3] - pos[a * 3], z1 = pos[b * 3 + 2] - pos[a * 3 + 2], h1 = h(b) - h(a), x2 = pos[e * 3] - pos[d * 3], z2 = pos[e * 3 + 2] - pos[d * 3 + 2], h2 = h(e) - h(d);
    const det = x1 * z2 - x2 * z1 || 1e-9, gx = (h1 * z2 - h2 * z1) / det, gz = (x1 * h2 - x2 * h1) / det, m = 1 / Math.hypot(gx, 1, gz);
    out[i * 3] = -gx * m; out[i * 3 + 1] = m; out[i * 3 + 2] = -gz * m;
  }
  return out;
}
