import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const cost = read('app/my-invoices/my-invoices-client.tsx');
const fuel = read('app/fuel/fuel-client.tsx');
const modal = read('components/CaptureChoiceModal.tsx');

test('cost and fuel capture share the maintenance cards and the original entry routes', () => {
  assert.match(modal, /choice\.maintenanceChoiceGrid/);
  assert.equal(modal.match(/choice\.maintenanceChoiceCard/g).length, 3);
  assert.match(modal, /data-cost-choice-modal=/);
  assert.match(modal, /data-fuel-slip-choice-modal=/);
  assert.match(cost, /onManual=\{\(\) => chooseCaptureMethod\('manual'\)/);
  assert.match(cost, /onRecurring=\{!dealerMode && !sharedFlow \? \(\) => chooseCaptureMethod\('recurring'\) : undefined/);
  assert.match(cost, /onUpload=\{\(\) => chooseCaptureMethod\('automatic'\)/);
  assert.match(cost, /onBack=\{dealerMode && !quickLaunchActive \? \(\) => setFlow\('asset-first'\)/);
  assert.match(fuel, /onBack=\{quickLaunchAsset \? \(\) => setModalMode\('add-fuel-choice'\) : undefined/);
  assert.match(fuel, /onCancel=\{\(\) => closeFuelSlipFlow\(\{ force: true \}\)/);
  assert.match(fuel, /onUpload=\{\(\) => startFuelSlipFlow\('automatic'\)/);
  assert.match(fuel, /onManual=\{\(\) => startFuelSlipFlow\('manual'\)/);
});

test('cost card titles and amounts share typography, and Manage uses the fuel action layout', () => {
  const cardStyles = read('app/my-invoices/cost-card.module.css');
  assert.match(cost, /<h2 className=\{styles\.invoiceTitle\}>\{invoice\.supplierName/);
  assert.match(cost, /<strong className=\{`\$\{styles\.invoiceTitle\} \$\{costCardStyles\.amount\}\`\}>\{formatMoney\(invoice\.totalIncVat\)/);
  const manage = cost.slice(cost.indexOf('{managedInvoice && !confirmingCostAsset ? ('), cost.indexOf('{deleteCandidateInvoice ? ('));
  assert.match(manage, /fuelStyles\.slipManageBackdrop/);
  assert.match(manage, /costCardStyles\.actions/);
  assert.match(manage, /Edit cost[\s\S]*?Download cost[\s\S]*?Delete cost/);
  assert.match(cardStyles, /\.manageBody \.actions\s*\{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(cardStyles, /@container \(max-width: 50rem\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
});
