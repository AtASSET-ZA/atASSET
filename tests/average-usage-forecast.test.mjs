import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {trackingRuntimeModule} from './helpers/tracking-runtime.mjs';
const {measuredUsage}=await import(trackingRuntimeModule('average-usage-math'));
const {confidence,forecast,validPlan}=await import(trackingRuntimeModule('usage-forecast'));
const {readForecasts,saveForecast,proposeForecast}=await import(trackingRuntimeModule('usage-forecast-store'));
const today='2026-12-24';
const samples=[80,60,40,20,0].map(n=>({metric:'hours',date:new Date(Date.parse(today)-86400000*n).toISOString().slice(0,10),value:5000-n*5}));
const rate=measuredUsage(samples,'hours',today);
const plan={metric:'hours',daily:10,days:[1,2,3,4,5],until:''};
test('measured service and checkup forecasts respect calendar limits',()=>{
 assert.equal(confidence(rate,today),'High');
 assert.equal(forecast(rate,null,5000,5250,null,today).date,'2027-02-12');
 assert.equal(forecast(rate,null,5000,5050,null,today).date,'2027-01-03');
 assert.equal(forecast(rate,null,5000,5250,'2027-01-01',today),undefined);
 assert.equal(forecast(rate,null,5001,5250,null,today),undefined);
 assert.equal(confidence(measuredUsage(samples.slice(-3),'hours',today),today),'Medium');
 assert.equal(confidence(measuredUsage([...samples.slice(-2),samples[4]],'hours',today),today),'Low');
 assert.equal(confidence(measuredUsage([...samples.slice(0,-1),{...samples[4],value:4900}],'hours',today),today),'Low');
 assert.equal(forecast(rate,null,5000,5250,null,'2027-01-25').date,undefined);
});
test('working days, seasonal expiry, kilometres and invalid settings',()=>{
 assert.equal(forecast(rate,plan,5000,5050,null,today).date,'2026-12-31');
 assert.equal(forecast(rate,{...plan,until:'2026-12-25'},5000,5050,null,today).date,'2027-01-01');
 assert.equal(forecast(rate,{...plan,until:'2026-12-25'},5000,5050,null,'2026-12-28').date,'2027-01-01');
 assert.equal(forecast({...rate,date:'2026-12-28'},{...plan,until:'2026-12-25'},5000,5050,null,'2026-12-28').date,'2027-01-07');
 assert.equal(forecast({...rate,metric:'km'},plan,5000,5050,null,today).date,'2027-01-03');
 assert.equal(validPlan({...plan,daily:25},'hours'),false);
 assert.equal(validPlan({...plan,days:[1,1]},'hours'),false);
});
test('dealer must have both grants and cannot change owner plan',async()=>{
 const db=new PGlite();
 try{
 const asset=crypto.randomUUID(),access=crypto.randomUUID();
 await db.exec(`create table asset_register_items(id uuid primary key);insert into asset_register_items values('${asset}');
 create table dealer_maintenance_access(id uuid,owner_user_id text,asset_register_item_id uuid,dealer_user_id text,is_active boolean,can_create_maintenance_schedules boolean,can_update_usage boolean);
 insert into dealer_maintenance_access values('${access}','owner','${asset}','dealer',true,true,false)`);
 const suggest=()=>proposeForecast(db,access,'owner',asset,'dealer','Workshop','hours',{plan,reason:'Harvest'});
 const read=async()=> (await readForecasts(db,'owner',[asset],true)).get(asset);
 assert.equal(await suggest(),false);
 await db.exec('update dealer_maintenance_access set can_update_usage=true');
 assert.equal(await suggest(),true);
 assert.equal((await read()).plan,undefined);
 const suggestion=(await read()).suggestions[0];
 assert.equal(suggestion.reason,'Harvest');
 assert.equal((await readForecasts(db,'other',[asset],true)).size,0);
 await saveForecast(db,'owner',asset,'hours',{plan,id:suggestion.id});
 assert.equal((await read()).plan.daily,10);
 assert.equal((await read()).suggestions.length,0);
 await suggest();
 await db.exec('update dealer_maintenance_access set is_active=false');
 assert.equal((await read()).suggestions.length,0);
 await saveForecast(db,'owner',asset,'hours',{plan:null});
 assert.equal(await read(),undefined);
 await saveForecast(db,'owner',asset,'hours',{plan:null,accepted:5});
 assert.equal((await read()).accepted.daily,5);
 assert.equal((await read()).plan,undefined);
 }finally{await db.close();}
});

test('single reading anchors a manual plan without inventing an average',async()=>{
 const {loadMeasuredUsage}=await import(trackingRuntimeModule('measured-usage'));
 const {usageToday}=await import(trackingRuntimeModule('average-usage-math'));
 const db={query:async sql=>({rows:sql.includes('unnest')?[]:[{id:'a',metric:'hours',reading:5000,date:usageToday()}]})};
 const assets=[{id:'a',usageMetric:'hours'}];
 assert.equal((await loadMeasuredUsage(db,'owner',assets)).size,0);
 const one=(await loadMeasuredUsage(db,'owner',assets,true)).get('a');
 assert.equal(confidence(one),'Low');
 assert.equal(forecast(one,null,5000,5050,null).date,undefined);
 assert.ok(forecast(one,plan,5000,5050,null).date);
});
