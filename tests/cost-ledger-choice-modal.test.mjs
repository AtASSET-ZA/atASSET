import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';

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
  const accounting = cost.match(/\bonAccounting=\{([^{}]+)\}/)?.[1];
  assert.ok(accounting, 'Cost capture must provide the accounting option');
  const accountingAction = overrides => vm.runInNewContext('(' + accounting + ')', {
    pastExpense: false, dealerMode: false, sharedFlow: false, approvalRestricted:false, accountingTitle:'Connect accounting', desktop:{workspace:null}, assetLockedForFlow:false, quickLaunchActive:false, window:{location:{assign: url=>url}}, ...overrides,
  });
  const ownerAction = accountingAction();
  assert.equal(ownerAction(), '/account/accounting');
  for (const condition of ['pastExpense', 'dealerMode', 'sharedFlow', 'quickLaunchActive','assetLockedForFlow']) {
    assert.equal(accountingAction({[condition]: true}), undefined, condition);
  }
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

test('single cost pickers use wizard-sized footer actions on desktop and phones', () => {
  const picker = read('app/my-invoices/cost-asset-picker.module.css');
  assert.match(cost, /<SavedAssetPicker\s+[^>]*costPickerStyles\.picker/);
  assert.match(picker, /\[data-asset-choice-footer\] > button\s*\{\s*min-width: min\(8\.75rem, 100%\)/);
  assert.match(picker, /button\[data-asset-choice-action="primary"\]\s*\{\s*min-width: min\(12rem, 100%\)/);
  assert.match(picker, /@container fuelEntry \(max-width: 35rem\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1\.5fr\)[\s\S]*?min-width: 0/);
});

function loadChoice(source, name) {
  const file = ts.createSourceFile('choice.tsx', source, ts.ScriptTarget.Latest);
  const component = file.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(component, name);
  const {outputText} = ts.transpileModule(component.getText(file), {
    fileName: file.fileName,
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React},
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, React, useId: () => 'title', useLeadDialog: () => ({current: null}),
    useRef: () => ({current: null}), useEffect: () => {}, useAssetFlowTransition: () => ({pending: false}),
    styles: {}, choice: {}, capture: {}, account: {}, accountStyles: {}, dialog: {}, formatLitres: String,
    WholeRowGrid: 'div', CaptureIcon: 'svg', GearIcon: 'svg', FuelPumpIcon: 'svg', GaugeIcon: 'svg', IconBase: 'svg',
  });
  return exports.default ?? exports[name];
}

// Inspect the buttons produced by both literal JSX and the tank action helper.
function tones(element) {
  const result = {};
  function visit(node) {
    if (!React.isValidElement(node)) return;
    if (node.type === 'button' && node.props['data-tone']) {
      const action = node.props.onClick();
      assert.ok(!Object.hasOwn(result, action), 'Duplicate action: ' + action);
      result[action] = node.props['data-tone'];
    }
    React.Children.forEach(node.props.children, visit);
  }
  visit(element);
  return result;
}

test('choice colours follow the action even when optional cards are omitted', () => {
  const capture = loadChoice(modal, 'CaptureChoiceModal');
  const costProps = {kind: 'cost', title: 'Add cost', onManual: () => 'Manual', onUpload: () => 'Upload'};
  const costColours = {Manual: 'orange', Upload: 'green'};
  assert.deepEqual(tones(capture(costProps)), costColours);
  assert.deepEqual(tones(capture({...costProps, onAccounting: () => 'Recurring'})), {...costColours, Recurring: 'purple'});
  assert.deepEqual(tones(capture({...costProps, kind: 'slip', onBulk: () => 'Bulk'})), {...costColours, Bulk: 'blue'});
  assert.deepEqual(tones(capture({...costProps, onAccounting: () => 'Recurring', onBulk: () => 'Bulk'})),
    {...costColours, Recurring: 'purple', Bulk: 'blue'});

  const tank = loadChoice(read('app/fuel/missing-fuel-entry-modal.tsx'), 'ManageFuelStorageChoiceModal');
  const tankProps = {
    storage: {name: 'Tank', currentLitres: 30, capacityLitres: 100}, fuelTypeLabel: 'Diesel',
    onManage: () => 'Manage', onAdjust: () => 'Adjust', onMissingEntry: () => 'MissingEntry',
  };
  const tankColours = {Manage: 'blue', Adjust: 'orange', MissingEntry: 'green'};
  assert.deepEqual(tones(tank(tankProps)), tankColours);
  assert.deepEqual(tones(tank({...tankProps, onReport: () => 'Report'})), {...tankColours, Report: 'purple'});
});
