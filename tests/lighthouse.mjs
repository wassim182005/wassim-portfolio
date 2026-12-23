// Lighthouse audit (performance, accessibility, best practices, SEO), mobile and desktop.
// Usage: node tests/lighthouse.mjs [url]
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import fs from 'node:fs';

const url = process.argv[2] || 'http://localhost:4173/';
fs.mkdirSync('tests/out', { recursive: true });
for (const preset of ['mobile', 'desktop']) {
  const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox'] });
  const flags = { port: chrome.port, output: 'html', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] };
  const config = preset === 'desktop'
    ? { extends: 'lighthouse:default', settings: { formFactor: 'desktop', screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }, throttlingMethod: 'simulate', throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 } } }
    : undefined;
  const r = await lighthouse(url, flags, config);
  fs.writeFileSync(`tests/out/lighthouse-${preset}.html`, r.report);
  const c = r.lhr.categories, a = r.lhr.audits;
  const pct = k => Math.round(c[k].score * 100);
  console.log(`[${preset}] performance ${pct('performance')} | accessibility ${pct('accessibility')} | best practices ${pct('best-practices')} | SEO ${pct('seo')}`);
  for (const k of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index']) console.log(`   ${k}: ${a[k].displayValue}`);
  for (const [k, v] of Object.entries(a)) if (v.score !== null && v.score < 0.9 && v.scoreDisplayMode !== 'informative' && v.scoreDisplayMode !== 'notApplicable' && v.details?.type !== 'debugdata') console.log(`   ⚠ ${k}: ${v.title}${v.displayValue ? ' (' + v.displayValue + ')' : ''}`);
  await chrome.kill();
}
