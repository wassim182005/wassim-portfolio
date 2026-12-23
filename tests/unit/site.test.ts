import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { builtFor, siteAddress, withAddress, robots, sitemap } from '../../src/content/site';

const main = readFileSync('index.html', 'utf8'), ledger = readFileSync('ledger.html', 'utf8');
const meta = (html: string, key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1];

describe('the published address', () => {
  it('is optional, and refused when it cannot work', () => {
    expect(siteAddress(undefined)).toBeNull();
    expect(siteAddress('  ')).toBeNull();
    expect(siteAddress('https://example.com/portfolio?x=1#y')!.href).toBe('https://example.com/portfolio/');
    expect(() => siteAddress('example.com')).toThrow(/SITE_URL/);
    expect(() => siteAddress('ftp://example.com')).toThrow(/SITE_URL/);
  });

  it('comes from SITE_URL, or on Vercel from the project itself, and never for a preview', () => {
    const own = { VERCEL_PROJECT_PRODUCTION_URL: 'example.vercel.app' };
    expect(builtFor({})).toBeUndefined();
    expect(builtFor({ ...own, VERCEL_ENV: 'production' })).toBe('https://example.vercel.app/');
    expect(builtFor({ ...own, VERCEL_ENV: 'production', SITE_URL: 'https://example.com/' })).toBe('https://example.com/');
    expect(builtFor({ ...own, VERCEL_ENV: 'preview' })).toBeUndefined();
    expect(builtFor({ VERCEL_ENV: 'production' })).toBeUndefined();
  });

  it('reaches every tag that needs a full address, on both pages', () => {
    const site = siteAddress('https://example.com/portfolio')!;
    for (const [html, path, url] of [[main, '', 'https://example.com/portfolio/'], [ledger, 'ledger.html', 'https://example.com/portfolio/ledger.html']]) {
      const out = withAddress(html, path, site);
      expect(meta(out, 'og:image')).toBe('https://example.com/portfolio/og.jpg');
      expect(meta(out, 'og:url')).toBe(url);
      expect(out).toContain(`<link rel="canonical" href="${url}">`);
    }
    const person = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(withAddress(main, '', site))![1]);
    expect(person.url).toBe('https://example.com/portfolio/');
    expect(person.image).toBe('https://example.com/portfolio/og.jpg');
    expect(robots(site)).toContain('Sitemap: https://example.com/portfolio/sitemap.xml');
    expect(sitemap(site)).toContain('<loc>https://example.com/portfolio/ledger.html</loc>');
  });
});

describe('sharing data', () => {
  it('is complete on both pages, address or not', () => {
    for (const html of [main, ledger]) for (const key of ['description', 'og:type', 'og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:locale', 'twitter:card']) expect(meta(html, key), key).toBeTruthy();
    expect(robots(null)).not.toContain('Sitemap');
  });
});
