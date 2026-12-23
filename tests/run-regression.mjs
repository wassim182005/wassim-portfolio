// Runs the regression groups side by side (seven at a time, the heaviest first) and prints one summary.
// ENGINE=firefox or ENGINE=webkit: four at a time, because those test builds paint with the processor and would only wait for one another.
// A group that is not done after ten minutes hangs: it is ended and counts as failed.
import { spawn } from 'node:child_process';
const base = process.argv[2] || 'http://localhost:4173/';
const only = process.argv[3]?.split(' ');
const JOBS = only || ['nav-phone-0', 'nav-desktop-0', 'links', 'nav-landscape-0', 'nav-tablet-0', 'nav-phone-1', 'nav-phone-2', 'nav-desktop-1', 'nav-desktop-2', 'nav-landscape-1', 'nav-tablet-1', 'history', 'sound', 'layout,contact', 'filter', 'slow', 'lost,works', 'motion', 'rest', 'glide', 'focus', 'names', 'band', 'starts', 'cards-phone', 'cards-desktop', 'closeup', 'steady', 'results,sizes', 'walk', 'hover', 'failure,nojs', 'type', 'instagram,menu', 'leave,stills', 'rescue', 'samples', 'bars', 'budget', 'engine'];
let failed = 0, passed = 0; const queue = [...JOBS];
const one = () => new Promise(res => {
  const g = queue.shift(); if (!g) return res();
  const p = spawn(process.execPath, ['tests/regression.mjs', base, g]); let out = ''; const t0 = Date.now();
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  const hangs = setTimeout(() => { out += '\nended after ten minutes'; p.kill(); }, 600000);
  p.on('close', (exit, signal) => {
    clearTimeout(hangs); const code = exit || signal;
    passed += (out.match(/^PASS/gm) || []).length; const f = out.match(/^FAIL.*$/gm) || []; failed += f.length;
    console.log(`${f.length || code ? '✗' : '✓'} ${g} (${((Date.now() - t0) / 1000).toFixed(0)} s)${f.length ? '\n   ' + f.map(x => x.slice(0, 400)).join('\n   ') : code ? '\n' + out.slice(-600) : ''}`);
    if (code && !f.length) failed++;
    res(one());
  });
});
await Promise.all(Array.from({ length: (process.env.ENGINE || 'chrome') === 'chrome' ? 7 : 4 }, one));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
