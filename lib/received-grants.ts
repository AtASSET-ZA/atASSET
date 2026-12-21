import type {PoolClient} from 'pg';
import type {PermissionSelection} from './asset-permissions';
import {getDb} from './db';
import {ensureGuestLeadSchema} from './guest-lead-schema';
import {ensurePartnerAccessTables} from './partner-access';
import {ensureAssetRegisterTables} from './asset-registers';
import {ensureSharingFoundation} from './sharing-foundation';

export type ShareViewer = {id:string; email:string};
export type Grant = {
  owner_id:string; source:string; asset_id:string; sent_at:Date; enabled:boolean;
  password_hash:string|null; viewed:boolean; sender:string; title:string; serial:string; message:string;
  settings:(Record<string,unknown> & {permissionSelection?:PermissionSelection})|null; lead:boolean; batch:string|null;
};

// Include withdrawn invitations when ranking. Withdrawing the newest invitation must
// never reactivate an older grant. A bearer link belongs to this recipient only
// once opened, or while resolving that exact link during an authorised first visit.
export const invitationSql = `
WITH links AS (
  SELECT s.*, EXISTS (SELECT 1 FROM sharing_usage_events e WHERE e.account_id=$1 AND e.token=s.token
    AND e.metric='enquiry_opened') AS opened FROM asset_share_links s
  WHERE s.user_id<>$1 AND ($3::text IS NULL OR s.user_id=$3)
), deliveries AS (
  SELECT s.user_id AS owner_id,s.token AS source,id.asset_id,s.created_at AS sent_at,
    s.revoked_at IS NULL AND NOT ($1=ANY(s.removed_recipient_ids)) AND NOT coalesce(v.dismissed,false)
      AND (s.umbrella_id IS NULL OR EXISTS (SELECT 1 FROM asset_group_members m WHERE m.group_id=s.umbrella_id AND m.asset_id=id.asset_id)) AS enabled,
    s.password_hash,s.opened OR v.asset_id IS NOT NULL AS viewed,s.lead_details->>'replyName' AS sender,
    s.lead_details->>'request' AS message,s.lead_details AS settings,false AS lead,NULL::text AS batch,coalesce((to_jsonb(s)->>'disposed')::boolean,false) AS disposed
  FROM links s CROSS JOIN LATERAL (
    SELECT unnest(s.asset_ids) AS asset_id UNION SELECT m.asset_id FROM asset_group_members m WHERE m.group_id=s.umbrella_id
  ) id LEFT JOIN shared_asset_views v ON v.account_id=$1 AND v.token=s.token AND v.asset_id=id.asset_id
  WHERE (coalesce(s.lead_details->>'recipientUserId','')='' OR s.lead_details->>'recipientUserId'=$1)
    AND (lower(nullif(s.lead_details->>'recipientEmail',''))=lower($2) OR
      (coalesce(s.lead_details->>'recipientEmail','')='' AND (s.opened OR s.token=$4)))
  UNION ALL
  SELECT l.owner_user_id,l.id::text,member.asset_id,l.created_at,l.included_sections_json->>'recipientRemovedAt' IS NULL,
    NULL,l.viewed_at IS NOT NULL OR l.status<>'sent',l.owner_contact_name,l.owner_message,
    jsonb_build_object('maintenanceTrackingEnabled',l.included_sections_json->'maintenanceTrackingEnabled',
      'registerShare',jsonb_typeof(r.snapshot->'assets')='array' AND coalesce(r.snapshot->>'snapshotType','') <> 'asset_group' AND coalesce(r.snapshot->>'groupId','')='',
      'audience',CASE l.lead_type WHEN 'license_renewal' THEN 'Licence renewal partner' WHEN 'insurance' THEN 'Insurer'
        WHEN 'finance' THEN 'Financier' ELSE 'Dealer' END),true,
    l.included_sections_json #>> '{assetGroupShare,batchId}',false
  FROM asset_leads l
  CROSS JOIN LATERAL (SELECT coalesce(l.included_sections_json->'registerSnapshot',l.asset_snapshot_json->'registerSnapshot') AS snapshot) r
  CROSS JOIN LATERAL (
    SELECT l.asset_register_item_id AS asset_id WHERE jsonb_typeof(r.snapshot->'assets') IS DISTINCT FROM 'array'
    UNION ALL
    SELECT DISTINCT CASE WHEN m->>'id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN (m->>'id')::uuid END
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.snapshot->'assets')='array' THEN r.snapshot->'assets' ELSE '[]'::jsonb END) m
  ) member
  WHERE l.partner_user_id=$1 AND l.owner_user_id<>$1 AND ($3::text IS NULL OR l.owner_user_id=$3)
)
SELECT d.*,coalesce(nullif(p.business_name,''),nullif(d.sender,''),to_jsonb(p)->>'display_name','Asset owner') AS sender,
  coalesce(nullif(to_jsonb(a)->>'title',''),nullif(to_jsonb(a)->>'name',''),to_jsonb(a)->>'model_name','Shared asset') AS title,
  coalesce(to_jsonb(a)->>'serial_number','') AS serial FROM deliveries d JOIN asset_register_items a ON a.id=d.asset_id AND a.user_id=d.owner_id
  AND CASE WHEN d.disposed THEN to_jsonb(a)->>'lifecycle_state' IN ('disposed','transfer_pending') ELSE coalesce(to_jsonb(a)->>'lifecycle_state','active')='active' END
LEFT JOIN account_profiles p ON p.user_id=d.owner_id
WHERE EXISTS (SELECT 1 FROM account_profiles recipient WHERE recipient.user_id=$1 AND recipient.account_type <> 'owner')
  AND ($5::uuid[] IS NULL OR d.asset_id=ANY($5))
ORDER BY d.sent_at DESC,d.source DESC,d.asset_id`;

