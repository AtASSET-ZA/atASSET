import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const tracker = read('lib/dealer-maintenance-tracker.ts');

test('all shared maintenance permissions are probed and repairable', () => {
  const probe = tracker.split('with access_schema as (')[1].split('from public.dealer_maintenance_access')[0];
  const columns = new Set([...tracker.matchAll(/add column if not exists (\w+) boolean/g)].map(match => match[1]));
  assert.ok(columns.has('invoice_only'));
  for (const key of read('lib/shared-asset-contributions.ts').match(/'can_\w+'/g) ?? []) {
    assert.ok(columns.has(key.slice(1, -1)), key);
  }
  for (const column of columns) assert.match(probe, new RegExp('\\b' + column + '\\b'));
});

test('startup upgrades existing grants without overriding their cost mode', () => {
  const migration = 'database/migrations/202-dealer-maintenance-invoice-only.sql';
  assert.ok(read('scripts/migrate-annual-review.mjs').includes(migration));
  assert.match(read(migration), /ALTER TABLE IF EXISTS public\.dealer_maintenance_access\s+ADD COLUMN IF NOT EXISTS invoice_only boolean;/i);
});

test('both maintenance entry points distinguish failed loads from empty schedules', () => {
  for (const path of ['app/tracking/page.tsx', 'app/dealer/maintenance/page.tsx']) {
    const page = read(path);
    assert.match(page, /listInitialDealerTrackedAssets\(\{[^}]+\}\)\.catch\(maintenanceLoadFailed\)/);
    assert.match(page, /profile\.accountStatus !== 'active'[\s\S]+initialLoad \?[\s\S]+: <MaintenanceLoadError/);
  }
  assert.match(read('components/MaintenanceLoadError.tsx'), /window\.location\.reload\(\)/);
});
