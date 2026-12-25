import {getDb} from './db';
import {ensureAssetMaintenanceTables} from './asset-maintenance';
import {trackingEmailPermission} from './maintenance-email-access';
import {respond, type WorkshopJob} from './workshop-job';
import {randomUUID} from 'node:crypto';

export async function workshopReply(user:string,id:string,body:Record<string,unknown>,dealer?:{access:string;staff?:string}){
  await ensureAssetMaintenanceTables();
  const db=await getDb().connect();
  let committed=false;
  try {
    await db.query('BEGIN');
    const row=(await db.query(`SELECT r.*, m.status FROM asset_maintenance_records m
      JOIN maintenance_schedule_routes r ON r.record_id=m.id AND r.owner_id=m.user_id AND r.asset_id=m.asset_register_item_id
      JOIN asset_register_items a ON a.id=r.asset_id AND a.user_id=r.owner_id
      WHERE m.id=$1 AND m.status='upcoming' AND r.routing->>'manager'='dealer'
      AND coalesce(to_jsonb(a)->>'lifecycle_state','active')='active'
      AND (CASE WHEN $2 THEN r.routing->>'dealerId' ELSE r.owner_id END)=$3
      FOR UPDATE OF m,r`,[id,!!dealer,user])).rows[0];
    if(!row)return false;
    if(dealer){
      if(dealer.staff && row.routing.dealerStaffId && row.routing.dealerStaffId!==dealer.staff)return false;
      if(row.routing.shareToken){
        if(!await trackingEmailPermission(row.owner_id,row.asset_id,user,'reminder',false,db,row.routing.shareToken))return false;
      } else {
        const access=await db.query(`SELECT id FROM dealer_maintenance_access WHERE id=$1 AND dealer_user_id=$2 AND owner_user_id=$3
          AND asset_register_item_id=$4 AND is_active AND (can_create_maintenance_schedules OR can_view_maintenance_reports) FOR SHARE`,
          [dealer.access,user,row.owner_id,row.asset_id]);
        if(!access.rowCount)return false;
      }
    }
    const current:WorkshopJob={status:'Scheduled',...row.workshop_job,version:row.job_version};
    const next=respond(current,body,!dealer);
    if(!next)return false;
    const version=randomUUID();
    await db.query('UPDATE maintenance_schedule_routes SET workshop_job=$2, job_version=$3 WHERE record_id=$1',
      [id,{...next,changed:new Date().toISOString(),version},version]);
    await db.query('COMMIT');
    committed=true;return true;
  } finally {try {if(!committed)await db.query('ROLLBACK');} finally {db.release();}}
}
