// Every check, against the production build: types and unit tests, behaviour, accessibility, résumé, rendered contrast.
// npm test (all of it, about five minutes)     npm run test:quick (leaves out the contrast ride)
// Starts a preview server when none is running, and stops only the one it started.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const quick = process.argv.includes('quick'), base = 'http://localhost:4173/';
const results = [];
const run = (name, args, label = name) => new Promise(done => {
  const t0 = Date.now(), p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let out = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', code => {
    results.push({ label, code }); const lines = out.trim().split('\n');
    console.log(`${code ? '✗' : '✓'} ${label} (${((Date.now() - t0) / 1000).toFixed(0)} s)  ${code ? '\n' + lines.slice(-25).join('\n') : lines.filter(l => /\d+ passed|below WCAG|Tests /.test(l)).pop()?.trim() ?? ''}`);
    done();
  });
});
const answer = () => fetch(base).then(r => r.text()).catch(() => null);

let server = null, page = await answer();
if (page === null) {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 40 && page === null; i++) { await new Promise(r => setTimeout(r, 250)); page = await answer(); }
}
if (page === null || page !== fs.readFileSync('dist/index.html', 'utf8')) { console.error('Port 4173 does not serve this build. Run "npm run build" and free the port.'); server?.kill(); process.exit(1); }

try {
  await Promise.all([run('types', ['node_modules/typescript/bin/tsc', '--noEmit', '-p', '.']), run('unit', ['node_modules/vitest/vitest.mjs', 'run', 'tests/unit'], 'unit tests')]);
  await run('regression', ['tests/run-regression.mjs', base], 'behaviour');
  await Promise.all([run('a11y', ['tests/a11y.mjs', base], 'accessibility'), run('resume', ['tests/resume.mjs', base], 'résumé')]);
  if (!quick) {
    await Promise.all([run('c1', ['tests/contrast.mjs', 'desktop,phone,small'], 'contrast, live: desktop and phones'), run('c2', ['tests/contrast.mjs', 'desktop,laptop,phone', 'none'], 'contrast, stills: desktop and phone')]);
    await Promise.all([run('c3', ['tests/contrast.mjs', 'laptop,tablet,landscape'], 'contrast, live: laptop, tablet, landscape'), run('c4', ['tests/contrast.mjs', 'tablet,small,landscape', 'none'], 'contrast, stills: tablet and small')]);
  }
} finally { server?.kill(); }
const bad = results.filter(r => r.code);
console.log(bad.length ? `\n${bad.length} of ${results.length} suites failed: ${bad.map(b => b.label).join(', ')}` : `\nAll ${results.length} suites passed`);
process.exit(bad.length ? 1 : 0);
