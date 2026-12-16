import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const costs = read('app/my-invoices/my-invoices-client.tsx');
const captureChoice = read('components/CaptureChoiceModal.tsx');

const ownerRegister = read('app/asset-register/asset-register-client.tsx');

const collaboration = read('lib/accounting-collaboration.ts');

test('disposal keeps the duplicate warning but removes the normal orange disclaimer', () => {
  assert.doesNotMatch(ownerRegister, /The asset will leave active totals but remain available to Additions & Disposals reports/);
  assert.match(ownerRegister, /Deleting this asset removes it from shared links, recipient inboxes and maintenance tracking\. Its final snapshot and deletion audit are retained/);
  assert.match(ownerRegister, /disposalDraft\.reason === 'mistake_duplicate'/);
});

test('recurring commitment uses concise copy and the shared saved-asset picker', () => {
  assert.match(costs, /<CaptureChoiceModal\s+kind="cost"[\s\S]*?onRecurring=/);
  assert.match(captureChoice, /<strong>Add recurring cost<\/strong>\s*<small>Set up a cost that repeats on a schedule\.<\/small>/);
  assert.match(costs, /Actual paid invoices remain separate in the Cost Ledger\./);
  assert.doesNotMatch(costs, /This does not create an expense\. Add each actual invoice or payment/);
  assert.match(costs, /recurringAssetPickerOpen/);
  assert.match(costs, /Choose Saved Assets/);
  assert.match(costs, /recurringPickerAssetIds/);
  assert.match(costs, /aria-pressed=\{isSelected\}/);
  assert.match(costs, /assetIds: recurringAssetIds/);
  assert.doesNotMatch(costs, /<select[^>]*multiple/);
});

test('owner group finance exposes card-based multi-asset selection', () => {
  assert.match(ownerRegister, /<SavedAssetPicker[\s\S]*?titleId="bulk-finance-assets-title"/);
  assert.match(read('app/fuel/fuel-client.tsx'), /<SavedAssetPicker[\s\S]*?titleId="fuel-slip-target-title"/);
  assert.match(ownerRegister, /facility:\{members:bulkFinanceAssetIds/);
  assert.match(ownerRegister, /setBulkFinanceAssetIds\(data\.members\)/);

});
