import {planningEstimate} from './maintenance-planning';
import {maintenanceMailCard} from './maintenance-mail-card';
import {randomUUID} from 'node:crypto';
import type {AssetMaintenanceRecord} from './asset-maintenance';
import type {ScheduleRouting} from './schedule-routing';
import {getDb} from './db';
import {getSiteOrigin,sendAim4priceEmail} from './email';
import {buildEmailBrandHeader,AIM4PRICE_EMAIL_FONT_STACK,AIM4PRICE_EMAIL_LOGO_PATH} from './email-brand';
import {ensureAssetMaintenanceTables,listAssetMaintenanceRecords,getAssetMaintenanceRecordById} from './asset-maintenance';
import {getAssetRegisterItemById} from './asset-register-db';
import {listIssueNotesForAssets} from './asset-issue-notes';
import {maintenanceAssetAvailable} from './maintenance-asset-lifecycle';
import {ensureJobPins,openEmailPin} from './scoped-pins';
import {jobScope,maintenanceEmailsAllowed,maintenancePreferenceLink,type AssetEmailCategory} from './maintenance-email-preferences';
import {assetEmailRecipients,trackingEmailPermission,type AssetEmailKind} from './maintenance-email-access';
import {ensureMaintenanceReminders,maintenanceDueLabel,maintenanceSource,reminderStage,reminderHref,MAINTENANCE_TEST_EMAIL} from './maintenance-reminders';

