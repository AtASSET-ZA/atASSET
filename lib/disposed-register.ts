import { getDb } from './db';
import { ensureAssetLifecycleSchema } from './asset-lifecycle';
import { getAssetRegisterItemsByRefs } from './asset-register-db';
import type { DisposalSummary } from './disposal-summary';

const summaryColumns = `e.id AS "eventId", e.disposal_group_name AS "groupName", e.disposal_group_details AS "groupDetails", e.xmin::text AS version, coalesce(e.aim4price_outcome_influence,e.aim4price_sale_influence) AS influence,
  e.transfer_status AS "transferStatus", e.reason, e.effective_date::text AS day,
  e.asset_snapshot_json->'idealValueExVat' AS "idealValueExVat",
  coalesce(e.asset_snapshot_json->>'family',e.asset_snapshot_json->>'kind') AS "snapshotType",
  e.amount_ex_vat::float8 AS amount, coalesce(e.note,'') AS note,
  coalesce(e.source_document_reference,'') AS "documentId", coalesce(e.transfer_status='pending',false) AS "pendingTransfer"`;

const heldDisposalsFrom = `FROM asset_register_items a
  JOIN asset_lifecycle_events e ON e.asset_register_item_id=a.id AND e.owner_user_id=a.user_id
  WHERE a.user_id=$1 AND a.lifecycle_state IN ('disposed','transfer_pending') AND e.event_type='disposed'`;

const claimedDisposalsFrom = `FROM asset_lifecycle_events e
  WHERE e.owner_user_id=$1 AND e.event_type='disposed' AND e.transfer_status='claimed'`;

// Older registers follow the existing primary business / secondary client convention.
export async function disposedRegisterOptions(owner: string) {
  await ensureAssetLifecycleSchema();
  const result = await getDb().query<{id:string; name:string; kind:'business'|'client'; count:number}>(`
    WITH entries AS (
      SELECT DISTINCT a.id, a.register_id ${heldDisposalsFrom}
      UNION ALL
      SELECT e.id, e.register_id ${claimedDisposalsFrom}
    )
    SELECT r.id, r.business_name AS name,
           coalesce(r.register_kind, CASE WHEN r.is_primary THEN 'business' ELSE 'client' END) AS kind,
           count(entries.id)::int AS count
    FROM asset_registers r LEFT JOIN entries ON entries.register_id=r.id
    WHERE r.user_id=$1
    GROUP BY r.id ORDER BY r.is_primary DESC, lower(r.business_name), r.id
  `, [owner]);
  return result.rows;
}

export async function countDisposedRegisterEntries(owner: string): Promise<number> {
  await ensureAssetLifecycleSchema();
  const result = await getDb().query<{ count: number }>(`
    SELECT ((SELECT count(DISTINCT a.id) ${heldDisposalsFrom}) +
            (SELECT count(*) ${claimedDisposalsFrom}))::int AS count
  `, [owner]);
  return result.rows[0].count;
}

export async function listDisposedRegister(owner: string, registerId: string | null) {
  await ensureAssetLifecycleSchema();
  const result = await getDb().query<DisposalSummary & {assetId:string;hasIdealSnapshot:boolean}>(`SELECT DISTINCT ON (a.id)
    a.id AS "assetId", e.asset_snapshot_json ? 'idealValueExVat' AS "hasIdealSnapshot", ${summaryColumns}
    ${heldDisposalsFrom}
      AND ($2::uuid IS NULL OR a.register_id=$2::uuid)
    ORDER BY a.id,e.created_at DESC,e.id DESC`, [owner, registerId]);
  const summaries = new Map(result.rows.map(row => [row.assetId,row]));
  const items = await getAssetRegisterItemsByRefs(result.rows.map(row => ({userId:owner,assetId:row.assetId})));
  return items.map(item => {
    const {hasIdealSnapshot, ...disposal} = summaries.get(item.id)!;
    // Earlier disposals only kept the ideal value on the owner's asset.
    if (!hasIdealSnapshot) disposal.idealValueExVat = item.aim4priceValueExVat;
    return {...item, disposal};
  }).sort((a,b)=>b.disposal.day.localeCompare(a.disposal.day));
}

/** After a claim the buyer owns the live row. Only read the seller's retained facts. */
export async function transferredDisposals(owner:string, registerId:string|null) {
  const result=await getDb().query<DisposalSummary & {assetId:string;title:string;serial:string}>(`SELECT ${summaryColumns},
    e.asset_register_item_id AS "assetId",e.asset_snapshot_json->>'title' AS title,e.asset_snapshot_json->>'serialNumber' AS serial
    ${claimedDisposalsFrom}
    AND ($2::uuid IS NULL OR e.register_id=$2::uuid) ORDER BY e.effective_date DESC,e.created_at DESC`,[owner,registerId]);
  return result.rows;
}
