import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import loadTs from './helpers/load-ts.cjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const costs = read('app/my-invoices/my-invoices-client.tsx');
const captureChoice = read('components/CaptureChoiceModal.tsx');

const ownerRegister = read('app/asset-register/asset-register-client.tsx');

test('duplicate removal warns of permanent deletion and requires typed confirmation', () => {
  assert.doesNotMatch(ownerRegister, /The asset will leave active totals but remain available to Additions & Disposals reports/);
  const warning = ownerRegister.match(/disposalStepId === 'information' && disposalDraft\.reason === 'mistake_duplicate' && <section\b([\s\S]*?)<\/section>/)?.[1];
  assert.ok(warning, 'Show the permanent removal warning for a duplicate');
  assert.match(warning, /permanently deletes the asset\. You cannot restore it from Disposed Assets\./);
  assert.match(warning, /Type DELETE to confirm/);
  assert.match(warning, /value=\{deleteConfirmation\}/);
  assert.match(ownerRegister, /removalError\(disposalDraft\.reason, disposalDraft\.disposalDate, deleteConfirmation\)/);
  const {removalError} = loadTs('lib/disposal-rules.ts');
  for (const text of ['', 'delete', 'DELETE ']) {
    assert.match(removalError('mistake_duplicate', '', text), /Type DELETE/);
  }
  assert.equal(removalError('mistake_duplicate', '', 'DELETE'), '');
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
  assert.match(ownerRegister, /selected=\{facilityPickerIds\.includes\(asset\.id\)\}/);
  assert.match(ownerRegister, /setBulkFinanceAssetIds\(facilityPickerIds\)/);
  assert.match(ownerRegister, /setBulkFinanceAssetIds\(data\.members\)/);

  // An agreement-only edit must not apply an unconfirmed change to membership.
  const payload = ownerRegister.match(/await patchAssetStatus\((\{\s*\.\.\.buildAssetStatusPayload\(section,[\s\S]*?\})\);/)?.[1];
  assert.ok(payload, 'Find the asset status save payload');
  const selected = ['tractor', 'truck'];
  const saved = ['tractor', 'trailer'];
  const group = includeFacility => vm.runInNewContext('(' + payload + ')', {
    section: 'finance', normalizedStatusDraft: {}, editingAsset: {}, buildAssetStatusPayload: () => ({}),
    grouped: true, includeFacility, bulkFinanceAssetIds: selected, facilityTermsChanged: false,
    facility: {savedMembers: saved, version: 3},
  }).facility;
  assert.deepEqual({...group(true)}, {members: selected, version: 3});
  assert.deepEqual({...group('agreement')}, {members: saved, version: 3, agreementOnly: true});
});
