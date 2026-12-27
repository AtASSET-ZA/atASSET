const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const load=require('./helpers/load-ts.cjs');
const {emptyFilters,matchesDisposal,financialPeriod,disposalMetrics,lifetimeTotals}=load('lib/disposal-report.ts');
const {disposalWorkbook}=load('lib/disposal-workbook.ts');
const sale={title:'Kubota 6090',eventId:randomUUID(),reason:'sold',amount:80000,day:'2024-02-29',
  counted:true,transferStatus:'claimed',documentCount:1,assetType:'Tractor'};
test('seller receipts and held assets share date, status, type and completeness filters',()=>{
  const period=financialPeriod(2024,2);
  assert.deepEqual(period,{from:'2023-03-01',to:'2024-02-29'});
  assert.deepEqual(financialPeriod(2025,12),{from:'2025-01-01',to:'2025-12-31'});
  const filter={...emptyFilters,...period,status:'claimed',type:'Tractor',method:'sold'};
  assert.ok(matchesDisposal(sale,filter));
  for(const patch of [{status:'pending'},{method:'stolen'},{type:'Vehicle'},{documents:true},{amount:true},{from:'2024-03-01'}]){
    assert.ok(!matchesDisposal(sale,{...filter,...patch}));
  }
  const missing={...sale,amount:null,documentCount:0};
  assert.ok(matchesDisposal(missing,{...filter,amount:true,documents:true}));
  const m=disposalMetrics([sale,missing,{...sale,counted:false},{...sale,reason:'written_off',amount:0}]);
  assert.equal(m.total,80000);assert.equal(m.missing,1);assert.equal(m.counts['Total assets'],4);
});
test('lifetime costs require comparable meters and distinguish missing from zero',()=>{
  const data={purchase:1000000,opening:2000,closing:7000,unit:'hours',costs:{service:120000,fuel:350000,insurance:80000,finance:90000}};
  const r={...sale,amount:750000};
  assert.deepEqual(lifetimeTotals(r,data),{ledger:640000,net:890000,usage:5000,rate:178});
  assert.equal(lifetimeTotals({...r,amount:null},data).net,null);
  assert.equal(lifetimeTotals({...r,amount:0},data).net,1640000);
  for(const patch of [{opening:null},{unit:null},{closing:100},{undated:1},{purchase:null}]){
    assert.equal(lifetimeTotals(r,{...data,...patch}).rate,null);
  }
});
test('older seller receipts recover once, seller-only ledger and evidence survive in both spreadsheets',async()=>{
  const pg=new PGlite();
  const id=randomUUID(),register=randomUUID(),buyerRegister=randomUUID();
  const {lifetimeData,countEvidence}=load('lib/disposal-report-db.ts',{'./db':{getDb:()=>pg},
    './account-documents':{ensureAccountDocumentTables:async()=>{}},'./my-invoices':{ensureMyInvoiceTables:async()=>{}}});
  try{
    await pg.exec(`
      CREATE TABLE asset_registers(id uuid,user_id text);
      INSERT INTO asset_registers VALUES ('${register}','seller'),('${buyerRegister}','buyer');
      CREATE TABLE asset_transfer_offers(seller_user_id text,status text,asset_register_item_id uuid,sale_event_id uuid,claimed_at date);
      INSERT INTO asset_transfer_offers VALUES('seller','claimed','${id}','${sale.eventId}','2024-03-01');
      CREATE TABLE asset_lifecycle_events(id uuid,owner_user_id text,original_owner_user_id text,register_id uuid,asset_register_item_id uuid,
        event_type text,asset_snapshot_json jsonb,amount_ex_vat numeric,created_at date,effective_date date,source_document_reference text);
      INSERT INTO asset_lifecycle_events VALUES
        (gen_random_uuid(),'buyer','seller','${buyerRegister}','${id}','acquired','{"registerId":"${register}","meter":{"value":100,"metric":"hours"}}',100000,'2024-01-01','2024-01-01',NULL),
        ('${sale.eventId}','buyer','seller','${buyerRegister}','${id}','disposed','{"registerId":"${register}","meter":{"value":300,"metric":"hours"}}',80000,'2024-02-29','2024-02-29',NULL);
      CREATE TABLE account_documents(id uuid,user_id text,disposal_event_id uuid,deleted_at date);
      INSERT INTO account_documents VALUES(gen_random_uuid(),'seller','${sale.eventId}',null),(gen_random_uuid(),'buyer','${sale.eventId}',null);
      CREATE TABLE asset_invoices(user_id text,asset_register_item_id uuid,invoice_date date,source text,cost_category text,
        subtotal_ex_vat numeric, total_inc_vat numeric,vat_amount numeric,created_by_dealer_user_id text,owner_storage_status text);
      INSERT INTO asset_invoices VALUES
        ('seller','${id}','2024-01-01','fuel_slip',null,500,575,75,null,null),
        ('buyer','${id}','2024-02-01','manual','service',999,999,0,null,null),
        ('seller','${id}','2024-03-01','manual','service',999,999,0,null,null),
        ('seller','${id}','2024-02-01','manual','service',999,999,0,'dealer','pending');`);
    const sql=readFileSync('database/migrations/201-seller-receipts.sql','utf8');
    await pg.exec(sql);await pg.exec(sql);
    const rows=[{...sale,documentCount:0}];
    await countEvidence('seller',rows);assert.equal(rows[0].documentCount,1);
    const ids=[sale.eventId];
    assert.deepEqual(await lifetimeData('buyer',ids),[]);
    const data=await lifetimeData('seller',ids);
    assert.deepEqual(data[0].costs,{fuel:500});
    for(const report of [undefined,data]){
      const book=disposalWorkbook(rows,report);
      const saved=new (require('exceljs').Workbook)();
      await saved.xlsx.load(await book.xlsx.writeBuffer());
      const sheet=saved.worksheets[0];
      assert.equal(sheet.getCell('F2').value,80000);
      if(report) {assert.equal(sheet.getCell('O2').value,20500);assert.equal(sheet.getCell('R2').value,102.5);}
    }
  }finally{await pg.close();}
});

