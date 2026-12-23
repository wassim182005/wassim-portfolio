/**
 * What search engines and link previews need to know about the published site. They only follow full addresses,
 * and the address is not known until the site has a home, so it is given when building:
 *
 *   SITE_URL=https://example.com/ npm run build
 *
 * Without it every link stays relative: the site works anywhere, but shared links show no picture.
 */
export const PAGES = ['', 'ledger.html'];

/**
 * The address to build for: SITE_URL, or on Vercel the production address the project has there. A preview gets none,
 * because it is not the published site and must not say it is.
 */
export const builtFor = (env: Record<string, string | undefined>) =>
  env.SITE_URL?.trim() || (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}/` : undefined);

/** The address from the environment, tidied; null when there is none. Throws on one that cannot work. */
export function siteAddress(given: string | undefined): URL | null {
  if (!given?.trim()) return null;
  let u: URL | null = null;
  try { u = new URL(given.trim()); } catch { /* reported below */ }
  if (!u || !/^https?:$/.test(u.protocol)) throw new Error(`SITE_URL must be a full address such as https://example.com/, not "${given}"`);
  u.search = ''; u.hash = '';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u;
}

/** One built page with its full addresses filled in. `path` is the page's place in the site. */
export function withAddress(html: string, path: string, site: URL): string {
  const page = new URL(path, site).href, image = new URL('og.jpg', site).href;
  return html
    .replace('</title>', `</title>\n  <link rel="canonical" href="${page}">\n  <meta property="og:url" content="${page}">`)
    .replace(/(<meta property="og:image" content=")[^"]*"/, (_, start: string) => `${start}${image}"`)
    .replace('"@type": "Person",', `"@type": "Person",\n    "url": "${site.href}",\n    "image": "${image}",`);
}

export const robots = (site: URL | null) => `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${new URL('sitemap.xml', site).href}\n` : ''}`;

export const sitemap = (site: URL) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map(p => `  <url><loc>${new URL(p, site).href}</loc></url>`).join('\n')}
</urlset>
`;
