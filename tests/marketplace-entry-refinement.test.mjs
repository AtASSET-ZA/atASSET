import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Marketplace entry uses concise atASSET wording', async () => {
  const source = await read('app/marketplace/page.tsx');

  assert.match(source, /Explore assets on atASSET/);
  assert.match(source, /Discover owner-approved assets or browse machinery currently listed for sale/);
  assert.doesNotMatch(source, /Choose an option/);
  assert.doesNotMatch(source, /Choose where you want to go/);
});

test('Marketplace choices use the Workspace tiles, destinations and audience previews', async () => {
  const source = await read('app/marketplace/page.tsx');
  assert.match(source, /<WorkspaceTile label="Discovery" href="\/asset-discovery" topic="discovery" screenshot=\{screenshots.discovery\}/);
  assert.match(source, /<WorkspaceTile label="Marketplace" href="\/marketplace\/browse" topic="marketplace" screenshot=\{screenshots.marketplace\}/);
  assert.match(source, /hoverAudience\(await getAccountProfile\(session.user\)\)/);
  assert.match(source, /valuationStyles\.sectorLargeGrid.*entryStyles\.largeChoiceGrid/);
  assert.doesNotMatch(source, /<video/);
});

test('Get Estimate sector cards keep their wording bottom-aligned', async () => {
  const css = await read('app/valuation/page.module.css');
  const rules = [...css.matchAll(/\.sectorBigCardContent\s*\{([^}]*)\}/g)].map(match => match[1]);
  assert.ok(rules.some(rule => /justify-content:\s*flex-end/.test(rule)));
  assert.ok(rules.every(rule => !/justify-content:\s*space-between/.test(rule)));
});

test('both choosers keep the original large card height and pointer-only tilt', async () => {
  const css = await read('app/marketplace/marketplace-entry.module.css');
  assert.match(css, /\.entryChoiceCard\.entryChoiceCard,\s*\.largeChoiceGrid > article\s*\{\s*min-height: clamp\(19rem,/);
  assert.match(css, /prefers-reduced-motion: no-preference\)[^{]*\{\s*\.largeChoiceGrid > article:hover\s*\{\s*transform:[^;]*rotateY/);
  for (const path of ['app/marketplace/page.tsx', 'app/asset-register/dealer-register-gateway.tsx']) {
    assert.match(await read(path), /valuationStyles\.sectorLargeGrid.*entryStyles\.largeChoiceGrid/);
  }
});

test('signed-out Marketplace opens a two-card Value Asset chooser without help or subtitles', async () => {
  const header = await read('components/AppHeader.tsx');
  const publicNav = header.slice(header.indexOf('const PUBLIC_NAV_ITEMS'), header.indexOf('const DEFAULT_NAV_ITEMS'));
  assert.ok(publicNav.includes("href: '/marketplace'"));
  const source = await read('app/marketplace/page.tsx');
  const chooser = source.slice(source.indexOf('function PublicMarketplaceChoices'), source.indexOf('export default async'));
  assert.ok(source.includes('!session?.user ? <PublicMarketplaceChoices />'));
  assert.match(chooser, /What would you like to explore\?/);
  assert.deepEqual([...chooser.matchAll(/label: '([^']+)', href: '([^']+)'/g)].map(m => m.slice(1)), [
    ['Marketplace', '/marketplace/browse'], ['Discovery', '/asset-discovery'],
  ]);
  assert.match(chooser, /<Link[^]*sectorBigCardLive[^]*<ContourCardSurface[^]*sectorLabel/);
  assert.doesNotMatch(chooser, /PageHelp|<p[ >]|description=/);
  assert.ok(source.indexOf('redirect(`/marketplace/browse?') < source.indexOf('const session ='));
});
