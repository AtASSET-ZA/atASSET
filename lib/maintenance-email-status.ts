import type {AssetMaintenanceRecord} from './asset-maintenance';
import type {ScheduleRouting} from './schedule-routing';
import {getDb} from './db';
import {ensureAssetEmailDelivery,emailRollout} from './maintenance-email-delivery';
import {maintenanceEmailsAllowed} from './maintenance-email-preferences';
import {addDateInterval,maintenanceDate,maintenanceUnit,reminderDeadline} from './maintenance-units';
import {MAINTENANCE_TEST_EMAIL} from './maintenance-reminders';

type Route=ScheduleRouting & {dealerManaged?:boolean};
export function recipientLabel(route:Route,owner:boolean,viewer:string){
  if(route.email==='off')return 'Off';
  if(route.email==='owner')return 'Owner account';
  if(route.email==='dealer')return owner?'Dealer or supplier account':'My business email';
  if(route.dealerManaged)return viewer===route.dealerId ? route.address : 'Managed by the workshop';
  return owner ? route.address : 'Managed by the owner';
}

export function nextReminder(r:AssetMaintenanceRecord,sent:string[],showUsage:boolean){
  if(r.status!=='upcoming'||sent.includes('overdue'))return 'No further reminder for this job';
  if(sent.includes('due'))return '7 days after the due date, if still outstanding';
  if(r.computedStatus==='due'||r.computedStatus==='overdue')return 'Due now';
  if(sent.includes('soon'))return reminderDeadline(r,showUsage)||'When due';
  if(r.computedStatus==='due_soon')return 'Reminder threshold reached';
  const targets=[];
  if(r.triggerType==='usage' && r.dueUsage!=null){
    const before=r.alertBeforeValue??(r.usageMetric==='km'?1000:r.usageMetric==='percentage'?5:20);
    const point=Math.max(0,r.dueUsage-before);
    targets.push(showUsage ? point.toLocaleString('en-ZA')+' '+maintenanceUnit(r.usageMetric,point) : 'At the usage threshold');
  }
  if(r.dueDate && (r.triggerType==='date'||r.calendarLimit)){
    const date=addDateInterval(r.dueDate,-(r.calendarLimit?.alertDays??r.alertBeforeValue??7),r.calendarLimit?'days':r.alertBeforeUnit);
    if(date)targets.push(maintenanceDate(date));
  }
  return targets.join(' or ')+(targets.length>1?', whichever comes first':'')||'When due';
}

// Called only after verifying current access. Never send delivery payloads,
// provider errors, internal addresses or unsubscribe tokens to a viewer.
export async function emailStatus(r:AssetMaintenanceRecord,viewer:string,showUsage:boolean){
  const db=getDb();
  const row=(await db.query(`SELECT routing,member_id FROM maintenance_schedule_routes
    WHERE record_id=$1 AND owner_id=$2 AND asset_id=$3`,[r.id,r.userId,r.assetId])).rows[0];
  const route:Route|undefined=row?.routing;
  if(!route||route.email==='off'||(route.email==='owner'&&(row.member_id||route.manager!=='team')))
    return {recipient:'Off',next:'No email scheduled'};
  const owner=viewer===r.userId;
  if(!owner&&viewer!==route.dealerId)return {recipient:'Managed by the owner',next:'Ask the owner for email status'};
  const recipient=recipientLabel(route,owner,viewer);
  await ensureAssetEmailDelivery();
  const external=route.email==='custom';
  const account=(await db.query(external?'SELECT id,email FROM "user" WHERE lower(email)=$1':'SELECT id,email FROM "user" WHERE id=$1',
    [external?route.address:route.email==='owner'?r.userId:route.dealerId])).rows[0];
  const id=external ? (await db.query("SELECT 'external:'||encode(sha256(convert_to($1::text,'UTF8')),'hex') AS id",[route.address])).rows[0].id : account?.id;
  if(!id)return {recipient,next:'Recipient unavailable'};
  const suffix=r.reminderRevision?':'+r.reminderRevision:'';
  const keys=['soon','due','overdue'].map(stage=>'reminder:'+r.id+':'+stage+suffix);
  const deliveries=(await db.query(`SELECT event_key,sent_at,attempted_at,error IS NOT NULL AS failed
    FROM asset_email_deliveries WHERE recipient_id=$1 AND event_key=ANY($2::text[]) ORDER BY attempted_at DESC`,[id,keys])).rows;
  const sent=deliveries.filter(d=>d.sent_at);
  const last=sent.map(d=>new Date(d.sent_at).toISOString()).sort().pop();
  const failed=!!deliveries[0]?.failed && !deliveries[0].sent_at;
  const rollout=emailRollout();
  const enabled=rollout.enabled && (!rollout.allowedOwners.length||rollout.allowedOwners.includes(r.userId))
    && (!rollout.test||(external?route.address:account?.email)?.toLowerCase()===MAINTENANCE_TEST_EMAIL)
    && Date.parse(r.updatedAtIso)>=Date.parse(rollout.since);
  const allowed=enabled && await maintenanceEmailsAllowed(id,r.assetId,'maintenance',r.id)
    && (!external||!account||await maintenanceEmailsAllowed(account.id,r.assetId,'maintenance',r.id));
  const pending=allowed && !failed && !last && r.status==='upcoming' &&
    (r.computedStatus==='due_soon'||r.computedStatus==='due'||r.computedStatus==='overdue');
  const overnight=pending && !rollout.test && (new Date().getUTCHours()+2)%24<7;
  return {recipient,last,failed,pending,next:overnight?'Reminders resume at 07:00 SAST':!allowed?'Paused or disabled':failed?'Check delivery before relying on this reminder':
    nextReminder(r,sent.map(d=>d.event_key.split(':')[2]),showUsage)};
}
