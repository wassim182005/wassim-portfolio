import { describe, it, expect } from 'vitest';
import { exai, haick, person } from '../../src/content/facts';
import { renderMain, renderCredits } from '../../src/content/render';
import { renderLedger } from '../../src/content/ledger';
import { composeTelegram } from '../../src/ui/contact';

describe('competition results', () => {
  const total = (list: typeof exai.challenges, key: 'points' | 'rival') => list.reduce((s, c) => s + c.weight! * c[key]!, 0);
  it('EXAI: weights add up to one and reproduce both official totals', () => {
    expect(exai.challenges.reduce((s, c) => s + c.weight!, 0)).toBeCloseTo(1, 9);
    expect(total(exai.challenges, 'points').toFixed(3)).toBe(exai.overall.score);
    expect(total(exai.challenges, 'rival').toFixed(3)).toBe(exai.overall.leaderScore);
    expect((+exai.overall.leaderScore - +exai.overall.score).toFixed(3)).toBe(exai.overall.gap);
  });
  it('HAICK: five equal fifths reproduce the official totals', () => {
    expect(haick.challenges).toHaveLength(5);
    expect(total(haick.challenges, 'points').toFixed(2)).toBe(haick.overall.score);
    expect(Math.abs(total(haick.challenges, 'rival') - +haick.overall.runnerUpScore)).toBeLessThan(0.02);     // the board rounds other teams to one decimal
  });
  it('claims no more than what is his', () => {
    expect(exai.challenges.filter(c => c.mine).map(c => [c.name, c.mine])).toEqual([['Blind Sky', 'helped'], ['Pulse', 'contributed'], ['Harvest', 'helped']]);
    expect(haick.challenges.filter(c => c.mine).map(c => [c.name, c.mine])).toEqual([['Rescue Run', 'solved'], ['GSM Visualization', 'built']]);
  });
});

describe('rendered pages', () => {
  const main = renderMain(), all = main + renderCredits() + renderLedger();
  it('have no holes', () => { expect(all).not.toMatch(/undefined|NaN|\[object|null/); });
  it('link only over https, mail, files or anchors that exist', () => {
    const ids = new Set([...(main + renderCredits()).matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
    for (const [, href] of (main + renderCredits()).matchAll(/href="([^"]+)"/g)) {
      expect(href).toMatch(/^(https:\/\/|mailto:|\.\/|#)/);
      if (href.startsWith('#')) expect(ids.has(href.slice(1)) || href === '#epilogue', href).toBe(true);
    }
  });
  it('use every id once', () => { const ids = [...main.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]); expect(ids.filter((v, i) => ids.indexOf(v) !== i)).toEqual([]); });
  it('open outside links without handing over the window', () => { for (const [tag] of all.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) expect(tag).toMatch(/rel="[^"]*noopener/); });
  it('keep the telephone number off the page', () => { expect(all).not.toMatch(/tel:|\+213|\b0[567]\d{2}[ .]?\d{2}[ .]?\d{2}[ .]?\d{2}\b/); });
});

describe('telegram', () => {
  it('carries the words exactly as typed', () => {
    const message = 'Bonjour Wassim,\n\nCan we talk about “vLLM” & RAG? 50 % off: https://example.org/?a=1&b=2#x\n  indented, émojis 🐪, tabs\tand  double  spaces.\n';
    const t = composeTelegram(person.email, '  Zoé O’Neil ', message), url = new URL(t.url);
    const body = decodeURIComponent(/body=([^&]*)/.exec(url.search)![1]);
    expect(body.replace(/\r\n/g, '\n')).toBe(`${message}\n\nZoé O’Neil`);
    expect(decodeURIComponent(/subject=([^&]*)/.exec(url.search)![1])).toBe('Message from Zoé O’Neil, via your portfolio');
    expect(url.pathname).toBe(person.email);
  });
});
