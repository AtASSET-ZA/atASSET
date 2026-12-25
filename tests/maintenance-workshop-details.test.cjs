const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {completionFields,technician,workKind}=load('lib/maintenance-display.ts');
const {scopedMaintenanceRecord}=load('lib/shared-operational-fields.ts');
const {recipientLabel,nextReminder}=load('lib/maintenance-email-status.ts',{
  './db':{},'./maintenance-email-delivery':{},'./maintenance-email-preferences':{},'./maintenance-reminders':{}
});
test('workshop, technician, fault and free text remain distinct',()=>{
  const completedNotes='Serviced\nWork done: Lights\nCompany: Workshop\nMechanic: Alex\nNotes/Problems: Problem found — Lights — Broken\nOther: detail';
  const job={completedNotes,status:'done',completedBy:'Alex · Dealer or Supplier entry by Workshop',title:'Service or repair',maintenanceType:'service'};
  assert.equal(technician(job),'Alex');
  assert.equal(workKind(job),'service');
  assert.equal(workKind({...job,completedNotes:'Repaired\nRepair details: Lights'}),'repair');
  assert.equal(workKind({...job,maintenanceType:'checkup'}),'checkup');
  assert.deepEqual(completionFields(completedNotes).map(x=>x.value),['Lights','Workshop','Alex','Lights — Broken','Other: detail']);
});
test('asset grants independently constrain photos and parts without mutating the original',()=>{
  const record={maintenanceWork:[{items:[{label:'Lights',photos:['photo'],parts:['part']}]}]};
  for(const view of [[],['photos'],['parts'],['photos','parts']]){
    const item=scopedMaintenanceRecord(record,{view,update:[]}).maintenanceWork[0].items[0];
    assert.equal(!!item.photos,view.includes('photos'));
    assert.equal(!!item.parts,view.includes('parts'));
  }
  assert.deepEqual(record.maintenanceWork[0].items[0].photos,['photo']);
});
test('custom workshop addresses are visible only to the configuring party',()=>{
  const route={dealerId:'dealer',email:'custom',address:'workshop@example.test',dealerManaged:true};
  assert.equal(recipientLabel(route,true,'owner'),'Managed by the workshop');
  assert.equal(recipientLabel(route,false,'dealer'),route.address);
  assert.equal(recipientLabel({...route,dealerManaged:false},false,'dealer'),'Managed by the owner');
});
test('combined reminder respects hidden usage, delivery stages and completion',()=>{
  const job={status:'upcoming',computedStatus:'upcoming',dueUsage:500,usageMetric:'hours',triggerType:'usage',
    alertBeforeValue:20,dueDate:'2027-01-25',calendarLimit:{alertDays:7}};
  assert.equal(nextReminder(job,[],true),'480 machine hours or 18 January 2027, whichever comes first');
  assert.doesNotMatch(nextReminder(job,[],false),/480/);
  assert.match(nextReminder(job,['soon'],true),/500/);
  assert.match(nextReminder(job,['due'],true),/7 days/);
  assert.match(nextReminder(job,['overdue'],true),/No further/);
  assert.match(nextReminder({...job,status:'done'},[],true),/No further/);
});
test('waiting only appears for eligible unsent reminders, never failed, paused or completed work',async()=>{
  let enabled=true, deliveries=[];
  const db={query:async sql=>({rows:sql.includes('maintenance_schedule_routes')?
    [{routing:{email:'owner',manager:'team'}}]:sql.includes('asset_email_deliveries')?deliveries:[{id:'owner'}]})};
  const {emailStatus}=load('lib/maintenance-email-status.ts',{
    './db':{getDb:()=>db},
    './maintenance-email-delivery':{ensureAssetEmailDelivery:async()=>{},emailRollout:()=>({enabled,allowedOwners:[],since:'2026-01-01'})},
    './maintenance-email-preferences':{maintenanceEmailsAllowed:async()=>true},'./maintenance-reminders':{}
  });
  const job={id:'job',userId:'owner',assetId:'asset',status:'upcoming',updatedAtIso:'2026-12-25',computedStatus:'due'};
  const status=(overrides={})=>emailStatus({...job,...overrides},'owner',true);
  for(const computedStatus of ['due','due_soon','overdue'])assert.equal((await status({computedStatus})).pending,true);
  assert.equal((await status({computedStatus:'upcoming'})).pending,false);
  assert.equal((await status({status:'done'})).pending,false);
  enabled=false;
  assert.equal((await status()).pending,false);
  enabled=true;
  deliveries=[{failed:true}];
  assert.equal((await status()).pending,false);
  deliveries=[{event_key:'reminder:job:due',sent_at:'2026-12-25'}];
  assert.equal((await status()).pending,false);
  const limited=await emailStatus(job,'dealer',false);
  assert.deepEqual(limited,{recipient:'Managed by the owner',next:'Ask the owner for email status'});
});
