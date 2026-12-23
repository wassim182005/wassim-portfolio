import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { renderMain, renderCredits } from '../../src/content/render';
import { renderLedger } from '../../src/content/ledger';

/** Eight digits or more after a + or a leading 0, with or without gaps: a phone number. */
const PHONE = /(?:\+|\b00?)\d(?:[ .\-()]{0,2}\d){7,}/;

/** ASCII85, in which some programs wrap the pages of a PDF. */
function ascii85(s: string) {
  const digits = Array.from(s.replace(/\s/g, '').replace(/~>[\s\S]*$/, '').replace(/z/g, '!!!!!'), c => c.charCodeAt(0) - 33), out: number[] = [];
  for (let i = 0; i < digits.length; i += 5) {
    const five = digits.slice(i, i + 5), short = 5 - five.length;
    const n = [...five, ...Array(short).fill(84)].reduce((a, d) => a * 85 + d, 0);
    out.push(...[24, 16, 8, 0].map(k => Math.floor(n / 2 ** k) % 256).slice(0, 4 - short));
  }
  return Buffer.from(out);
}

/** What a PDF shows as text, and everything it says about itself: its streams unpacked, its objects as they are. */
function inside(file: string) {
  const raw = readFileSync(file).toString('latin1'), parts = [raw.replace(/stream\r?\n[\s\S]*?endstream/g, '')];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\n?endstream/g)) {
    for (const packed of [() => Buffer.from(m[1], 'latin1'), () => ascii85(m[1])]) {
      try { parts.push(inflateSync(packed()).toString('latin1')); break; } catch { /* packed the other way, or a picture */ }
    }
  }
  const shown = parts.flatMap(p => [...p.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map(m => m[1])).join('');
  return { shown, said: [...parts[0].matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map(m => m[1]).filter(s => !/^D:\d+/.test(s)).join('\n') };
}

describe('what stays private', () => {
  it('knows a phone number when it sees one', () => {
    for (const s of ['+213 555 12 34 56', '0555 12 34 56', '00213-555-123456']) expect(PHONE.test(s), s).toBe(true);
    for (const s of ['2023 – 2028', '96.251', '0.1283', '4 × H200', '800,000']) expect(PHONE.test(s), s).toBe(false);
  });

  it('is not in the CV people can download', () => {
    const files = readdirSync('public/cv').filter(f => f.endsWith('.pdf'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const { shown, said } = inside(`public/cv/${f}`);
      expect(shown, `${f} can be read`).toContain('Belguenbour Mohamed Wassim');
      expect(PHONE.test(shown), `${f}: a phone number in the text`).toBe(false);
      expect(PHONE.test(said), `${f}: a phone number in its links or description`).toBe(false);
    }
  });

  it('is not on the pages', () => {
    for (const html of [renderMain(), renderCredits(), renderLedger(), readFileSync('index.html', 'utf8'), readFileSync('ledger.html', 'utf8')]) expect(PHONE.test(html.replace(/<svg[\s\S]*?<\/svg>/g, ''))).toBe(false);
  });
});
