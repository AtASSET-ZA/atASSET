const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const load=require('./helpers/load-ts.cjs');

test('budget warnings are opt-in, ignore historical costs and emit the highest crossed level once per period',async()=>{
 const db=new PGlite(),sent=[];
 const b={id:require('node:crypto').randomUUID(),periodKey:'2026-11',periodLabel:'November',amount:100,spent:105,remaining:0,overBy:5,assetTitle:'Truck <1>',lastCostAtIso:'2026-10-20'};
 const api=load('lib/budget-alerts.ts',{'./db':{getDb:()=>({query:(sql,args)=>args || !sql.includes('pg_advisory_xact_lock') ? db.query(sql,args) : db.exec(sql)})},'./cost-budgets':{ensureCostBudgetTables:async()=>{},listCostBudgetsWithProgress:async()=>[b]},
   './email':{getSiteOrigin:()=> 'https://example.invalid',sendAim4priceEmail:async input=>sent.push(input)}});
 try {
   await db.exec(`create table "user"(id text primary key,email text,"emailVerified" boolean);
    insert into "user" values ('owner','owner@example.invalid',true);
    create table asset_cost_budgets(id uuid primary key,user_id text);
    insert into asset_cost_budgets values ('${b.id}','owner')`);
   assert.deepEqual(await api.warningPreferences('owner'),{inbox:false,email:false});
   await api.warningPreferences('owner',{email:true,inbox:true});
   const check=()=>api.evaluateBudgetWarnings('owner',new Date('2026-11-01'));
   await check();
   assert.equal(sent.length,0);
   b.lastCostAtIso='2026-11-02';
   await check(); await check();
   assert.equal(sent.length,1);
   assert.equal(sent[0].subject,'Over budget');
   assert.match(sent[0].html,/Truck &lt;1&gt;/);
   assert.equal((await api.budgetNotifications('owner')).length,1);
   assert.deepEqual(await api.budgetNotifications('other'),[]);
   b.spent=85; await check();
   assert.equal(sent.length,1);
   b.periodKey='2026-12'; b.lastCostAtIso='2026-12-01'; await check();
   b.spent=90; await check();
   b.spent=100; await check();
   assert.deepEqual(sent.slice(1).map(x=>x.subject),['80% of budget used','90% of budget used','Budget reached']);
   await api.warningPreferences('owner',{email:false,inbox:false});
   assert.deepEqual(await api.budgetNotifications('owner'),[]);
 } finally {await db.close();}
});

