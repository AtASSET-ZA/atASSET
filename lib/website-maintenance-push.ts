import { getDb } from './db';
import { ensureAssetMaintenanceTables, listAssetMaintenanceRecords } from './asset-maintenance';
import { ensureTeamAccessSchema } from './team-access-schema';
import { checkMaintenanceMember } from './maintenance-members';
import { maintenanceAssetAvailable } from './maintenance-asset-lifecycle';
import { trackingEmailPermission } from './maintenance-email-access';
import { accountPushPreferences } from './push-store';
import type { PushIdentity } from './push-store';
import type { PushEvent } from './push-events';

export async function websiteMaintenanceEvents(who:PushIdentity):Promise<PushEvent[]> {
  await ensureAssetMaintenanceTables();
  await ensureTeamAccessSchema();
  const managed=who.memberId.startsWith('web:managed:');
  const managedId=managed?who.memberId.slice('web:managed:'.length):'';
  const rows=await getDb().query(`SELECT s.*,g.member_user_id,g.managed_login,to_jsonb(a)->>'register_id' AS register_id
    FROM maintenance_schedule_routes s
    JOIN asset_maintenance_records m ON m.id=s.record_id AND m.user_id=s.owner_id AND m.asset_register_item_id=s.asset_id
    JOIN asset_register_items a ON a.id=s.asset_id AND a.user_id=s.owner_id
    LEFT JOIN team_access g ON g.id=s.member_id AND g.owner_id=s.owner_id
    WHERE m.status='upcoming' AND (
      (s.routing->>'manager'='team' AND (
        (s.member_id IS NULL AND s.owner_id=$1 AND NOT $2)
        OR (g.status='active' AND ((g.managed_login AND $2 AND g.id::text=$3)
          OR (NOT g.managed_login AND NOT $2 AND g.member_user_id=$1)))))
      OR (NOT $2 AND coalesce(s.routing->>'dealerStaffId','')='' AND s.routing->>'manager'='dealer' AND s.routing->>'dealerId'=$1))`,
    [who.accountId,managed,managedId]);
  const events:PushEvent[]=[];
  const records=new Map<string,Awaited<ReturnType<typeof listAssetMaintenanceRecords>>>();
  for(const row of rows.rows){
    const dealer=row.routing.manager==='dealer';
    if(row.member_id){
      const settings=await accountPushPreferences('owner',row.owner_id);
      if(!settings.enabled||!settings.preferences.maintenance)continue;
      try{
        const grant=await checkMaintenanceMember(row.owner_id,row.member_id,{id:row.asset_id,registerId:row.register_id});
        if(managed ? !grant.managedLogin || grant.id!==managedId : grant.managedLogin || grant.memberUserId!==who.accountId)continue;
      }catch{continue;}
    }
    if(dealer && !await trackingEmailPermission(row.owner_id,row.asset_id,who.accountId,'reminder',false,getDb(),row.routing.shareToken))continue;
    if(!await maintenanceAssetAvailable(row.owner_id,row.asset_id))continue;
    if(!records.has(row.owner_id))records.set(row.owner_id,await listAssetMaintenanceRecords(row.owner_id,{status:'upcoming'}));
    const r=records.get(row.owner_id)?.find(item=>item.id===row.record_id && item.assetId===row.asset_id);
    if(!r||r.alertNotedAtIso||r.status!=='upcoming')continue;
    const assignment=r.computedStatus==='upcoming';
    // Self-scheduling and automatically generated repeats only get due reminders.
    if(assignment && (row.routing.dealerManaged || (r.generatedFromMaintenanceId && Date.parse(row.assigned_at)<=Date.parse(r.createdAtIso)) || (!row.member_id&&!dealer) || row.owner_id===who.accountId))continue;
    const when=new Date(row.assigned_at).toISOString();
    const title=assignment?'Maintenance assigned to you':r.computedStatus==='due_soon'?'Maintenance due soon':r.computedStatus==='due'?'Maintenance due now':'Maintenance overdue';
    const params=new URLSearchParams({assetId:r.assetId});
    if(row.member_id)params.set('desktopMembershipId',row.member_id);
    events.push({id:`schedule:${r.id}:${when}:${r.computedStatus}${!assignment&&r.reminderRevision?':'+r.reminderRevision:''}`,category:'maintenance',title,
      body:r.assetTitle+' · '+(r.maintenanceType==='checkup'?'Check-up':'Service'),createdAtIso:when,reminder:!assignment,
      href:dealer?'/tracking':'/maintenance?'+params});
  }
  return events;
}
