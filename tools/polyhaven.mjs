// Fetches the CC0 Poly Haven scans used in the landscape and packs them small.
// Originals stay in assets-src/polyhaven (git-ignored cache); packed files go to src/assets/scans.
//   surfaces: one AVIF per material, RG = slope (from the normal map), B = tone (albedo, lighting removed), A = height
//   objects:  quantised geometry in one .bin (every number as the step from the one before it, then gzip: the browser unpacks
//             that by itself, so no decoder has to travel along), plus an albedo AVIF and a normal/occlusion AVIF
// Usage: node tools/polyhaven.mjs            (needs network only for what is not cached yet)
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const SRC = 'assets-src/polyhaven', OUT = 'src/assets/scans', UA = { 'User-Agent': 'cc0-asset-packer/1.0' };
fs.mkdirSync(OUT, { recursive: true });

const SURFACES = [   // id, output name, edge px, AVIF quality, what alpha holds, quarter turn (ripples face the wind, timber its grain, along u)
  ['cliff_side', 'cliff', 2048, 56, 'cavity', false], ['rocky_trail', 'scree', 1024, 60, 'stones', false],
  ['gravelly_sand', 'gravel', 1024, 56, 'height', false], ['aerial_beach_01', 'ripple', 1024, 60, 'height', true],
  ['rough_wood', 'wood', 1024, 58, 'cavity', true],
];
const OBJECTS = [    // id, output name, texture px, triangles close up and, for what is scattered over the land, further away and as a dot in the distance
  ['namaqualand_boulder_03', 'boulder-a', 768, 7000, 700, 110], ['namaqualand_boulder_04', 'boulder-b', 768, 7000, 700, 110], ['namaqualand_boulder_06', 'boulder-c', 768, 6000, 600, 110],
  ['wine_barrel_01', 'barrel', 512, 5200], ['wooden_lantern_01', 'lantern', 512, 5200], ['wooden_crate_01', 'crate', 512, 3600], ['wooden_bucket_01', 'bucket', 512, 3200], ['brass_pot_01', 'pot', 512, 2600],
];

async function get(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return file;
}
const files = async id => JSON.parse(fs.readFileSync(await get(`https://api.polyhaven.com/files/${id}`, `${SRC}/${id}/files.json`), 'utf8'));

