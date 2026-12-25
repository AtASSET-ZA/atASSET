const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const load=require('./helpers/load-ts.cjs');
const {respond,weekRange,plannedDay,jobBrief}=load('lib/workshop-job.ts');
const {maintenanceMailCard}=load('lib/maintenance-mail-card.ts');
const {scopedMaintenanceRecord}=load('lib/shared-operational-fields.ts');
const {usageToday}=load('lib/average-usage-math.ts');

test('workload spans the year boundary, booking takes precedence over planning',()=>{
 assert.deepEqual(weekRange(0,'2027-01-01'),['2026-12-28','2027-01-03']);
 assert.equal(plannedDay({job:{date:'2027-01-02'},estimatedDueDate:'2027-01-03'}),'2027-01-02');
 assert.equal(jobBrief({checklist:'true'}).checklist,false);
 assert.throws(()=>jobBrief({instructions:'a'.repeat(1001)}));
 const job={version:'a',status:'Accepted'};
 for(const date of ['2026-02-30','2026-01-01',''])assert.equal(respond(job,{version:'a',reply:'book',date},false,'2026-01-02'),null);
});
for(const maintenanceType of ['service','checkup']){
 const record={id:'job',userId:'owner',assetId:'a',maintenanceType,assetTitle:'Tractor',status:'upcoming',triggerType:'usage',computedStatus:'due_soon',usageMetric:'percentage',currentUsage:70,dueUsage:80,assetMeta:'70%',remainingUsage:10};
 test(maintenanceType+' restricted and reminder-only emails omit private fields and unusable actions',()=>{
   const scoped=scopedMaintenanceRecord({...record,seasonalBasis:[{name:'Private'}],estimatedDueDate:'2026-11-01'},{view:['maintenance']});
   assert.equal(scoped.seasonalBasis,undefined);
   assert.equal(scoped.estimatedDueDate,null);
   const mail=maintenanceMailCard({record:scoped,reminderOnly:true,instructions:'Check <belt>',stage:'soon',name:'A',origin:'https://example.org',url:'https://example.org/private-job'});
   for(const value of [mail.text,mail.html]){
     assert.doesNotMatch(value,/70%|80%|private-job|Copy link|View details|10%/);
     assert.match(value,/Reminder only/);
   }
   assert.match(mail.html,/Check &lt;belt&gt;/);
 });
 test(maintenanceType+' approved checklist is job specific and excludes hidden items',async()=>{
   for(const checklist of [true,false]){
     const {approvedChecklist}=load('lib/workshop-brief.ts',{'./db':{getDb:()=>({query:async()=>({rows:[{job_brief:{checklist}}]})})},
       './asset-checklist-db':{listAssetChecklistItems:async()=>[{mode:'checked'},{mode:'serviced'},{mode:'checked',hidden:true}]}});
     assert.deepEqual(await approvedChecklist(record),checklist?[{mode:maintenanceType==='service'?'serviced':'checked'}]:[]);
   }
 });
 test(maintenanceType+' annual forecast respects the maintenance switch',async()=>{
   let maintenance=true;
   const {planningEstimate}=load('lib/maintenance-planning.ts',{'./db':{getDb:()=>({})},'./measured-usage':{loadMeasuredUsage:async()=>new Map()},
   './usage-forecast-store':{readForecasts:async()=>new Map([['a',{maintenance,plan:{metric:'percentage',daily:10/365,start:usageToday(),days:[0,1,2,3,4,5,6],until:''}}]])}});
   assert.ok((await planningEstimate(record))?.date);
   maintenance=false;
   assert.equal(await planningEstimate(record),undefined);
 });
}
test('dealer and supplier job lifecycle through database, including stale versions, revocation and ownership',async t=>{
 const pg=new PGlite();t.after(()=>pg.close());
 await pg.exec(`CREATE TABLE asset_register_items(id text,user_id text);
 CREATE TABLE asset_maintenance_records(id text,user_id text,asset_register_item_id text,status text,maintenance_type text);
 CREATE TABLE maintenance_schedule_routes(record_id text,owner_id text,asset_id text,routing jsonb,workshop_job jsonb,job_version uuid default gen_random_uuid());
 CREATE TABLE dealer_maintenance_access(id text,dealer_user_id text,owner_user_id text,asset_register_item_id text,is_active boolean,can_create_maintenance_schedules boolean,can_view_maintenance_reports boolean);
 INSERT INTO asset_register_items VALUES('a','owner');
 INSERT INTO dealer_maintenance_access VALUES('access','dealer','owner','a',true,false,true);`);
 const {workshopReply}=load('lib/workshop-response.ts',{'./db':{getDb:()=>({connect:async()=>({query:(sql,values)=>pg.query(sql,values),release(){}})})},'./asset-maintenance':{ensureAssetMaintenanceTables:async()=>{}},'./maintenance-email-access':{trackingEmailPermission:async()=>false}});
 for(const id of ['service','checkup']){
   await pg.query("INSERT INTO asset_maintenance_records VALUES($1,'owner','a','upcoming',$1)",[id]);
   await pg.query(`INSERT INTO maintenance_schedule_routes(record_id,owner_id,asset_id,routing) VALUES($1,'owner','a','{"manager":"dealer","dealerId":"dealer","dealerStaffId":"staff"}')`,[id]);
   const state=async()=>(await pg.query('SELECT job_version,workshop_job FROM maintenance_schedule_routes WHERE record_id=$1',[id])).rows[0];
   const send=async(reply,user='dealer',extra={})=>workshopReply(user,id,{version:(await state()).job_version,reply,...extra},user==='owner'?undefined:{access:'access',staff:'staff'});
   const old=(await state()).job_version;
   assert.equal(await send('book','dealer',{date:usageToday()}),false);
   assert.equal(await send('accept','stranger'),false);
   assert.equal(await workshopReply('dealer',id,{version:old,reply:'accept'},{access:'access',staff:'other'}),false);
   assert.equal(await send('decline'),true);
   assert.equal(await send('accept'),true);
   assert.equal(await send('decline','dealer',{version:old}),false);
   assert.equal(await send('book','dealer',{date:usageToday()}),true);
   assert.equal(await send('problem','dealer',{problem:'Replace belt?'}),true);
   assert.equal(await send('approve'),false);
   assert.equal(await send('approve','owner'),true);
   assert.equal((await state()).workshop_job.decision,'Approved');
   await pg.query('UPDATE dealer_maintenance_access SET is_active=false');
   assert.equal(await send('decline'),false);
   await pg.query('UPDATE dealer_maintenance_access SET is_active=true');
   await pg.query("UPDATE asset_maintenance_records SET status='done' WHERE id=$1",[id]);
   assert.equal(await send('decline'),false);
 }
});
