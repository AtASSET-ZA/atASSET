import {reminderForecastDate} from '../../../../lib/maintenance-planning';
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {NextRequest} from 'next/server';
import type {PoolClient} from 'pg';
import {getServerSession} from '../../../../lib/auth-session';
import {businessJson,businessBody,requireBusinessOrigin} from '../../../../lib/business-network-api';
import {getDb} from '../../../../lib/db';
import {trackingEmailPermission} from '../../../../lib/maintenance-email-access';
import {maintenanceAssetAvailable} from '../../../../lib/maintenance-asset-lifecycle';
import {reminderRecord} from '../../../../lib/maintenance-reminders';
import {getScanAssetAccessContextByAssetId} from '../../../../lib/scan-assets';
import {ensureAssetPins,ensureJobPins} from '../../../../lib/scoped-pins';
import {verifyScanPin} from '../../../../lib/scan-pin';
import {completeAssetMaintenanceRecord} from '../../../../lib/asset-maintenance';
import {setAssetHistoryActor} from '../../../../lib/asset-history-schema';
import * as account from '../../maintenance-reminders/[id]/route';

export const dynamic='force-dynamic';
const cookie='maintenance_task';
const unavailable=()=>businessJson({error:'This maintenance is complete, cancelled or no longer available.'},410);
function signature(key:string,version:string,expires:number){
 const secret=process.env.SCAN_COOKIE_SECRET||process.env.BETTER_AUTH_SECRET;
 if(!secret)throw Error('Missing session configuration');
 return createHmac('sha256',secret).update(JSON.stringify(['maintenance',key,version,expires])).digest('hex');
}
function validSession(request:NextRequest,key:string,version:string){
 const [time,mac]=request.cookies.get(cookie)?.value.split('.')??[];
 const expires=Number(time);
 return expires>Date.now()&&/^[a-f0-9]{64}$/.test(mac)&&timingSafeEqual(Buffer.from(mac),Buffer.from(signature(key,version,expires)));
}
async function liveTask(key:string,db:Pick<PoolClient,'query'>=getDb(),lock=false){
 const direct=key.startsWith('job-');
 const row=(await db.query(`SELECT r.record_id,r.owner_id,r.asset_id,r.routing,
   CASE WHEN p.scan_pin_enabled AND p.scan_pin_updated_at IS NOT NULL THEN p.scan_pin_hash END AS general_hash,
   ap.pin_hash AS asset_hash, jp.pin_hash AS job_hash
 FROM maintenance_schedule_routes r
 ${direct?'':`JOIN asset_email_deliveries d
 ON r.record_id=(d.payload->>'recordId')::uuid AND r.asset_id=(d.payload->>'assetId')::uuid
 AND r.owner_id=d.payload->>'ownerId' AND r.routing=d.payload->'routing'`}
 LEFT JOIN account_profiles p ON p.user_id=r.owner_id
 LEFT JOIN asset_access_pins ap ON ap.owner_id=r.owner_id AND ap.asset_id=r.asset_id
 LEFT JOIN maintenance_access_pins jp ON jp.record_id=r.record_id
 WHERE ${direct?'jp.link_key=$1':`d.payload ? 'taskKey' AND d.payload->>'taskKey'=$1 AND d.sent_at IS NOT NULL
 AND (r.routing->>'email'<>'owner' OR r.member_id IS NULL)`}
 ${lock?'FOR SHARE OF r':''}`,[direct?key.slice(4):key])).rows[0];
 if(!row)return null;
 const {dealerId,manager,shareToken}=row.routing;
 if(manager==='dealer'&&!await trackingEmailPermission(row.owner_id,row.asset_id,dealerId,'reminder',false,db,shareToken))return null;
 // Sign each session against only the credential that was used.
 row.credentials=[
   {label:'Temporary PIN',hash:row.job_hash},
   {label:'Asset PIN',hash:row.asset_hash},
   {label:'General PIN',hash:row.general_hash},
 ].filter(entry=>entry.hash);
 return row;
}

