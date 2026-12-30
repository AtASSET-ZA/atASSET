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
    create table asset_invoices(id uuid primary key default gen_random_uuid(),updated_at timestamptz default now(),user_id text,asset_register_item_id uuid,historical_asset_id uuid,
      invoice_date date,created_at timestamp,source text,supplier_name text,invoice_number text,total_inc_vat numeric,
      vat_amount numeric,notes text,cost_category text,created_by_display_name text,created_by_dealer_user_id text,owner_storage_status text);
    create table ledger_kept_pairs(first_id uuid references asset_invoices(id) on delete cascade,
      second_id uuid references asset_invoices(id) on delete cascade,first_version timestamptz,second_version timestamptz,primary key(first_id,second_id));
    insert into asset_register_items values(gen_random_uuid(),'owner','Kubota');
    insert into asset_invoices(user_id,asset_register_item_id,invoice_date,source,supplier_name,invoice_number,total_inc_vat,cost_category)
      select 'owner',id,case when i=10 then null else '2026-12-01'::date+i end,'manual','Workshop',
        case when i=8 then '1' else i::text end,case when i=9 then -100 else 100 end,'repair'
      from asset_register_items cross join generate_series(1,10)i;
    insert into asset_invoices(user_id,asset_register_item_id,total_inc_vat,created_by_dealer_user_id,owner_storage_status)
      select 'owner',id,10000,'dealer','pending' from asset_register_items;`);
    const {ownerLedgerPage,checkReviewPair,StaleReview}=load('lib/ledger-page.ts',{'./db':{getDb:()=>db},'./my-invoices':{
      ensureMyInvoiceTables:async()=>{},listMyInvoicesData:async(_,f)=>({invoices:f.pageIds.map(id=>({id}))})}});
    const get=(params,filters={})=>ownerLedgerPage('owner',filters,new URLSearchParams(params));
    const a=await get('page=1&size=6'),b=await get('page=2&size=6');
    assert.deepEqual(a.paging,{count:10,total:800,issues:3,duplicates:2,undated:1,pairs:1,years:[2026]});
    assert.equal(a.invoices.length,6);
    assert.equal(b.invoices.length,4);
    assert.equal(new Set([...a.invoices,...b.invoices].map(i=>i.id)).size,10);
    for(const p of [a,b])assert.equal(p.invoices.filter(i=>i.possibleDuplicate).length,1);
    assert.equal((await get('q=kubota&review=1')).paging.count,3);
    assert.equal((await get('q=repair&size=all',{year:2026})).invoices.length,9);
    assert.equal((await get('q=credit+note')).paging.total,-100);
    const grouped='review=1&grouped=1&size=1';
    const review=await get(grouped);
    const [ids]=review.paging.groups;
    assert.equal(ids.length,2);
    assert.equal(review.invoices.length,2);
    const filtered=await get(grouped+'&from=2026-12-08');
    assert.equal(filtered.invoices.length,2);
    assert.equal(filtered.paging.total,100);
    assert.deepEqual(review.paging.outside,[]);
    const outside=(await db.query("select id from asset_invoices where invoice_date='2026-12-02'")).rows[0].id;
    assert.deepEqual(filtered.paging.outside,[outside]);
    assert.equal((await get(grouped+'&page=2')).paging.groups[0].length,1);
    const versions=(await db.query('select updated_at from asset_invoices where id=any($1::uuid[]) order by id',[ids])).rows.map(r=>r.updated_at.toISOString());
    const pair={ids,versions};
    await assert.rejects(checkReviewPair(db,'stranger',pair,true),StaleReview);
    await checkReviewPair(db,'owner',pair,false);
    await checkReviewPair(db,'owner',pair,true);
    await assert.rejects(checkReviewPair(db,'owner',pair,false),StaleReview);
    assert.equal((await get(grouped)).paging.issues,1);
    assert.equal((await get('')).paging.count,10);
    await db.query("update asset_invoices set updated_at=updated_at+interval '1 day' where id=$1",[ids[0]]);
    assert.equal((await get(grouped)).paging.pairs,1);
    await assert.rejects(checkReviewPair(db,'owner',pair,false),StaleReview);
  }finally{await db.close()}
});

test('review endpoint requires a current owner pair and an explicit removal target',async()=>{
  const ids=['00000000-0000-4000-a000-000000000001','00000000-0000-4000-a000-000000000002'];
  const pair={ids,versions:ids.map(()=>new Date().toISOString())};
  const writes=[];
  class StaleReview extends Error {}
  const client={query:async()=>{},release:()=>{}};
  let team=false,stale=false;
  const {POST}=load('app/api/my-invoices/review/route.ts',{
    'next/server':{NextResponse:Response},
    '../../../../lib/db':{getDb:()=>({connect:()=>client})},
    '../../../../lib/owner-workspace-access':{resolveOwnerWorkspaceContext:async()=>({ok:true,context:{ownerUserId:'owner',team}})},
    '../../../../lib/team-write-guard':{teamWriteGuard:()=>({})},
    '../../../../lib/ledger-page':{StaleReview,checkReviewPair:async(c,owner,input,keep)=>{
      assert.equal(owner,'owner');
      assert.deepEqual(input,pair);
      if(stale) throw new StaleReview();
      if(keep) writes.push('keep');
    }},
    '../../../../lib/my-invoices':{ensureMyInvoiceTables:async()=>{},deleteMyInvoice:async(owner,id,guard)=>{
      await guard.before(client);
      writes.push(id);
      return true;
    }}
  });
  const send=async props=>(await POST(new Request('https://example.org/api/my-invoices/review',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...pair,...props})
  }))).status;
  team=true;
  assert.equal(await send({action:'keep'}),403);
  team=false;
  assert.equal(await send({action:'remove'}),400);
  assert.equal(await send({action:'remove',removeId:'other'}),400);
  assert.equal(await send({action:'keep',ids:[ids[0],ids[0]]}),400);
  stale=true;
  assert.equal(await send({action:'remove',removeId:ids[1]}),409);
  assert.deepEqual(writes,[]);
  stale=false;
  assert.equal(await send({action:'keep'}),200);
  assert.equal(await send({action:'remove',removeId:ids[1]}),200);
  assert.deepEqual(writes,['keep',ids[1]]);
});
