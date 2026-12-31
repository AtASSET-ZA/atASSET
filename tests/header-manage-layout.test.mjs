import assert from 'node:assert/strict';
import test from 'node:test';
import { read, assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';

test('Subscriptions uses the shared header, zoom controls and height reservation', async () => {
  const [header, pricing, journey] = await Promise.all([
    read('components/AppHeader.tsx'), read('app/pricing/page.tsx'), read('app/home-journey.module.css'),
  ]);
  assert.match(pricing, /<AppHeader active="none" \/>/);
  assert.doesNotMatch(header, /isPricingPage|styles\.landingHeader|pathname\s*===\s*['"]\/pricing['"]/);
  assert.match(header, /data-website-zoom-host=\{headerHydrated \? 'ready' : undefined\}/);
  assert.doesNotMatch(journey, /\[data-subscriptions\][^{]*\{[^}]*--owner-header\s*:/);
});

test('desktop Manage sizing belongs to the header and applies at every website scale', async () => {
  const [layout,css]=await Promise.all([read('app/layout.tsx'),read('components/AppHeader.module.css')]);
  assert.doesNotMatch(layout,/header-manage-tuning/);
  assertNoWebsiteReflow(css);
  assert.match(css,/\.accountMenu\s*\{[^}]*width: 10\.25rem;[^}]*min-width: 10\.25rem;[^}]*flex: 0 0 10\.25rem;/);
  assert.match(css,/\.accountButton\s*\{[^}]*box-sizing: border-box;[^}]*width: 100%;[^}]*padding-left: 0\.86rem;[^}]*padding-right: 0\.94rem;/);
  assert.match(css,/\.accountPopover\s*\{[^}]*min-width: max\(18rem, 100%\)/);
  assert.match(css,/\.actions \{ min-width: max-content; \}/);
});
