import {getDb} from './db';
import {ensureMaintenanceReminders} from './maintenance-reminders';
import {latestGrants,receivedGrants,type ShareViewer} from './received-grants';
import {getLiveSharedTrackedAsset,type DealerMaintenanceTrackedAsset} from './dealer-maintenance-tracker';
import {ExternalLeadAccessError} from './external-lead-access';

// A link can provide a schedule without giving the recipient a permanent
// tracker grant. Re-evaluate it in the current signed-in request every time.
export async function includeSharedSchedules(viewer:ShareViewer,tracked:DealerMaintenanceTrackedAsset[]){
  await ensureMaintenanceReminders();
  // The scheduler may be the owner. Discover open jobs from the latest
  // invitation, and retain completed-only history for the scheduling dealer.
  const grants=latestGrants(await receivedGrants(viewer));
  const existing=new Set(tracked.map(asset=>asset.assetId));
  const candidates=[...grants.values()].filter(grant=>{
    const permissions=grant.settings?.permissions as {maintenanceSchedules?:boolean;maintenanceReports?:boolean}|undefined;
    return grant.enabled && !grant.lead && !existing.has(grant.asset_id)
      && (!grant.settings?.permissionSelection || grant.settings.permissionSelection.view.includes('maintenance'))
      && (permissions?.maintenanceSchedules || permissions?.maintenanceReports);
  });
  if(!candidates.length)return tracked;
  const sources=await getDb().query<{asset_id:string;owner_id:string;share_token:string|null}>(`
    SELECT DISTINCT m.asset_register_item_id AS asset_id,m.user_id AS owner_id,
      CASE WHEN m.status='done' THEN s.share_token END AS share_token
    FROM asset_maintenance_records m
    LEFT JOIN maintenance_reminder_sources s ON s.record_id=m.id AND s.owner_id=m.user_id
      AND s.asset_id=m.asset_register_item_id AND s.scheduler_id=$1
    WHERE m.asset_register_item_id=ANY($2::uuid[])
      AND (m.status='upcoming' OR (m.status='done' AND s.share_token IS NOT NULL))`,
    [viewer.id,candidates.map(grant=>grant.asset_id)]);
  const result=[...tracked];
  for(const {asset_id:assetId,share_token,owner_id:owner} of sources.rows){
    const grant=grants.get(assetId);
    if(!grant || grant.owner_id!==owner || (share_token!==null && grant.source!==share_token) || existing.has(assetId))continue;
    const token=grant.source;
    const permissions=grant.settings?.permissions as {maintenanceReports?:boolean};
    existing.add(assetId);
    try{
      const asset=await getLiveSharedTrackedAsset(token,assetId,permissions.maintenanceReports?'maintenanceReports':'maintenanceSchedules');
      if(asset.dealerUserId===viewer.id && asset.ownerUserId===owner && asset.maintenanceRecords.length)
        result.push({...asset,sharedLink:{token,assetId,selection:grant.settings?.permissionSelection}});
    }catch(error){
      if(!(error instanceof ExternalLeadAccessError) && !(error instanceof Error && error.message==='ASSET_NOT_FOUND'))throw error;
    }
  }
  return result;
}
