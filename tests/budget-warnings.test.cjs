const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const load=require('./helpers/load-ts.cjs');

test('budget warnings are opt-in, ignore historical costs and emit the highest crossed level once per period',async()=>{
 const db=new PGlite(),sent=[];
 const b={id:require('node:crypto').randomUUID(),periodKey:'2026-11',periodLabel:'November',amount:100,spent:105,remaining:0,overBy:5,assetTitle:'Truck <1>',lastCostAtIso:'2026-10-20'};
 const api=load('lib/budget-alerts.ts',{'./db':{getDb:()=>({query:(sql,args)=>args?db.query(sql,args):db.exec(sql)})},'./cost-budgets':{listCostBudgetsWithProgress:async()=>[b]},
   './email':{getSiteOrigin:()=> 'https://example.invalid',sendAim4priceEmail:async input=>sent.push(input)}});
 try {
   await db.exec(`create table "user"(id text primary key,email text,"emailVerified" boolean);
    insert into "user" values ('owner','owner@example.invalid',true);
    create table asset_cost_budgets(id uuid,user_id text);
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
