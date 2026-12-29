const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const load=require('./helpers/load-ts.cjs');
const {randomUUID}=require('node:crypto');
const {adjustGroupAmount}=load('lib/budget-tracking.ts');
const {uploadOnly}=load('lib/shared-cost-mode.ts');
const A=randomUUID(), B=randomUUID();
test('proportional limits round once, work both ways and ignore reordering',()=>{
  const ten=Array.from({length:10},(_,i)=>String(i)), twelve=ten.concat('10','11');
  assert.equal(adjustGroupAmount(500000,ten,twelve).proportional,600000);
  assert.equal(adjustGroupAmount(600000,twelve,ten).proportional,500000);
  assert.equal(adjustGroupAmount(100,['a','b','c'],['a','b']).proportional,66.67);
  assert.equal(adjustGroupAmount(100,['a','b'],['b','a']),null);
  assert.equal(adjustGroupAmount(100,['a','b'],['b','c']).proportional,null);
});
test('only the syncing register defaults to invoice uploads',async()=>{
  const pg=new PGlite(), key=randomUUID();
  try{
    await pg.exec(`create table asset_register_items(id uuid,user_id text,register_id text);
      insert into asset_register_items values('${A}','owner','r'),('${B}','owner','other');
      create table sage_za_connections(owner_id text,sync_register text,company_id int);
      insert into sage_za_connections values('owner','r',2);
      create table dealer_maintenance_access(owner_user_id text,dealer_user_id text,asset_register_item_id uuid,is_active bool,can_add_costs bool,invoice_only bool);
      insert into dealer_maintenance_access values('owner','actor','${A}',true,true,null);
      create table accounting_cost_imports(id uuid,owner_id text,provider text,company text,bill_key text,state text);
      insert into accounting_cost_imports values('${key}','owner','Sage','company','call','pending');
      create table asset_invoices(id uuid default gen_random_uuid(),user_id text,asset_register_item_id uuid,capture_request_id uuid,created_by_dealer_user_id text,
       cost_category text,invoice_date date,total_inc_vat numeric,supplier_name text,invoice_number text,notes text);
      insert into asset_invoices(user_id,asset_register_item_id,capture_request_id,cost_category,invoice_date,total_inc_vat)
        values('owner','${A}','${key}','insurance','2026-02-28',500);`);
    const mode=(id,grant)=>uploadOnly(pg,'owner',id,'actor',grant);
    assert.equal(await mode(A,{link:true}),true);
    assert.equal(await mode(B,{link:true}),false);
    assert.equal(await mode(A,{link:false}),true);
    assert.equal(await mode(B,{link:true,invoiceOnly:true}),true);
    assert.equal(await mode(A,{link:true,invoiceOnly:false}),false);
    await pg.exec("update dealer_maintenance_access set invoice_only=false");
    assert.equal(await mode(A,{link:false}),false);
  }finally{await pg.close();}
});

test('invoice-only file arrives in the correct owner inbox without ledger entries and review keeps the document',async()=>{
  const pg=new PGlite();
  try{
    await pg.exec(`create table account_documents(id uuid primary key,user_id text,title text,deleted_at timestamptz);
      create table account_document_asset_links(document_id uuid, asset_id uuid);
      create table asset_invoices(user_id text,asset_register_item_id uuid,created_by_dealer_user_id text,owner_storage_status text,invoice_number text);
      create table asset_register_items(id uuid,user_id text,title text);
      insert into asset_register_items values('${A}','owner','Tractor')`);
    const query=async(sql,args)=>args?pg.query(sql,args):(await pg.exec(sql)).at(-1);
    const db={query},deps={'./db':{getDb:()=>db}};
    const noop=async()=>{};
    const api=load('lib/shared-invoice-review.ts',{...deps,
      './shared-asset-activity':load('lib/shared-asset-activity.ts',deps),
      './shared-asset-contributions':{contributionScope:async(_,permission,action)=>{
        assert.equal(permission,'addCosts');assert.equal(action,'upload');
        return {assetId:A,ownerId:'owner',user:{id:'dealer',name:'Workshop'},lock:noop};
      }},
      './account-documents':{ensureAccountDocumentTables:noop,removeUnusedAccountDocumentUpload:noop,
        createAccountDocument:async(owner,doc,hooks)=>{
          assert.equal(doc.documentType,'invoice-proof-of-purchase');
          const id=randomUUID();await hooks.before(db);
          await query('insert into account_documents values($1,$2,$3,null)',[id,owner,doc.title]);
          await query('insert into account_document_asset_links values($1,$2)',[id,doc.assetIds[0]]);
          await hooks.after(db,id);
        }},
      './asset-register-uploads':{createAssetRegisterUpload:async()=>({id:randomUUID()})},
      './public-invoice-drop-security':{validatePublicInvoiceFiles:async()=>[{fileName:'inv.pdf'}]},
      './my-invoices':{ensureMyInvoiceTables:noop},
      './sharing-foundation':{ensureSharingFoundation:noop,recordSharingUsage:noop},
    });
    const form=new FormData();form.set('file',new File(['invoice'],'inv.pdf'));form.set('requestId',randomUUID());form.set('reference','INV-10');
    await api.uploadSharedInvoice({},form);
    assert.equal((await pg.query('select * from asset_invoices')).rows.length,0);
    const {files:[item]}=await api.sharedInbox('owner',false);
    assert.equal(item.asset,'Tractor');assert.equal(item.possibleMatch,false);
    assert.equal((await api.sharedInbox('stranger',true)).count,0);
    assert.equal(await api.reviewSharedInvoice('stranger',item.id),false);
    await query("insert into asset_invoices values('owner',$1,null,'owner','inv-10')",[A]);
    assert.equal((await api.sharedInbox('owner',false)).files[0].possibleMatch,true);
    assert.equal(await api.reviewSharedInvoice('owner',item.id),true);
    assert.equal((await api.sharedInbox('owner',true)).count,0);
    assert.equal((await pg.query('select * from account_documents')).rows.length,1);
  } finally{await pg.close();}
});
