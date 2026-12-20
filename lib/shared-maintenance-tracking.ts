import {getDb} from './db';
import {ensureMaintenanceReminders} from './maintenance-reminders';
import {latestGrants,receivedGrants,type ShareViewer} from './received-grants';
import {getLiveSharedTrackedAsset,type DealerMaintenanceTrackedAsset} from './dealer-maintenance-tracker';
import {ExternalLeadAccessError} from './external-lead-access';

// A link can provide a schedule without giving the recipient a permanent
// tracker grant. Re-evaluate it in the current signed-in request every time.
export async function includeSharedSchedules(viewer:ShareViewer,tracked:DealerMaintenanceTrackedAsset[]){
  await ensureMaintenanceReminders();
  const sources=await getDb().query<{asset_id:string;owner_id:string;share_token:string}>(`
    SELECT DISTINCT s.asset_id,s.owner_id,s.share_token FROM maintenance_reminder_sources s
    JOIN asset_maintenance_records m ON m.id=s.record_id AND m.user_id=s.owner_id AND m.asset_register_item_id=s.asset_id
    WHERE s.scheduler_id=$1 AND s.share_token IS NOT NULL AND m.status IN ('upcoming','done')
      AND NOT (s.asset_id=ANY($2::uuid[]))`,[viewer.id,tracked.map(a=>a.assetId)]);
  if(!sources.rows.length)return tracked;
  const grants=latestGrants(await receivedGrants(viewer,undefined,undefined,sources.rows.map(s=>s.asset_id)));
  const result=[...tracked];
  for(const {asset_id:assetId,share_token:token,owner_id:owner} of sources.rows){
    const grant=grants.get(assetId);
    if(!grant?.enabled || grant.owner_id!==owner || grant.source!==token || grant.lead)continue;
    const permissions=grant.settings?.permissions as {maintenanceSchedules?:boolean;maintenanceReports?:boolean}|undefined;
    if(!permissions?.maintenanceSchedules && !permissions?.maintenanceReports)continue;
    try{
      const asset=await getLiveSharedTrackedAsset(token,assetId,permissions.maintenanceReports?'maintenanceReports':'maintenanceSchedules');
      if(asset.dealerUserId===viewer.id && asset.ownerUserId===owner && asset.maintenanceRecords.length)
        result.push({...asset,sharedLink:{token,assetId,selection:grant.settings?.permissionSelection}});
    }catch(error){
      if(!(error instanceof ExternalLeadAccessError))throw error;
    }
  }
  return result;
}
