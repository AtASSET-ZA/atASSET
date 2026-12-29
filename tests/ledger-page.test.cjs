const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const load=require('./helpers/load-ts.cjs');
test('ledger pages keep full totals, cross-page matches and undated rows within owner scope',async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create table asset_register_items(id uuid,user_id text,title text);
    create table financial_asset_history(id uuid,user_id text,title text);
    create table asset_invoice_blocks(invoice_id uuid,description text);
    create table asset_invoices(id uuid default gen_random_uuid(),user_id text,asset_register_item_id uuid,historical_asset_id uuid,
      invoice_date date,created_at timestamp,source text,supplier_name text,invoice_number text,total_inc_vat numeric,
      vat_amount numeric,notes text,cost_category text,created_by_display_name text,created_by_dealer_user_id text,owner_storage_status text);
    insert into asset_register_items values(gen_random_uuid(),'owner','Kubota');
    insert into asset_invoices(user_id,asset_register_item_id,invoice_date,source,supplier_name,invoice_number,total_inc_vat,cost_category)
      select 'owner',id,case when i=10 then null else '2026-12-01'::date+i end,'manual','Workshop',
        case when i=8 then '1' else i::text end,case when i=9 then -100 else 100 end,'repair'
      from asset_register_items cross join generate_series(1,10)i;
    insert into asset_invoices(user_id,asset_register_item_id,total_inc_vat,created_by_dealer_user_id,owner_storage_status)
      select 'owner',id,10000,'dealer','pending' from asset_register_items;`);
    const {ownerLedgerPage}=load('lib/ledger-page.ts',{'./db':{getDb:()=>db},'./my-invoices':{
      ensureMyInvoiceTables:async()=>{},listMyInvoicesData:async(_,f)=>({invoices:f.pageIds.map(id=>({id}))})}});
    const get=(params,filters={})=>ownerLedgerPage('owner',filters,new URLSearchParams(params));
    const a=await get('page=1&size=6'),b=await get('page=2&size=6');
    assert.deepEqual(a.paging,{count:10,total:800,issues:3,years:[2026]});
    assert.equal(a.invoices.length,6);
    assert.equal(b.invoices.length,4);
    assert.equal(new Set([...a.invoices,...b.invoices].map(i=>i.id)).size,10);
    for(const p of [a,b])assert.equal(p.invoices.filter(i=>i.possibleDuplicate).length,1);
    assert.equal((await get('q=kubota&review=1')).paging.count,3);
    assert.equal((await get('q=repair&size=all',{year:2026})).invoices.length,9);
    assert.equal((await get('q=credit+note')).paging.total,-100);
  }finally{await db.close()}
});
