import type { Pool } from 'pg';

// Follow completed services back to the original schedule. Reassignment changes
// reminder recipients but never changes who created the schedule.
export async function maintenanceSchedulers(db: Pick<Pool, 'query'>, ownerId: string, ids: string[]) {
  const names = new Map<string, string>();
  if (!ids.length) return names;
  const result = await db.query<{id: string; business: string}>(`
    WITH RECURSIVE chain AS (
      SELECT id AS current_id, id, asset_register_item_id, generated_from_maintenance_id
      FROM asset_maintenance_records WHERE user_id=$1 AND id=ANY($2::uuid[])
      UNION
      SELECT c.current_id, m.id, m.asset_register_item_id, m.generated_from_maintenance_id
      FROM chain c JOIN asset_maintenance_records m ON m.id=c.generated_from_maintenance_id
        AND m.user_id=$1 AND m.asset_register_item_id=c.asset_register_item_id
    )
    SELECT c.current_id AS id,
      coalesce(nullif(trim(p.business_name),''), nullif(trim(p.display_name),''), 'Dealer or supplier') AS business
    FROM chain c
    LEFT JOIN maintenance_reminder_sources s ON s.record_id=c.id AND s.owner_id=$1 AND s.asset_id=c.asset_register_item_id
    LEFT JOIN dealer_maintenance_schedule_proposals legacy ON legacy.created_maintenance_record_id=c.id
      AND legacy.owner_user_id=$1 AND legacy.asset_register_item_id=c.asset_register_item_id AND legacy.proposal_status='approved'
    LEFT JOIN account_profiles p ON p.user_id=coalesce(s.scheduler_id,legacy.dealer_user_id)
    WHERE coalesce(s.scheduler_id,legacy.dealer_user_id) <> $1
  `, [ownerId, ids]);
  for (const row of result.rows) names.set(row.id, row.business);
  return names;
}
