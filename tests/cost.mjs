// What a million pixels cost in each landscape, and how that compares with the small drawing that src/scene/quality.ts times before
// it chooses one. Prints the numbers behind BENCH and WEIGHT there. Needs a browser with GPU timers (Chrome on a desktop).
// Usage: node tests/cost.mjs [baseUrl] [width] [height] [p,p,...]
import { chromium } from 'playwright';
const [base = 'http://localhost:4173/', w = '1600', h = '1000', ps = '0,0.16,0.3,0.45,0.6,0.77,0.9,1'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const rows = {};
for (const tier of ['high', 'mid', 'low']) {
  const page = await (await browser.newContext({ viewport: { width: +w, height: +h }, reducedMotion: 'reduce' })).newPage();
  await page.goto(`${base}?cinema&p=0&tier=${tier}`);
  await page.waitForFunction(() => document.querySelector('canvas.world')?.classList.contains('is-live'), null, { timeout: 60000 });
  rows[tier] = await page.evaluate(async ps => {
    const W = window.__world, r = W.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), wait = ms => new Promise(q => setTimeout(q, ms));
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }'));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, 'uniform float k; out vec4 c; void main() { vec4 v = vec4(gl_FragCoord.xy, k, 1.0) * 0.01; for (int i = 0; i < 96; i++) v = fract(v.yzwx * 1.37 + v * v * 0.61 + 0.173); c = v; }'));
    gl.linkProgram(prog); gl.getProgramParameter(prog, gl.LINK_STATUS);
    const tex = gl.createTexture(), fb = gl.createFramebuffer(), vao = gl.createVertexArray();
    r.resetState(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1024, 1024); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); r.resetState();
    const timed = async draw => { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); draw(); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush(); while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await wait(0); const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); return ms; };
    const bench = () => timed(() => { r.resetState(); gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, 1024, 1024); gl.useProgram(prog); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.drawArrays(gl.TRIANGLES, 0, 3); r.resetState(); });
    const out = [], c = r.domElement, mp = c.width * c.height / 1e6;
    for (const p of ps) {
      W.snap(p); const t0 = performance.now(); do await wait(120); while ((W.stats.busy || W.stats.curtain) && performance.now() - t0 < 9000);
      W.stop(); const f = [], b = [], cpu = [];
      for (let i = 0; i < 14; i++) { b.push(await bench() / 2 / 1.048576); f.push(await timed(() => { const t = performance.now(); W.update(0); W.render(); cpu.push(performance.now() - t); })); }
      const m = a => [...a.slice(3)].sort((x, y) => x - y)[(a.length - 3) >> 1]; out.push({ p, frame: m(f) / mp, bench: m(b), cpu: m(cpu), mp });
    }
    return out;
  }, ps.split(',').map(Number));
  await page.close();
}
await browser.close();
console.log('p'.padEnd(6), Object.keys(rows).map(t => `${t}: ms/Mpx  ×bench  cpu`.padEnd(30)).join(''));
rows.high.forEach((_, i) => console.log(String(rows.high[i].p).padEnd(6), Object.values(rows).map(r => `${r[i].frame.toFixed(2)}  ${(r[i].frame / r[i].bench).toFixed(1)}  ${r[i].cpu.toFixed(2)}`.padEnd(30)).join('')));
const ratio = Object.fromEntries(Object.entries(rows).map(([t, r]) => [t, median(r.map(x => x.frame / x.bench))])), most = Object.fromEntries(Object.entries(rows).map(([t, r]) => [t, Math.max(...r.map(x => x.frame / x.bench))]));
console.log(`BENCH (middle, median of all places): ${ratio.mid.toFixed(1)}, at the dearest place ${most.mid.toFixed(1)}`);
console.log(`WEIGHT: high ${(ratio.high / ratio.mid).toFixed(2)}, mid 1, low ${(ratio.low / ratio.mid).toFixed(2)}  (pixels drawn: ${Object.values(rows).map(r => r[0].mp.toFixed(2)).join(' / ')} M)`);
