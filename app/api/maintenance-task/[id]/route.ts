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
 const row=(await db.query(`SELECT r.record_id,r.owner_id,r.asset_id,r.routing,p.scan_pin_updated_at::text AS version
 FROM asset_email_deliveries d JOIN maintenance_schedule_routes r
 ON r.record_id=(d.payload->>'recordId')::uuid AND r.asset_id=(d.payload->>'assetId')::uuid
 AND r.owner_id=d.payload->>'ownerId' AND r.routing=d.payload->'routing'
 JOIN account_profiles p ON p.user_id=r.owner_id
 WHERE d.payload ? 'taskKey' AND d.payload->>'taskKey'=$1 AND d.sent_at IS NOT NULL
 AND (r.routing->>'email'<>'owner' OR r.member_id IS NULL)
 ${lock?'FOR SHARE OF r,p':''}`,[key])).rows[0];
 if(!row)return null;
 const {dealerId,manager,shareToken}=row.routing;
 if(manager==='dealer'&&!await trackingEmailPermission(row.owner_id,row.asset_id,dealerId,'reminder',false,db,shareToken))return null;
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
  if(!/^task-[a-f0-9-]{36}$/.test(id))return unavailable();
  const key=id.slice(5);
  const task=await liveTask(key);
  if(!task||!await maintenanceAssetAvailable(task.owner_id,task.asset_id))return unavailable();
  const record=await reminderRecord(task.record_id);
  if(!record||record.userId!==task.owner_id||record.assetId!==task.asset_id||record.status!=='upcoming')return unavailable();
  const context=await getScanAssetAccessContextByAssetId(task.asset_id,{expectedOwnerUserId:task.owner_id});
  const enabled=!!(context?.scanPinEnabled&&context.scanPinHash&&task.version);
  if(pinAttempt&&enabled&&context){
   const {pin}=await businessBody(request,1024);
   const limit=await getDb().query(`INSERT INTO maintenance_pin_limits AS l(owner_id) VALUES($1)
    ON CONFLICT(owner_id) DO UPDATE SET attempts=CASE WHEN l.window_start<now()-interval '10 minutes' THEN 1 ELSE l.attempts+1 END,
    window_start=CASE WHEN l.window_start<now()-interval '10 minutes' THEN now() ELSE l.window_start END RETURNING attempts`,[task.owner_id]);
   if(limit.rows[0].attempts>10)return businessJson({error:'Try again in ten minutes.'},429);
   if(typeof pin!=='string'||!/^\d{4,8}$/.test(pin)||!await verifyScanPin(pin,context.scanPinHash))return businessJson({error:'Incorrect asset PIN.'},401);
   await getDb().query('DELETE FROM maintenance_pin_limits WHERE owner_id=$1',[task.owner_id]);
   return issue(id,task.version);
  }
  if(!enabled||!validSession(request,id,task.version)){
   if(session?.user&&!pinAttempt){
    const response=await (post?account.POST:account.GET)(request,{params:{id:record.id}});
    if(!enabled||post||checklist)return response;
    if(response.ok&&(await response.clone().json()).canComplete)return response;
   }
   return businessJson({pin:enabled,error:enabled?'Use the asset PIN or log in.':'Log in to continue.'},401);
  }
  if(checklist)return businessJson({items:[]});
  if(!post){
   const {assetTitle,assetMeta,assetKind,assetCategoryLabel,maintenanceType,triggerType,usageMetric,assetUsageMetric,
    currentUsage,dueUsage,dueDate,status,title,computedStatusLabel}=record;
   return businessJson({canComplete:true,canUpdateUsage:true,record:{id,assetId:id,assetTitle,assetMeta,assetKind,
    assetCategoryLabel,maintenanceType,triggerType,usageMetric,assetUsageMetric,currentUsage,dueUsage,dueDate,status,title,computedStatusLabel}});
  }
  const {completedAt,completedUsage,completedNotes,completedBy,maintenanceWork}=await businessBody(request);
  await completeAssetMaintenanceRecord(record.userId,record.id,{completedAt,completedUsage,completedNotes,completedBy,maintenanceWork},
   {assetId:record.assetId,maintenanceType:record.maintenanceType,before:async client=>{
    const live=await liveTask(key,client,true);
    if(!live||live.version!==task.version||!validSession(request,id,live.version))throw Error('Access changed');
    await setAssetHistoryActor(client,'scan_pin','Asset PIN','Maintenance email');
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
