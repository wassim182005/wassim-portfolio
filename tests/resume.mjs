// The résumé must print on exactly one page, on A4 and on US Letter, with nothing cut off and type that can be read.
// node tests/resume.mjs [base]   writes tests/out/resume-{A4,Letter}.pdf
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4173';
mkdirSync('tests/out', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };
const page = await browser.newPage();
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${base}/ledger.html`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
for (const [format, w, h] of [['A4', 210, 297], ['Letter', 215.9, 279.4]]) {
  const pdf = await page.pdf({ format, preferCSSPageSize: false, printBackground: false });
  writeFileSync(`tests/out/resume-${format}.pdf`, pdf);
  const text = pdf.toString('latin1'), pages = (text.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length;
  check(`${format} prints on one page`, pages === 1, `${pages} page(s)`);
  // the same page, laid out on screen at the printable width
  const mm = 96 / 25.4; await page.emulateMedia({ media: 'print' }); await page.setViewportSize({ width: Math.round((w - 28) * mm), height: Math.round((h - 21) * mm) });
  const m = await page.evaluate(() => ({ used: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth - innerWidth, room: innerHeight,
    small: Math.min(...[...document.querySelectorAll('.lg *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => parseFloat(getComputedStyle(e).fontSize))) * .75 }));
  const real = await page.evaluate(() => Math.round(document.querySelector('.lg').getBoundingClientRect().height));
  check(`${format} nothing runs past the margin`, m.wide <= 0, `${m.wide}px`);
  check(`${format} smallest type is at least 8.5 pt`, m.small >= 8.5, `${m.small.toFixed(1)} pt`);
  console.log(`     ${format}: text fills ${real} of ${m.room} px`);
  await page.emulateMedia({ media: null });
}
check('no errors on the page', !errors.length, errors.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
