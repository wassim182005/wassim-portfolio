/**
 * Small typesetting rules for the whole page, applied once at build time: a number stays with its per cent sign, and
 * a name such as BGE-M3 or Qwen3-235B-A22B is never broken at its hyphens. Only running text is touched, never tags,
 * drawings or form options.
 */
const VERBATIM = /^<(\/?)(svg|script|style|title|option|textarea)\b/i;
const NAME = /[A-Za-z0-9.]*[A-Za-z0-9]-(?:[A-Za-z0-9.]+-)*[A-Za-z0-9.]*[A-Za-z0-9]/g;

export function typeset(html: string): string {
  let verbatim = 0, whole = 0;                      // inside a drawing or a script; inside something already kept whole
  return html.split(/(<[^>]*>)/).map(part => {
    if (part.startsWith('<')) {
      const m = VERBATIM.exec(part); if (m && !part.endsWith('/>')) verbatim += m[1] ? -1 : 1;
      if (/^<span class="nb"/.test(part)) whole = 1; else if (whole && part === '</span>') whole = 0;
      return part;
    }
    if (verbatim > 0) return part;
    const text = part.replace(/(\d) %/g, '$1\u00a0%');
    return whole ? text : text.replace(NAME, w => (/\d/.test(w) && w.length <= 22 ? `<span class="nb">${w}</span>` : w));
  }).join('');
}
