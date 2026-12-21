import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const cost = read('app/my-invoices/my-invoices-client.tsx');
const fuel = read('app/fuel/fuel-client.tsx');
const modal = read('components/CaptureChoiceModal.tsx');

test('cost and fuel capture share the maintenance cards and the original entry routes', () => {
  assert.match(modal, /choice\.maintenanceChoiceGrid/);
  assert.equal(modal.match(/choice\.maintenanceChoiceCard/g).length, 4);
  assert.match(modal, /onBulk && <button[\s\S]*?Bulk upload/);
  assert.match(cost, /onBulk=\{!dealerMode && !sharedFlow && !quickLaunchActive && !assetLockedForFlow/);
  assert.match(modal, /data-cost-choice-modal=/);
  assert.match(modal, /data-fuel-slip-choice-modal=/);
  assert.match(cost, /onManual=\{\(\) => chooseCaptureMethod\('manual'\)/);
  assert.match(cost, /onRecurring=\{!dealerMode && !sharedFlow \? \(\) => chooseCaptureMethod\('recurring'\) : undefined/);
  assert.match(cost, /onUpload=\{\(\) => chooseCaptureMethod\('automatic'\)/);
  assert.match(cost, /onBack=\{dealerMode && !quickLaunchActive \? \(\) => setFlow\('asset-first'\)/);
  assert.match(fuel, /onBack=\{assetScan\?\.back \?\? \(quickLaunchAsset \? \(\) => setModalMode\('add-fuel-choice'\) : undefined\)\}/);
  assert.match(fuel, /onCancel=\{\(\) => closeFuelSlipFlow\(\{ force: true \}\)/);
  assert.match(fuel, /onUpload=\{\(\) => startFuelSlipFlow\('automatic'\)/);
  assert.match(fuel, /onManual=\{\(\) => startFuelSlipFlow\('manual'\)/);
});

test('cost card titles and amounts share typography, and Manage uses two columns when space permits', () => {
  const cardStyles = read('app/my-invoices/cost-card.module.css');
  assert.match(cost, /<h2 className=\{styles\.invoiceTitle\}>\{invoice\.supplierName/);
  assert.match(cost, /<strong className=\{`\$\{styles\.invoiceTitle\} \$\{costCardStyles\.amount\}\`\}>\{formatMoney\(invoice\.totalIncVat\)/);
  const manage = cost.slice(cost.indexOf('{managedInvoice && !confirmingCostAsset ? ('), cost.indexOf('{deleteCandidateInvoice ? ('));
  assert.match(manage, /fuelStyles\.slipManageBackdrop/);
  assert.match(manage, /costCardStyles\.actions/);
  assert.match(manage, /Edit cost[\s\S]*?Download cost[\s\S]*?Delete cost/);
  assert.match(cardStyles, /\.manageBody \.actions\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(cardStyles, /@container \(max-width: 35rem\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
});

test('single and recurring cost pickers use wizard-sized footer actions on desktop and phones', () => {
  const picker = read('app/my-invoices/cost-asset-picker.module.css');
  assert.match(cost, /<SavedAssetPicker\s+[^>]*costPickerStyles\.picker/);
  assert.match(cost, /costPickerStyles\.picker, recurringStyles\.picker/);
  assert.match(picker, /\[data-asset-choice-footer\] > button\s*\{\s*min-width: min\(8\.75rem, 100%\)/);
  assert.match(picker, /button\[data-asset-choice-action="primary"\]\s*\{\s*min-width: min\(12rem, 100%\)/);
  assert.match(picker, /@container fuelEntry \(max-width: 35rem\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1\.5fr\)[\s\S]*?min-width: 0/);
});

test('choice colours follow the action even when optional cards are omitted', () => {
  const tank = read('app/fuel/missing-fuel-entry-modal.tsx');
  const tones = (source) => Object.fromEntries(
    Array.from(source.matchAll(/data-tone="(\w+)"\s+onClick=\{on(\w+)\}/g), ([, tone, action]) => [action, tone]),
  );
  assert.deepEqual(tones(modal), { Manual: 'orange', Recurring: 'purple', Upload: 'green', Bulk: 'blue' });
  assert.deepEqual(tones(tank), { Manage: 'blue', Adjust: 'orange', MissingEntry: 'green', Report: 'purple' });
});
