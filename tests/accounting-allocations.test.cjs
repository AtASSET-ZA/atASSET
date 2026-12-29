const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite');

test('matched lines post once and unassigned lines stay outside totals until allocated',async()=>{
  const pg=new PGlite();
  try {
    await pg.exec(`create table "user"(id text primary key); insert into "user" values ('owner'),('other');
      create table asset_register_items(id uuid primary key,user_id text);
      insert into asset_register_items values('10000000-0000-4000-8000-000000000001','owner');
      create table asset_invoices(id uuid primary key,user_id text,asset_register_item_id uuid,
        supplier_name text, invoice_number text, invoice_date date, total_inc_vat numeric, notes text,
        created_by_display_name text, source text, created_by_dealer_user_id text, owner_storage_status text);
      create table ledger(id uuid primary key,total numeric,asset_id uuid);`);
    const db={query:async(sql,args)=>{const r=await pg.query(sql,args);return {...r,rowCount:r.affectedRows||r.rows.length};}};
    let fail=false, reading=750, captured;
    const accountingUsageAtImport=async(owner,assetId,date)=>({assetId,date,metric:'hours',estimated:true,value:reading});
    const createMyInvoice=async(owner,draft,actor,tx)=>{
      const owned=await db.query('select id from asset_register_items where id=$1 and user_id=$2',[draft.assetId,owner]);
      if (!owned.rowCount) throw Error('asset');
      await pg.exec('begin');
      try {
        await tx.before(db);
        if(fail)throw Error('interrupted');
        await db.query('insert into ledger values($1,$2,$3)',[draft.captureRequestId,draft.totalIncVat,draft.assetId]);
        await tx.after(db,draft.captureRequestId); captured=actor.accountingUsage;
        await pg.exec('commit');
      } catch(e) {await pg.exec('rollback');throw e;}
    };
    const mocks={'./db':{getDb:()=>db},'./cost-categories':{costCategory:k=>k==='repair'},'./my-invoices':{createMyInvoice,accountingUsageAtImport,ensureMyInvoiceTables:async()=>{}}};
    const service={};
    const code=ts.transpileModule(fs.readFileSync('lib/accounting-allocations.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function('require','exports',code)(n=>mocks[n]??require(n),service);
    const asset='10000000-0000-4000-8000-000000000001';
    const source={provider:'Sage',company:'farm',bill:'1',line:'one'};
    const details={supplier:'Workshop',invoice:'A',date:'2026-11-27',description:'Repair',total:120,category:'repair'};
    const add=(line,linked)=>service.importAccountingLine('owner',{...source,line},details,linked);
    const pending=()=>service.listAllocations('owner');
    const amounts=async()=>(await db.query('select total::integer from ledger order by total')).rows.map(r=>r.total);
    fail=true;await assert.rejects(add('matched',asset));fail=false;
    await add('matched',asset);await add('matched',asset);
    assert.deepEqual(await amounts(),[120]);assert.equal((await pending()).length,0);
    await add('unmatched',null);await add('unmatched',null);
    const [row]=await pending();assert.equal((await pending()).length,1);assert.deepEqual(await amounts(),[120]);
    await assert.rejects(service.editAllocation('other',row.id,1,details));
    await service.editAllocation('owner',row.id,1,{...details,total:150});
    await assert.rejects(service.postAllocation('owner',row.id,1,asset));
    fail=true;await assert.rejects(service.postAllocation('owner',row.id,2,asset));fail=false;
    assert.equal((await pending())[0].total,150);
    await service.postAllocation('owner',row.id,2,asset);
    await add('unmatched',asset);assert.deepEqual(await amounts(),[120,150]);
    await add('dismiss',null);const [del]=await pending();await service.dismissAllocation('owner',del.id,1);
    await add('dismiss',asset);assert.equal((await pending()).length,0);assert.deepEqual(await amounts(),[120,150]);
    await service.importAccountingLine('owner',{...source,line:'uncategorised'},{...details,vat:15},asset,true);
    reading=900;
    const [uncategorised]=await pending();
    assert.equal(uncategorised.suggestedAsset,asset);
    await pg.exec("update accounting_cost_imports set imported_day='2026-01-01' where state='pending'");
    assert.equal(uncategorised.vat,15);
    await assert.rejects(service.postAllocation('owner',uncategorised.id,1,asset),/category/);
    await service.postAllocation('owner',uncategorised.id,1,asset,'repair');
    assert.equal((await pending()).length,0);
    assert.equal(captured.value,750);assert.equal(captured.estimated,true);
    assert.deepEqual(await amounts(),[120,120,150]);
    await pg.exec(`create table sage_za_connections(owner_id text,connection_id uuid,company_id integer,sync_register text);
      insert into sage_za_connections values('owner','30000000-0000-4000-8000-000000000001',17,'selected')`);
    const connected = '30000000-0000-4000-8000-000000000001';
    const sync = (line,assetId)=>service.importAccountingLine('owner',{...source,company:'17',line},
      details,assetId,false,connected);
    await sync('paid',asset); await sync('paid',asset);
    await sync('unallocated',null);
    assert.equal((await pending()).length,1);
    await pg.exec('delete from sage_za_connections');
    await sync('after-disconnect',asset); await sync('unmatched-after-disconnect',null);
    assert.equal((await pending()).length,1);
    assert.deepEqual(await amounts(),[120,120,120,150]);
    const [past]=await pending();
    await pg.exec("update accounting_cost_imports set imported_day='2026-01-01' where state='pending'");
    await service.postAllocation('owner',past.id,1,asset);
    assert.equal(captured,null,'a later allocation must never invent an import-day reading');
    await add('legacy',null);
    const [legacy]=await pending();
    await pg.exec("update accounting_cost_imports set imported_day=null where state='pending'");
    await service.postAllocation('owner',legacy.id,1,asset);
    assert.equal(captured,null,'legacy rows have no import-day reading');
    await add('compare',null);
    assert.equal(await service.countAllocations('owner'),1);
    assert.equal(await service.countAllocations('other'),0);
    const match='40000000-0000-4000-8000-000000000001';
    await pg.exec(`insert into asset_invoices values
      ('${match}','owner','${asset}',' Workshop ','a','2026-11-27',120,'First line',null,'manual'),
      (gen_random_uuid(),'other','${asset}','Workshop','A','2026-11-27',120,'Private',null,'manual'),
      (gen_random_uuid(),'owner','${asset}','Workshop','A','2026-11-27',123,'Different',null,'manual')`);
    assert.match(await add('matched-manual',asset), /Needs approval/);
    assert.match(await add('matched-manual',asset), /already been imported/);
    const flagged = (await pending()).find(item => item.suggestedAsset === asset);
    assert.deepEqual(flagged.matches.map(m=>m.id),[match]);
    await assert.rejects(service.postAllocation('owner',flagged.id,1,asset), /duplicates/);
    await service.dismissAllocation('owner',flagged.id,1);
    assert.match(await add('matched-manual',asset), /already been imported/);
    const [comparison]=await pending();
    assert.deepEqual(comparison.matches.map(m=>m.id),[match]);
    await assert.rejects(service.postAllocation('owner',comparison.id,1,asset),/duplicates/);
    assert.equal(await service.countAllocations('owner'),1);
    const newer='40000000-0000-4000-8000-000000000002';
    await pg.exec(`insert into asset_invoices values
      ('${newer}','owner','${asset}','Workshop','A','2026-11-27',120,'Second line',null,'manual')`);
    await assert.rejects(service.postAllocation('owner',comparison.id,1,asset,'repair',[match]),/duplicates/);
    await service.postAllocation('owner',comparison.id,1,asset,'repair',[match,newer]);
    assert.equal(await service.countAllocations('owner'),0);
    await assert.rejects(service.postAllocation('owner',comparison.id,1,asset,'repair',[match,newer]),/changed/);
    await pg.exec("delete from asset_invoices");
    await db.query("insert into asset_invoices values(gen_random_uuid(),'owner',$1,'Workshop','A','2026-11-26',120,'Earlier date',null,'manual')",[asset]);
    assert.match(await add('different-day',asset),/Needs approval/);
    await pg.exec("update asset_invoices set invoice_number=null,invoice_date='2026-11-27'");
    assert.match(await add('missing-reference',asset),/Needs approval/);
    const credit=()=>service.importAccountingLine('owner',{...source,line:'credit'},{...details,total:-120,vat:-15},asset);
    assert.match(await credit(),/Saved/);
    assert.match(await credit(),/already been imported/);
    assert.equal((await amounts()).filter(n=>n===-120).length,1);
  }finally{await pg.close();}
});
