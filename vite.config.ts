import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';
import { renderMain, renderCredits } from './src/content/render.ts';
import { renderLedger } from './src/content/ledger.ts';
import { typeset } from './src/content/typeset.ts';
import { builtFor, siteAddress, withAddress, robots, sitemap } from './src/content/site.ts';

/** Injects the server-rendered content blocks into the HTML pages at build and dev time. */
function contentPlugin(): Plugin {
  return {
    name: 'frontier-content',
    // 'pre' so the injected <img> sources go through Vite's asset pipeline (hashing, bundling)
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replace('<!--@main-->', () => typeset(renderMain()))
          .replace('<!--@credits-->', () => typeset(renderCredits()))
          .replace('<!--@ledger-->', () => typeset(renderLedger()));
      },
    },
  };
}

/** Preload the fonts the first screen is set in, so the title never reflows when they arrive. */
function preloadFonts(patterns: RegExp[]): Plugin {
  return {
    name: 'preload-critical-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const links = Object.keys(ctx.bundle)
          .filter(f => patterns.some(p => p.test(f)))
          .map(f => `<link rel="preload" href="./${f}" as="font" type="font/woff2" crossorigin>`)
          .join('\n  ');
        return html.replace('</title>', `</title>\n  ${links}`);
      },
    },
  };
}

/** Full addresses for search engines and link previews, from SITE_URL (src/content/site.ts). */
function siteMeta(): Plugin {
  const site = siteAddress(builtFor(process.env));
  return {
    name: 'site-address',
    apply: 'build',
    configResolved(c) {
      c.logger.info(site ? `site address: ${site.href}` : 'SITE_URL is not set: links stay relative, and shared links will show no picture');
    },
    transformIndexHtml: { order: 'post', handler: (html, ctx) => (site ? withAddress(html, /ledger\.html$/.test(ctx.path) ? 'ledger.html' : '', site) : html) },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots(site) });
      if (site) this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(site) });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [contentPlugin(), siteMeta(), preloadFonts([/league-gothic-latin-wdth-normal-[\w-]+\.woff2$/, /newsreader-latin-wght-normal-[\w-]+\.woff2$/])],
  build: {
    target: 'es2022',
    assetsInlineLimit: 2048,
    sourcemap: false,                              // the source is not published along with the site
    license: { fileName: 'licences.md' },          // but the notices of the libraries and typefaces are
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        ledger: resolve(import.meta.dirname, 'ledger.html'),
      },
    },
  },
  server: { port: 5173 },
});
