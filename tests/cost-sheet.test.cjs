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
  asset: '001',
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
test('unique serial matching, no asset ID bypass, category codes and required fields', () => {
  const [ok, many, none, chosen, bad] = check([
    row,
    { ...row, asset: 'Hilux' },
    { ...row, asset: 'Hil' },
    { ...row, asset: 'Hilux', assetId: 'b' },
    { invoiceDate: '31/02/2026', totalIncVat: '0' },
  ]);
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.data.totalIncVat, 1150);
  assert.equal(ok.data.costCategory, 'repair');
  assert.equal(ok.data.usageMetric, 'km');
  assert.match(many.errors.asset, /Unmatched/);
  assert.match(none.errors.asset, /Unmatched/);
  assert.ok(chosen.errors.asset);
  assert.ok(check([{ ...row, asset: 'CA 123' }])[0].errors.asset);
  assert.ok(costs.checkCosts([row], [asset, { ...asset, id: 'b' }], [], '2026-12-16')[0].errors.asset);
  assert.deepEqual(Object.keys(bad.errors).sort(), [...costs.required].sort());
});
test('VAT mismatches block import while duplicates and reading conflicts remain advisory', () => {
  const [a] = check([row, row]);
  assert.match(a.warnings.join(), /sheet/);
  const [b] = check([row, { ...row, excluded: true }]);
  assert.deepEqual(b.warnings, []);
  const [c] = check([{ ...row, usageReading: '50000', subtotalExVat: '100' }], [a.data]);
  assert.match(c.warnings.join(), /VAT.*ledger.*reading/);
  assert.match(c.errors.totalIncVat, /Subtotal plus VAT/);
  assert.deepEqual(check([{...row,subtotalExVat:'1000'}])[0].errors, {});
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
    ['001', 'Workshop'],
    ['', ''],
    ['002', 'Parts'],
  ]);
  assert.equal(workbook.hasHeadings(['001', 'Parts', 'INV-1', '13/11/2026', 'Repairs']), false);
  assert.equal(workbook.hasHeadings(['Asset', 'Supplier', 'Custom']), true);
});
test('generated Excel template round trips with dates, text IDs and category reference', async () => {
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
  assert.equal(book.getWorksheet('Categories').getCell('A2').value, 'MAIN');
  assert.equal(sheet.getCell('E2').dataValidation?.type, undefined);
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
 create table asset_invoices(id uuid primary key default gen_random_uuid(), user_id text,asset_register_item_id uuid,created_by_display_name text,source text,cost_category text,supplier_name text,invoice_number text,invoice_date date,subtotal_ex_vat numeric,vat_amount numeric,total_inc_vat numeric,usage_metric text,usage_reading numeric,notes text,invoice_document_id uuid);
 create table asset_invoice_documents(id uuid,user_id text,asset_register_item_id uuid);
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
    const doc = require('node:crypto').randomUUID();
    item.data.invoiceDocumentId = doc;
    await assert.rejects(run([item.data]), /INVOICE_DOCUMENT_NOT_FOUND/);
    await pg.query('insert into asset_invoice_documents values ($1,$2,$3)', [doc, 'owner', asset.id]);
    await run([item.data]);
    assert.equal(
      (await pg.query('select invoice_document_id from asset_invoices')).rows[0].invoice_document_id,
      doc,
    );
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
test('dates, pasted categories, usage aliases and split invoices', () => {
  let input = '';
  for (const digit of '20122026') input = costs.dateInput(input + digit);
  assert.equal(input, '20/12/2026');
  const base = {
    ...row,
    invoiceNumber: '0001',
    invoiceDate: '20122026',
    costCategory: 'Herstelwerk',
    usageReading: '3 000 km',
  };
  const [a, b] = check([base, { ...base, asset: '002' }]);
  assert.deepEqual(a.errors, {});
  assert.equal(a.data.costCategory, 'repair');
  assert.equal(a.data.usageReading, 3000);
  assert.equal(a.data.invoiceNumber, '0001');
  assert.doesNotMatch(b.warnings.join(), /duplicate/);
  assert.match(check([{ ...base, totalIncVat: '1200' }], [a.data])[0].warnings.join(), /ledger/);
  assert.ok(check([{ ...base, usageReading: '15 hrs' }])[0].errors.usageReading);
  assert.ok(check([{ ...base, costCategory: 'service or repairs' }])[0].errors.costCategory);
});
test('calculate any missing amount in cents without inventing VAT', () => {
  const [a, b, c, d, e] = check([
    row,
    { ...row, vatAmount: '', subtotalExVat: '999,99' },
    { ...row, totalIncVat: '', subtotalExVat: '1000.05' },
    { ...row, vatAmount: '' },
    { ...row, vatAmount: '1500' },
  ]);
  assert.equal(a.data.subtotalExVat, 1000);
  assert.equal(b.data.vatAmount, 150.01);
  assert.equal(c.data.totalIncVat, 1150.05);
  assert.equal(d.data.vatAmount, null);
  assert.ok(e.errors.vatAmount);
});

const tools = load('app/my-invoices/cost-tools', {
  '../../lib/cost-sheet': costs,
  '../../lib/cost-categories': categories,
});
const plan = (rows, key, value, replace = false, prior = []) =>
  tools.planEdit(check(rows, prior), [asset], prior, '2026-12-16', key, value, replace);

test('Cost tools cover all 13 fields and preserve exclusions, empty rows, files and leading zeros', () => {
  assert.deepEqual(Object.values(tools.groups).flat().sort(), [...costs.columns].sort());
  const file = {name:'invoice.pdf'};
  const rows = [{...row,file}, {...row,excluded:true}, {}, {...row,invoiceNumber:'008'}];
  const result = plan(rows,'invoiceNumber','001');
  assert.deepEqual(result.changed,[0]);
  assert.equal(result.rows[0].invoiceNumber,'001');
  assert.equal(result.rows[0].file,file);
  for (const i of [1,2,3]) assert.equal(result.rows[i],rows[i]);
  assert.equal(rows[0].invoiceNumber,undefined);
  assert.deepEqual(plan(rows,'invoiceNumber','001',true).changed,[0,3]);
  assert.equal(plan(rows,'supplierName','Shop').changed.length,0);
});

test('Cost bulk preview calculates in cents, preserves supplied values and never invents VAT', () => {
  const rows = [{...row,totalIncVat:'100.01',vatAmount:'0.01'}, {...row,excluded:true}, {}];
  const result = plan(rows,'totalIncVat','R 102,30',true);
  assert.equal(tools.totalCents(check(rows),'totalIncVat'),10001);
  assert.equal(tools.totalCents(result.after,'totalIncVat'),10230);
  assert.equal(result.after[0].data.subtotalExVat,102.29);
  assert.equal(result.rows[0].vatAmount,'0.01');
  assert.equal(plan(rows,'subtotalExVat','20').changed.length,0);
  const derived = [{...row,subtotalExVat:'1000',totalIncVat:''}];
  assert.equal(plan(derived,'totalIncVat','999').changed.length,0);
  assert.equal(plan(derived,'vatAmount','200',true).after[0].data.totalIncVat,1200);
  assert.equal(plan([{...row,vatAmount:''}],'totalIncVat','100',true).after[0].data.vatAmount,null);
  assert.ok(plan([row],'vatAmount','2000',true).error);
  assert.ok(plan([{...row,subtotalExVat:'1000'}],'totalIncVat','1500',true).warnings.length);
  assert.ok(plan([row],'totalIncVat','-12',true).error);
  assert.equal(plan([{asset:'001'}],'subtotalExVat','100').error,'');
});

test('Bulk validation matches serials only, checks units, dates and category aliases and warns on duplicates', () => {
  assert.ok(plan([row],'asset','CA 123',true).error);
  assert.ok(plan([row],'invoiceDate','31022025',true).error);
  assert.ok(plan([row],'usageReading','120 hrs').error);
  assert.equal(plan([row],'usageReading','120 km').error,'');
  assert.equal(plan([row],'costCategory','diens',true).after[0].data.costCategory,'service');
  assert.equal(plan([row],'costCategory','MAIN',true).after[0].data.costCategory,'service');
  const duplicate = plan([row,row],'invoiceNumber','001');
  assert.equal(duplicate.error,'');
  assert.ok(duplicate.warnings.includes('Possible duplicate in this sheet.'));
  const saved = {...check([row])[0].data, invoiceNumber:'001',id:'prior',assetTitle:'Hilux'};
  assert.ok(plan([row],'invoiceNumber','001',false,[saved]).warnings.includes('Possible duplicate in the ledger.'));
});
test('Cost selection scopes edits without dropping unselected costs from import',()=>{
  const rows=[{...row},{...row,invoiceNumber:'007'},{...row,excluded:true}];
  const plan=tools.planEdit(check(rows,[]),[asset],[],'2026-12-16','supplierName','New supplier',true,new Set([1,2]));
  assert.deepEqual(plan.changed,[1]);
  assert.equal(plan.rows[0],rows[0]);
  assert.equal(plan.rows[2],rows[2]);
  assert.equal(plan.after.filter(tools.target).length,2);
});

test('manual save and edit normalisation reject inconsistent VAT without inventing a rate',()=>{
  const {normalise}=load('lib/my-invoices',{'./cost-categories':categories},'\nexport const normalise=normalizeInvoiceDraft;');
  const draft={assetId:asset.id,totalIncVat:125,invoiceDate:'2026-12-01'};
  assert.throws(()=>normalise({...draft,invoiceDate:''}),/invoice date/);
  assert.throws(()=>normalise({...draft,invoiceDate:'2026-02-30'}),/invoice date/);
  assert.equal(normalise({...draft,totalIncVat:'-1 150,00',vatAmount:-150}).subtotalExVat,-1000);
  assert.throws(()=>normalise({...draft,totalIncVat:-1150,vatAmount:150}),/Subtotal plus VAT/);
  for (const invalid of [{subtotalExVat:100,vatAmount:15},{subtotalExVat:126},{vatAmount:126}]) {
    assert.throws(()=>normalise({...draft,...invalid}),/Subtotal plus VAT/);
  }
  assert.equal(normalise(draft).vatAmount,null);
  assert.equal(normalise({...draft,vatAmount:15}).subtotalExVat,110);
  assert.equal(normalise({...draft,subtotalExVat:'0.10',vatAmount:'0.20',totalIncVat:'0.30'}).totalIncVat,0.3);
});

test('credit rows keep their signs and never offset a cost without review',()=>{
  const [credit,invalid]=check([{...row,totalIncVat:'R -1 150,00',vatAmount:'-150'},{...row,totalIncVat:'-1150'}]);
  assert.deepEqual(credit.errors,{});
  assert.equal(credit.data.subtotalExVat,-1000);
  assert.match(credit.warnings.join(),/Credit note/);
  assert.ok(invalid.errors.totalIncVat);
});

test('new sheets start with invoice and amount columns and respect saved choices',()=>{
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let saved=null;
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:()=>saved,setItem:(_,value)=>{saved=value;}
    }});
    assert.deepEqual(costs.columns.filter(key=>!tools.loadVisibility().includes(key)),[
      'asset','supplierName','invoiceNumber','invoiceDate','costCategory','subtotalExVat','vatAmount','totalIncVat'
    ]);
    tools.saveVisibility([]);
    assert.deepEqual(tools.loadVisibility(),[]);
    tools.saveVisibility(['asset','notes']);
    assert.deepEqual(tools.loadVisibility(),['notes']);
  } finally {
    if(storage) Object.defineProperty(globalThis,'localStorage',storage);
    else delete globalThis.localStorage;
  }
});