test('saved disposal history stays private, while late historical expenses update lifetime cost',async()=>{
  const pg=new PGlite();
  const id=randomUUID(),event=randomUUID();
  const {disposalHistory}=load('lib/disposal-history.ts',{
    './asset-register-uploads':{listInternalAssetRegisterUploadIds:uploads=>uploads},
  });
  const {lifetimeData}=load('lib/disposal-report-db.ts',{'./db':{getDb:()=>pg},
    './account-documents':{ensureAccountDocumentTables:async()=>{}},'./my-invoices':{ensureMyInvoiceTables:async()=>{}}});
  try {
    await pg.exec(`
      CREATE TABLE asset_paperwork_revisions(id serial,owner_id text,asset_id uuid,section text,answers jsonb,recorded_at timestamptz);
      INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,recorded_at) VALUES
        ('owner','${id}','finance','{"financeCurrentOutstandingExVat":"61000"}','2026-02-01'),
        ('owner','${id}','insurance','{"insuranceInsurerName":"Policy A","insuredValueExVat":210000}','2026-02-01'),
        ('owner','${id}','finance','{"financeCurrentOutstandingExVat":"100"}','2026-04-01'),
        ('buyer','${id}','insurance','{"insuranceInsurerName":"Policy B"}','2026-02-02');
      CREATE TABLE asset_maintenance_records(id serial,user_id text,asset_register_item_id uuid,maintenance_type text,title text,
        completed_at timestamptz,completed_usage numeric,usage_metric text,completed_notes text,maintenance_work jsonb);
      INSERT INTO asset_maintenance_records(user_id,asset_register_item_id,completed_at) VALUES
        ('owner','${id}','2026-02-28T21:59:59Z'),('owner','${id}','2026-02-28T22:00:00Z'),('buyer','${id}','2026-01-01');
      CREATE TABLE asset_invoices(id serial,user_id text,asset_register_item_id uuid,invoice_date date,invoice_number text,supplier_name text,
        source text,cost_category text,subtotal_ex_vat numeric,total_inc_vat numeric,vat_amount numeric,created_by_dealer_user_id text,owner_storage_status text);
      CREATE TABLE account_documents(id uuid,user_id text,title text,file_name text,upload_id text,deleted_at date);
      CREATE TABLE account_document_asset_links(asset_id text,document_id uuid);
      INSERT INTO account_documents VALUES(gen_random_uuid(),'owner','Receipt','receipt.pdf','saved',null),(gen_random_uuid(),'buyer','Private','private.pdf','private',null);
      ALTER TABLE account_documents ADD COLUMN disposal_event_id uuid;
      INSERT INTO account_document_asset_links SELECT '${id}',id FROM account_documents;
      CREATE TABLE asset_lifecycle_events(id uuid,owner_user_id text,asset_register_item_id uuid,event_type text,asset_snapshot_json jsonb,
        amount_ex_vat numeric,created_at date,effective_date date);
      INSERT INTO asset_lifecycle_events VALUES(gen_random_uuid(),'owner','${id}','acquired','{"meter":{"metric":"km","value":100}}',100000,'2026-01-01','2026-01-01');
    `);
    const asset={id,condition:'Good',isInsured:true,photos:['photo'],documents:[{url:'manual'}]};
    const history=await disposalHistory(pg,'owner',asset,'2026-02-28');
    assert.equal(history.maintenance.length,1);
    assert.equal(history.insurer,'Policy A');
    assert.equal(history.outstanding,'61000');
    assert.deepEqual(history.uploadIds,['photo','manual']);
    assert.deepEqual(history.vault.map(d=>d.title),['Receipt']);
    await pg.query("INSERT INTO asset_lifecycle_events VALUES($1,'owner',$2,'disposed',$3,80000,'2026-02-28','2026-02-28')",
      [event,id,{history,value:150000,idealValueExVat:100000,replacementPriceExVat:250000,meter:{metric:'km',value:1100}}]);
    await pg.exec(`ALTER TABLE asset_lifecycle_events ADD COLUMN source_document_reference text;
      INSERT INTO account_documents(id,user_id,disposal_event_id) VALUES(gen_random_uuid(),'owner','${event}');
      DELETE FROM asset_paperwork_revisions;
      UPDATE asset_maintenance_records SET user_id='buyer';
      INSERT INTO asset_invoices(user_id,asset_register_item_id,invoice_date,cost_category,subtotal_ex_vat) VALUES
        ('owner','${id}','2026-02-14','service',550),('buyer','${id}','2026-02-15','fuel',1000),('owner','${id}','2026-03-01','service',700);`);
    const [row]=await lifetimeData('owner',[event]);
    assert.equal(row.facts.value,150000);
    assert.equal(row.facts.idealValueExVat,100000);
    assert.equal(row.facts.replacement,250000);
    assert.equal(row.facts.insurer,'Policy A');
    assert.equal(row.facts.condition,'Good');
    assert.equal(row.facts.expenses,0);
    assert.equal(row.facts.maintenance,1);
    assert.equal(row.facts.photos,1);
    assert.equal(row.facts.documents,2);
    assert.equal(row.facts.disposalDocuments,1);
    history.documents.push({url:'/api/asset-register/uploads/saved'});
    await pg.query("UPDATE asset_lifecycle_events SET asset_snapshot_json=$2 WHERE id=$1",[event,{history}]);
    assert.equal((await lifetimeData('owner',[event]))[0].facts.documents,2);
    assert.equal(lifetimeTotals({amount:80000},row).rate,20.55);
    assert.deepEqual(await lifetimeData('buyer',[event]),[]);
  }finally{await pg.close();}
});

