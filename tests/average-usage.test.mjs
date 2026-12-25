import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {trackingRuntimeModule} from './helpers/tracking-runtime.mjs';
const math=await import(trackingRuntimeModule('average-usage-math','__averageDb'));
const db=new PGlite();
await db.exec(`CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,title text,hours numeric(14,2),kind text,specs_json jsonb DEFAULT '{}',updated_at timestamptz DEFAULT now());`);
const adapter={query:async(q,args)=>{if(!args&&q.includes('CREATE TABLE')){await db.exec(q);return{rows:[]};}return db.query(q,args);}};
globalThis.__averageDb=adapter;
const schema=await import(trackingRuntimeModule('asset-tracking-usage-schema','__averageDb'));
await db.exec(schema.TRACKING_USAGE_SCHEMA);
const api=await import(trackingRuntimeModule('average-usage','__averageDb'));
const tracking=await import(trackingRuntimeModule('asset-tracking-usage','__averageDb'));
async function fixture(metric='km') {const id=crypto.randomUUID();await db.query("INSERT INTO asset_register_items(id,user_id,hours,kind,specs_json) VALUES($1,'owner',90000,'vehicle',$2)",[id,JSON.stringify({usageMode:metric})]);return id;}
async function tx(fn){await db.exec('BEGIN');try{const r=await fn();await db.exec('COMMIT');return r;}catch(e){await db.exec('ROLLBACK');throw e;}}
const input={action:'enable',reading:90000,readingDate:'2026-01-05',dailyUsage:100,workingDays:[1,2,3,4,5]};
async function config(id,patch={}){return tx(()=>api.configureAverageUsage(adapter,'owner',id,{...input,...patch}));}
async function status(id,owner='owner'){return tracking.trackingUsageStatus(adapter,owner,id);}

