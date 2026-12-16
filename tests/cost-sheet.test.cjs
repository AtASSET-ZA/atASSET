const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');
function load(path, mocks = {}, suffix = '') {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path + '.ts', 'utf8') + suffix, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', code)((n) => mocks[n] ?? (n.startsWith('.') ? {} : require(n)), exports);
  return exports;
}
const categories = load('lib/cost-categories');
const costs = load('lib/cost-sheet', {
  './cost-categories': categories,
  '../app/my-invoices/ledger-checks': load('app/my-invoices/ledger-checks'),
});
const workbook = load('app/my-invoices/cost-workbook', {
  '../../lib/cost-sheet': costs,
  '../../lib/parts-network-csv': load('lib/parts-network-csv'),
  '../../lib/parts-network-excel': load('lib/parts-network-excel'),
  '../../lib/cost-categories': categories,
});
const asset = {
  id: '10000000-0000-4000-8000-000000000001',
  title: 'Hilux',
  usageMetric: 'km',
  usageReading: 40000,
  identifiers: ['CA 123'],
  serialNumber: '001',
};
const row = {
  asset: 'ca 123',
  supplierName: 'Workshop',
  invoiceDate: '13/11/2026',
  costCategory: 'REP',
  totalIncVat: 'R 1 150,00',
  vatAmount: '150',
  repairWorkDone: 'New filter',
};
const check = (rows, prior = []) =>
  costs.checkCosts(
    rows,
    [asset, { ...asset, id: 'b', identifiers: [], serialNumber: '002' }],
    prior,
    '2026-12-16',
  );