test('budget overrides isolate owners, follow defaults on reset and run even with global warnings off',async()=>{
 const db=new PGlite(), sent=[];
 const make=title=>({id:require('node:crypto').randomUUID(),assetTitle:title,amount:100,spent:85,remaining:15,
   periodKey:'2026',periodLabel:'Annual',lastCostAtIso:'2001-01-01'});
 const a=make('Fleet'), b=make('Repairs'), foreign=make('Other');
 const api=load('lib/budget-alerts.ts',{
   './db':{getDb:()=>({query:(sql,args)=>args || !sql.includes('pg_advisory_xact_lock') ? db.query(sql,args) : db.exec(sql)})},
   './cost-budgets':{ensureCostBudgetTables:async()=>{},listCostBudgetsWithProgress:async()=>[a,b]},
   './email':{getSiteOrigin:()=>'https://example.invalid',sendAim4priceEmail:async input=>sent.push(input)}
 });
 try {
   await db.exec(`create table "user"(id text primary key,email text,"emailVerified" boolean);
     insert into "user" values ('owner','owner@example.invalid',true),('other','other@example.invalid',true);
     create table asset_cost_budgets(id uuid primary key,user_id text);
     insert into asset_cost_budgets values ('${a.id}','owner'),('${b.id}','owner'),('${foreign.id}','other')`);
   const prefs=(id,settings)=>api.budgetWarningPreferences('owner',id,settings);
   const check=async()=>{
     const result=await db.query("select since from budget_warning_preferences where owner_id='owner'");
     await api.evaluateBudgetWarnings('owner',new Date(result.rows[0].since));
   };
   const both={inbox:true,email:true}, off={inbox:false,email:false};
   assert.equal(await prefs(foreign.id,both),null);
   assert.equal(await prefs(foreign.id),null);
   assert.equal((await prefs(a.id)).inherit,true);
   assert.equal((await prefs(a.id,both)).inherit,false);
   assert.deepEqual(await api.warningPreferences('owner'),off);
   assert.equal((await api.claimBudgetWarningChecks()).rows.length,1);
   await check();
   assert.equal(sent.length,0);
   a.lastCostAtIso=b.lastCostAtIso='2099-01-01';
   await check(); await check();
   assert.equal(sent.length,1);
   assert.match(sent[0].text,/Fleet/);
   assert.equal((await api.budgetNotifications('owner')).length,1);
   await prefs(a.id,off);
   assert.equal((await api.claimBudgetWarningChecks()).rows.length,0);
   await api.warningPreferences('owner',both);
   a.spent=90;
   await check();
   assert.equal(sent.length,2);
   assert.match(sent[1].text,/Repairs/);
   assert.equal((await api.budgetNotifications('owner')).length,1);
   assert.equal((await prefs(a.id)).email,false);
   await prefs(a.id,{email:false,inbox:true});
   await check();
   assert.equal(sent.length,2);
   assert.equal((await api.budgetNotifications('owner')).length,2);
   await api.warningPreferences('owner',{inbox:false,email:true});
   assert.equal((await api.budgetNotifications('owner')).length,1);
   a.lastCostAtIso='2001-01-01'; a.spent=100;
   const reset=await prefs(a.id,null);
   assert.equal(reset.inherit,true);
   assert.equal(reset.email,true);
   assert.equal(reset.inbox,false);
   await check();
   assert.equal(sent.length,2);
   a.lastCostAtIso='2099-01-01';
   await check();
   assert.equal(sent.length,3);
   assert.equal(sent[2].subject,'Budget reached');
   await db.query('delete from asset_cost_budgets where id=$1',[a.id]);
   assert.equal((await db.query('select * from budget_warning_overrides')).rows.length,0);
 } finally {await db.close();}
});

test('the warnings route rejects malformed scopes, foreign budgets and unauthorized writes',async()=>{
 let owner='owner',calls=0;
 const id=require('node:crypto').randomUUID();
 const route=load('app/api/my-invoices/budgets/warnings/route.ts',{
   '../../../../../lib/accounting-owner':{currentAccountingOwner:async()=>owner},
   '../../../../../lib/trusted-request-origin':{isTrustedRequestOrigin:(a,b)=>a===b},
   '../../../../../lib/budget-alerts':{warningPreferences:async()=>{calls++;return {}},
     budgetWarningPreferences:async(_,key,settings)=>{calls++;return key===id?{inherit:settings===null}:null}}
 });
 const url='https://example.invalid/warnings', scope='?budgetId='+id;
 const post=(query,settings,origin='https://example.invalid')=>route.POST(new Request(url+query,{
   method:'POST',headers:{origin},body:JSON.stringify(settings)}));
 const channels={inbox:true,email:false}, scoped={...channels,inherit:false};
 assert.equal((await post(scope,scoped,'https://other.invalid')).status,403);
 assert.equal((await post('?budgetId=',channels)).status,400);
 assert.equal((await post(scope+'&budgetId='+id,scoped)).status,400);
 assert.equal((await post('',scoped)).status,400);
 assert.equal((await post(scope,channels)).status,400);
 owner=null;
 assert.equal((await route.GET(new Request(url+scope))).status,403);
 assert.equal((await post(scope,scoped)).status,403);
 assert.equal(calls,0);
 owner='owner';
 assert.equal((await post('?budgetId='+require('node:crypto').randomUUID(),scoped)).status,404);
 assert.deepEqual(await (await post(scope,{...channels,inherit:true})).json(),{inherit:true});
 assert.equal((await post('',channels)).status,200);
});
