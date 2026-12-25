const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>{if(n in mocks)return mocks[n];throw Error('Missing mock '+n);},m,m.exports);return m.exports;}
const asset='20000000-0000-4000-8000-000000000001',id='10000000-0000-4000-8000-000000000001',pid='30000000-0000-4000-8000-000000000001';
async function setup(){
 const pg=new PGlite();await pg.exec(`CREATE TABLE "user"(id text,email text,name text,"emailVerified" boolean);INSERT INTO "user" VALUES('owner','kallageldenhuys@gmail.com','Owner',true),('dealer','dealer@example.test','Dealer',true),('stranger','stranger@example.test','Stranger',true);CREATE TABLE asset_maintenance_records(id uuid,user_id text,status text);CREATE TABLE maintenance_schedule_routes(record_id uuid PRIMARY KEY,owner_id text,asset_id uuid,routing jsonb,member_id uuid,job_brief jsonb);CREATE TABLE maintenance_assignment_emails(record_id uuid PRIMARY KEY,created_at timestamptz DEFAULT now(),next_attempt timestamptz DEFAULT now());INSERT INTO asset_maintenance_records VALUES('${id}','owner','upcoming');CREATE TABLE dealer_maintenance_access(id uuid,owner_user_id text,asset_register_item_id uuid,dealer_user_id text,is_active boolean,can_create_maintenance_schedules boolean,can_view_maintenance_reports boolean,can_view_logged_problems boolean,can_add_maintenance boolean);INSERT INTO dealer_maintenance_access VALUES('${id}','owner','${asset}','dealer',true,true,true,true,false);CREATE TABLE asset_scan_events(id uuid,asset_id uuid,photo_urls jsonb);CREATE TABLE asset_history_events(id uuid DEFAULT gen_random_uuid(),owner_id text,asset_id uuid,record_id text,record_table text,operation text,before_data jsonb DEFAULT '{}',after_data jsonb,actor_id text,actor_name text,source text DEFAULT 'Owner',created_at timestamptz DEFAULT now());CREATE TABLE maintenance_reminder_deliveries(record_id uuid,recipient_id text,sent_at timestamptz,attempts int);`);
 const db={query:(sql,p)=>p?pg.query(sql,p):pg.exec(sql).then(r=>r.at(-1))};
 await pg.exec(`ALTER TABLE asset_maintenance_records ADD COLUMN asset_register_item_id uuid DEFAULT '${asset}',ADD COLUMN maintenance_type text DEFAULT 'checkup';`);
 process.env.SCAN_COOKIE_SECRET='isolated-test';
 const pins=load('lib/scoped-pins.ts',{'node:crypto':require('node:crypto'),'./db':{getDb:()=>db},'./scan-pin':{hashScanPin:async p=>'hash-'+p}});
 const record={id,userId:'owner',assetId:asset,assetTitle:'QA tractor',title:'Service',status:'upcoming',computedStatus:'due_soon',triggerType:'usage',dueUsage:1500,currentUsage:1450,usageMetric:'hours',updatedAtIso:new Date().toISOString()};
 const problem={id:pid,note:'Oil leak <test>',operatorName:'Dealer',createdAtIso:new Date().toISOString(),notedAtIso:null};
 const prefs=load('lib/maintenance-email-preferences.ts',{'node:crypto':require('node:crypto'),'./db':{getDb:()=>db},'./email':{getSiteOrigin:()=> 'https://example.test'}});
 const access=load('lib/maintenance-email-access.ts',{'./db':{getDb:()=>db},'./account-profile':{getAccountProfile:async u=>({accountType:u.id==='owner'?'owner':'dealer',accountStatus:'active'})},'./business-accounts':{canBusinessRead:async()=>true},'./dealer-maintenance-tracker':{ensureDealerMaintenanceTrackerTables:async()=>{}}});
 const sent=[];let available=true,fail=false,checks=0,removeAt=Infinity;
 const math=load('lib/average-usage-math.ts');
 const planning=load('lib/maintenance-planning.ts',{
 './db':{getDb:()=>db},
 './average-usage-math':math,
 './usage-forecast':load('lib/usage-forecast.ts',{'./average-usage-math':math}),
 './measured-usage':{loadMeasuredUsage:async()=>new Map([[asset,record.rate]])},
 './usage-forecast-store':{readForecasts:async()=>new Map([[asset,record.settings]])},
 });
 const api=load('lib/maintenance-email-delivery.ts',{
 './maintenance-planning':planning,
 './workshop-brief':load('lib/workshop-brief.ts',{'./db':{getDb:()=>db},'./asset-checklist-db':{}}),
 './shared-operational-fields':load('lib/shared-operational-fields.ts'),
 './scoped-pins':pins,'node:crypto':require('node:crypto'),'./maintenance-mail-card':load('lib/maintenance-mail-card.ts',{'./maintenance-units':load('lib/maintenance-units.ts')}),'./db':{getDb:()=>db},'./email':{getSiteOrigin:()=> 'https://example.test',sendAim4priceEmail:async m=>{if(fail)throw Error('Provider failed');sent.push(m);}},'./email-brand':load('lib/email-brand.ts'),'./asset-maintenance':{ensureAssetMaintenanceTables:async()=>{},listAssetMaintenanceRecords:async()=>[record],getAssetMaintenanceRecordById:async()=>record},'./asset-register-db':{getAssetRegisterItemById:async()=>({title:'QA tractor',serialNumber:'VIN'})},'./asset-issue-notes':{listIssueNotesForAssets:async()=>[problem]},'./maintenance-asset-lifecycle':{maintenanceAssetAvailable:async()=>available&&++checks<removeAt},'./maintenance-email-preferences':prefs,'./maintenance-email-access':access,'./maintenance-reminders':{ensureMaintenanceReminders:async()=>{},maintenanceDueLabel:()=>"Due at 1500 hours",maintenanceReminderEmail:(r,s,n,url,p)=>({subject:r.title,text:JSON.stringify(p),html:'<p>'+r.title+'</p>'}),maintenanceSource:async()=>null,reminderStage:r=>r.status==='upcoming'&&['due_soon','due','overdue'].includes(r.computedStatus)?'eligible':null,reminderHref:r=>'/maintenance-reminder/'+r,MAINTENANCE_TEST_EMAIL:'kallageldenhuys@gmail.com'}});
 Object.assign(process.env,{MAINTENANCE_REMINDER_TEST_MODE:'true',MAINTENANCE_REMINDER_TEST_SINCE:'2026-01-01',RESEND_API_KEY:'test',MAINTENANCE_REMINDER_OWNER_IDS:''});delete process.env.MAINTENANCE_REMINDER_ENABLED;delete process.env.MAINTENANCE_REMINDER_ROLLOUT_SINCE;
 await api.ensureAssetEmailDelivery();await prefs.ensureMaintenanceEmailPreferences();
 await pg.query("INSERT INTO maintenance_schedule_routes VALUES($1,'owner',$2,$3)",[id,asset,{manager:'team',email:'owner'}]);
 const wide=()=>Object.assign(process.env,{MAINTENANCE_REMINDER_TEST_MODE:'false',MAINTENANCE_REMINDER_ENABLED:'true',MAINTENANCE_REMINDER_ROLLOUT_SINCE:'2026-01-01'});
 const event=async(kind,actor='dealer')=>{const logged=kind==='problem_logged',completed=kind==='maintenance_completed';await pg.query(`INSERT INTO asset_history_events(owner_id,asset_id,record_id,record_table,operation,before_data,after_data,actor_id,actor_name) VALUES('owner',$1,$2,$3,$4,$5,$6,$7,'Dealer')`,[asset,completed?id:pid,completed?'asset_maintenance_records':'asset_scan_events',logged?'INSERT':'UPDATE',JSON.stringify(completed?{status:'upcoming'}:{}),JSON.stringify(completed?{status:'done'}:{note:'Notes/Problems: Oil leak',...(logged?{}:{issue_noted_at:new Date().toISOString()})}),actor]);};
 return {pg,api,planning,pins,prefs,access,record,problem,sent,wide,event,available:v=>available=v,removeAt:v=>removeAt=v,fail:v=>fail=v};
}
async function scenario(fn){const x=await setup();try{await fn(x);}finally{await x.pg.close();}}
test('pilot: concurrent polls send once per stage to the exact mailbox',()=>scenario(async x=>{const r=await Promise.all([x.api.sendAssetEmailBatch(),x.api.sendAssetEmailBatch()]);assert.equal(r.reduce((n,r)=>n+r.sent,0),1);assert.deepEqual(x.sent.map(x=>x.to),['kallageldenhuys@gmail.com']);x.record.computedStatus='due';x.record.title='Changed';assert.equal((await x.api.sendAssetEmailBatch()).sent,1);x.record.computedStatus='overdue';assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));
test('tracking alone does not subscribe a dealer to owner reminders',()=>scenario(async x=>{x.wide();await x.pg.exec('UPDATE dealer_maintenance_access SET is_active=false');assert.equal((await x.api.sendAssetEmailBatch()).sent,1);await x.pg.exec('UPDATE dealer_maintenance_access SET is_active=true');assert.equal((await x.api.sendAssetEmailBatch()).sent,0);assert.deepEqual(x.sent.map(m=>m.to),['kallageldenhuys@gmail.com']);assert.equal(await x.access.trackingEmailPermission('owner',asset,'stranger','reminder'),false);assert.equal(await x.access.trackingEmailPermission('owner',asset,'dealer','reminder',true),false);}));
test('backlog, completed and removed suppressed; jumping beyond threshold still sends',()=>scenario(async x=>{x.record.updatedAtIso='2025-01-01';assert.equal((await x.api.sendAssetEmailBatch()).sent,0);x.record.updatedAtIso=new Date().toISOString();x.record.status='done';assert.equal((await x.api.sendAssetEmailBatch()).sent,0);x.record.status='upcoming';x.available(false);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);x.available(true);x.record.computedStatus='overdue';assert.equal((await x.api.sendAssetEmailBatch()).sent,1);}));
test('invalid pilot cutoff or missing broad rollout cutoff fails closed',()=>scenario(async x=>{process.env.MAINTENANCE_REMINDER_TEST_SINCE='invalid';process.env.MAINTENANCE_REMINDER_ENABLED='true';assert.equal((await x.api.sendAssetEmailBatch()).disabled,true);process.env.MAINTENANCE_REMINDER_TEST_MODE='false';assert.equal((await x.api.sendAssetEmailBatch()).disabled,true);}));
test('legacy pilot deliveries prevent resends; next recurrence can send',()=>scenario(async x=>{await x.pg.query('INSERT INTO maintenance_reminder_deliveries VALUES($1,$2,now(),1)',[id,'owner']);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);x.record.id='10000000-0000-4000-8000-000000000002';await x.pg.query('UPDATE asset_maintenance_records SET id=$1',[x.record.id]);await x.pg.query('UPDATE maintenance_schedule_routes SET record_id=$1',[x.record.id]);assert.equal((await x.api.sendAssetEmailBatch()).sent,1);}));
test('recipient/category opt-outs independent; all and account scopes take priority',()=>scenario(async x=>{const token=async(...args)=>(await x.prefs.maintenancePreferenceLink(...args)).split('/').at(-1);const mt=await token('owner',asset),pt=await token('owner',asset,'problems'),all=await token('owner',asset,'all');await x.prefs.setMaintenanceEmailPreference(mt,false);assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset,'problems'),true);assert.equal(await x.prefs.maintenanceEmailsAllowed('dealer',asset),true);await x.prefs.setMaintenanceEmailPreference(all,false);await x.prefs.setMaintenanceEmailPreference(pt,true);assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset,'problems'),false);await x.prefs.setMaintenanceEmailPreference(all,true);assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset,'problems'),true);assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset),false);assert.equal(await token('owner',asset),mt);await x.prefs.setMaintenanceEmailPreference(await token('owner','','problems'),false);assert.equal(await x.prefs.maintenanceEmailsAllowed('owner','another','problems'),false);}));
test('provider retry retains payload/key and cooldown across edits',()=>scenario(async x=>{x.fail(true);assert.equal((await x.api.sendAssetEmailBatch()).failed,1);assert.equal((await x.api.sendAssetEmailBatch()).failed,0);x.record.title='Edited';await x.pg.exec("UPDATE asset_email_deliveries SET attempted_at=now()-interval '16 minutes'");x.fail(false);assert.equal((await x.api.sendAssetEmailBatch()).sent,1);assert.equal(x.sent[0].subject,'Service due soon – QA tractor');assert.equal(x.sent[0].idempotencyKey,`asset:reminder:${id}:soon:owner`);}));
test('removal immediately before provider call suppresses send',()=>scenario(async x=>{x.removeAt(2);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));
test('problem report/resolution always include owner; dealer actors are excluded, once',()=>scenario(async x=>{x.wide();x.record.status='cancelled';await x.event('problem_logged','dealer');assert.equal((await x.api.sendAssetEmailBatch()).sent,1);assert.equal(x.sent[0].to,'kallageldenhuys@gmail.com');assert.match(x.sent[0].html,/Oil leak &lt;test&gt;/);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);x.problem.notedAtIso=new Date().toISOString();await x.event('problem_resolved','owner');assert.equal((await x.api.sendAssetEmailBatch()).sent,2);assert.deepEqual(x.sent.slice(1).map(m=>m.to).sort(),['dealer@example.test','kallageldenhuys@gmail.com']);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));
test('owner completion goes only to the assigned dealer, even with another report viewer',()=>scenario(async x=>{
 await x.pg.exec("INSERT INTO dealer_maintenance_access SELECT id,owner_user_id,asset_register_item_id,'stranger',true,true,true,true,false FROM dealer_maintenance_access");
 await x.pg.query('UPDATE maintenance_schedule_routes SET routing=$1',[{manager:'dealer',dealerId:'dealer',email:'dealer'}]);
 x.wide();x.record.status='done';await x.event('maintenance_completed','owner');assert.equal((await x.api.sendAssetEmailBatch()).sent,1);assert.equal(x.sent[0].to,'dealer@example.test');assert.match(x.sent[0].subject,/Service completed/);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));
test('old history excluded; problem access permission required',()=>scenario(async x=>{x.wide();x.record.status='cancelled';const token=(await x.prefs.maintenancePreferenceLink('owner',asset,'problems')).split('/').at(-1);await x.prefs.setMaintenanceEmailPreference(token,false);await x.event('problem_logged','owner');await x.pg.exec("UPDATE asset_history_events SET created_at='2025-01-01'");assert.equal((await x.api.sendAssetEmailBatch()).sent,0);await x.pg.exec("UPDATE asset_history_events SET created_at=now();UPDATE dealer_maintenance_access SET can_view_logged_problems=false");assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));
test('GET never opts out; POST requires same-origin confirmation',async()=>{let writes=0;const api=load('app/maintenance-email-preferences/[token]/route.ts',{'next/server':{NextResponse:Response},'../../../lib/maintenance-email-preferences':{getMaintenanceEmailPreference:async()=>({asset_scope:asset,enabled:true,category:'problems'}),setMaintenanceEmailPreference:async()=>{writes++;return true;}},'../../../lib/email-brand':load('lib/email-brand.ts'),'../../../lib/email':{getSiteOrigin:()=> 'https://example.test'}});const context={params:{token:'a'.repeat(64)}};assert.equal((await api.GET({},context)).status,200);assert.equal(writes,0);const req=(origin,value)=>new Request('https://example.test/preferences',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({enabled:value})});assert.equal((await api.POST(req('https://evil.test','false'),context)).status,403);assert.equal((await api.POST(req('https://example.test','invalid'),context)).status,400);assert.equal(writes,0);assert.equal((await api.POST(req('https://example.test','false'),context)).status,200);assert.equal(writes,1);});
test('expired ambiguous provider attempts are not resent after idempotency window',()=>scenario(async x=>{x.fail(true);assert.equal((await x.api.sendAssetEmailBatch()).failed,1);await x.pg.exec("UPDATE asset_email_deliveries SET first_attempt_at=now()-interval '25 hours',attempted_at=now()-interval '16 minutes'");x.fail(false);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));
test('old preference schema migrates without changing opt-out tokens or enabling mail',async()=>{const pg=new PGlite();try{await pg.exec(`CREATE TABLE maintenance_email_preferences(owner_id text,asset_scope text,enabled boolean,token text UNIQUE,updated_at timestamptz DEFAULT now(),PRIMARY KEY(owner_id,asset_scope));INSERT INTO maintenance_email_preferences VALUES('owner','${asset}',false,'${'a'.repeat(64)}',now());`);const api=load('lib/maintenance-email-preferences.ts',{'node:crypto':require('node:crypto'),'./db':{getDb:()=>({query:(s,p)=>p?pg.query(s,p):pg.exec(s).then(r=>r.at(-1))})},'./email':{getSiteOrigin:()=> 'https://example.test'}});assert.equal((await api.getMaintenanceEmailPreference('a'.repeat(64))).enabled,false);assert.equal(await api.maintenanceEmailsAllowed('owner',asset),false);assert.equal(await api.maintenanceEmailsAllowed('owner',asset,'problems'),true);}finally{await pg.close();}});

test('completion history does not disclose a record moved to another asset',()=>scenario(async x=>{x.wide();x.record.status='done';await x.event('maintenance_completed','owner');x.record.assetId='20000000-0000-4000-8000-000000000002';assert.equal((await x.api.sendAssetEmailBatch()).sent,0);}));


// Owner-app reports carry the owner's account id as actor. Do not lose the central alert.
test('owner-linked app problem emails the main owner mailbox once during pilot',()=>scenario(async x=>{
 x.record.status='cancelled';await x.event('problem_logged','owner');
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal(x.sent[0].to,'kallageldenhuys@gmail.com');assert.match(x.sent[0].subject,/Problem reported/);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));
test('owner self-report keeps opt-outs, active-asset checks and pilot restriction',()=>scenario(async x=>{
 x.record.status='cancelled';await x.event('problem_logged','owner');
 const token=(await x.prefs.maintenancePreferenceLink('owner',asset,'problems')).split('/').at(-1);
 await x.prefs.setMaintenanceEmailPreference(token,false);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 await x.prefs.setMaintenanceEmailPreference(token,true);x.available(false);assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 x.available(true);await x.pg.exec("UPDATE \"user\" SET email='another@example.test' WHERE id='owner'");
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));

test('activity email design separates escaped problem/resolution notes and keeps actions and preferences',()=>scenario(async x=>{
 const input={kind:'problem_logged',assetTitle:'Tractor <A>',description:'Leak <script>\nSecond line',actor:'Alex & Team',when:'03 Nov 2026, 13:04 SAST',url:'https://example.test/problem?a=1&b=2',preferences:{asset:'https://example.test/p/asset',account:'https://example.test/p/account',all:'https://example.test/p/all'}};
 const reported=x.api.assetActivityEmail({...input,resolutionNote:'Must not appear'});
 assert.match(reported.html,/#a3262e/);assert.match(reported.html,/Reported problem/);
 assert.match(reported.html,/Leak &lt;script&gt;<br>Second line/);assert.match(reported.html,/Alex &amp; Team/);
 assert.doesNotMatch(reported.html,/Must not appear|<script>/);
 assert.ok(reported.html.indexOf('>View problem</a>')<reported.html.indexOf('>Reported by</th>'));
 for(const url of Object.values(input.preferences))assert.ok(reported.html.includes(url));
 const resolved=x.api.assetActivityEmail({...input,kind:'problem_resolved',resolutionNote:'Replaced seal <checked>'});
 assert.match(resolved.html,/#edf7f1/);assert.doesNotMatch(resolved.html,/#a3262e/);
 assert.match(resolved.html,/Original problem/);assert.match(resolved.html,/Resolution note/);
 assert.match(resolved.html,/Replaced seal &lt;checked&gt;/);assert.match(resolved.text,/Resolution note:\nReplaced seal <checked>/);
 assert.match(resolved.html,/Resolved by/);assert.match(resolved.html,/Resolved on/);
 assert.doesNotMatch(x.api.assetActivityEmail({...input,kind:'problem_resolved'}).html,/Resolution note/);
 x.record.status='cancelled';x.problem.notedAtIso=new Date().toISOString();x.problem.resolutionNote='Seal replaced';
 await x.event('problem_resolved','owner');await x.api.sendAssetEmailBatch();
 assert.match(x.sent[0].html,/Seal replaced/);assert.match(x.sent[0].html,/SAST/);
}));

test('unattempted activity survives an outage longer than 23 hours',()=>scenario(async x=>{
 x.record.status='cancelled';await x.event('problem_logged','owner');await x.api.collectAssetEmailEvents('2026-01-01');
 await x.pg.exec("UPDATE asset_email_events SET created_at=now()-interval '48 hours'");
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));
test('activity-only batch defers maintenance but still delivers problems',()=>scenario(async x=>{
 await x.event('problem_logged','owner');assert.equal((await x.api.sendAssetEmailBatch('',false)).sent,1);
 assert.match(x.sent[0].subject,/Problem reported/);
 assert.equal((await x.api.sendAssetEmailBatch('',true)).sent,1);
}));

test('scheduled reminders respect off, selected dealer, revocation and owner-only delivery',()=>scenario(async x=>{
 x.wide();
 await x.pg.exec('DELETE FROM maintenance_schedule_routes');
 await x.pg.query("INSERT INTO maintenance_schedule_routes VALUES($1,'owner',$2,$3)",[id,asset,{manager:'team',email:'off'}]);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 await x.pg.query("UPDATE maintenance_schedule_routes SET routing=$1",[{manager:'dealer',email:'dealer',dealerId:'dealer'}]);
 await x.pg.exec('UPDATE dealer_maintenance_access SET is_active=false');
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 await x.pg.exec('UPDATE dealer_maintenance_access SET is_active=true');
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal(x.sent[0].to,'dealer@example.test');
 await x.pg.query("UPDATE maintenance_schedule_routes SET routing=$1",[{manager:'team',email:'owner'}]);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal(x.sent[1].to,'kallageldenhuys@gmail.com');
}));

test('external workshop receives one limited reminder and no asset access link',()=>scenario(async x=>{
 await x.pg.exec('DELETE FROM maintenance_schedule_routes');
 await x.pg.query("INSERT INTO maintenance_schedule_routes VALUES($1,'owner',$2,$3)",[id,asset,{manager:'workshop',email:'custom',address:'shop@example.test'}]);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 x.wide();
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 assert.equal(x.sent[0].to,'shop@example.test');
 assert.match(x.sent[0].text,/QA tractor/);
 assert.match(x.sent[0].text,/Manage email preferences/);
 assert.doesNotMatch(x.sent[0].html,/VIN|maintenanceId|asset-register/);
}));

test('new external assignment confirms once before 07:00 and still reminds when due',()=>scenario(async x=>{
 x.wide();x.record.computedStatus='upcoming';
 await x.pg.exec('DELETE FROM maintenance_schedule_routes');
 await x.pg.query("INSERT INTO maintenance_schedule_routes VALUES($1,'owner',$2,$3)",[id,asset,{manager:'workshop',email:'custom',address:'shop@example.test'}]);
 await x.pg.query('INSERT INTO maintenance_assignment_emails(record_id) VALUES($1)',[id]);
 await x.api.sendAssetEmailBatch('',false);await x.api.sendAssetEmailBatch('',false);
 assert.deepEqual(x.sent.map(m=>m.to),['shop@example.test']);
 assert.match(x.sent[0].text,/Owner has assigned you a service/);
 x.record.computedStatus='due_soon';
 await x.api.sendAssetEmailBatch();
 assert.equal(x.sent.length,2);
}));
test('no creation confirmation to the scheduler, even when their own email was typed',()=>scenario(async x=>{
 x.wide();
 await x.pg.exec('DELETE FROM maintenance_schedule_routes');
 await x.pg.query("INSERT INTO maintenance_schedule_routes VALUES($1,'owner',$2,$3)",[id,asset,{manager:'team',email:'custom',address:'kallageldenhuys@gmail.com'}]);
 await x.pg.query('INSERT INTO maintenance_assignment_emails(record_id) VALUES($1)',[id]);
 await x.api.sendAssetEmailBatch('',false);
 assert.equal(x.sent.length,0);
}));

test('date reminders go once at the threshold, on the date and seven days later',()=>scenario(async x=>{
 x.wide();
 x.record.triggerType='date';
 for(const [status,days,count] of [['due_soon',7,1],['due_soon',1,0],['due',0,1],['overdue',-1,0],['overdue',-6,0],['overdue',-7,1],['overdue',-8,0]]){
  Object.assign(x.record,{computedStatus:status,daysUntilDue:days});
  assert.equal((await x.api.sendAssetEmailBatch()).sent,count);
 }
 assert.deepEqual(x.sent.map(m=>m.idempotencyKey),['soon','due','overdue'].map(stage=>'asset:reminder:'+id+':'+stage+':owner'));
}));
test('usage can jump over due and the final alert waits seven local days',()=>scenario(async x=>{
 x.wide();x.record.computedStatus='overdue';
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 await x.pg.exec("UPDATE maintenance_usage_due_dates SET observed_on=observed_on-6");
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 await x.pg.exec("UPDATE maintenance_usage_due_dates SET observed_on=observed_on-1");
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));
test('self-managed completion sends nothing and stops all later reminders',()=>scenario(async x=>{
 x.wide();await x.api.sendAssetEmailBatch();
 Object.assign(x.record,{status:'done',computedStatus:'overdue',triggerType:'date',daysUntilDue:-7});
 await x.event('maintenance_completed','owner');
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));
test('dealer completion emails only the owner, never other report viewers',()=>scenario(async x=>{
 x.wide();x.record.status='done';
 await x.pg.exec("INSERT INTO dealer_maintenance_access SELECT id,owner_user_id,asset_register_item_id,'stranger',true,true,true,true,false FROM dealer_maintenance_access");
 await x.event('maintenance_completed','dealer');
 await x.api.sendAssetEmailBatch();
 assert.deepEqual(x.sent.map(m=>m.to),['kallageldenhuys@gmail.com']);
}));
test('revoked assigned dealer cannot receive an owner completion',()=>scenario(async x=>{
 x.wide();x.record.status='done';
 await x.pg.query('UPDATE maintenance_schedule_routes SET routing=$1',[{manager:'dealer',dealerId:'dealer',email:'dealer'}]);
 await x.event('maintenance_completed','owner');
 await x.pg.exec('UPDATE dealer_maintenance_access SET is_active=false');
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));
test('production scope reflects account restrictions and respects the launch cutoff',()=>scenario(async x=>{
 x.wide();
 process.env.MAINTENANCE_REMINDER_OWNER_IDS=' other, ,';
 assert.deepEqual(x.api.emailRollout().allowedOwners,['other']);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 process.env.MAINTENANCE_REMINDER_OWNER_IDS='';
 assert.deepEqual(x.api.emailRollout().allowedOwners,[]);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
}));
test('old early reminder suppresses duplicate early mail but leaves the due stage available',()=>scenario(async x=>{
 await x.pg.query("INSERT INTO asset_email_deliveries(event_key,recipient_id,payload,sent_at) VALUES($1,'owner',$2,now())",['reminder:'+id,{subject:'Maintenance almost due'}]);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 x.record.computedStatus='due';
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
}));

test('delivery probe has one fixed mailbox and can only be claimed once per run', async()=>{
 const ids=new Set(),sent=[];
 const api=load('lib/maintenance-email-probe.ts',{
  './db':{getDb:()=>({query:async(_, [id])=>{if(ids.has(id))return {rows:[]};ids.add(id);return {rows:[{id}]};}})},
  './maintenance-email-delivery':{ensureAssetEmailDelivery:async()=>{}},
  './email':{sendAim4priceEmail:async message=>sent.push(message)},
  './maintenance-reminders':{MAINTENANCE_TEST_EMAIL:'pilot@example.test'}
 });
 const previous=process.env.RESEND_API_KEY;
 try{
  process.env.RESEND_API_KEY='test';
  await Promise.all(['test-run-1','test-run-1','invalid'].map(api.verifyMaintenanceDelivery));
  assert.deepEqual(sent.map(m=>m.to),['pilot@example.test']);
  assert.equal(sent[0].idempotencyKey,'maintenance-probe-test-run-1');
 }finally{if(previous===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=previous;}
});

test('pilot retry reuses the exact key and expires after 23 hours',()=>scenario(async x=>{
 const keys=[];
 const api=load('lib/maintenance-email-probe.ts',{
  './db':{getDb:()=>x.pg},
  './maintenance-email-delivery':x.api,
  './email':{sendAim4priceEmail:async m=>keys.push(m.idempotencyKey)},
  './maintenance-reminders':{MAINTENANCE_TEST_EMAIL:'pilot@example.test'}
 });
 const run='test-retry-1';
 try{
  await api.verifyMaintenanceDelivery(run);
  process.env.MAINTENANCE_DELIVERY_RETRY=run;
  await api.verifyMaintenanceDelivery(run);
  await api.verifyMaintenanceDelivery(run);
  assert.deepEqual(keys,['maintenance-probe-'+run,'maintenance-probe-'+run]);
  await x.pg.exec("DELETE FROM asset_email_rollout WHERE id LIKE 'retry:%'; UPDATE asset_email_rollout SET started_at=now()-interval '24 hours'");
  await api.verifyMaintenanceDelivery(run);
  assert.equal(keys.length,2);
 }finally{delete process.env.MAINTENANCE_DELIVERY_RETRY;}
}));

test('task links limit PIN access to one live assignment and isolate sample clicks',()=>scenario(async x=>{
 x.record.maintenanceType='checkup';
 x.record.assetMeta='Year: 2022 • Usage: 1 450 hours • Condition: Good';
 await x.api.sendAssetEmailBatch();
 assert.match(x.sent[0].html,/View details/);
 assert.match(x.sent[0].html,/maintenance[/]photo[.]png/);
 assert.ok(x.sent[0].html.includes(x.record.assetMeta));
 const key=x.sent[0].html.match(/maintenance-reminder\/(task-[0-9a-f-]+)/)[1];
 await x.pg.exec("CREATE TABLE account_profiles(user_id text,scan_pin_updated_at timestamptz,scan_pin_enabled boolean,scan_pin_hash text); INSERT INTO account_profiles VALUES('owner',now(),true,'hash-1256')");
 await x.pg.exec(`CREATE TABLE asset_register_items(id uuid PRIMARY KEY);
 INSERT INTO asset_register_items VALUES('${asset}'); DELETE FROM maintenance_access_pins;`);
 const pins=load('lib/scoped-pins.ts',{'node:crypto':require('node:crypto'),'./db':{getDb:()=>({query:s=>x.pg.exec(s)})},'./scan-pin':{hashScanPin:async p=>'hash-'+p}});
 let writes=0,cookie='',login=null;
 process.env.SCAN_COOKIE_SECRET='unit-test-only';
 const mocks={
  'auth-session':{getServerSession:async()=>login},
  'business-network-api':{requireBusinessOrigin(){},businessBody:async r=>r.body,businessJson:(body,status=200)=>({body,status,cookies:{set:(name,value)=>{cookie=value;}}})},
  'db':{getDb:()=>x.pg},'maintenance-email-access':x.access,'maintenance-asset-lifecycle':{maintenanceAssetAvailable:async()=>true},
  'maintenance-planning':x.planning,
  'workshop-brief':load('lib/workshop-brief.ts',{'./db':{getDb:()=>x.pg},'./asset-checklist-db':{}}),
  'maintenance-reminders':{reminderRecord:async rid=>rid===id?x.record:null},
  'scoped-pins':pins,
  'scan-assets':{getScanAssetAccessContextByAssetId:async()=>({scanPinEnabled:true,scanPinHash:'hash-1256',assetPinHash:'hash-8686'})},
  'scan-pin':{verifyScanPin:async (p,h)=>h==='hash-'+p},
  'asset-maintenance':{completeAssetMaintenanceRecord:async(o,r,b,g)=>{await g.before(x.pg);writes++;}},
  'asset-history-schema':{setAssetHistoryActor:async()=>{}}
 };
 const api=load('app/api/maintenance-task/[id]/route.ts',{'node:crypto':require('node:crypto'),'../../maintenance-reminders/[id]/route':{},...Object.fromEntries(Object.entries(mocks).map(([n,m])=>['../../../../lib/'+n,m]))});
 const call=(id,pin,method=pin?'POST':'GET')=>api[method]({method,body:{pin},nextUrl:new URL('https://example.test/'+(pin?'?pin=1':'')),cookies:{get:()=>({value:cookie})}},{params:{id}});
 assert.equal((await call(key)).status,401);
 assert.equal((await call(key,'6135')).status,401);
 assert.equal((await call('preview-due','6135')).status,200);
 assert.equal((await call('preview-due',null,'POST')).status,200);
 assert.equal((await call('preview-completed','6135')).status,401);
 assert.equal((await call(key)).status,401);
 assert.equal(writes,0);
 await x.pg.query("INSERT INTO asset_access_pins VALUES('owner',$1,'hash-8686',gen_random_uuid())",[asset]);
 assert.equal((await call(key,'8686')).status,200);
 await assert.rejects(pins.setJobPin(x.pg,'other',id,'333333'));
 // A link with no temporary PIN must still require existing authorisation.
 const shareKey='40000000-0000-4000-8000-000000000001';
 await x.pg.query('INSERT INTO maintenance_access_pins(record_id,link_key) VALUES($1,$2)',[id,shareKey]);
 const shared='job-'+shareKey;
 assert.equal((await call(shared)).status,401);
 assert.equal((await call(shared,'8686')).status,200);
 assert.equal((await call(shared)).body.record.assetTitle,'QA tractor');
 assert.equal((await call(shared,'1256')).status,200);
 await pins.setJobPin(x.pg,'owner',id,null);
 assert.equal((await call(shared)).status,410);
 assert.equal((await call(key,'8686')).status,200);
 const link='job-'+await pins.setJobPin(x.pg,'owner',id,'123456');
 assert.equal((await call(key)).status,200);
 assert.equal((await call(key,'123456')).status,200);
 assert.equal((await call(link,'123456')).status,200);
 assert.equal((await call(link)).status,200);
 await pins.setJobPin(x.pg,'owner',id,'444444');
 assert.equal((await call(link)).status,410);
 assert.equal((await call(key,'123456')).status,401);
 assert.equal((await call(key,'444444')).status,200);
 await pins.setJobPin(x.pg,'owner',id,null);
 assert.equal((await call(key)).status,401);
 assert.equal((await call(key,'444444')).status,401);
 for(const status of ['done','cancelled']){
   await pins.setJobPin(x.pg,'owner',id,'654321');
   await x.pg.query('UPDATE asset_maintenance_records SET status=$1',[status]);
   await x.pg.exec("UPDATE asset_maintenance_records SET status='upcoming'");
   assert.equal((await call(key,'654321')).status,401);
 }
 assert.equal((await call(key,'1256')).status,200);
 assert.equal((await call(key)).body.record.assetTitle,'QA tractor');
 assert.equal((await call(key,null,'POST')).status,200);
 assert.equal(writes,1);
 x.record.status='done';
 assert.equal((await call(key)).status,410);
 x.record.status='upcoming';
 await x.pg.exec("UPDATE maintenance_schedule_routes SET routing='{}'");
 assert.equal((await call(key,null,'POST')).status,410);
 assert.equal(writes,1);
}));

test('all five preview cards use the photo placeholder even if a sample photo is supplied',()=>{
 const {maintenanceMailCard}=load('lib/maintenance-mail-card.ts',{'./maintenance-units':load('lib/maintenance-units.ts')});
 const input={record:{assetTitle:'John Deere',assetMeta:'Year: 2022 • Usage: 5 275 hours • Condition: Good',usageMetric:'hours',completedUsage:5275},name:'Kuyler',actor:'Your dealer',origin:'https://example.test',url:'https://example.test/task',photo:'https://example.test/tractor.jpg'};
 for(const stage of ['assigned','soon','due','overdue','completed']){
  const {html}=maintenanceMailCard({...input,stage,preview:true});
  assert.ok(html.includes('maintenance/photo.png')&&html.includes('mail-'+stage+'.png'));
  assert.ok(html.includes('Montserrat')&&html.includes(input.record.assetMeta));
  assert.ok(html.includes(['due','overdue'].includes(stage)?'Record service':'View details'));
  assert.doesNotMatch(html,/tractor.jpg/);
 }
 const real=maintenanceMailCard({...input,stage:'completed'});
 assert.match(real.html,/tractor.jpg/);
 assert.match(real.text,/The service was completed by Your dealer/);
 assert.doesNotMatch(real.html,/maintenance[/]photo[.]png/);
});

test('job PIN only reaches the intended message body and preference controls are independent',()=>scenario(async x=>{
 await x.pins.ensureJobPins();
 const key=await x.pins.setJobPin(x.pg,'owner',id,'031792');
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 const {text,html}=x.sent[0];
 for(const body of [text,html]){
   assert.match(body,/031792/);
   assert.ok(body.includes('job-'+key+'?share=qr')&&body.includes('job-'+key+'?share=copy'));
   assert.ok(body.includes('https://wa.me/?text='+encodeURIComponent('Open this service in atASSET: https://example.test/maintenance-reminder/job-'+key)));
 }
 assert.ok([...html.matchAll(/href="([^"]+)"/g)].every(m=>!m[1].includes('031792')));
 const stored=(await x.pg.query('SELECT payload FROM asset_email_deliveries')).rows[0].payload;
 assert.ok(!stored.text.includes('031792')&&!stored.html.includes('031792'));
 const token=text.match(/maintenance-email-preferences\/([a-f0-9]{64})/)[1];
 const settings=await x.prefs.reminderSettings(token);
 assert.deepEqual(settings.map(s=>s.asset_scope),['job:'+asset+':'+id,asset,'']);
 await x.prefs.setMaintenanceEmailPreference(token,false);
 assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset,'maintenance',id),false);
 assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset,'maintenance',pid),true);
 assert.equal(await x.prefs.maintenanceEmailsAllowed('dealer',asset,'maintenance',id),true);
 await x.prefs.setMaintenanceEmailPreference(token,true);
 assert.equal(await x.prefs.maintenanceEmailsAllowed('owner',asset,'maintenance',id),true);
}));

test('service and checkup actions, sharing and optional PIN follow the stage',()=>{
 const {maintenanceMailCard}=load('lib/maintenance-mail-card.ts',{'./maintenance-units':load('lib/maintenance-units.ts')});
 for(const maintenanceType of ['service','checkup'])for(const stage of ['assigned','soon','due','overdue','completed']){
   const input={record:{assetTitle:'Tractor',maintenanceType},stage,origin:'https://example.test',url:'https://example.test/job',name:'QA',actor:'Dealer'};
   const {html,text}=maintenanceMailCard({...input,pinSlot:'098731'});
   assert.ok(html.includes(['due','overdue'].includes(stage)?'Record '+maintenanceType:'View details'));
   assert.equal(html.includes('?view=details'),['assigned','soon'].includes(stage));
   for(const body of [html,text])for(const word of ['098731','wa.me','Show QR code','Copy link']){
     assert.equal(body.includes(word),stage!=='completed');
   }
   assert.ok(html.includes('/brand/atasset-wordmark.png'));
   for(const icon of ['mail-whatsapp','maintenance/qr','maintenance/copy','mail-lock'])assert.equal(html.includes(icon+'.png'),stage!=='completed');
   for(const mode of ['qr','copy'])assert.equal(html.includes('?share='+mode+'&amp;work='+maintenanceType),stage!=='completed');
   assert.doesNotMatch(maintenanceMailCard(input).html,/Temporary PIN/);
 }
});

test('calendar service and checkup emails use full dates and reserve Due today for the due stage',()=>{
 const {maintenanceMailCard}=load('lib/maintenance-mail-card.ts',{'./maintenance-units':load('lib/maintenance-units.ts')});
 for(const maintenanceType of ['service','checkup']){
  const record={maintenanceType,assetTitle:'Tractor',triggerType:'date',dueDate:'2026-12-22',daysUntilDue:0};
  const input={record,name:'Sam',actor:'Alex',url:'https://example.test/job',origin:'https://example.test'};
  for(const stage of ['assigned','soon','due','overdue']){
   const {html,text}=maintenanceMailCard({...input,stage});
   for(const body of [html,text]){
    assert.match(body,/22 December 2026/);
    assert.doesNotMatch(body,/2026-12-22|due now/i);
    assert.equal(body.includes('due today.'),stage==='due');
   }
   assert.equal(html.includes('Due today'),stage==='due');
  }
  const completed=maintenanceMailCard({...input,stage:'completed',record:{...record,completedAtIso:'2026-12-21T22:30:00Z'},next:'2027-01-02'});
  assert.match(completed.text,/22 December 2026/);
  assert.match(completed.html,/2 January 2027/);
  const usage=maintenanceMailCard({...input,record:{...record,triggerType:'usage',usageMetric:'hours',dueUsage:500,currentUsage:500},stage:'due'});
  assert.match(usage.html,/Due now/);
  assert.match(usage.text,/reached its scheduled/);
 }
});

test('rescheduled date and meter reminders send once per new target, including a return to an old target',()=>scenario(async x=>{
 x.wide();
 Object.assign(x.record,{triggerType:'date',computedStatus:'due',daysUntilDue:0,dueDate:'2026-12-22'});
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 for(const [index,dueDate] of ['2026-12-29','2026-12-22',null,null].entries()){
  Object.assign(x.record,{triggerType:dueDate?'date':'usage',dueDate,dueUsage:500,currentUsage:500,reminderRevision:new Date(2026,11,23+index).toISOString()});
  assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
  assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 }
 assert.match(x.sent[1].text,/29 December 2026/);
 assert.equal(new Set(x.sent.map(m=>m.idempotencyKey)).size,5);
}));

test('assignment confirmations follow the current recipient, even on return to a prior workshop',()=>scenario(async x=>{
 x.wide();x.record.computedStatus='upcoming';
 const addresses=['first@example.test','second@example.test','first@example.test'];
 for(const address of addresses){
  await x.pg.query('UPDATE maintenance_schedule_routes SET routing=$1',[{manager:'workshop',email:'custom',address}]);
  await x.pg.query('INSERT INTO maintenance_assignment_emails(record_id) VALUES($1)',[id]);
  assert.equal((await x.api.sendAssetEmailBatch('',false)).sent,1);
  assert.equal((await x.api.sendAssetEmailBatch('',false)).sent,0);
 }
 assert.deepEqual(x.sent.map(m=>m.to),addresses);
 assert.equal(new Set(x.sent.map(m=>m.idempotencyKey)).size,3);
 x.record.computedStatus='due';
 await x.api.sendAssetEmailBatch();
 assert.deepEqual(x.sent.slice(3).map(m=>m.to),[addresses[2]]);
}));
test('one due email when both limits are reached, then one overdue reminder',()=>scenario(async x=>{
 Object.assign(x.record,{triggerType:'usage',dueDate:'2026-12-22',dueUsage:500,usageMetric:'hours',calendarLimit:{months:12,alertDays:7},computedStatus:'due',dateLeads:true,daysUntilDue:0,remainingUsage:10});
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.match(x.sent[0].html,/Due today/);
 assert.match(x.sent[0].html,/500 .* or 22 December 2026/);
 x.record.remainingUsage=0;
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 Object.assign(x.record,{computedStatus:'overdue',daysUntilDue:-7});
 assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
 assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
}));

for(const maintenanceType of ['service','checkup']){
 test(maintenanceType+' catches a missed date once and keeps the day-seven follow-up',()=>scenario(async x=>{
  x.wide();
  Object.assign(x.record,{maintenanceType,triggerType:'date',computedStatus:'overdue',daysUntilDue:-2,dueDate:'2026-12-22'});
  await x.api.sendAssetEmailBatch();
  assert.match(x.sent[0].text,/2 days overdue/);
  assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
  x.record.daysUntilDue=-7;
  assert.equal((await x.api.sendAssetEmailBatch()).sent,1);
  assert.equal((await x.api.sendAssetEmailBatch()).sent,0);
 }));
 for(const pin of [false,true])test(maintenanceType+' assignment and overdue reminder share one claim '+(pin?'with job PIN':'without access'),()=>scenario(async x=>{
  x.wide();
  Object.assign(x.record,{maintenanceType,computedStatus:'overdue',currentUsage:1620,remainingUsage:-120});
  await x.pg.query('UPDATE maintenance_schedule_routes SET routing=$1',[{manager:'workshop',email:'custom',address:'shop@example.test'}]);
  if(pin){
    await x.pins.ensureJobPins();
    await x.pins.setJobPin(x.pg,'owner',id,'031792');
  }
  await x.pg.query('INSERT INTO maintenance_assignment_emails(record_id) VALUES($1)',[id]);
  await x.api.sendAssetEmailBatch();
  await x.api.sendAssetEmailBatch();
  assert.equal(x.sent.length,1);
  assert.match(x.sent[0].text,/assigned you a/);
  assert.match(x.sent[0].text,/120 machine hours overdue/);
  assert.match(x.sent[0].subject,/overdue/);
  if(pin)assert.ok(x.sent[0].html.includes('Record '+maintenanceType));
  else {
    assert.match(x.sent[0].html,/Reminder only/);
    assert.doesNotMatch(x.sent[0].html,/Record service|Record checkup|maintenance-reminder\//);
  }
 }));
 for(const metric of ['hours','km'])test(maintenanceType+' '+metric+' seasonal forecast is advisory and respects the switch',()=>scenario(async x=>{
  x.wide();
  const days=[0,1,2,3,4,5,6],daily=metric==='km'?200:12;
  const today=load('lib/average-usage-math.ts').usageToday();
  const end=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
  const plan={metric,daily:5,days,until:'',seasons:[{name:'Harvest & hay',start:today,end,repeat:false,daily,days}]};
  Object.assign(x.record,{maintenanceType,usageMetric:metric,currentUsage:1000,dueUsage:1000+9*daily,
    rate:{metric,value:1000,date:today,daily:5,count:4,days:40},settings:{maintenance:true,plan}});
  await x.api.sendAssetEmailBatch();
  assert.ok(x.sent[0].text.includes('Estimated '+maintenanceType+' in 9 days'));
  assert.match(x.sent[0].html,/Harvest &amp; hay season/);
  assert.ok(x.sent[0].text.includes(metric==='km'?'1 400 km per week':'84 hours per week'));
  const date=await x.planning.reminderForecastDate(x.record);
  assert.equal(date,new Date(Date.parse(today)+9*86400000).toISOString().slice(0,10));
  x.record.settings.maintenance=false;x.record.reminderRevision='next';
  assert.equal(await x.planning.reminderForecastDate(x.record),undefined);
  await x.api.sendAssetEmailBatch();
  assert.doesNotMatch(x.sent[1].text,/Estimated|Harvest/);
  Object.assign(x.record,{computedStatus:'overdue',currentUsage:x.record.dueUsage+120,remainingUsage:-120});
  await x.api.sendAssetEmailBatch();
  assert.match(x.sent[2].text,/120 (km|machine hours) overdue/);
 }));
}

for(const work of ['service','checkup'])test(work+' preference switches save together and reject stale changes',()=>scenario(async x=>{
 Object.assign(x.record,{maintenanceType:work,assetTitle:'Tractor <A>'});
 await x.api.sendAssetEmailBatch();
 const token=x.sent[0].text.match(/maintenance-email-preferences\/([a-f0-9]{64})/)[1];
 const route=load('app/maintenance-email-preferences/[token]/route.ts',{
   'next/server':{NextResponse:Response},'../../../lib/maintenance-email-preferences':x.prefs,
   '../../../lib/email-brand':load('lib/email-brand.ts'),'../../../lib/email':{getSiteOrigin:()=> 'https://example.test'}
 });
 const ctx={params:{token}};
 const html=await (await route.GET({},ctx)).text();
 assert.ok(html.includes('This '+work)&&html.includes('Tractor &lt;A&gt;'));
 assert.equal(html.match(/role="switch"/g).length,3);
 assert.equal(x.sent[0].html.match(/<a [^>]*white-space:nowrap/g).length,4);
 const save=(original,selected)=>route.POST(new Request('https://example.test/preferences',{
   method:'POST',headers:{origin:'https://example.test'},body:new URLSearchParams([['original',original],...selected.map(v=>['receive',v])])
 }),ctx);
 assert.equal((await save('111',['0'])).status,200);
 const states=async()=> (await x.prefs.reminderSettings(token)).map(s=>s.enabled);
 assert.deepEqual(await states(),[true,false,false]);
 assert.equal((await save('111',['0','1','2'])).status,409);
 assert.deepEqual(await states(),[true,false,false]);
 assert.equal((await save('100',[])).status,200);
 assert.deepEqual(await states(),[false,false,false]);
 assert.equal((await save('000',['0','1','2'])).status,200);
 assert.deepEqual(await states(),[true,true,true]);
}));