test('exact matching, manual disambiguation, category codes and required fields', () => {
  const [ok, many, none, chosen, bad] = check([
    row,
    { ...row, asset: 'Hilux' },
    { ...row, asset: 'Hil' },
    { ...row, asset: 'Hilux', assetId: 'b' },
    { invoiceDate: '31/02/2026', totalIncVat: '-20' },
  ]);
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.data.totalIncVat, 1150);
  assert.equal(ok.data.costCategory, 'repair');
  assert.equal(ok.data.usageMetric, 'km');
  assert.match(many.errors.asset, /Review/);
  assert.match(none.errors.asset, /Unmatched/);
  assert.equal(chosen.asset.id, 'b');
  assert.deepEqual(Object.keys(bad.errors).sort(), [...costs.required].sort());
});
test('sheet and ledger duplicates, reading conflicts and VAT are advisory and exclusion removes duplicate', () => {
  const [a] = check([row, row]);
  assert.match(a.warnings.join(), /sheet/);
  const [b] = check([row, { ...row, excluded: true }]);
  assert.deepEqual(b.warnings, []);
  const [c] = check([{ ...row, usageReading: '50000', subtotalExVat: '100' }], [a.data]);
  assert.match(c.warnings.join(), /VAT.*ledger.*reading/);
});
test('paste and CSV mapping preserve identifiers and reject duplicate fields, excess cells and excess rows', () => {
  const [headers, ...cells] = workbook.parseText(
    'VIN,Total,Date,Category,Supplier\n001,"115,00",13/11/2026,Services,"One, Ltd"',
  );
  const [result] = check(workbook.convert(cells, headers.map(costs.heading)));
  assert.equal(result.data.assetId, asset.id);
  assert.equal(result.data.supplierName, 'One, Ltd');
  assert.throws(() => workbook.convert(cells, ['asset', 'asset']));
  assert.throws(() => workbook.convert(cells, ['asset']));
  assert.throws(() => workbook.convert(Array(251).fill(['a']), ['asset']));
  assert.deepEqual(workbook.parseText('a\tb\nc\td'), [
    ['a', 'b'],
    ['c', 'd'],
  ]);
});
test('pasting into existing costs keeps blank rows and decimal commas aligned', () => {
  const cells = workbook.parseRange('115,50\r\n\r\n230,00\r\n');
  assert.deepEqual(workbook.convert(cells, ['totalIncVat']), [
    { totalIncVat: '115,50' },
    { totalIncVat: '' },
    { totalIncVat: '230,00' },
  ]);
  assert.deepEqual(workbook.parseRange('001\tWorkshop\n\t\n002\tParts'), [
    ['001', 'Workshop'], ['', ''], ['002', 'Parts'],
  ]);
  assert.equal(workbook.hasHeadings(['001', 'Parts', 'INV-1', '13/11/2026', 'Repairs']), false);
  assert.equal(workbook.hasHeadings(['Asset', 'Supplier', 'Custom']), true);
});
test('generated Excel template round trips with dates, text IDs and hidden category list', async () => {
  let url;
  const original = global.document,
    timeout = global.setTimeout;
  const excel = require('exceljs');
  try {
    global.document = {
      createElement: () => ({
        click() {
          url = this.href;
        },
      }),
    };
    global.setTimeout = (fn, ms, ...args) => (ms === 30000 ? null : timeout(fn, ms, ...args));
    await workbook.downloadTemplate();
  } finally {
    global.document = original;
    global.setTimeout = timeout;
  }
  const book = new excel.Workbook();
  await book.xlsx.load(await (await fetch(url)).arrayBuffer());
  URL.revokeObjectURL(url);
  const sheet = book.getWorksheet('Costs');
  sheet.getRow(2).values = ['001', 'Farm', '002', new Date('2026-11-13'), 'Services', 100, 15, 115];
  const sheets = await workbook.readFile(new File([await book.xlsx.writeBuffer()], 'costs.xlsx'));
  assert.equal(sheets.length, 1);
  const [headers, ...cells] = sheets[0].rows;
  assert.deepEqual(headers.map(costs.heading), costs.columns);
  const [result] = check(workbook.convert(cells, headers.map(costs.heading)));
  assert.deepEqual(result.errors, {});
  assert.equal(result.data.invoiceNumber, '002');
  assert.equal(result.data.invoiceDate, '2026-11-13');
});
test('failed batches roll back completely and replay of a committed batch is harmless', async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`create table asset_register_items(id uuid primary key,user_id text);
 insert into asset_register_items values('${asset.id}','owner');
 create table cost_sheet_receipts(owner_id text,request_id uuid,digest text, primary key(owner_id,request_id));
 create table asset_invoices(id uuid primary key default gen_random_uuid(), user_id text,asset_register_item_id uuid,created_by_display_name text,source text,cost_category text,supplier_name text,invoice_number text,invoice_date date,subtotal_ex_vat numeric,vat_amount numeric,total_inc_vat numeric,usage_metric text,usage_reading numeric,notes text);
 create table asset_invoice_blocks(invoice_id uuid,block_type text,description text,amount_ex_vat numeric,vat_amount numeric,total_inc_vat numeric,sort_order integer);`);
    const client = {
      release() {},
      async query(sql, args) {
        const r = await pg.query(sql, args);
        return { ...r, rowCount: r.affectedRows || r.rows.length };
      },
    };
    const service = load(
      'lib/my-invoices',
      { './db': { getDb: () => ({ connect: () => client }) }, './cost-categories': categories },
      '\nmyInvoiceTablesPromise=Promise.resolve();',
    );
    const [item] = check([row]);
    const id = require('node:crypto').randomUUID();
    let count = 0;
    const run = (rows, warning = false) =>
      service.saveCostSheet(
        'owner',
        id,
        rows,
        () => ({
          after() {
            if (++count === 2) throw Error('interrupted');
          },
        }),
        null,
        warning,
      );
    await assert.rejects(run([item.data, item.data]), /interrupted/);
    assert.equal((await pg.query('select * from asset_invoices')).rows.length, 0);
    await assert.rejects(run([item.data], true), /Review/);
    await run([item.data]);
    await run([item.data], true);
    await assert.rejects(run([item.data, item.data]), /already saved/);
    const invoices = await pg.query(
      'select subtotal_ex_vat::integer as net, usage_reading, description from asset_invoices i join asset_invoice_blocks b on b.invoice_id=i.id',
    );
    assert.deepEqual(invoices.rows, [{ net: 1000, usage_reading: null, description: 'New filter' }]);
  } finally {
    await pg.close();
  }
});
test('accounting snapshots distinguish estimated, recorded and unavailable readings', async () => {
  let asset = {
    kind: 'vehicle',
    hours: 1234,
    specsJson: { usageMetric: 'km', trackingUsage: { estimated: true, metric: 'km' } },
  };
  const service = load('lib/my-invoices', {
    './asset-usage': load('lib/asset-usage'),
    './asset-register-db': { getAssetRegisterItemById: async () => asset },
  });
  const capture = () => service.accountingUsageAtImport('owner', 'car', '2026-12-16');
  assert.deepEqual(await capture(), {
    assetId: 'car',
    date: '2026-12-16',
    value: 1234,
    metric: 'km',
    estimated: true,
  });
  asset.specsJson.trackingUsage.estimated = false;
  assert.equal((await capture()).estimated, false);
  asset = null;
  assert.equal(await capture(), null);
});