type EmailStage='soon'|'due'|'overdue';
type Event={revision?:string;assignmentTime?:string;stage?:EmailStage;event_key:string;owner_id:string;asset_id:string;record_id:string;kind:AssetEmailKind;actor_id:string|null;actor_name:string|null;created_at:string|Date};
type Message={subject:string;text:string;html:string};
export function emailRollout(){
 const test=process.env.MAINTENANCE_REMINDER_TEST_MODE==='true';
 const since=process.env[test?'MAINTENANCE_REMINDER_TEST_SINCE':'MAINTENANCE_REMINDER_ROLLOUT_SINCE']||'';
 const allowedOwners=(process.env.MAINTENANCE_REMINDER_OWNER_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 return {test,since,allowedOwners,enabled:(test||process.env.MAINTENANCE_REMINDER_ENABLED==='true')&&Number.isFinite(Date.parse(since))};
}
let ready:Promise<void>|undefined;
export function ensureAssetEmailDelivery(){return ready??=getDb().query(`
 SELECT pg_advisory_xact_lock(hashtext('asset-email-delivery-schema'));
 CREATE TABLE IF NOT EXISTS asset_email_rollout(id text PRIMARY KEY,started_at timestamptz NOT NULL DEFAULT now());
 INSERT INTO asset_email_rollout(id) VALUES('activity-v1') ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS asset_email_events(event_key text PRIMARY KEY,owner_id text NOT NULL,asset_id uuid NOT NULL,record_id text NOT NULL,kind text NOT NULL,actor_id text,actor_name text,created_at timestamptz NOT NULL);
 CREATE TABLE IF NOT EXISTS asset_email_deliveries(event_key text NOT NULL,recipient_id text NOT NULL,payload jsonb NOT NULL,first_attempt_at timestamptz NOT NULL DEFAULT now(),attempted_at timestamptz NOT NULL DEFAULT now(),attempts int NOT NULL DEFAULT 1,sent_at timestamptz,error text,PRIMARY KEY(event_key,recipient_id));
 ALTER TABLE asset_email_events ADD COLUMN IF NOT EXISTS checked_at timestamptz;
 ALTER TABLE asset_email_events ADD COLUMN IF NOT EXISTS last_error text;
 CREATE TABLE IF NOT EXISTS maintenance_usage_due_dates(
   record_id uuid PRIMARY KEY, threshold text NOT NULL, observed_on date NOT NULL
 );
 CREATE INDEX IF NOT EXISTS asset_email_task_link ON asset_email_deliveries((payload->>'taskKey')) WHERE payload ? 'taskKey';
 CREATE TABLE IF NOT EXISTS maintenance_pin_limits(owner_id text PRIMARY KEY,window_start timestamptz DEFAULT now(),attempts int DEFAULT 1);
 CREATE TABLE IF NOT EXISTS asset_email_worker(id text PRIMARY KEY,last_started_at timestamptz,last_finished_at timestamptz,last_error text,last_sent int NOT NULL DEFAULT 0,last_failed int NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS asset_email_events_recent ON asset_email_events(created_at);
 `).then(()=>{}).catch(e=>{ready=undefined;throw e;});}
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function assetActivityEmail(input:{kind:AssetEmailKind;assetTitle:string;description:string;actor:string;when:string;url:string;photoUrl?:string;resolutionNote?:string;preferences:{asset:string;account:string;all:string}}):Message{
 const reported=input.kind==='problem_logged';
 const resolved=input.kind==='problem_resolved';
 const title=reported?'Problem reported':resolved?'Problem resolved':'Maintenance completed';
 const subject=`${title}: ${input.assetTitle}`;
 const action=reported||resolved?'View problem':'View maintenance';
 const accent=reported?'#a3262e':'#1a654d';
 const tint=reported?'#fff2f2':'#edf7f1';
 const border=reported?'#efc9cc':'#cce3d5';
 const intro=reported?'A new problem has been reported for this asset.':resolved?'This problem has been marked as resolved.':'Completed work has been recorded for this asset.';
 const noteLabel=resolved?'Original problem':reported?'Reported problem':'Work completed';
 const resolution=resolved?input.resolutionNote?.trim():'';
 const rows:[string,string][]=[[reported?'Reported by':resolved?'Resolved by':'Completed by',input.actor],[reported?'Reported on':resolved?'Resolved on':'Completed on',input.when]];
 const links=`Stop these emails to me for this asset: ${input.preferences.asset}\nStop these emails to me for all assets: ${input.preferences.account}\nStop all asset emails to me for this asset: ${input.preferences.all}`;
 const text=`${subject}\n${intro}\n\n${noteLabel}:\n${input.description}${resolution?`\n\nResolution note:\n${resolution}`:''}\n\n${action}: ${input.url}\n\n${rows.map(([label,value])=>`${label}: ${value}`).join('\n')}\n\n${links}\nYour records stay saved. These links also let you turn emails back on.`;
 const note=(label:string,value:string)=>`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 14px;background:${tint};border:1px solid ${border};border-radius:10px"><tr><td style="padding:18px;font-family:${AIM4PRICE_EMAIL_FONT_STACK}"><p style="margin:0 0 8px;font-size:14px;line-height:1.5;font-weight:700;color:${accent}">${label}</p><p style="margin:0;color:#173c32;font-size:16px;line-height:1.6;overflow-wrap:anywhere;word-break:break-word">${escape(value).replace(/\r?\n/g,'<br>')}</p></td></tr></table>`;
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media only screen and (max-width:620px){.activity-body{padding:20px 18px!important}.activity-title{font-size:23px!important}}</style></head>
 <body style="margin:0;background:#f2f6f3;color:#173c32;font-family:${AIM4PRICE_EMAIL_FONT_STACK}">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
 <!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:white;border:1px solid #d7e5dc;border-radius:12px">
 ${buildEmailBrandHeader(new URL(AIM4PRICE_EMAIL_LOGO_PATH,getSiteOrigin()).toString())}
 <tr><td class="activity-body" style="padding:22px 30px;font-family:${AIM4PRICE_EMAIL_FONT_STACK}">
 <p style="margin:0 0 12px"><span style="display:inline-block;padding:6px 12px;border-radius:20px;background:${tint};color:${accent};font-size:14px;font-weight:700;line-height:20px">${title}</span></p>
 <h1 class="activity-title" style="margin:0 0 8px;color:#173c32;font-size:26px;line-height:1.3;font-weight:700;overflow-wrap:anywhere">${escape(input.assetTitle)}</h1>
 <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#486357">${intro}</p>
 ${note(noteLabel,input.description)}
 ${resolution?note('Resolution note',resolution):''}
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0 18px"><tr><td align="center" bgcolor="#1a654d" style="border-radius:6px;mso-padding-alt:15px 24px"><a href="${escape(input.url)}" style="display:block;padding:15px 24px;color:white;text-decoration:none;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:15px;font-weight:bold">${action}</a></td></tr></table>
 <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows.map(([label,value])=>`<tr><th scope="row" align="left" valign="top" style="padding:10px 12px 10px 0;border-bottom:1px solid #e2ebe5;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:14px;color:#486357;font-weight:500;width:42%">${label}</th><td style="padding:10px 0;border-bottom:1px solid #e2ebe5;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:15px;color:#173c32;font-weight:600;line-height:1.5;overflow-wrap:anywhere">${escape(value)}</td></tr>`).join('')}</table>
 ${input.photoUrl?`<p style="margin:20px 0 10px;font-size:14px;font-weight:700;color:#486357">Attached photo</p><img src="${escape(input.photoUrl)}" alt="Photo attached to this problem" width="538" style="display:block;width:100%;max-width:538px;height:auto;border-radius:10px">`:''}
 <p style="margin:18px 0 0;color:#486357;font-size:14px;line-height:1.6">Button not working? <a href="${escape(input.url)}" style="color:#1a654d">${action} in atASSET</a>.</p>
 <div style="margin-top:20px;padding-top:18px;border-top:1px solid #e2ebe5">
 <p style="margin:0 0 10px;font-size:14px;font-weight:700;color:#173c32">Email preferences</p>
 <p style="margin:0 0 8px;font-size:14px;line-height:1.6"><a style="color:#1a654d" href="${escape(input.preferences.asset)}">Stop these emails to me for this asset</a></p>
 <p style="margin:0 0 8px;font-size:14px;line-height:1.6"><a style="color:#1a654d" href="${escape(input.preferences.account)}">Stop these emails to me for all assets</a></p>
 <p style="margin:0 0 10px;font-size:14px;line-height:1.6"><a style="color:#1a654d" href="${escape(input.preferences.all)}">Stop all asset emails to me for this asset</a></p>
 <p style="margin:0;font-size:14px;line-height:1.6;color:#486357">Your records stay saved. You can turn emails back on using these links.</p>
 </div></td></tr></table><!--[if mso]></td></tr></table><![endif]-->
 </td></tr></table></body></html>`;
 return {subject,text,html};
}
// Canonical history records are committed with the work. Read transitions, not ordinary edits.
export async function collectAssetEmailEvents(since:string){
 await getDb().query(`INSERT INTO asset_email_events(event_key,owner_id,asset_id,record_id,kind,actor_id,actor_name,created_at)
 SELECT kind||':'||h.record_id,h.owner_id,h.asset_id,h.record_id,kind,
 coalesce(h.actor_id,scan.actor_id,CASE WHEN h.after_data->>'actor_type'='owner_session' THEN h.owner_id END),
 coalesce(h.actor_name,scan.actor_name,h.after_data->>'operator_name',h.after_data->>'completed_by'),h.created_at
 FROM asset_history_events h LEFT JOIN LATERAL (SELECT sh.actor_id,sh.actor_name FROM asset_history_events sh WHERE sh.record_table='asset_scan_events' AND sh.record_id=h.after_data->>'source_scan_event_id' AND sh.operation='INSERT' AND sh.owner_id=h.owner_id AND sh.asset_id=h.asset_id ORDER BY sh.created_at LIMIT 1) scan ON true CROSS JOIN LATERAL (SELECT CASE
 WHEN h.record_table='asset_scan_events' AND h.operation='INSERT' AND coalesce(h.after_data->>'note','') ~* 'notes[[:space:]]*/[[:space:]]*problems[[:space:]]*:' THEN 'problem_logged'
 WHEN h.record_table='asset_scan_events' AND h.operation='UPDATE' AND nullif(h.before_data->>'issue_noted_at','') IS NULL AND nullif(h.after_data->>'issue_noted_at','') IS NOT NULL AND coalesce(h.after_data->>'note','') ~* 'notes[[:space:]]*/[[:space:]]*problems[[:space:]]*:' THEN 'problem_resolved'
 WHEN h.record_table='asset_maintenance_records' AND h.operation IN ('INSERT','UPDATE') AND h.after_data->>'status'='done' AND coalesce(h.before_data->>'status','')<>'done' THEN 'maintenance_completed' END AS kind) k
 WHERE kind IS NOT NULL AND h.asset_id IS NOT NULL
 AND h.created_at>=greatest($1::timestamptz,(SELECT started_at FROM asset_email_rollout WHERE id='activity-v1'))
 AND h.source NOT ILIKE '%correction%'
 AND NOT EXISTS(SELECT 1 FROM asset_email_events e WHERE e.event_key=k.kind||':'||h.record_id)
 ORDER BY h.created_at,h.id LIMIT 200 ON CONFLICT DO NOTHING`,[since]);
}
export function recipientEligible(email:string,recipientId:string,actorId:string|null,test:boolean,ownerId?:string,kind?:AssetEmailKind){
 // The owner mailbox is the central destination for problem reports, even when
 // an owner-linked app or the owner account itself recorded the action.
 const ownerProblem=recipientId===ownerId&&(kind==='problem_logged'||kind==='problem_resolved');
 return (recipientId!==actorId||ownerProblem)&&(!test||email.trim().toLowerCase()===MAINTENANCE_TEST_EMAIL);
}
export const CLAIM_ASSET_EMAIL_SQL=`INSERT INTO asset_email_deliveries(event_key,recipient_id,payload) VALUES($1,$2,$3::jsonb)
 ON CONFLICT(event_key,recipient_id) DO UPDATE SET attempted_at=now(),attempts=asset_email_deliveries.attempts+1
 WHERE asset_email_deliveries.sent_at IS NULL AND asset_email_deliveries.attempted_at<now()-interval '15 minutes'
 AND asset_email_deliveries.first_attempt_at>now()-interval '23 hours' AND asset_email_deliveries.attempts<10 RETURNING payload`;
// Email has a seven-day grace period independent of the phone and inbox stages.
async function emailStage(record:AssetMaintenanceRecord):Promise<EmailStage|null>{
 if(record.status!=='upcoming')return null;
 if(record.computedStatus==='due_soon')return 'soon';
 if(record.computedStatus!=='due' && record.computedStatus!=='overdue')return null;
 if(record.calendarLimit && record.daysUntilDue!=null && record.daysUntilDue<=-7)return 'overdue';
 if(record.triggerType==='date'||(record.dateLeads && (record.remainingUsage==null||record.remainingUsage>0))){
   if(record.computedStatus==='due')return 'due';
   return record.daysUntilDue!=null && record.daysUntilDue<=-7?'overdue':'due';
 }
 // A meter can jump past the threshold between readings. Anchor to the first
 // observation, even when no exact reading at the target was ever submitted.
 const threshold=JSON.stringify([record.assetId,record.usageMetric,record.dueUsage,
   ...(record.reminderRevision ? [record.reminderRevision] : [])]);
 const result=await getDb().query(`WITH first_seen AS (
   INSERT INTO maintenance_usage_due_dates AS previous(record_id,threshold,observed_on)
   VALUES($1,$2,(now() AT TIME ZONE 'Africa/Johannesburg')::date)
   ON CONFLICT(record_id) DO UPDATE SET threshold=excluded.threshold,observed_on=excluded.observed_on
     WHERE previous.threshold<>excluded.threshold
   RETURNING observed_on
 ) SELECT (now() AT TIME ZONE 'Africa/Johannesburg')::date-observed_on AS days FROM (
   SELECT observed_on FROM first_seen UNION ALL
   SELECT observed_on FROM maintenance_usage_due_dates WHERE record_id=$1 AND threshold=$2
 ) dates LIMIT 1`,[record.id,threshold]);
 const days=result.rows[0]?.days;
 return days==null?null:days>=7?'overdue':'due';
}

function completionRecipient(e:Event,route:ScheduleRouting|null){
 if(!e.actor_id)return null;
 if(e.actor_id!==e.owner_id)return e.owner_id;
 return route?.manager==='dealer' && route.dealerId!==e.owner_id ? route.dealerId : null;
}

async function sendEvent(e:Event,test:boolean,since:string,confirmation=false){
 let sent=0,failed=0;
 const category:AssetEmailCategory=e.kind.startsWith('problem_')?'problems':'maintenance';
 const readRouting=async():Promise<ScheduleRouting|null>=>(e.kind==='reminder'||e.kind==='maintenance_completed')
   ? (await getDb().query(`SELECT CASE WHEN routing->>'email'='owner' AND (member_id IS NOT NULL OR routing->>'manager'<>'team')
       THEN jsonb_set(routing,'{email}','"off"') ELSE routing END AS routing FROM maintenance_schedule_routes WHERE record_id=$1::uuid AND owner_id=$2 AND asset_id=$3`,[e.record_id,e.owner_id,e.asset_id])).rows[0]?.routing ?? null
   : null;
 const routing=await readRouting();
 if(e.kind==='reminder' && !routing)return {sent,failed};
 if(confirmation && (!routing || !['dealer','custom'].includes(routing.email)))return {sent,failed};
 if(e.kind==='reminder' && routing?.email==='off')return {sent,failed};
 const completed=e.kind==='maintenance_completed';
 const jobId=category==='maintenance'?e.record_id:undefined;
 const target=completed?completionRecipient(e,routing):null;
 if(completed && !target)return {sent,failed};
 const accounts=await assetEmailRecipients(e.owner_id,e.asset_id,routing?.shareToken && (completed||routing.email==='dealer')?routing.dealerId:undefined);
 const custom=!completed && routing?.email==='custom';
 const recipients=completed ? accounts.filter(account=>account.id===target) : !routing ? accounts : custom
   ? [{id:'external:'+ (await getDb().query('SELECT encode(sha256(convert_to($1::text,\'UTF8\')),\'hex\') AS key',[routing.address])).rows[0].key,email:routing.address,name:''}]
   : accounts.filter(account=>account.id===(routing.email==='owner'?e.owner_id:routing.dealerId));
 for(const user of recipients){
  if(confirmation && accounts.some(a=>a.id===e.owner_id && a.email.trim().toLowerCase()===user.email.trim().toLowerCase()))continue;
  if(!recipientEligible(user.email,user.id,e.actor_id,test,e.owner_id,e.kind))continue;
  const eligible=async()=>{
   const live=await readRouting();
   if(completed && completionRecipient(e,live)!==user.id)return false;
   if(confirmation && !(await getDb().query('SELECT 1 FROM maintenance_assignment_emails WHERE record_id=$1 AND created_at=$2::timestamptz',[e.record_id,e.assignmentTime])).rows.length)return false;
   if(e.kind==='reminder' && JSON.stringify(live)!==JSON.stringify(routing))return false;
   if(live?.shareToken!==routing?.shareToken||live?.email!==routing?.email||live?.address!==routing?.address||live?.dealerId!==routing?.dealerId)return false;
   if(custom){
     if(routing?.manager==='dealer' && !await trackingEmailPermission(e.owner_id,e.asset_id,routing.dealerId,e.kind,false,getDb(),routing.shareToken))return false;
     const account=(await getDb().query('SELECT id FROM "user" WHERE lower(email)=$1',[user.email])).rows[0];
     return await maintenanceAssetAvailable(e.owner_id,e.asset_id)
       && await trackingEmailPermission(e.owner_id,e.asset_id,e.owner_id,e.kind)
       && (!account || await maintenanceEmailsAllowed(account.id,e.asset_id,category,jobId))
       && await maintenanceEmailsAllowed(user.id,e.asset_id,category,jobId);
   }
   const identity=(await getDb().query('SELECT email FROM "user" WHERE id=$1',[user.id])).rows[0];
   return !!identity&&identity.email===user.email&&recipientEligible(identity.email,user.id,e.actor_id,test,e.owner_id,e.kind)
    &&await maintenanceAssetAvailable(e.owner_id,e.asset_id)
    &&await trackingEmailPermission(e.owner_id,e.asset_id,user.id,e.kind,false,getDb(),routing?.shareToken)
    &&await maintenanceEmailsAllowed(user.id,e.asset_id,category,jobId);
  };
  if(!await eligible())continue;
  const asset=await getAssetRegisterItemById(e.owner_id,e.asset_id);if(!asset)continue;
  const current=async()=>{
   if(e.kind==='reminder'||e.kind==='maintenance_completed'){
    const r=await getAssetMaintenanceRecordById(e.owner_id,e.record_id);
    if(e.stage && r?.reminderRevision!==e.revision)return null;
    return r&&r.assetId===e.asset_id&&(e.kind==='reminder'?(e.stage?await emailStage(r)===e.stage:r.status==='upcoming')&&Date.parse(r.updatedAtIso)>=Date.parse(since):r.status==='done')?r:null;
   }
   const p=(await listIssueNotesForAssets([e.asset_id],{includeNoted:true})).find(p=>p.id===e.record_id);
   return p&&(e.kind==='problem_logged'?!p.notedAtIso:!!p.notedAtIso)?p:null;
  };
  const record=await current();if(!record)continue;
  // Honour pre-upgrade sends without suppressing later stages of the cycle.
  if(e.stage && !e.revision && (await getDb().query(`SELECT 1 FROM maintenance_reminder_deliveries d
    WHERE record_id=$1::uuid AND recipient_id=$2 AND (sent_at IS NOT NULL OR attempts>0)
      AND coalesce(to_jsonb(d)->>'stage','soon')=$3
    UNION ALL SELECT 1 FROM asset_email_deliveries
    WHERE event_key='reminder:'||$1::text AND recipient_id=$2
      AND ($3='soon' OR ($3='due' AND coalesce(payload->>'subject','') NOT ILIKE '%almost due%'))
    LIMIT 1`,[e.record_id,user.id,e.stage])).rows.length)continue;
  // Skip expensive forecast and rendering work on every subsequent worker tick.
  if(e.kind==='reminder' && (await getDb().query(`SELECT 1 FROM asset_email_deliveries
    WHERE event_key=$1 AND recipient_id=$2 AND (sent_at IS NOT NULL OR attempted_at>=now()-interval '15 minutes'
      OR first_attempt_at<=now()-interval '23 hours' OR attempts>=10)`,[e.event_key,user.id])).rows.length)continue;
  const preferences={asset:await maintenancePreferenceLink(user.id,e.asset_id,category),account:await maintenancePreferenceLink(user.id,'',category)};
  const preferenceUrl=jobId?await maintenancePreferenceLink(user.id,jobScope(e.asset_id,jobId),category):undefined;
  let shareKey:string|undefined,pinSlot:string|undefined;
  let message:Message;
  // A retry must not send a previously rendered email after access narrows.
  async function mailScope(){
    if(user.id===e.owner_id)return 'owner';
    if(!routing?.shareToken)return custom?'external':'tracker';
    const {latestGrants,receivedGrants}=await import('./received-grants');
    const identity=(await getDb().query('SELECT id,email FROM "user" WHERE id=$1',[routing.dealerId])).rows[0];
    if(!identity)return 'none';
    const grant=latestGrants(await receivedGrants(identity,e.owner_id,undefined,[e.asset_id])).get(e.asset_id);
    if(!grant?.enabled || grant.source!==routing.shareToken)return 'none';
    return JSON.stringify(grant.settings?.permissionSelection?.view??[]);
  }
  const isJob=e.kind==='reminder'||completed;
  const visibility=isJob?await mailScope():'';
  if(visibility==='none')continue;
  const task=e.kind==='reminder'?{taskKey:randomUUID(),recordId:e.record_id,ownerId:e.owner_id,assetId:e.asset_id,routing}:undefined;
  if(task||completed){
   const original=record as AssetMaintenanceRecord;
   const view:string[]=visibility.startsWith('[')?JSON.parse(visibility):[];
   const usage=!visibility.startsWith('[')||view.includes('usage');
   const identity=visibility==='owner'||(!custom&&view.includes('identity'));
   const photo=visibility==='owner'||(!custom&&view.includes('photos'));
   const {scopedMaintenanceRecord}=await import('./shared-operational-fields');
   const r=usage?original:scopedMaintenanceRecord(original,{view,update:[]});
   const {readBrief}=await import('./workshop-brief');
   const instructions=completed?undefined:(await readBrief(original))?.instructions;
   const source=await maintenanceSource(r.id);
   const scheduler=completed?null:(await getDb().query('SELECT name,email FROM "user" WHERE id=$1',[source?.scheduler_id||e.owner_id])).rows[0];
   const origin=getSiteOrigin();
   if(task){
     await ensureJobPins();
     // Reuse Manage's revocable link. Never recreate one for an already claimed event.
     await getDb().query(`INSERT INTO maintenance_access_pins(record_id,link_key)
       SELECT r.record_id,gen_random_uuid() FROM maintenance_schedule_routes r
       JOIN asset_maintenance_records m ON m.id=r.record_id
       WHERE r.record_id=$1 AND r.owner_id=$2 AND r.asset_id=$3 AND r.routing=$4::jsonb AND m.status='upcoming'
       AND NOT EXISTS(SELECT 1 FROM asset_email_deliveries WHERE event_key=$5 AND recipient_id=$6)
       ON CONFLICT(record_id) DO NOTHING`,[r.id,e.owner_id,e.asset_id,JSON.stringify(routing),e.event_key,user.id]);
     const link=(await getDb().query('SELECT link_key,email_pin IS NOT NULL AS include_pin FROM maintenance_access_pins WHERE record_id=$1',[r.id])).rows[0];
     if(!link)continue;
     shareKey=link.link_key;
     if(link.include_pin)pinSlot='__job_'+randomUUID()+'__';
   }
   const child=completed&&r.recurringEnabled?(await getDb().query(`SELECT id FROM asset_maintenance_records
    WHERE user_id=$1 AND generated_from_maintenance_id=$2::uuid AND status='upcoming' ORDER BY created_at DESC LIMIT 1`,[e.owner_id,r.id])).rows[0]:null;
   const next=child?await getAssetMaintenanceRecordById(e.owner_id,child.id):null;
   message=maintenanceMailCard({
     reminderOnly:custom&&!pinSlot,instructions,
     next:usage&&next&&next.assetId===r.assetId?maintenanceDueLabel(next).replace(/^Due (at )?/,''):undefined,
     record:r,stage:completed?'completed':e.stage??'assigned',
     workshop:user.id!==e.owner_id, newlyAssigned:confirmation,
     estimate:task && usage ? await planningEstimate(r).catch(()=>{ console.warn('Maintenance email forecast unavailable'); return undefined; }) : undefined,
     actor:completed?e.actor_name||r.completedBy||'An asset team member':scheduler?.name||'The owner',
     name:user.name,origin,
     photo:photo?asset.photos?.[0]:undefined,identifier:!identity?'':asset.licenseRegistrationNumber?'Registration · '+asset.licenseRegistrationNumber:asset.serialNumber?'Serial number · '+asset.serialNumber:'',
     url:origin+reminderHref(task?'task-'+task.taskKey:r.id),preferenceUrl,pinSlot,shareUrl:shareKey?origin+reminderHref('job-'+shareKey):undefined
   });
  }else{
   const description='note' in record?record.note:record.title;
   const photos=e.kind.startsWith('problem_')?(await getDb().query("SELECT photo_urls FROM asset_scan_events WHERE id=$1::uuid AND asset_id=$2::uuid",[e.record_id,e.asset_id])).rows[0]?.photo_urls:null;
   const photo=Array.isArray(photos)?photos.find((p:unknown)=>typeof p==='string'&&(p.startsWith('/')&&!p.startsWith('//')||p.startsWith('https://'))):undefined;
   const photoUrl=photo?new URL(photo,getSiteOrigin()).toString():undefined;
   message=assetActivityEmail({kind:e.kind,assetTitle:asset.title,description,photoUrl,resolutionNote:'note' in record?record.resolutionNote:undefined,actor:e.actor_name||'An asset team member',when:new Date(e.created_at).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})+' SAST',url:getSiteOrigin()+(`/asset-problem/${encodeURIComponent(e.record_id)}`),preferences:{...preferences,all:await maintenancePreferenceLink(user.id,e.asset_id,'all')}});
  }
  const claim=await getDb().query(CLAIM_ASSET_EMAIL_SQL,[e.event_key,user.id,JSON.stringify({email:user.email,...message,...task,shareKey,pinSlot,visibility})]);if(!claim.rows.length)continue;
  try{
   if(!await eligible()||!await current())continue;
   const payload=claim.rows[0].payload;
   // Persisted content and recipient make provider retries identical, even after edits.
   if(payload.email!==user.email)continue;
   if(isJob && user.id!==e.owner_id && (payload.visibility!==visibility || await mailScope()!==visibility))continue;
   if(!process.env.RESEND_API_KEY)throw Error('Email service is not configured.');
   let {text,html}=payload;
   if(task&&payload.shareKey){
     // Resolve the credential only after claiming, including on retries. Never
     // write the digits to the delivery history or attach them to a URL.
     const live=(await getDb().query(`SELECT p.email_pin FROM maintenance_access_pins p
       JOIN maintenance_schedule_routes r USING(record_id)
       WHERE p.record_id=$1 AND p.link_key=$2 AND r.owner_id=$3 AND r.asset_id=$4 AND r.routing=$5::jsonb`,
       [e.record_id,payload.shareKey,e.owner_id,e.asset_id,JSON.stringify(payload.routing)])).rows[0];
     if(!live)continue;
     if(payload.pinSlot){
       const pin=openEmailPin(e.record_id,payload.shareKey,live.email_pin);
       text=text.replace(payload.pinSlot,pin);
       html=html.replace(payload.pinSlot,pin);
     }
   }
   await sendAim4priceEmail({to:payload.email,subject:payload.subject,text,html,idempotencyKey:`asset:${e.event_key}:${user.id}`,usage:{accountId:e.owner_id,actorId:e.actor_id||e.owner_id,eventKey:`asset:${e.event_key}:${user.id}`}});
   await getDb().query('UPDATE asset_email_deliveries SET sent_at=now(),error=NULL WHERE event_key=$1 AND recipient_id=$2',[e.event_key,user.id]);sent++;
  }catch(error){failed++;await getDb().query('UPDATE asset_email_deliveries SET error=$3 WHERE event_key=$1 AND recipient_id=$2',[e.event_key,user.id,pinSlot?'Maintenance delivery failed':error instanceof Error?error.message:'Delivery failed']);}
 }
 return {sent,failed};
}
function reminderKey(id:string,stage:EmailStage,revision?:string){
 return `reminder:${id}:${stage}${revision?':'+revision:''}`;
}

export async function sendAssetEmailBatch(after='',includeReminders=true){
 const rollout=emailRollout();if(!rollout.enabled)return {sent:0,failed:0,next:null,disabled:true};
 await ensureAssetMaintenanceTables();await ensureMaintenanceReminders();await ensureAssetEmailDelivery();
 const {allowedOwners}=rollout;
 const owners=(await getDb().query(`SELECT DISTINCT user_id FROM asset_maintenance_records WHERE status='upcoming' AND user_id>$1 AND (cardinality($2::text[])=0 OR user_id=ANY($2::text[])) ORDER BY user_id LIMIT 20`,[after,allowedOwners])).rows;
 let sent=0,failed=0;
 // Retain timestamp precision so an old worker cannot remove a replacement assignment.
 const pending=await getDb().query(`UPDATE maintenance_assignment_emails q SET next_attempt=now()+interval '16 minutes'
   FROM maintenance_schedule_routes s WHERE q.record_id=s.record_id AND q.record_id IN (
    SELECT j.record_id FROM maintenance_assignment_emails j JOIN maintenance_schedule_routes r USING(record_id)
    WHERE j.next_attempt<=now() AND j.created_at>=greatest($1::timestamptz,now()-interval '23 hours')
      AND (cardinality($2::text[])=0 OR r.owner_id=ANY($2::text[]))
    ORDER BY j.next_attempt LIMIT 50 FOR UPDATE OF j SKIP LOCKED)
   RETURNING q.record_id,q.created_at,q.created_at::text AS queued_at,extract(epoch from q.created_at) AS queued_epoch,s.owner_id,s.asset_id`,[rollout.since,allowedOwners]);
 for(const job of pending.rows){
   try {
     // Claim the same stage as the scheduled poll, even if assignment happens before 07:00.
     const record=await getAssetMaintenanceRecordById(job.owner_id,job.record_id);
     const stage=record ? await emailStage(record) : null;
     const revision=record?.reminderRevision;
     const event_key=stage?reminderKey(job.record_id,stage,revision):'assignment:'+job.record_id+':'+job.queued_epoch;
     const result=await sendEvent({...job,assignmentTime:job.queued_at,stage:stage??undefined,revision,event_key,kind:'reminder',actor_id:job.owner_id,actor_name:null},rollout.test,rollout.since,true);
     sent+=result.sent;failed+=result.failed;
     if(!result.failed)await getDb().query('DELETE FROM maintenance_assignment_emails WHERE record_id=$1 AND created_at=$2::timestamptz',[job.record_id,job.queued_at]);
   }catch{failed++;console.error('Maintenance assignment email could not be processed.');}
 }
 await getDb().query("DELETE FROM maintenance_assignment_emails WHERE created_at<now()-interval '24 hours'");
 for(const owner of includeReminders?owners:[])for(const r of await listAssetMaintenanceRecords(owner.user_id,{status:'upcoming'})){
  if(!reminderStage(r)||Date.parse(r.updatedAtIso)<Date.parse(rollout.since))continue;
  try {
  const stage=await emailStage(r);
  if(!stage)continue;
  const revision=r.reminderRevision;
  const result=await sendEvent({stage,revision,event_key:reminderKey(r.id,stage,revision),owner_id:owner.user_id,asset_id:r.assetId,record_id:r.id,kind:'reminder',actor_id:null,actor_name:null,created_at:r.updatedAtIso},rollout.test,rollout.since);
  sent+=result.sent;failed+=result.failed;
  } catch(error) { failed++;console.error('Maintenance reminder processing failed',{recordId:r.id,error}); }
 }
 await collectAssetEmailEvents(rollout.since);
 const events=(await getDb().query(`SELECT * FROM asset_email_events WHERE created_at>=$1::timestamptz AND (cardinality($2::text[])=0 OR owner_id=ANY($2::text[])) ORDER BY checked_at ASC NULLS FIRST,created_at,event_key LIMIT 200`,[rollout.since,allowedOwners])).rows as Event[];
 for(const event of events){
  try {
   const result=await sendEvent(event,rollout.test,rollout.since);sent+=result.sent;failed+=result.failed;
   await getDb().query('UPDATE asset_email_events SET checked_at=now(),last_error=NULL WHERE event_key=$1',[event.event_key]);
  } catch(error) {
   failed++;
   await getDb().query('UPDATE asset_email_events SET checked_at=now(),last_error=$2 WHERE event_key=$1',[event.event_key,error instanceof Error?error.message:'Event processing failed']);
  }
 }
 return {sent,failed,next:includeReminders&&owners.length===20?owners.at(-1).user_id:null};
}
