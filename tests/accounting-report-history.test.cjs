const test = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
const {audienceRow,audienceSummary}=load('lib/register-audience-report.ts');
const {projectSharedRows}=load('lib/scoped-audience-report.ts');
const date='2026-06-30';
const id='10000000-0000-4000-8000-000000000001';
const register='10000000-0000-4000-8000-000000000010';
const tractor={id,title:'Tractor',kind:'tractor',registerId:register,specsJson:{}};
const compact=value=>String(value).replace(/\s/g,'');

test('an October disposal remains in June holdings, then moves to period disposals',async()=>{
  const pg = new PGlite();
  try {
    await pg.exec(`
      CREATE TABLE asset_registers(id uuid,user_id text,financial_year_end text,business_name text);
      CREATE TABLE asset_register_items(id uuid,user_id text,lifecycle_state text,created_at timestamptz);
      CREATE TABLE asset_lifecycle_events(asset_register_item_id uuid,owner_user_id text,register_id uuid,
        event_type text,effective_date date,created_at timestamptz,amount_ex_vat numeric,reason text);
      CREATE TABLE asset_paperwork_revisions(asset_id uuid,owner_id text,section text,answers jsonb,recorded_at timestamptz,id int);
      CREATE TABLE asset_accounting_values(owner_user_id text,asset_register_item_id uuid,carrying_value numeric,
        accumulated_depreciation numeric,as_at_date date,updated_at timestamptz);
      CREATE TABLE asset_accounting_value_snapshots(owner_user_id text,asset_register_item_id uuid,accounting_book_value numeric,
        accumulated_depreciation numeric,book_value_date date,created_at timestamptz,carrying_vat_basis text,depreciation_vat_basis text);
    `);
    await pg.query("INSERT INTO asset_registers VALUES($1,'owner','02-end','Farm')",[register]);
    await pg.query("INSERT INTO asset_register_items VALUES($1,'owner','disposed','2025-01-01')",[id]);
    await pg.query(`INSERT INTO asset_lifecycle_events VALUES
      ($1,'owner',$2,'acquired','2025-01-01','2025-01-01',100000),
      ($1,'owner',$2,'disposed','2026-10-03','2026-10-03',56200)`,[id,register]);
    await pg.query(`INSERT INTO asset_paperwork_revisions VALUES
      ($1,'owner','accounting','{"disposition":"Held","treatment":"Fixed asset","depreciates":"Yes"}','2025-01-01',1)`,[id]);
    const {classifiedAssets}=load('lib/owner-accounting-status.ts',{'./db':{getDb:()=>pg}});
    assert.deepEqual(await classifiedAssets('owner',[id]),[id]);
    assert.deepEqual(await classifiedAssets('other',[id]),[]);
    await pg.query(`INSERT INTO asset_accounting_value_snapshots VALUES
      ('owner',$1,80000,20000,'2026-02-28','2026-02-28','No VAT','No VAT'),
      ('owner',$1,70000,30000,'2026-06-30','2026-06-30','No VAT','No VAT')`,[id]);
    const report=load('lib/register-audience-data.ts',{
      './db':{getDb:()=>pg},'./asset-registers':{ensureAssetRegisterTables:async()=>{}},
      './asset-register-db':{getAssetRegisterItemsByRefs:async refs=>refs.map(ref=>({...tractor,id:ref.assetId}))},
      './register-share-documents':{eligibleShareDocuments:async()=>[]},
      './asset-maintenance':{},'./asset-issue-notes':{},'./accounting-collaboration':{},
    });
    const extras=async day=>(await report.accountingDisposals('owner',[register],day)).map(item=>item.id);
    const metrics=async day=>{
      const ids=await extras(day);
      const data=await report.buildAudienceReport('owner',ids,'Accountant',day);
      return Object.fromEntries(data.summary.filter(row=>row.Metric).map(row=>[row.Metric,compact(row.Result)]));
    };
    assert.deepEqual(await extras(date),[id]);
    assert.deepEqual(await report.accountingDisposals('other',[register],date),[]);
    assert.deepEqual(await report.accountingDisposals('owner',[id],date),[]);
    const june=await metrics(date);
    assert.equal(june['Active at reporting date'],'1');
    assert.equal(june['Disposed by reporting date'],'0');
    assert.equal(june['Net book value · No VAT'],'R70000');
    assert.equal(june['Change in accumulated depreciation YTD · No VAT'],'R10000');
    assert.equal(june['Disposals year to date'],undefined);
    const december=await metrics('2026-12-17');
    assert.equal(december['Active at reporting date'],'0');
    assert.equal(december['Disposed by reporting date'],'1');
    assert.equal(december['Disposal proceeds YTD · Excluding VAT'],'R56200');
    assert.equal(december['Net book value · No VAT'],undefined);
    await pg.exec("UPDATE asset_lifecycle_events SET reason='written_off' WHERE event_type='disposed'");
    const status=async day=>(await report.buildAudienceReport('owner',[id],'Accountant',day)).summary
      .find(row=>row.Section==='Asset list')['Accounting status'];
    assert.equal(await status('2026-12-17'),'Written off');
    assert.notEqual(await status(date),'Written off');
    assert.deepEqual(await extras('2027-03-01'),[]);
    await pg.exec("UPDATE asset_accounting_value_snapshots SET depreciation_vat_basis='Including VAT' WHERE book_value_date='2026-02-28'");
    assert.equal((await metrics(date))['Change in accumulated depreciation YTD · No VAT'],undefined);
    await pg.exec("UPDATE asset_lifecycle_events SET effective_date='2026-07-01' WHERE event_type='acquired'");
    assert.deepEqual(await extras(date),[]);
    // Today's active register can include an asset first bought in October.
    // The June report must neither treat it as held nor ask for its books.
    await pg.exec(`
      DELETE FROM asset_accounting_value_snapshots;
      DELETE FROM asset_paperwork_revisions;
      DELETE FROM asset_lifecycle_events WHERE event_type='disposed';
      UPDATE asset_register_items SET lifecycle_state='active',created_at='2026-10-03';
      UPDATE asset_lifecycle_events SET created_at='2026-10-03',effective_date='2026-10-03',amount_ex_vat=987654;
    `);
    const historical=()=>report.buildAudienceReport('owner',[id],'Accountant',date);
    const later=await historical();
    assert.equal(later.summary.find(row=>row.Metric==='Active at reporting date').Result,0);
    assert.equal(later.summary.find(row=>row.Metric==='After reporting date').Result,1);
    assert.equal(later.summary.find(row=>row.Section==='Asset list').Holding,'After reporting date');
    assert.doesNotMatch(compact(JSON.stringify(later)),/987654|2026-10-03|Addnetbookvalue/);
    const booksOnly=await report.buildAudienceReport('owner',[id],'Accountant',date,{
      token:'limited',permissionSelection:{view:['books'],update:[]},
    });
    assert.doesNotMatch(JSON.stringify(booksOnly),/987654|2026-10-03|After reporting date|Acquisition|Add net book value/);
    await pg.exec("UPDATE asset_lifecycle_events SET event_type='existing_added'");
    const existing=await historical();
    assert.equal(existing.summary.find(row=>row.Metric==='Active at reporting date').Result,1);
    assert.doesNotMatch(compact(JSON.stringify(existing)),/987654|2026-10-03|Afterreportingdate/);
  } finally {await pg.close();}
});