async function surface([id, name, px, q, alpha, turn]) {
  const f = await files(id), res = px > 1024 ? '2k' : '1k';
  const pick = (...keys) => { for (const k of keys) if (f[k]?.[res]) { const t = f[k][res]; return (t.jpg || t.png).url; } throw new Error(`${id}: no ${keys}`); };
  const [diff, nor, disp] = await Promise.all([['diff', pick('Diffuse', 'diff')], ['nor', pick('nor_gl')], ['disp', pick('Displacement', 'disp')]]
    .map(([k, url]) => get(url, `${SRC}/${id}/${k}${path.extname(url)}`)));
  const raw = (p, ch) => { let s = sharp(p).resize(px, px, { kernel: 'lanczos3' }); if (turn) s = s.rotate(90); s = ch === 1 ? s.greyscale().extractChannel(0) : s.removeAlpha().toColourspace('srgb'); return s.raw().toBuffer(); };
  const [L, N, H] = await Promise.all([raw(diff, 1), raw(nor, 3), raw(disp, 1)]);
  // (one channel out again: a blurred single-channel image comes back as three)
  const blurred = (buf, sigma) => sharp(buf, { raw: { width: px, height: px, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer();
  // tone: albedo with its broad stains removed, so the shader's own palette decides the colour
  const wide = await blurred(L, px / 14);
  const stretch = (buf, lo, hi) => { const h = new Uint32Array(256); for (const v of buf) h[v]++; let a = 0, b = 255, c = 0; while (c < buf.length * lo) c += h[a++]; c = 0; while (c < buf.length * hi) c += h[b--]; return [a, Math.max(b, a + 1)]; };
  const T = Buffer.alloc(px * px); for (let i = 0; i < T.length; i++) T[i] = Math.max(0, Math.min(255, 128 + (L[i] - wide[i]) * 1.0));
  const [t0, t1] = stretch(T, 0.004, 0.004), [h0, h1] = stretch(H, 0.002, 0.002);
  // cavity: how far a point lies behind its surroundings, at a few sizes (dark joints and undercuts)
  let A = H, a0 = h0, a1 = h1;
  if (alpha === 'cavity') {
    const [near, far, broad] = await Promise.all([blurred(H, px / 170), blurred(H, px / 40), blurred(H, px / 11)]);
    A = Buffer.alloc(px * px);
    for (let i = 0; i < A.length; i++) A[i] = Math.max(0, Math.min(255, 215 + (H[i] - near[i]) * 5 + (H[i] - far[i]) * 1.6 + Math.max(-80, Math.min(30, (H[i] - broad[i]) * 0.8)) + Math.min(0, T[i] - 104) * 1.5));
    a0 = 0; a1 = 255;
  }
  if (alpha === 'stones') { const [lo] = stretch(H, 0.54, 0.002); a0 = lo; }      // the bed becomes zero: only stones stand proud of it
  const out = Buffer.alloc(px * px * 4);
  for (let i = 0; i < px * px; i++) {
    // normal (OpenGL, y up) → surface slope dh/du, dh/dv, stored as 0.5 ± s/2 with a soft limit like the baked maps
    const nx = N[i * 3] / 127.5 - 1, ny = N[i * 3 + 1] / 127.5 - 1, nz = Math.max(0.08, N[i * 3 + 2] / 127.5 - 1);
    let sx = -nx / nz, sy = -ny / nz; if (turn) [sx, sy] = [sy, -sx]; const k = 1 / Math.sqrt(1 + sx * sx + sy * sy); sx *= k; sy *= k;
    out[i * 4] = Math.round(127.5 + 127.5 * sx); out[i * 4 + 1] = Math.round(127.5 + 127.5 * sy);
    out[i * 4 + 2] = Math.max(0, Math.min(255, 128 + ((T[i] - t0) / (t1 - t0) - 0.5) * 255));
    out[i * 4 + 3] = Math.max(0, Math.min(255, ((A[i] - a0) / (a1 - a0)) * 255));
  }
  // flip rows: WebGL reads v upwards
  const img = sharp(out, { raw: { width: px, height: px, channels: 4 } }).flip();
  const rgb = await img.clone().removeAlpha().avif({ quality: q, chromaSubsampling: '4:4:4', effort: 6 }).toBuffer();
  const a = await img.clone().extractChannel(3).avif({ quality: q - 8, effort: 6 }).toBuffer();
  fs.writeFileSync(`${OUT}/${name}.avif`, rgb); fs.writeFileSync(`${OUT}/${name}-h.avif`, a);
  // a half-size set for lighter devices
  const half = await sharp(out, { raw: { width: px, height: px, channels: 4 } }).flip().resize(px / 2, px / 2).raw().toBuffer();
  const hs = sharp(half, { raw: { width: px / 2, height: px / 2, channels: 4 } });
  fs.writeFileSync(`${OUT}/${name}-s.avif`, await hs.clone().removeAlpha().avif({ quality: 62, chromaSubsampling: '4:4:4', effort: 5 }).toBuffer());
  fs.writeFileSync(`${OUT}/${name}-s-h.avif`, await hs.clone().extractChannel(3).avif({ quality: 52, effort: 5 }).toBuffer());
  return `${name}: ${(rgb.length + a.length) / 1024 | 0} kB @${px}`;
}

async function object([id, name, px, ...wanted]) {
  const f = await files(id), g = f.gltf['1k'].gltf, dir = `${SRC}/${id}`;
  await get(g.url, `${dir}/${path.basename(g.url)}`);
  await Promise.all(Object.entries(g.include).map(([rel, v]) => get(v.url, `${dir}/${rel}`)));
  const doc = JSON.parse(fs.readFileSync(`${dir}/${path.basename(g.url)}`, 'utf8'));
  const bins = doc.buffers.map(b => fs.readFileSync(`${dir}/${b.uri}`));
  const read = i => {
    const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType], out = new Float64Array(a.count * n);
    const stride = v.byteStride || n * T.BYTES_PER_ELEMENT, dv = new DataView(bins[v.buffer].buffer, bins[v.buffer].byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0));
    const rd = { 5126: 'getFloat32', 5125: 'getUint32', 5123: 'getUint16', 5121: 'getUint8' }[a.componentType];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[rd](k * stride + c * T.BYTES_PER_ELEMENT, true);
    return { n, count: a.count, d: out };
  };
  // merge every primitive of every mesh node, in world space
  const P = [], N = [], T = [], I = []; let base = 0;
  const mul = (m, p, w) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * w);
  const local = n => { if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1]; };
  const mm = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const visit = (i, m) => { const n = doc.nodes[i], w = mm(m, local(n));
    if (n.mesh !== undefined && !/lod[1-9]/i.test(n.name || '')) for (const pr of doc.meshes[n.mesh].primitives) {
      const p = read(pr.attributes.POSITION), nn = read(pr.attributes.NORMAL), uv = read(pr.attributes.TEXCOORD_0), ix = read(pr.indices);
      for (let k = 0; k < p.count; k++) { P.push(...mul(w, [p.d[k * 3], p.d[k * 3 + 1], p.d[k * 3 + 2]], 1)); const q = mul(w, [nn.d[k * 3], nn.d[k * 3 + 1], nn.d[k * 3 + 2]], 0), l = Math.hypot(...q) || 1; N.push(q[0] / l, q[1] / l, q[2] / l); T.push(uv.d[k * 2], uv.d[k * 2 + 1]); }
      for (const v of ix.d) I.push(v + base); base += p.count;
    }
    (n.children || []).forEach(c => visit(c, w)); };
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  doc.scenes[doc.scene || 0].nodes.forEach(n => visit(n, ID));
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let k = 0; k < P.length / 3; k++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[k * 3 + c]); hi[c] = Math.max(hi[c], P[k * 3 + c]); }
  // fewer triangles, spent where the shape needs them; the normal map keeps the fine relief
  const pos = Float32Array.from(P), attr = new Float32Array((P.length / 3) * 5);
  for (let k = 0; k < P.length / 3; k++) attr.set([N[k * 3], N[k * 3 + 1], N[k * 3 + 2], T[k * 2], T[k * 2 + 1]], k * 5);
  const shape = tris => {
    let ix = Uint32Array.from(I);
    if (tris * 3 < ix.length) [ix] = MeshoptSimplifier.simplifyWithAttributes(ix, pos, 3, attr, 5, [0.35, 0.35, 0.35, 0.6, 0.6], null, tris * 3, 0.08, []);
    if (tris * 3 < ix.length * 0.8) [ix] = MeshoptSimplifier.simplifySloppy(ix, pos, 3, null, tris * 3, 0.2);
    const [remap, V] = MeshoptEncoder.reorderMesh(ix, true, true), src = new Uint32Array(V);
    remap.forEach((to, from) => { if (to !== 0xffffffff) src[to] = from; });
    if (V > 65535) throw new Error('too many vertices');
    // eight columns of steps (position, normal, texture), then the corners of the triangles, counted back from the newest one
    const steps = (n, at) => { const lowB = Buffer.alloc(n), highB = Buffer.alloc(n); let was = 0; for (let k = 0; k < n; k++) { const v = at(k), d = (v - was) << 16 >> 16, z = ((d << 1) ^ (d >> 31)) & 0xffff; was = v; lowB[k] = z & 255; highB[k] = z >> 8; } return [lowB, highB]; };
    const cols = [
      ...[0, 1, 2].flatMap(c => steps(V, k => Math.round(((P[src[k] * 3 + c] - lo[c]) / (hi[c] - lo[c] || 1)) * 16383))),
      ...[0, 1, 2].flatMap(c => steps(V, k => Math.max(-127, Math.min(127, Math.round(N[src[k] * 3 + c] * 127))))),
      ...[0, 1].flatMap(c => steps(V, k => Math.max(0, Math.min(8191, Math.round((((T[src[k] * 2 + c] % 1) + 1) % 1) * 8191))))),
    ];
    const backL = Buffer.alloc(ix.length), backH = Buffer.alloc(ix.length); let next = 0;
    ix.forEach((v, k) => { const d = next - v; if (d < 0) throw new Error('corners out of order'); if (!d) next++; backL[k] = d & 255; backH[k] = d >> 8; });
    return { V, N: ix.length, data: [...cols, backL, backH] };
  };
  // how many shapes, their common box, and for each its numbers of points and of corners; then all of them, the finest first
  const shapes = wanted.map(shape), head = Buffer.alloc(28 + shapes.length * 8), made = shapes.map(s => s.N / 3);
  head.writeUInt32LE(shapes.length, 0); [...lo, ...hi].forEach((v, k) => head.writeFloatLE(v, 4 + k * 4)); shapes.forEach((s, k) => { head.writeUInt32LE(s.V, 28 + k * 8); head.writeUInt32LE(s.N, 32 + k * 8); });
  fs.writeFileSync(`${OUT}/${name}.bin`, Buffer.concat([head, gzipSync(Buffer.concat(shapes.flatMap(s => s.data)), { level: 9 })]));
  // textures: albedo; normal xy + occlusion
  const inc = Object.keys(g.include), tex = re => { const k = inc.find(x => re.test(x)); if (!k) throw new Error(`${id}: ${re} in ${inc}`); return `${dir}/${k}`; };
  await sharp(tex(/diff|_col|albedo/i)).resize(px, px).removeAlpha().avif({ quality: 58, effort: 5 }).toFile(`${OUT}/${name}-c.avif`);
  const nor = await sharp(tex(/nor/i)).resize(px, px).removeAlpha().raw().toBuffer();
  let arm = null; try { arm = await sharp(tex(/arm|_ao/i)).resize(px, px).removeAlpha().raw().toBuffer(); } catch { /* some assets ship without occlusion */ }
  const pk = Buffer.alloc(px * px * 3); for (let i = 0; i < px * px; i++) { pk[i * 3] = nor[i * 3]; pk[i * 3 + 1] = nor[i * 3 + 1]; pk[i * 3 + 2] = arm ? arm[i * 3] : 255; }
  await sharp(pk, { raw: { width: px, height: px, channels: 3 } }).avif({ quality: 62, chromaSubsampling: '4:4:4', effort: 5 }).toFile(`${OUT}/${name}-n.avif`);
  const kb = ['.bin', '-c.avif', '-n.avif'].map(e => fs.statSync(`${OUT}/${name}${e}`).size / 1024 | 0);
  return `${name}: ${I.length / 3} → ${made.join(' / ')} tris, size ${hi.map((h, c) => (h - lo[c]).toFixed(2)).join('x')} m, ${kb.join('+')} kB`;
}

const only = process.argv[2]?.split(',');
const jobs = [...SURFACES.map(s => [s[1], () => surface(s)]), ...OBJECTS.map(o => [o[1], () => object(o)])].filter(([n]) => !only || only.includes(n));
const res = await Promise.allSettled(jobs.map(([, f]) => f()));
res.forEach((r, i) => console.log(r.status === 'fulfilled' ? r.value : `${jobs[i][0]} FAILED ${r.reason?.message}`));
