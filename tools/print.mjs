// Photographs the wanted poster itself (scene/poster.ts), alone and straight on in its morning light: the sheet for the
// page without WebGL and for the close look, with the same paper, ink, nails and folds as the one in the landscape.
//   src/assets/poster/print.avif, print.webp      as it lies on the page
//   src/assets/poster/print-l.avif, print-l.webp  the close look (fetched only when somebody opens it)
// Usage: npm run build && npx vite preview --port 4173 (leave running), then: node tools/print.mjs [baseUrl]
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:4173/', OUT = 'src/assets/poster', W = 1664, H = 2392;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' })).newPage();
p.on('pageerror', e => { throw e; });
await p.goto(`${base}?cinema&p=0.16&stand=poster&at=0.5,0.5,0.9&tier=high`);
await p.waitForFunction(() => document.documentElement.classList.contains('poster-live') && document.documentElement.dataset.scans === 'ready', null, { timeout: 90000 });
await p.waitForTimeout(1500);
const shot = await p.evaluate(([W, H]) => {
  const w = window.__world, group = w.stage.poster.group, cam = w.camera, own = new Set();
  w.stop(); w.setPost({ grain: false, vignette: false, bloom: false, shafts: false, nd: false });
  group.traverse(o => own.add(o));
  w.stage.scene.traverse(o => { if (!own.has(o) && (o.isMesh || o.isPoints || o.isLine)) { o.visible = false; o.layers.mask = 0; } });       // (some show themselves again before every picture)
  const [sheet, shade] = group.children; shade.visible = false;                       // the shadow belongs to the boards
  group.updateMatrixWorld(true); cam.clearViewOffset();
  const D = 9, tall = 1.3225 * 1.035, q = sheet.getWorldQuaternion(cam.quaternion.clone()), c = sheet.getWorldPosition(cam.position.clone());
  cam.quaternion.copy(q); cam.position.set(0, 0, D).applyQuaternion(q).add(c);
  cam.aspect = W / H; cam.fov = 2 * Math.atan(tall / 2 / D) * 180 / Math.PI; cam.near = 1; cam.far = 60; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const on = colour => { w.renderer.setClearColor(colour, 1); w.render(); return w.renderer.domElement.toDataURL('image/png'); };
  return { size: [w.renderer.domElement.width, w.renderer.domElement.height], black: on(0x000000), white: on(0xffffff) };
}, [W, H]);
await b.close();
const raw = async u => sharp(Buffer.from(u.split(',')[1], 'base64')).removeAlpha().raw().toBuffer(), [bl, wh] = [await raw(shot.black), await raw(shot.white)], [w, h] = shot.size;
// what differs between the two pictures is not the sheet
const out = Buffer.alloc(w * h * 4), full = [0, 1, 2].map(k => wh[k] - bl[k]);
for (let i = 0; i < w * h; i++) {
  const a = Math.max(0, Math.min(1, 1 - ((wh[i * 3] - bl[i * 3]) / full[0] + (wh[i * 3 + 1] - bl[i * 3 + 1]) / full[1] + (wh[i * 3 + 2] - bl[i * 3 + 2]) / full[2]) / 3));
  for (let k = 0; k < 3; k++) out[i * 4 + k] = a > 0.02 ? Math.min(255, (bl[i * 3 + k] - bl[k] * (1 - a)) / a) : 170;
  out[i * 4 + 3] = a * 255;
}
const flat = () => sharp(out, { raw: { width: w, height: h, channels: 4 } });
await Promise.all([
  flat().resize(1000).avif({ quality: 56, effort: 6 }).toFile(`${OUT}/print.avif`), flat().resize(1000).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(`${OUT}/print.webp`),
  flat().avif({ quality: 58, effort: 6 }).toFile(`${OUT}/print-l.avif`), flat().webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(`${OUT}/print-l.webp`),
]);
console.log(`${w} x ${h}`, fs.readdirSync(OUT).map(n => `${n} ${(fs.statSync(`${OUT}/${n}`).size / 1024) | 0} kB`).join(', '));
