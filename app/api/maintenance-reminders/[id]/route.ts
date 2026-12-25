import {reminderForecastDate} from '../../../../lib/maintenance-planning';
import {trackingEmailPermission} from '../../../../lib/maintenance-email-access';
import {maintenanceAssetAvailable} from '../../../../lib/maintenance-asset-lifecycle';
import {ensureSharingFoundation,recordSharingUsage} from '../../../../lib/sharing-foundation';
import type {NextRequest} from 'next/server';
import {getServerSession,isOwnerAppSession,isDealerAppSession} from '../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../lib/asset-register-account-access';
import {getOwnerAppAccess,ownerAppCan,ownerAppCanAccessAsset} from '../../../../lib/owner-app-access';
import {businessJson,businessBody,requireBusinessOrigin} from '../../../../lib/business-network-api';
import {canUpdate,type PermissionSelection} from '../../../../lib/asset-permissions';
import {scopedMaintenanceRecord} from '../../../../lib/shared-operational-fields';
import {reminderRecord,maintenanceSource,schedulerGrant} from '../../../../lib/maintenance-reminders';
import {completeAssetMaintenanceRecord} from '../../../../lib/asset-maintenance';
import {listAssetChecklistItems} from '../../../../lib/asset-checklist-db';
import {getDb} from '../../../../lib/db';
import {setAssetHistoryActor} from '../../../../lib/asset-history-schema';
export const runtime='nodejs';export const dynamic='force-dynamic';
async function handle(request:NextRequest,{params}:{params:{id:string}}){try{
 if(request.method!=='GET')requireBusinessOrigin(request);
 const session=await getServerSession({requireActive:false,allowBusiness:true,allowOwnerApp:true,allowDealerApp:true});
 if(!session?.user)return businessJson({error:'Please sign in to open maintenance.'},401);
 const record=await reminderRecord(params.id);if(!record||!await maintenanceAssetAvailable(record.userId,record.assetId))return businessJson({error:'This asset is no longer available. Its upcoming maintenance has been removed.'},404);
 const source=await maintenanceSource(record.id);const owner=session.user.id===record.userId;
 const grant=async(write=false,client?:Parameters<typeof trackingEmailPermission>[5]):Promise<{permissionSelection?:PermissionSelection}|null>=>{
   if(owner)return {};
   if(source?.share_token && source.scheduler_id===session.user.id)return schedulerGrant(source,session.user,write,client);
   if(await trackingEmailPermission(record.userId,record.assetId,session.user.id,record.status==='done'?'maintenance_completed':'reminder',write,client))return {};
   return source ? schedulerGrant(source,session.user,write,client) : null;
 };
 if(owner){if(!await getAssetRegisterAccountAccess(session))return businessJson({error:'Asset access is required.'},403);if(isOwnerAppSession(session)){const a=await getOwnerAppAccess();if(!a||!ownerAppCan(a,'manage_assets')||!ownerAppCanAccessAsset(a,record.assetId))return businessJson({error:'Asset access is required.'},403);}}
 const readAccess=!owner && (isOwnerAppSession(session)||isDealerAppSession(session)) ? null : await grant();
 if(!readAccess)return businessJson({error:'This maintenance is no longer shared with you.'},403);
 if(request.method==='GET' && request.nextUrl.searchParams.get('delivery')==='1'){
   const {emailStatus}=await import('../../../../lib/maintenance-email-status');
   return businessJson(await emailStatus(record,session.user.id,!readAccess.permissionSelection || readAccess.permissionSelection.view.includes('usage')));
 }
 const writeAccess=await grant(true);
 const canComplete=!!writeAccess;
 const canManageSchedule=async(client:Parameters<typeof trackingEmailPermission>[5]=getDb())=>{
   if(owner)return true;
   if(source?.share_token && source.scheduler_id===session.user.id)
     return trackingEmailPermission(record.userId,record.assetId,session.user.id,'reminder',false,client,source.share_token);
   const access=await client.query(`SELECT id FROM dealer_maintenance_access WHERE owner_user_id=$1
     AND asset_register_item_id=$2 AND dealer_user_id=$3 AND is_active AND can_create_maintenance_schedules FOR SHARE`,
     [record.userId,record.assetId,session.user.id]);
   return !!access.rows.length;
 };
 const meterPermission=async(selection?:PermissionSelection,client:Parameters<typeof trackingEmailPermission>[5]=getDb())=>{
   if(owner)return true;
   if(source?.share_token && source.scheduler_id===session.user.id)return canUpdate(selection,'usage');
   const access=await client.query(`SELECT id FROM dealer_maintenance_access WHERE owner_user_id=$1 AND asset_register_item_id=$2
     AND dealer_user_id=$3 AND is_active AND can_add_maintenance AND can_update_usage FOR SHARE`,[record.userId,record.assetId,session.user.id]);
   return !!access.rows.length;
 };
 const canUpdateUsage=canComplete && await meterPermission(writeAccess?.permissionSelection);
 if(request.method==='GET'){
  const {approvedChecklist,readBrief}=await import('../../../../lib/workshop-brief');
  if(request.nextUrl.searchParams.get('checklist')==='1'){if(!canComplete)return businessJson({error:'Completion permission is required.'},403);return businessJson({items:owner?await listAssetChecklistItems(record.userId,record.assetId):await approvedChecklist(record)});}
  const scheduler=(await getDb().query('SELECT name,email FROM "user" WHERE id=$1',[source?.scheduler_id||record.userId])).rows[0];
  // Only maintenance fields required by the shared completion UI leave this endpoint.
  const {assetValue, ...visible}=scopedMaintenanceRecord(record,readAccess.permissionSelection);
  visible.brief=await readBrief(record);
  if(!owner)visible.notes='';
  // Previous work can include part numbers in both free text and snapshots.
  if(readAccess.permissionSelection){
    visible.completedNotes='';
    visible.maintenanceWork=undefined;
  }
  const forecastDate=visible.dueUsage!=null ? await reminderForecastDate(record) : undefined;
  return businessJson({record:visible,forecastDate,canComplete,canUpdateUsage,canManageSchedule:canComplete && !!record.recurringEnabled && await canManageSchedule(),scheduledBy:scheduler?.name||scheduler?.email||'The owner'});
 }
 if(!canComplete)return businessJson({error:'The owner has not enabled recording completed maintenance.'},403);
 if(record.status!=='upcoming')return businessJson({error:record.status==='done'?'Already completed.':'This maintenance was cancelled.'},409);
 const body=await businessBody(request);
 if(body.completedUsage!=null&&!canUpdateUsage)return businessJson({error:'Updating the meter reading is not shared.'},403);
 if(!owner)await ensureSharingFoundation();
 const result=await completeAssetMaintenanceRecord(record.userId,record.id,{completedAt:body.completedAt,completedUsage:body.completedUsage,completedNotes:body.completedNotes,completedBy:body.completedBy,maintenanceWork:body.maintenanceWork,continueSchedule:body.continueSchedule},{assetId:record.assetId,before:async client=>{
  const current=await grant(true,client);
  if(body.continueSchedule===false && !await canManageSchedule(client))throw Error('Scheduling permission required.');
  if(!current || (body.completedUsage!=null&&!await meterPermission(current.permissionSelection,client)))throw Error('Maintenance access has changed.');
  await setAssetHistoryActor(client,session.user.id,session.user.name||session.user.email,'Maintenance reminder');
 },after:async(client,completed)=>{if(!owner)await recordSharingUsage({accountId:session.user.id,actorId:session.user.id,assetId:record.assetId,token:source?.share_token||undefined,metric:'contribution',eventKey:`maintenance-reminder:${completed.id}`},client);}});
 return businessJson({ok:true,status:result.completed.status});
 }catch(e){console.error('Maintenance reminder action failed',e);return businessJson({error:'Unable to complete maintenance. Check the required maintenance details and refresh to see its latest status.'},400);}}
export const GET=handle;export const POST=handle;
