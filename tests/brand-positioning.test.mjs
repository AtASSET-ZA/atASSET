import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const layout = read('app/layout.tsx');
const homePage = read('app/home-hero-experience.tsx');
const aboutPage = read('app/about-us/page.tsx');
const footer = read('components/AppFooter.tsx');
const publicBrandSources = [layout, homePage, aboutPage, footer].join('\n');

test('uses the atASSET name in browser and social metadata', () => {
  assert.match(layout, /atASSET \| Asset Management & Valuation Software South Africa/);
  assert.match(layout, /applicationName: 'atASSET'/);
  assert.match(layout, /openGraph:[\s\S]*?title: brandTitle[\s\S]*?description: brandDescription/);
  assert.match(layout, /twitter:[\s\S]*?title: brandTitle[\s\S]*?description: brandDescription/);
});

test('uses the brand consistently on core public pages', () => {
  assert.match(homePage, /atASSET asset management software built for South Africa/);
  assert.match(aboutPage, /founder of atASSET/);
  assert.match(footer, /atASSET\. All rights reserved/);
});

test('removes the retired agricultural and industrial pricing expansion', () => {
  assert.doesNotMatch(publicBrandSources, /Agricultural & Industrial Machinery Pricing/i);
  assert.doesNotMatch(publicBrandSources, /Asset management for South Africa/i);
});

test('each public sitemap page has its own canonical URL', () => {
  const sitemap = read('app/sitemap.ts');
  const paths = [...sitemap.matchAll(/^  '(\/[^']*)',/gm)].map((match) => match[1]);
  assert.ok(paths.includes('/valuation'));
  assert.ok(paths.includes('/asset-discovery'));
  assert.match(read('app/page.tsx'), /canonical: publicSiteUrl\('\/'\)/);
  for (const path of paths.filter((path) => path !== '/')) {
    const source = read(path === '/marketplace/browse'
      ? 'app/marketplace/marketplace-browse-page.tsx'
      : `app${path}/page.tsx`);
    assert.ok(source.replace(/\s+/g, '').includes(`publicPageMetadata('${path}',`), path);
  }
  assert.match(read('lib/public-page-metadata.ts'), /alternates: \{ canonical \}/);
});

test('keeps pricing discoverable and account and share links out of the sitemap', () => {
  const sitemap = read('app/sitemap.ts');
  assert.match(sitemap, /'\/pricing'/);
  assert.doesNotMatch(read('app/pricing/page.tsx'), /index:\s*false/);
  assert.doesNotMatch(sitemap, /'\/(?:admin|account|asset-register|asset-share|document-share|documents|my-invoices|workspace)/);
  assert.match(read('app/robots.ts'), /publicSiteUrl\('\/sitemap.xml'\)/);
});

test('all sitemap routes include their own server-rendered public schema', () => {
  const schema = read('components/PublicPageSchema.tsx');
  for (const [, path] of read('app/sitemap.ts').matchAll(/^  '(\/[^']*)',/gm)) {
    const page = path === '/' ? 'app/page.tsx' : path === '/marketplace/browse'
      ? 'app/marketplace/marketplace-browse-page.tsx' : `app${path}/page.tsx`;
    assert.ok(read(page).includes(`<PublicPageSchema path="${path}"`), path);
    assert.ok(schema.includes(`'${path}':`), path);
  }
  assert.ok(schema.includes('type="application/ld+json"'));
  assert.ok(schema.includes("name: 'Kuyler Chris Geldenhuys'"));
  for (const type of ['WebSite', 'Organization', 'SoftwareApplication', 'Service', 'BreadcrumbList']) {
    assert.ok(schema.includes(`'@type': '${type}'`), type);
  }
});
