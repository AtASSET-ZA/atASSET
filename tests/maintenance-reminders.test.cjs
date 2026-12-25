const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite');
process.env.MAINTENANCE_REMINDER_ENABLED='true';
process.env.MAINTENANCE_REMINDER_OWNER_IDS='';
process.env.RESEND_API_KEY='test';
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>{if(n in mocks)return mocks[n];throw Error('Missing mock '+n);},m,m.exports);return m.exports;}
const id='10000000-0000-4000-8000-000000000001',assetId='20000000-0000-4000-8000-000000000001',nextId='10000000-0000-4000-8000-000000000002';
async function setup(permissionSelection){const pg=new PGlite();await pg.exec(`CREATE TABLE "user"(id text,email text,name text,"emailVerified" boolean DEFAULT true);INSERT INTO "user" VALUES('owner','owner@test.example','Owner',true),('scheduler','workshop@test.example','Workshop',true);CREATE TABLE asset_register_items(id uuid,user_id text,lifecycle_state text);INSERT INTO asset_register_items VALUES('${assetId}','owner','active');CREATE TABLE asset_maintenance_records(id uuid,user_id text,status text,generated_from_maintenance_id uuid);INSERT INTO asset_maintenance_records VALUES('${id}','owner','upcoming',null);`);const query=(sql,p)=>p?pg.query(sql,p):pg.exec(sql).then(r=>r.at(-1));const db={query};let revoked=false,fail=false;const sent=[];const record={id,userId:'owner',assetId,assetTitle:'Tractor <test>',title:'Oil service',maintenanceType:'service',status:'upcoming',computedStatus:'due_soon',triggerType:'usage',dueUsage:1500,currentUsage:1400,usageMetric:'hours',updatedAtIso:'2026-10-05T10:00:00Z'};const profile={accountType:'dealer',accountStatus:'active'};const api=load('lib/maintenance-reminders.ts',{'./asset-permissions':load('lib/asset-permissions.ts'),'./maintenance-units':load('lib/maintenance-units.ts'),'./notification-copy':load('lib/notification-copy.ts'),'./maintenance-email-preferences':load('lib/maintenance-email-preferences.ts',{'node:crypto':require('node:crypto'),'./db':{getDb:()=>db},'./email':{getSiteOrigin:()=> 'https://example.test'}}),'./db':{getDb:()=>db},'./maintenance-asset-lifecycle':load('lib/maintenance-asset-lifecycle.ts',{'./db':{getDb:()=>db}}),'./email-brand':load('lib/email-brand.ts'),'./account-profile':{getAccountProfile:async()=>profile},'./business-accounts':{canBusinessRead:async()=>true,canBusinessContribute:async()=>false},'./sharing-foundation':{sharingPlan:async()=> 'paid'},'./asset-maintenance':{ensureAssetMaintenanceTables:async()=>{},listAssetMaintenanceRecords:async owner=>owner==='owner'?[record]:[],getAssetMaintenanceRecordById:async()=>record},'./email':{getSiteOrigin:()=> 'https://example.test',sendAim4priceEmail:async m=>{if(fail)throw Error('Provider unavailable');sent.push(m);}},'./guest-leads':{readLeadPage:async()=>revoked?null:{ownerId:'owner',share:{assets:[{assetId}]},details:{recipientEmail:'workshop@test.example',permissionSelection}}},'./live-shared-asset-access':{lockLiveSharedAsset:async()=>{if(revoked)throw Error('Revoked');}},'./asset-register-db':{getAssetRegisterItemById:async()=>({serialNumber:'VIN123'})}});await api.ensureMaintenanceReminders();return {api,pg,db,record,sent,profile,revoke:()=>revoked=true,fail:v=>fail=v};}
test('reminder stages stop after completion; overdue shares the due delivery key',async()=>{const x=await setup();try{assert.equal(x.api.reminderStage(x.record),'soon');assert.equal(x.api.reminderStage({...x.record,computedStatus:'overdue'}),'due');assert.equal(x.api.reminderStage({...x.record,status:'done'}),null);assert.equal(x.api.reminderStage({...x.record,status:'cancelled'}),null);}finally{await x.pg.close();}});
test('value email identifies asset and amounts, safely escapes text, and links to exact decision',()=>{const api=load('lib/value-suggestion-email.ts');const m=api.valueSuggestionEmail({title:'Tractor',serial:'VIN',actor:'<Dealer>',before:100,amount:120,reason:'<script>bad</script>',url:`https://example.test/value-review/${assetId}/${id}`});assert.ok(m.text.includes('VIN'));assert.ok(m.text.includes(id));assert.ok(m.html.includes('&lt;Dealer&gt;'));assert.ok(!m.html.includes('<script>'));});
test('maintenance action endpoint blocks other users and revoked access before completion, then rechecks writes',async()=>{
 const sessions={user:{id:'scheduler',email:'s@test.example',name:'Workshop'}};let available=true,allowed=true,writeAllowed=true,completed=0,beforeChecked=false,tracked=false;
 const record={id,userId:'owner',assetId,status:'upcoming',assetValue:100000};const source={scheduler_id:'scheduler'};
 let permissionSelection,payload={},meterGrant=false;
 const api=load('app/api/maintenance-reminders/[id]/route.ts',{
 '../../../../lib/maintenance-planning':{reminderForecastDate:async()=> '2027-01-26'},
 '../../../../lib/asset-permissions':load('lib/asset-permissions.ts'),
 '../../../../lib/shared-operational-fields':load('lib/shared-operational-fields.ts'),
 '../../../../lib/maintenance-email-access':{trackingEmailPermission:async(o,a,u,k,write)=>tracked&&u==='tracking-dealer'&&(!write||writeAllowed)},
 '../../../../lib/maintenance-asset-lifecycle':{maintenanceAssetAvailable:async()=>available},
 '../../../../lib/sharing-foundation':{ensureSharingFoundation:async()=>{},recordSharingUsage:async()=>{}},
 '../../../../lib/auth-session':{getServerSession:async()=>sessions,isOwnerAppSession:()=>false,isDealerAppSession:()=>false},
 '../../../../lib/asset-register-account-access':{getAssetRegisterAccountAccess:async()=>true},
 '../../../../lib/owner-app-access':{},
 '../../../../lib/business-network-api':{businessJson:(body,status=200)=>({body,status}),businessBody:async()=>payload,requireBusinessOrigin:()=>{}},
 '../../../../lib/maintenance-reminders':{reminderRecord:async()=>record,maintenanceSource:async()=>source,schedulerGrant:async(s,u,write)=>u.id===s.scheduler_id&&allowed&&(!write||writeAllowed)?{permissionSelection}:null},
 '../../../../lib/asset-maintenance':{completeAssetMaintenanceRecord:async(owner,r,body,guard)=>{await guard.before({query:async()=>({rows:[]})});beforeChecked=true;completed++;return {completed:{status:'done'}};}},
 '../../../../lib/workshop-brief':{readBrief:async()=>undefined,approvedChecklist:async()=>[]},
 '../../../../lib/asset-checklist-db':{listAssetChecklistItems:async()=>[]},
 '../../../../lib/db':{getDb:()=>({query:async sql=>({rows:sql.includes('can_update_usage')&&!meterGrant?[]:[{name:'Workshop'}]})})},
 '../../../../lib/asset-history-schema':{setAssetHistoryActor:async()=>{}},
 });
 const get={method:'GET',nextUrl:new URL('https://example.test')},post={...get,method:'POST'};
 assert.equal((await api.GET(get,{params:{id}})).status,200);
 assert.equal((await api.GET(get,{params:{id}})).body.record.assetValue,undefined);
 available=false;assert.equal((await api.GET(get,{params:{id}})).status,404);assert.equal((await api.POST(post,{params:{id}})).status,404);assert.equal(completed,0);available=true;
 sessions.user.id='other';assert.equal((await api.POST(post,{params:{id}})).status,403);
 sessions.user.id='scheduler';allowed=false;assert.equal((await api.POST(post,{params:{id}})).status,403);
 allowed=true;writeAllowed=false;assert.equal((await api.POST(post,{params:{id}})).status,403);
 writeAllowed=true;record.status='done';assert.equal((await api.POST(post,{params:{id}})).status,409);
 record.status='upcoming';assert.equal((await api.POST(post,{params:{id}})).status,200);assert.equal(completed,1);assert.equal(beforeChecked,true);
 source.share_token='limited';
 Object.assign(record,{dueUsage:2750,assetMeta:'2500 hours',currentUsage:2500,completedNotes:'Filter — Parts: Secret123',sourceLocationText:'Restricted farm',sourcePhotoUrls:['private.jpg']});
 permissionSelection={view:['maintenance'],update:['maintenance']};
 const limited=(await api.GET(get,{params:{id}})).body;
 assert.equal(limited.forecastDate,undefined);
 assert.equal(limited.canComplete,true);assert.equal(limited.canUpdateUsage,false);
 assert.doesNotMatch(JSON.stringify(limited.record),/2500|Restricted farm|private.jpg|Secret123/);
 payload={completedUsage:2750};
 assert.equal((await api.POST(post,{params:{id}})).status,403);assert.equal(completed,1);
 permissionSelection={view:['maintenance','usage'],update:['maintenance']};
 const readOnly=(await api.GET(get,{params:{id}})).body;
 assert.equal(readOnly.forecastDate,'2027-01-26');
 assert.equal(readOnly.record.currentUsage,2500);assert.equal(readOnly.canUpdateUsage,false);
 assert.equal((await api.POST(post,{params:{id}})).status,403);
 permissionSelection.update.push('usage');
 assert.equal((await api.POST(post,{params:{id}})).status,200);assert.equal(completed,2);
 payload={};
 sessions.user.id='tracking-dealer';allowed=false;tracked=true;writeAllowed=false;
 assert.equal((await api.GET(get,{params:{id}})).status,200);
 assert.equal((await api.GET(get,{params:{id}})).body.canComplete,false);
 assert.equal((await api.POST(post,{params:{id}})).status,403);
 writeAllowed=true;assert.equal((await api.POST(post,{params:{id}})).status,200);
 assert.equal((await api.GET(get,{params:{id}})).body.canUpdateUsage,false);
 payload={completedUsage:3000};
 assert.equal((await api.POST(post,{params:{id}})).status,403);
 meterGrant=true;
 assert.equal((await api.GET(get,{params:{id}})).body.canUpdateUsage,true);
 // Revoked between rendering and the locked save.
 assert.notEqual((await api.POST(post,{params:{id}})).status,200);
 tracked=false;assert.equal((await api.GET(get,{params:{id}})).status,403);
});