export async function ensureReceivedGrantSchema() {
  await Promise.all([ensureGuestLeadSchema(),ensurePartnerAccessTables(),ensureSharingFoundation(),ensureAssetRegisterTables()]);
}

export async function receivedGrants(viewer:ShareViewer, owner?:string, presented?:string, ids?:string[], client?:Pick<PoolClient,'query'>) {
  await ensureReceivedGrantSchema();
  return (await (client || getDb()).query<Grant>(invitationSql,[viewer.id,viewer.email,owner ?? null,presented ?? null,ids ?? null])).rows;
}

export function latestGrants(history:Grant[]) {
  const current = new Map<string,Grant>();
  for (const grant of history) if (!current.has(grant.asset_id)) current.set(grant.asset_id,grant);
  return current;
}

export async function currentSourceAssets(viewer:ShareViewer,owner:string,source:string,ids:string[],client?:Pick<PoolClient,'query'>) {
  const latest = latestGrants(await receivedGrants(viewer,owner,source,ids,client));
  return ids.filter(id => latest.get(id)?.source===source && latest.get(id)?.enabled);
}

// Apply the same projection to legacy lead snapshots before they reach a client,
// including multi-asset snapshots with a different latest invitation for each member.
export async function leadScope(account:string, ids?:string[]) {
  const user=(await getDb().query<ShareViewer>('SELECT id,email FROM "user" WHERE id=$1',[account])).rows[0];
  const scope:Record<string,string[]>={};
  if(!user)return scope;
  for(const g of latestGrants(await receivedGrants(user,undefined,undefined,ids)).values()){
    if(g.lead && g.enabled)(scope[g.source]??=[]).push(g.asset_id);
  }
  return scope;
}