test('sale performance compares cents to the frozen atASSET value only', async()=>{
  const {disposalPerformance}=load('lib/disposal-report.ts');
  const data={eventId:sale.eventId, facts:{idealValueExVat:500000,value:400000}, costs:{},undated:0};
  const row={...sale,amount:475000,idealValueExVat:600000};
  assert.deepEqual(disposalPerformance(row,data),{value:500000,price:475000,difference:-25000,percent:-5});
  for(const [amount,percent] of [[0,-100],[500000,0],[525000,5]]){
    assert.equal(disposalPerformance({...row,amount},data).percent,percent);
  }
  assert.equal(disposalPerformance({...row,amount:200.11},{facts:{idealValueExVat:200.10}}).difference,.01);
  for(const idealValueExVat of [undefined,null,0,-1,NaN]){
    assert.equal(disposalPerformance(row,{facts:{value:400000,idealValueExVat}}),null);
  }
  for(const patch of [{amount:null},{reason:'stolen'},{reason:'traded_in'},{groupDetails:{counted:false}}]){
    assert.equal(disposalPerformance({...row,...patch},data),null);
  }
  const book=disposalWorkbook([row],[data]);
  const saved=new (require('exceljs').Workbook)();
  await saved.xlsx.load(await book.xlsx.writeBuffer());
  assert.deepEqual(saved.worksheets[0].getRow(2).values.slice(-3),[500000,-25000,-5]);
});