test('business scheduler on a targeted share needs owner permission, not business review',async()=>{const x=await setup();try{x.profile.accountType='business';const source={record_id:id,owner_id:'owner',asset_id:assetId,scheduler_id:'scheduler',access_id:null,share_token:'token'};assert.equal(await x.api.schedulerPermission(source,{id:'scheduler',email:'workshop@test.example'},true),true);x.revoke();assert.equal(await x.api.schedulerPermission(source,{id:'scheduler',email:'workshop@test.example'},true),false);}finally{await x.pg.close();}});

test('scheduler reminders follow the latest maintenance and usage selections',async()=>{
 const selection={view:['maintenance'],update:['maintenance']};
 const x=await setup(selection);
 try{
   const user={id:'scheduler',email:'workshop@test.example'};
   const source={record_id:id,owner_id:'owner',asset_id:assetId,scheduler_id:user.id,access_id:null,share_token:'token'};
   await x.api.saveMaintenanceSource(x.db,source);
   const list=()=>x.api.listMaintenanceReminderNotifications(user.id);
   assert.equal((await x.api.schedulerGrant(source,user,true)).permissionSelection,selection);
   const [limited]=await list();
   assert.ok(limited.body.includes('Oil service'));
   assert.doesNotMatch(limited.body,/Due at|machine hours/);
   Object.assign(x.record,{calendarLimit:{months:12,alertDays:7},dueDate:'2026-12-22',dateLeads:true});
   const [combined]=await list();
   assert.match(combined.body,/Due 22 December 2026/);
   assert.doesNotMatch(combined.body,/Due at|machine hours|2026-12-22/);
   selection.update=[];
   selection.view.push('usage');
   assert.equal(await x.api.schedulerPermission(source,user,true),false);
   assert.match((await list())[0].body,/Due at .*machine hours/);
   selection.view=['usage'];
   assert.deepEqual(await list(),[]);
 }finally{await x.pg.close();}
});