test('20,000 km at 100 per weekday takes 200 working days / 280 calendar days',()=>{assert.equal(math.workingDaysBetween('2026-01-05','2026-10-12',[1,2,3,4,5]),200);assert.equal(math.estimatedServiceDate(90000,110000,100,[1,2,3,4,5],'2026-01-05'),'2026-10-10');assert.equal(math.estimatedAverageUsage(90000,'2026-01-05',100,[1,2,3,4,5],'2026-01-12'),90500);});
test('South African midnight, weekends, leap days and age suggestion',()=>{assert.equal(math.usageToday(new Date('2026-01-04T22:00:00Z')),'2026-01-05');assert.equal(math.workingDaysBetween('2024-02-28','2024-03-01',[0,1,2,3,4,5,6]),2);assert.equal(math.workingDaysBetween('2026-01-10','2026-01-12',[1,2,3,4,5]),0);assert.equal(math.suggestedDailyUsage(500,'2026-01-05','2026-01-12',[1,2,3,4,5]),100);assert.equal(math.suggestedDailyUsage(100,'2026-01-05','2026-01-05',[1]),null);assert.equal(math.validUsageDate('2026-02-30','2026-12-01'),false);assert.equal(math.validUsageDate('2027-01-01','2026-12-01'),false);});
test('off by default; cannot enable unsupported metrics or invalid inputs',async()=>{const id=await fixture();assert.equal((await status(id)).enabled,false);await tx(()=>api.refreshAverageUsage(adapter,'owner',id));assert.equal((await status(id)).reading,90000);for(const patch of [{dailyUsage:0},{dailyUsage:Infinity},{reading:-1},{workingDays:[]},{workingDays:[1,1]},{workingDays:[7]},{readingDate:'2099-01-01'},{reading:null}])await assert.rejects(config(id,patch));for(const metric of ['percentage','not_applicable'])await assert.rejects(config(await fixture(metric)),/only available/);await assert.rejects(config(await fixture('hours'),{dailyUsage:25}),/24 hours/);});
test('calendar projection is idempotent and catches up missed days',async()=>{const id=await fixture();await config(id);await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2026-01-12'));assert.equal((await status(id)).reading,90500);await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2026-01-12'));assert.equal((await status(id)).reading,90500);await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2026-01-19'));assert.equal((await status(id)).reading,91000);assert.equal((await status(id)).estimated,true);});
test('fuel/service/manual actual lower than estimate resets baseline; identical actual also wins',async()=>{const id=await fixture();await config(id);await db.query('UPDATE asset_register_items SET hours=90100 WHERE id=$1',[id]);assert.equal((await status(id)).baselineValue,90100);assert.equal((await status(id)).estimated,false);await tx(async()=>{await db.query("SELECT set_config('aim4price.confirm_usage','on',true)");await db.query('UPDATE asset_register_items SET hours=hours WHERE id=$1',[id]);});assert.equal((await status(id)).baselineValue,90100);const date=math.usageToday();await tx(()=>api.refreshAverageUsage(adapter,'owner',id,date));assert.equal((await status(id)).reading,90100);assert.equal((await status(id)).dailyUsage,100);});
test('pause freezes usage; confirmation while paused does not enable it; resume needs actual reading',async()=>{const id=await fixture();await config(id);await config(id,{action:'pause'});const reading=(await status(id)).reading;await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2027-01-01'));assert.equal((await status(id)).reading,reading);await config(id,{action:'confirm',reading:90200,readingDate:math.usageToday()});assert.equal((await status(id)).enabled,false);assert.equal((await status(id)).reading,90200);await assert.rejects(config(id,{reading:undefined}));});
test('GPS ingestion cannot add to average mode, and tracking UI cannot enable or pause it',async()=>{const id=await fixture();await config(id);const before=(await status(id)).reading;await tx(()=>tracking.refreshTrackingUsage(adapter,'owner',id,[new Date().toISOString()]));assert.equal((await status(id)).reading,before);for(const action of ['enable','pause','confirm'])await assert.rejects(tx(()=>tracking.configureTrackingUsage(adapter,'owner',id,{action,enabled:true,reading:90000})),/AVERAGE_USAGE_ACTIVE/);});
test('ownership change disables estimation; metric changes stop worker',async()=>{const id=await fixture();await config(id);await db.query("UPDATE asset_register_items SET user_id='buyer' WHERE id=$1",[id]);assert.equal((await status(id,'buyer')).enabled,false);await assert.rejects(config(id),/unavailable/);const other=await fixture();await config(other);await db.query("UPDATE asset_register_items SET specs_json=specs_json||'{\"usageMode\":\"percentage\"}' WHERE id=$1",[other]);await tx(()=>api.refreshAverageUsage(adapter,'owner',other));assert.equal((await status(other)).enabled,false);});
test('unrelated edits cannot forge or clear estimated provenance',async()=>{const id=await fixture();await config(id);await db.query("UPDATE asset_register_items SET title='Renamed',specs_json='{}' WHERE id=$1",[id]);assert.equal((await status(id)).estimated,true);});
test.after(()=>db.close());

test('service evidence resets an estimate; historical services do not; confirmed readings cannot regress',async()=>{
 const {readFileSync}=await import('node:fs');const ts=(await import('typescript')).default;
 const source=readFileSync('lib/asset-maintenance.ts','utf8');
 const helper=source.slice(source.indexOf('async function confirmMaintenanceMeterReading('),source.indexOf('export async function recordStandaloneAssetMaintenanceCompletion('));
 const meter=await import(trackingRuntimeModule('asset-usage','__averageDb'));
 const confirm=new Function('resolveAssetUsage','confirmedAssetUsage','todayJohannesburgDateOnly',ts.transpileModule(helper+'\nreturn confirmMaintenanceMeterReading;',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText)(meter.resolveAssetUsage,meter.confirmedAssetUsage,math.usageToday);
 const id=await fixture();await config(id);const initial=(await status(id)).reading;
 await tx(()=>confirm(adapter,'owner',id,90100,'2025-01-01','km'));assert.equal((await status(id)).reading,initial);
 await tx(()=>confirm(adapter,'owner',id,90100,math.usageToday(),'km'));assert.equal((await status(id)).reading,90100);assert.equal((await status(id)).estimated,false);
 await assert.rejects(tx(()=>confirm(adapter,'owner',id,90099,math.usageToday(),'km')),/LOWER_THAN_CURRENT/);
 await tx(()=>confirm(adapter,'owner',id,99999,math.usageToday(),'hours'));assert.equal((await status(id)).reading,90100);
});
test('paused average estimation can switch back to GPS without counting average usage again',async()=>{
 const id=await fixture();await config(id);await config(id,{action:'pause'});
 await tx(()=>tracking.configureTrackingUsage(adapter,'owner',id,{action:'enable',enabled:true,reading:90050}));
 assert.equal((await status(id)).mode,'tracking');assert.equal((await status(id)).reading,90050);
 await tx(()=>api.refreshAverageUsage(adapter,'owner',id));assert.equal((await status(id)).reading,90050);
});

test('changing a metered asset to property or stock stops average estimates despite saved meter details',async()=>{
  for (const kind of ['property','stock']) {
    const id=await fixture();
    await config(id);
    await db.query('UPDATE asset_register_items SET kind=$2 WHERE id=$1',[id,kind]);
    const before=await status(id);
    assert.equal(before.enabled,false);
    await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2027-02-01'));
    assert.equal((await status(id)).reading,before.reading);
    await assert.rejects(config(id),/only available/);
  }
});

test('independent preferences, projection reset and actual readings for both units',async()=>{
 await db.exec('ALTER TABLE asset_register_items ADD COLUMN IF NOT EXISTS meter_confirmed_at timestamptz');
 const store=await import(trackingRuntimeModule('usage-forecast-store'));
 for(const metric of ['hours','km']){
   const id=await fixture(metric);
   const today=math.usageToday();
   const past=new Date(Date.parse(today)-7*86400000).toISOString().slice(0,10);
   await db.query('UPDATE asset_register_items SET meter_confirmed_at=$1 WHERE id=$2',[past+'T12:00:00Z',id]);
   const plan={metric,daily:6,days:[1,2,3,4,5],until:''};
   const save=(register,maintenance)=>tx(()=>api.saveUsageChoices(adapter,'owner',id,{metric,register,maintenance,plan}));
   for(const register of [true,false]) for(const maintenance of [false,true]){
     await save(register,maintenance);
     const saved=(await store.readForecasts(adapter,'owner',[id])).get(id);
     assert.equal(saved.maintenance,maintenance);
     assert.equal(saved.plan.daily,6);
     const snapshot=await status(id);
     assert.equal(snapshot.enabled,register);
     assert.equal(snapshot.reading,register?90030:90000);
     assert.equal(snapshot.estimated,register);
     assert.equal(snapshot.baselineValue,90000);
   }
   await save(true,true);
   await db.query('UPDATE asset_register_items SET hours=90012,meter_confirmed_at=now() WHERE id=$1',[id]);
   await tx(()=>api.refreshAverageUsage(adapter,'owner',id));
   assert.equal((await status(id)).reading,90012);
   await save(false,true);
   assert.equal((await status(id)).reading,90012);
   await assert.rejects(save(true,null),/both usage/);
 }
});

test('automatic choices recalculate from confirmed history, excluding projected meter values',async()=>{
 await db.exec(`ALTER TABLE asset_register_items ADD COLUMN IF NOT EXISTS meter_confirmed_at timestamptz;
 CREATE TABLE fuel_slips(asset_register_item_id uuid,document_date date,hour_meter_reading numeric,odometer_reading numeric,user_id text,target_type text,record_status text,review_required boolean default false);`);
 const measured=await import(trackingRuntimeModule('measured-usage'));
 const today=math.usageToday();
 for(const metric of ['km','hours']){
   const id=await fixture(metric);
   const read=async()=> (await measured.loadMeasuredUsage(adapter,'owner',[{id,usageMetric:metric}])).get(id);
   for(const n of [42,22,2]){
     await db.query("insert into fuel_slips values($1,$2::date-$3::int,$4,$5,'owner','asset','active',false)",[id,today,n,metric==="hours"?90000-(n-2)*5:null,metric==="km"?90000-(n-2)*5:null]);
   }
   await db.query("update asset_register_items set meter_confirmed_at=($1::date-2)::timestamp where id=$2",[today,id]);
   const choices={metric,register:true,maintenance:true,plan:null,accepted:5};
   await tx(()=>api.saveUsageChoices(adapter,'owner',id,choices));
   assert.equal((await status(id)).reading,90010);
   assert.equal((await read()).daily,5);
   await db.query('update asset_register_items set hours=90016,meter_confirmed_at=now() where id=$1',[id]);
   const rate=await read();
   assert.equal(rate.daily,216/42);
   await tx(()=>api.refreshAverageUsage(adapter,'owner',id));
   assert.equal((await status(id)).reading,90016);
   await assert.rejects(tx(()=>api.saveUsageChoices(adapter,'owner',id,choices)),/readings have changed/);
   await tx(()=>api.saveUsageChoices(adapter,'owner',id,{...choices,accepted:rate.daily,register:false}));
   assert.equal((await status(id)).reading,90016);
 }
});

test('percentage projections preserve actual wear and meter data for all four settings',async()=>{
 await db.exec('ALTER TABLE asset_register_items ADD COLUMN IF NOT EXISTS life_worked_percent numeric, ADD COLUMN IF NOT EXISTS meter_confirmed_at timestamptz');
 const store=await import(trackingRuntimeModule('usage-forecast-store'));
 const metric='percentage',plan={metric,daily:10/365,days:[1,2,3,4,5,6,0],until:''};
 for(const register of [false,true])for(const maintenance of [false,true]){
   const id=await fixture(metric);
   await db.query("update asset_register_items set life_worked_percent=51,meter_confirmed_at='2026-01-01' where id=$1",[id]);
   const save=patch=>tx(()=>api.saveUsageChoices(adapter,'owner',id,{metric,register,maintenance,plan,...patch}));
   await save({expectedWear:51});
   assert.equal((await store.readForecasts(adapter,'owner',[id])).get(id).maintenance,maintenance);
   await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2027-01-01'));
   const s=await status(id);
   assert.equal(s.enabled,register);
   assert.equal(s.reading,register?61:51);
   assert.equal(s.estimated,register);
   await tx(()=>api.refreshAverageUsage(adapter,'owner',id,'2035-01-01'));
   assert.equal((await status(id)).reading,register?100:51);
   const row=(await db.query('select hours,life_worked_percent from asset_register_items where id=$1',[id])).rows[0];
   assert.equal(Number(row.hours),90000);
   assert.equal(Number(row.life_worked_percent),51);
   await db.query('update asset_register_items set life_worked_percent=55 where id=$1',[id]);
   assert.equal((await status(id)).reading,55);
   await assert.rejects(save({expectedWear:51}),/recorded percentage changed/);
   await save({register:false,expectedWear:55});
   assert.equal((await status(id)).reading,55);
   for(const daily of [0,-1,101/365])await assert.rejects(save({plan:{...plan,daily}}));
 }
});

test('percentage history calculates annual wear and forecasts from a confirmed percentage',async()=>{
 const {loadMeasuredUsage}=await import(trackingRuntimeModule('measured-usage'));
 const {forecast}=await import(trackingRuntimeModule('usage-forecast'));
 const metric='percentage',today=math.usageToday(),id=await fixture(metric);
 await db.exec(`CREATE TABLE IF NOT EXISTS asset_history_events(asset_id uuid,owner_id text,record_table text,created_at timestamptz,after_data jsonb,before_data jsonb)`);
 await db.query("update asset_register_items set life_worked_percent=51,meter_confirmed_at=now() where id=$1",[id]);
 for(const n of [40,20]){
   const stamp=new Date(Date.parse(today)-86400000*n).toISOString();
   await db.query("insert into asset_history_events values($1,'owner','asset_register_items',$2,$3,'{}')",
     [id,stamp,{meter_confirmed_at:stamp,life_worked_percent:51-n*.025,kind:'equipment',specs_json:{usageMode:metric}}]);
 }
 const rate=(await loadMeasuredUsage(adapter,'owner',[{id,usageMetric:metric}])).get(id);
 assert.equal(rate.daily,.025);
 assert.equal(rate.annual,9.125);
 await tx(()=>api.saveUsageChoices(adapter,'owner',id,{metric,register:true,maintenance:true,plan:null,accepted:rate.daily}));
 const result=forecast(rate,undefined,51,52,null,today);
 assert.equal(result.date,new Date(Date.parse(today)+40*86400000).toISOString().slice(0,10));
 assert.match(result.note,/% per year/);
});

test('seasonal register and maintenance calculations agree across year-end and return to normal',async()=>{
 const {allDays,forecast,activeSeason,registerProjection,seasonError}=await import(trackingRuntimeModule('usage-forecast'));
 const season={name:'Harvest',start:'2027-12-30',end:'2028-01-02',daily:12,days:allDays,repeat:true};
 for(const metric of ['hours','km']){
   const plan={metric,daily:6,days:[1,2,3,4,5],until:'',seasons:[season]};
   const rate={metric,date:'2027-12-29',value:100,count:1,days:0,daily:0};
   const project=(date,from=rate.date)=>registerProjection(100,from,date,metric,plan,rate);
   assert.equal(project('2027-12-30'),106);
   assert.equal(project('2028-01-03'),154);
   assert.equal(project('2028-01-04'),160);
   assert.equal(project('2029-01-03','2028-12-30'),148);
   assert.equal(activeSeason([season],'2027-01-01'),undefined);
   assert.equal(activeSeason([season],'2029-01-02').name,'Harvest');
   assert.equal(activeSeason([season],'2029-01-03'),undefined);
   for(const [target,date] of [[106,'2027-12-30'],[130,'2028-01-01'],[154,'2028-01-03'],[155,'2028-01-04']]){
     const result=forecast(rate,plan,100,target,null,rate.date);
     assert.equal(result.date,date);
     assert.deepEqual(result.seasons,target===106?[]:[{name:'Harvest',weekly:84,metric}]);
     assert.equal(forecast(rate,plan,100,target,date,rate.date),undefined);
   }
   const once={...season,repeat:false};
   assert.equal(activeSeason([once],'2029-01-02'),undefined);
   assert.equal(seasonError([season,{...once,start:'2029-01-03',end:'2029-01-10'}],metric),'');
   assert.match(seasonError([season,{...once,start:'2029-01-02',end:'2029-01-10'}],metric),/overlap/);
   assert.match(seasonError([season,{...season,start:'2032-01-01',end:'2032-02-01'}],metric),/overlap/);
 }
 const leap={...season,start:'2028-02-29',end:'2028-03-02'};
 assert.equal(activeSeason([leap],'2029-02-28').name,'Harvest');
 for(const patch of [{name:' '},{days:[]},{days:[7]},{start:'2027-02-29'},{end:'2027-12-29'},{daily:25},{daily:0},{repeat:'yes'}])
   assert.ok(seasonError([{...season,...patch}],'hours'));
});

test('season settings persist, reject overlaps atomically, reset on readings and can be removed',async()=>{
 const store=await import(trackingRuntimeModule('usage-forecast-store'));
 const today=math.usageToday();
 const ago=n=>new Date(Date.parse(today)-86400000*n).toISOString().slice(0,10);
 for(const metric of ['hours','km']){
   const id=await fixture(metric);
   const days=[1,2,3,4,5,6,0];
   const harvest={name:'Harvest',start:ago(5),end:ago(2),days,daily:12,repeat:true};
   const save=seasons=>tx(()=>api.saveUsageChoices(adapter,'owner',id,{metric,register:true,maintenance:false,
     plan:{metric,daily:4,days,until:'',seasons}}));
   const read=async()=> (await store.readForecasts(adapter,'owner',[id])).get(id);
   await db.query('UPDATE asset_register_items SET meter_confirmed_at=$1 WHERE id=$2',[ago(7)+'T12:00:00Z',id]);
   await save([harvest]);
   assert.equal((await status(id)).reading,90060);
   assert.equal((await read()).maintenance,false);
   await assert.rejects(save([harvest,harvest]));
   assert.deepEqual((await read()).plan.seasons,[harvest]);
   await db.query('UPDATE asset_register_items SET hours=90040,meter_confirmed_at=now() WHERE id=$1',[id]);
   await tx(()=>api.refreshAverageUsage(adapter,'owner',id));
   assert.equal((await status(id)).reading,90040);
   await save([]);
   assert.deepEqual((await read()).plan.seasons,[]);
   assert.equal((await read()).plan.daily,4);
 }
});

test('seasonal service and checkup labels use calendar days without changing due status',()=>{
 const today='2026-12-25';
 assert.equal(math.seasonalCountdown('service','2027-01-15',today),'Estimated service in 21 days');
 assert.equal(math.seasonalCountdown('checkup','2026-12-26',today),'Estimated checkup in 1 day');
 assert.equal(math.seasonalCountdown('checkup',today,today),'Estimated checkup today');
 assert.equal(math.seasonalCountdown('service','2026-12-24',today),'Estimate passed · Check the meter');
});

test('a broken optional ledger cannot abort saving both switches or hide fuel and register readings', async()=>{
 const {loadMeasuredUsage}=await import(trackingRuntimeModule('measured-usage'));
 const today=math.usageToday();
 await db.exec('CREATE TABLE asset_invoices (id uuid)');
 try {
   for(const metric of ['hours','km']){
     const id=await fixture(metric);
     await db.query('UPDATE asset_register_items SET meter_confirmed_at=now() WHERE id=$1',[id]);
     for(const n of [40,20]){
       const reading=90000-n*5;
       await db.query("INSERT INTO fuel_slips VALUES ($1,$2::date-$3::int,$4,$5,'owner','asset','active',false)",
         [id,today,n,metric==='hours'?reading:null,metric==='km'?reading:null]);
     }
     await db.query(`INSERT INTO fuel_slips VALUES
       ($1,$2::date-10,99999,99999,'owner','asset','voided',false),
       ($1,$2::date-9,99999,99999,'owner','asset','active',true),
       ($1,$2::date-8,99999,99999,'other','asset','active',false)`,[id,today]);
     const rate=(await loadMeasuredUsage(adapter,'owner',[{id,usageMetric:metric}],true)).get(id);
     assert.equal(rate.daily,5);
     assert.equal(rate.count,3);
     await tx(()=>api.saveUsageChoices(adapter,'owner',id,{metric,register:true,maintenance:true,accepted:5,plan:null}));
     assert.equal((await status(id)).enabled,true);
     assert.equal((await status(id)).reading,90000);
   }
 } finally {await db.exec('DROP TABLE asset_invoices');}
});

test('both switches save on production integer meters as well as numeric meters',async()=>{
 await db.exec('ALTER TABLE asset_register_items ALTER COLUMN hours TYPE integer USING hours::integer');
 try {
   for(const metric of ['hours','km']){
     const id=await fixture(metric);
     await db.query('UPDATE asset_register_items SET meter_confirmed_at=now() WHERE id=$1',[id]);
     const plan={metric,daily:6,days:[1,2,3,4,5],until:'',seasons:[
       {name:'Harvest',start:math.usageToday(),end:math.usageToday(),days:[0,1,2,3,4,5,6],daily:12,repeat:false}
     ]};
     for(const register of [true,false]){
       await tx(()=>api.saveUsageChoices(adapter,'owner',id,{metric,register,maintenance:true,plan}));
       const snapshot=await status(id);
       assert.equal(snapshot.enabled,register);
       assert.equal(snapshot.reading,90000);
     }
   }
 } finally {await db.exec('ALTER TABLE asset_register_items ALTER COLUMN hours TYPE numeric(14,2)');}
});