test('accounting separates dated balances and identifies partial totals without exposing omitted records',async()=>{
  const asset=(bookDate,carrying,accumulated)=>audienceRow(tractor,'Accountant',{
    treatment:'Fixed asset',depreciates:'Yes',bookDate,carrying,accumulated,accumulatedVat:'No VAT',carryingVat:'No VAT',
    acquisitionDate:'2024-01-01',acquisitionCost:'100000',
  },date);
  const confirmed=asset(date,'70000','30000');
  const earlier=asset('2024-03-01','50000','50000');
  const [restricted]=projectSharedRows([asset(date,'12345','87655')],'Accountant','accounting',{view:['identity'],update:[]});
  const rows=[confirmed,earlier,restricted];
  const summary=audienceSummary('Accountant',rows,date);
  const metric=name=>summary.find(row=>row.Metric===name);
  assert.equal(compact(metric('Net book value · No VAT').Count),'R120000');
  assert.equal(metric('Net book value · No VAT').Coverage,'2 of 3 assets included');
  assert.equal(compact(metric('Earlier net book value · No VAT').Count),'R50000');
  assert.equal(compact(metric('Confirmed net book value · No VAT').Count),'R70000');
  assert.equal(compact(metric('Confirmed accumulated depreciation · No VAT').Count),'R30000');
  assert.equal(compact(metric('Earlier accumulated depreciation · No VAT').Count),'R50000');
  assert.equal(metric('Active at reporting date'),undefined);
  assert.equal(metric('Disposed by reporting date'),undefined);
  assert.doesNotMatch(compact(JSON.stringify(summary)),/12345|87655/);

  const {recordSummaryRows}=load('lib/partner-summary.ts');
  const scopes=[undefined,undefined,{view:['identity'],update:[]}];
  const projected=recordSummaryRows('Accountant',summary,rows,undefined,date,scopes);
  const {summaryDisplayLines}=load('lib/summary-display.ts');
  const net=projected.find(row=>row.Metric==='Net book value · No VAT');
  assert.deepEqual(summaryDisplayLines(net,['Result']),[net.Result,'2 of 3 assets included']);
  let html;
  const {audienceExport}=load('lib/register-audience-export.ts',{
    './report-logo':{getFallbackReportLogoUrl:async()=>''},
    './maintenance-report-style':{MAINTENANCE_REPORT_FONT_CSS:''},
    './report-pdf':{renderReportHtmlToPdf:async text=>{html=text;return Buffer.from('pdf');}},
  });
  await audienceExport({audience:'Accountant',date,rows,summary:projected},'pdf',true);
  assert.match(html,/2 of 3 assets included/);
  assert.match(html,/Earlier net book value · No VAT/);
  assert.doesNotMatch(compact(html),/12345|87655/);
});
