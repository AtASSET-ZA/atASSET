const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const checks = {};
const code = readFileSync('app/my-invoices/ledger-checks.ts', 'utf8');
vm.runInNewContext(ts.transpile(code, {module: ts.ModuleKind.CommonJS}), {exports: checks});
const {duplicateCost, ledgerTotal, readingConflict} = checks;

const invoice = {id: 'a', supplierName: 'Test Farm', invoiceNumber: 'INV-1', totalIncVat: 15.05};

test('duplicate requires a supplier, number and exact cents, independent of invoice date', () => {
  const input = {supplierName: ' test  FARM ', invoiceNumber: ' inv-1 '};
  assert.equal(duplicateCost([invoice], input, 15.05), invoice);
  assert.equal(duplicateCost([invoice], input, 15.06), undefined);
  assert.equal(duplicateCost([invoice], {...input, supplierName:'Other'}, 15.05), undefined);
  assert.equal(duplicateCost([{...invoice, invoiceNumber:''}], {...input, invoiceNumber:''}, 15.05), undefined);
});

test('matching total sums stored cents, including credits and records beyond page one', () => {
  assert.equal(ledgerTotal([]), 0);
  assert.equal(ledgerTotal([...Array(101).fill(invoice), {totalIncVat: -15.04}]), 1505.01);
});

const asset = {id:'tractor', usageMetric:'hours', usageReading:120};
const earlier = {assetId:asset.id, invoiceDate:'2026-10-01', usageMetric:'hours', usageReading:90};
const later = {...earlier, invoiceDate:'2026-10-03', usageReading:110};
const warning = (reading, rows = [later, earlier], date = '2026-10-02', metric = 'hours') =>
  readingConflict(rows, asset, date, metric, reading, '2026-10-10');

test('historical meter readings use their neighbours, ignoring other units, assets and same-day ordering', () => {
  assert.match(warning(89), /earlier/);
  assert.match(warning(111), /later/);
  assert.equal(warning(100), undefined);
  assert.equal(warning(90), undefined);
  assert.equal(warning(0, [{...earlier, assetId:'other'}, {...earlier, usageMetric:'km'},
    {...earlier, invoiceDate:'2026-10-02'}]), undefined);
  assert.equal(warning(100, [{...earlier, invoiceDate:'2026-09-20', usageReading:150}, earlier]), undefined);
});

test('current reading is date-aware and percentage usage does not assume a meter', () => {
  assert.match(warning(121, []), /currently shows/);
  assert.match(warning(119, [], '2026-10-10'), /currently shows/);
  assert.equal(warning(125, [], '2026-10-10'), undefined);
  assert.equal(warning(100, [], '2026-10-10', 'percentage'), undefined);
  assert.match(warning(101, [], '2026-10-10', 'percentage'), /100%/);
});
