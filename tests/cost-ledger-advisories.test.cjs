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

test('the displayed previous reading uses the same dated neighbours as the warning', () => {
  for (const metric of ['hours', 'km']) {
    const prior = {...earlier, usageMetric:metric, usageReading:0};
    const rows = [prior, {...prior, usageReading:50, invoiceDate:'2026-09-29'},
      {...prior, usageMetric:metric === 'km' ? 'hours' : 'km', usageReading:123},
      {...prior, assetId:'truck', usageReading:123}, {...prior, usageReading:null},
      {...prior, invoiceDate:'2026-10-02', usageReading:200}, {...later, usageMetric:metric}];
    const neighbours = checks.meterNeighbours(rows, asset.id, '2026-10-02', metric);
    assert.equal(neighbours.before.value, 0);
    assert.equal(neighbours.before.date, prior.invoiceDate);
    assert.equal(neighbours.after.value, 110);
    assert.equal(checks.meterNeighbours(rows, asset.id, '2026-09-29', metric).before, undefined);
    rows.push({...prior, usageReading:44});
    assert.equal(checks.meterNeighbours(rows, asset.id, '2026-10-02', metric).before.value, 44);
    assert.match(warning(43, rows, '2026-10-02', metric), /earlier reading of 44 .* on 1 October 2026\./);
    assert.match(warning(111, rows, '2026-10-02', metric), /later reading of 110 .* on 3 October 2026\./);
  }
  assert.equal(checks.meterNeighbours([earlier],asset.id,'','hours').before,undefined);
  assert.equal(checks.meterNeighbours([{...earlier,usageMetric:'percentage'}],asset.id,'2026-10-02','percentage').before,undefined);
});