// Tracking is keyed by owner, business and asset. Resolve the current invitation
// before withdrawing it so an older link cannot cancel a newer arrangement.
export async function revokeWithTracking<T>(
  owner:string, token:string, recipient:string|null, revoke:(client:PoolClient)=>Promise<T>
):Promise<T> {
  await ensureReceivedGrantSchema();
  const client=await getDb().connect();
  try {
    await client.query('BEGIN');
    const link=await client.query(`SELECT to_regclass('public.dealer_maintenance_access') IS NOT NULL AS tracking
      FROM asset_share_links WHERE user_id=$1 AND token=$2 AND revoked_at IS NULL FOR UPDATE`,[owner,token]);
    if (!link.rows[0]?.tracking) {
      const result=await revoke(client);
      await client.query('COMMIT');
      return result;
    }
    const candidates=await client.query<ShareViewer & {asset_id:string}>(`
      SELECT u.id,u.email,a.asset_register_item_id AS asset_id
      FROM asset_share_links s JOIN dealer_maintenance_access a ON a.owner_user_id=s.user_id
      JOIN "user" u ON u.id=a.dealer_user_id
      WHERE s.user_id=$1 AND s.token=$2 AND s.revoked_at IS NULL AND a.is_active
        AND (a.asset_register_item_id=ANY(s.asset_ids) OR EXISTS (
          SELECT 1 FROM asset_group_members m WHERE m.group_id=s.umbrella_id AND m.asset_id=a.asset_register_item_id))
        AND ($3::text IS NULL OR u.id=$3)
        AND (s.lead_details->>'recipientUserId'=u.id OR lower(nullif(s.lead_details->>'recipientEmail',''))=lower(u.email)
          OR EXISTS (SELECT 1 FROM asset_share_openings o WHERE o.token=s.token AND o.account_id=u.id)
          OR EXISTS (SELECT 1 FROM sharing_usage_events e WHERE e.token=s.token AND e.account_id=u.id AND e.metric='enquiry_opened'))
      ORDER BY u.id,a.asset_register_item_id FOR UPDATE OF a`,[owner,token,recipient]);
    const businesses=new Map<string,ShareViewer & {assets:string[]}>();
    for(const row of candidates.rows) {
      const business=businesses.get(row.id) ?? {id:row.id,email:row.email,assets:[] as string[]};
      business.assets.push(row.asset_id);
      businesses.set(row.id,business);
    }
    for(const business of businesses.values()) {
      business.assets=await currentSourceAssets(business,owner,token,business.assets,client);
    }
    const result=await revoke(client);
    for(const {id,assets} of businesses.values()) {
      if(!result || !assets.length) continue;
      await client.query(`UPDATE dealer_maintenance_access SET is_active=false,revoked_at=now(),updated_at=now()
        WHERE owner_user_id=$1 AND dealer_user_id=$2 AND asset_register_item_id=ANY($3::uuid[]) AND is_active`,
        [owner,id,assets]);
      // Removing one recipient is permanent for this link. A later whole-link
      // restore must never reinstate that recipient.
      if (recipient===null) {
        await client.query(`INSERT INTO share_tracking_restores(token,access_id,revoked_at,assignments)
          SELECT $4,a.id,a.revoked_at,coalesce((
            SELECT jsonb_agg(jsonb_build_object('record_id',m.id,'assigned_name',m.assigned_name,
              'routing',r.routing,'assigned_at',r.assigned_at,'updated_at',m.updated_at))
            FROM maintenance_schedule_routes r JOIN asset_maintenance_records m ON m.id=r.record_id
            WHERE r.owner_id=$1 AND r.asset_id=a.asset_register_item_id AND m.user_id=r.owner_id
              AND m.asset_register_item_id=r.asset_id AND m.status='upcoming'
              AND r.routing->>'manager'='dealer' AND r.routing->>'dealerId'=$2
          ),'[]'::jsonb)
          FROM dealer_maintenance_access a WHERE a.owner_user_id=$1 AND a.dealer_user_id=$2
            AND a.asset_register_item_id=ANY($3::uuid[]) AND a.revoked_at=now() AND NOT a.is_active`,
          [owner,id,assets,token]);
      }
      // Deleting the route cascades to queued assignment emails. Keep the
      // owner's schedule, recurrence and completed service history intact.
      await client.query(`WITH detached AS (
        DELETE FROM maintenance_schedule_routes r USING asset_maintenance_records m
        WHERE r.owner_id=$1 AND r.routing->>'dealerId'=$2 AND r.asset_id=ANY($3::uuid[])
          AND r.routing->>'manager'='dealer' AND m.id=r.record_id AND m.user_id=r.owner_id
          AND m.asset_register_item_id=r.asset_id AND m.status='upcoming' RETURNING r.record_id
      ) UPDATE asset_maintenance_records SET assigned_name=NULL
        WHERE id IN (SELECT record_id FROM detached) AND status='upcoming'`,[owner,id,assets]);
    }
    await client.query('COMMIT');
    return result;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Reactivate only the unchanged access rows suspended by this exact link.
// The rows retain their original permission flags while suspended.
export async function restoreWithTracking(owner:string,token:string,restore:(client:PoolClient)=>Promise<boolean>) {
  await ensureReceivedGrantSchema();
  const client=await getDb().connect();
  try {
    await client.query('BEGIN');
    const link=await client.query(`SELECT revoked_at::text AS stamp FROM asset_share_links
      WHERE user_id=$1 AND token=$2 AND revoked_at IS NOT NULL FOR UPDATE`,[owner,token]);
    if (!link.rows.length || !await restore(client)) {
      await client.query('ROLLBACK');
      return false;
    }
    const saved=await client.query('SELECT 1 FROM share_tracking_restores WHERE token=$1 LIMIT 1',[token]);
    if (saved.rows.length) {
      const candidates=await client.query<ShareViewer & {assets:string[]}>(`
        SELECT u.id,u.email,array_agg(a.asset_register_item_id) AS assets
        FROM share_tracking_restores s JOIN dealer_maintenance_access a ON a.id=s.access_id
        JOIN "user" u ON u.id=a.dealer_user_id
        WHERE s.token=$1 AND s.revoked_at=$2::timestamptz AND a.owner_user_id=$3
          AND NOT a.is_active AND a.revoked_at=s.revoked_at AND a.updated_at=s.revoked_at
        GROUP BY u.id,u.email ORDER BY u.id`,[token,link.rows[0].stamp,owner]);
      for(const business of candidates.rows) {
        const ids=await currentSourceAssets(business,owner,token,business.assets,client);
        if (!ids.length) continue;
        await client.query(`WITH resumed AS (
          UPDATE dealer_maintenance_access a SET is_active=true,revoked_at=NULL,updated_at=now()
          FROM share_tracking_restores s WHERE s.token=$1 AND s.revoked_at=$2::timestamptz
            AND a.id=s.access_id AND a.owner_user_id=$3 AND a.dealer_user_id=$4
            AND a.asset_register_item_id=ANY($5::uuid[]) AND NOT a.is_active
            AND a.revoked_at=s.revoked_at AND a.updated_at=s.revoked_at
          RETURNING a.asset_register_item_id,s.assignments
        ), eligible AS MATERIALIZED (
          SELECT m.id,m.asset_register_item_id,x.assigned_name,x.routing,x.assigned_at
          FROM resumed a CROSS JOIN LATERAL jsonb_to_recordset(a.assignments)
            AS x(record_id uuid,assigned_name text,routing jsonb,assigned_at timestamptz,updated_at timestamptz)
          JOIN asset_maintenance_records m ON m.id=x.record_id AND m.asset_register_item_id=a.asset_register_item_id
          WHERE m.user_id=$3 AND m.status='upcoming' AND m.assigned_name IS NULL
            AND m.assigned_field_manager_id IS NULL AND m.updated_at IS NOT DISTINCT FROM x.updated_at
            AND x.routing->>'dealerId'=$4 AND x.routing->>'manager'='dealer'
          ORDER BY m.id FOR UPDATE OF m
        ), restored AS (
          INSERT INTO maintenance_schedule_routes(record_id,owner_id,asset_id,routing,assigned_at)
          SELECT id,$3,asset_register_item_id,routing,assigned_at FROM eligible
          ON CONFLICT(record_id) DO NOTHING RETURNING record_id
        )
        UPDATE asset_maintenance_records m SET assigned_name=e.assigned_name
          FROM eligible e JOIN restored r ON r.record_id=e.id WHERE m.id=e.id`,
          [token,link.rows[0].stamp,owner,business.id,ids]);
      }
      await client.query('DELETE FROM share_tracking_restores WHERE token=$1',[token]);
    }
    await client.query('COMMIT');
    return true;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
