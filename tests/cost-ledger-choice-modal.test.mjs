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
