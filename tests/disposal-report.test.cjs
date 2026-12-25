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
