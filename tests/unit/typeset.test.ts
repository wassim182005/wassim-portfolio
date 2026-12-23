import { describe, expect, it } from 'vitest';
import { typeset } from '../../src/content/typeset';
import { renderMain } from '../../src/content/render';

describe('typesetting', () => {
  it('keeps a number with its per cent sign', () => expect(typeset('<p>only 0.04 % of it</p>')).toBe('<p>only 0.04\u00a0% of it</p>'));
  it('keeps names with numbers whole, and leaves ordinary compounds alone', () => {
    expect(typeset('<p>with BGE-M3 vectors, search-and-rescue.</p>')).toBe('<p>with <span class="nb">BGE-M3</span> vectors, search-and-rescue.</p>');
    expect(typeset('<b>Qwen3.5-122B-A10B</b>.')).toBe('<b><span class="nb">Qwen3.5-122B-A10B</span></b>.');
  });
  it('does not touch tags, drawings or options', () => {
    const s = '<a href="a-1/50 %"><svg viewBox="0 0 1 1"><text>BGE-M3 5 %</text></svg></a><option>A-1</option>';
    expect(typeset(s)).toBe(s);
  });
  it('wraps nothing twice', () => { const once = typeset('<p>BGE-M3 at 5 %</p>'); expect(typeset(once)).toBe(once); });
  it('changes no word of the page', () => {
    const words = (h: string) => h.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
    expect(words(typeset(renderMain()))).toBe(words(renderMain()));
  });
});