async function handle(request:NextRequest,{params:{id}}:{params:{id:string}}){
 try{
  const post=request.method==='POST';
  if(post)requireBusinessOrigin(request);
  const pinAttempt=post&&request.nextUrl.searchParams.has('pin');
  const checklist=request.nextUrl.searchParams.has('checklist');
  const session=await getServerSession({requireActive:false,allowBusiness:true,allowOwnerApp:true,allowDealerApp:true});
  // Fictional previews cannot resolve record IDs or invoke a production write.
  if(/^preview-(assigned|soon|due|overdue|completed)$/.test(id)){
   const done=id==='preview-completed';
   if(!session?.user&&(done||!validSession(request,id,'sample'))){
    if(!done&&pinAttempt&&(await businessBody(request)).pin==='6135')return issue(id,'sample');
    return businessJson({pin:!done,error:pinAttempt?'Use the test PIN.':''},401);
   }
   if(checklist)return businessJson({items:[]});
   if(post)return businessJson({ok:true,preview:true});
   const hours=done||id==='preview-overdue'?5275:id==='preview-due'?5250:id==='preview-soon'?5200:5000;
   return businessJson({preview:true,canComplete:!done,canUpdateUsage:true,scheduledBy:'Skimmelkrans Boerdery',
    record:{id,assetId:id,assetTitle:'2022 John Deere 6135B',assetKind:'Tractor',assetCategoryLabel:'Tractors',
     assetMeta:'Preview • Year: 2022 • Usage: '+hours.toLocaleString('en-ZA')+' hours • Condition: Good',
     maintenanceType:'service',triggerType:'usage',usageMetric:'hours',currentUsage:hours,dueUsage:5250,
     status:done?'done':'upcoming',title:'250-hour service',completedBy:done?'Your dealer':'',completedUsage:done?5275:null,
     computedStatusLabel:'Service',recurringEnabled:true,recurringIntervalUnit:'hours',recurringIntervalValue:250}});
  }
  if(!/^(task|job)-[a-f0-9-]{36}$/.test(id))return unavailable();
  await Promise.all([ensureAssetPins(),ensureJobPins()]);
  const key=id.startsWith('job-')?id:id.slice(5);
  const task=await liveTask(key);
  if(!task||!await maintenanceAssetAvailable(task.owner_id,task.asset_id))return unavailable();
  const record=await reminderRecord(task.record_id);
  if(!record||record.userId!==task.owner_id||record.assetId!==task.asset_id||record.status!=='upcoming')return unavailable();
  const context=await getScanAssetAccessContextByAssetId(task.asset_id,{expectedOwnerUserId:task.owner_id});
  if(!context)return unavailable();
  const credentials:{label:string;hash:string}[]=task.credentials;
  const enabled=credentials.length>0;
  if(pinAttempt&&enabled){
   const {pin}=await businessBody(request,1024);
   const limit=await getDb().query(`INSERT INTO maintenance_pin_limits AS l(owner_id) VALUES($1)
    ON CONFLICT(owner_id) DO UPDATE SET attempts=CASE WHEN l.window_start<now()-interval '10 minutes' THEN 1 ELSE l.attempts+1 END,
    window_start=CASE WHEN l.window_start<now()-interval '10 minutes' THEN now() ELSE l.window_start END RETURNING attempts`,[task.owner_id]);
   if(limit.rows[0].attempts>10)return businessJson({error:'Try again in ten minutes.'},429);
   if(typeof pin!=='string'||!/^\d{4,8}$/.test(pin))return businessJson({error:'Incorrect PIN.'},401);
   const matches=await Promise.all(credentials.map(({hash})=>verifyScanPin(pin,hash)));
   const matched=credentials[matches.indexOf(true)];
   if(!matched)return businessJson({error:'Incorrect PIN.'},401);
   await getDb().query('DELETE FROM maintenance_pin_limits WHERE owner_id=$1',[task.owner_id]);
   return issue(id,matched.hash);
  }
  const authenticated=credentials.find(({hash})=>validSession(request,id,hash));
  if(!authenticated){
   if(session?.user&&!pinAttempt){
    const response=await (post?account.POST:account.GET)(request,{params:{id:record.id}});
    if(!enabled||post||checklist)return response;
    if(response.ok&&(await response.clone().json()).canComplete)return response;
   }
   return businessJson({pin:enabled,error:enabled?'Use a valid PIN or log in.':'Log in to continue.'},401);
  }
  const {approvedChecklist,readBrief}=await import('../../../../lib/workshop-brief');
  if(checklist)return businessJson({items:await approvedChecklist(record)});
  if(!post){
   const {assetTitle,assetMeta,assetKind,assetCategoryLabel,maintenanceType,triggerType,usageMetric,assetUsageMetric,
    currentUsage,dueUsage,dueDate,calendarLimit,readingWarning,status,title,computedStatusLabel}=record;
   return businessJson({canComplete:true,canUpdateUsage:true,forecastDate:await reminderForecastDate(record),
    record:{id,assetId:id,brief:await readBrief(record),assetTitle,assetMeta,assetKind,computedStatus:record.computedStatus,dateLeads:record.dateLeads,
    assetCategoryLabel,maintenanceType,triggerType,usageMetric,assetUsageMetric,currentUsage,dueUsage,dueDate,calendarLimit,readingWarning,status,title,computedStatusLabel}});
  }
  const {completedAt,completedUsage,completedNotes,completedBy,maintenanceWork}=await businessBody(request);
  await completeAssetMaintenanceRecord(record.userId,record.id,{completedAt,completedUsage,completedNotes,completedBy,maintenanceWork},
   {assetId:record.assetId,maintenanceType:record.maintenanceType,before:async client=>{
    const live=await liveTask(key,client,true);
    if(!live||!live.credentials.some((item:{hash:string})=>item.hash===authenticated.hash)||!validSession(request,id,authenticated.hash))throw Error('Access changed');
    await setAssetHistoryActor(client,'scan_pin',authenticated.label,id.startsWith('job-')?'Maintenance link':'Maintenance email');
   }});
  return businessJson({ok:true});
 }catch{return businessJson({error:'Unable to open or save this task. Check your access and details.'},400);}
}
function issue(id:string,version:string){
 const response=businessJson({ok:true});
 const expires=Date.now()+1800000;
 response.cookies.set(cookie,expires+'.'+signature(id,version,expires),{httpOnly:true,secure:true,sameSite:'strict',path:'/api/maintenance-task/'+id,maxAge:1800});
 return response;
}
export const GET=handle;
export const POST=handle;
