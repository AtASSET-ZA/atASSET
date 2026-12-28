import type {PoolClient} from 'pg';
import {createManualAssetRegisterItem} from './asset-register-db';
import {getAssetRegisterForUser} from './asset-registers';
import {listInternalAssetRegisterUploadIds} from './asset-register-uploads';

// Older transfers moved the live row to the buyer. Only use the locked seller
// receipt, never the other account's asset or attachments.
export async function retainSellerSnapshot(client:PoolClient, owner:string, event:import('pg').QueryResultRow) {
  const snapshot=event.asset_snapshot_json ?? {};
  const register=await getAssetRegisterForUser(owner,event.register_id);
  if (!register) throw Error('ASSET_REGISTER_NOT_FOUND');
  const history=snapshot.history ?? {};
  const oldId=event.asset_id;
  const ownedIds=new Set<string>();
  for (const table of ['asset_register_uploads','asset_register_bucket_uploads']) {
    if (!(await client.query('SELECT to_regclass($1) AS present',['public.'+table])).rows[0].present) continue;
    const files=await client.query(`SELECT id::text FROM public.${table} WHERE user_id=$1 AND id::text=ANY($2::text[])`,
      [owner,history.uploadIds ?? []]);
    for(const file of files.rows) ownedIds.add(file.id);
  }
  const keep=(url:string)=>ownedIds.has(listInternalAssetRegisterUploadIds([url])[0]);
  const asset=await createManualAssetRegisterItem(owner,{
    title:snapshot.title || 'Transferred asset',kind:snapshot.kind || 'other',value:snapshot.value ?? 0,
    serialNumber:snapshot.serialNumber,brandName:snapshot.brandName,modelName:snapshot.modelName,
    yearModel:snapshot.yearModel,condition:history.condition,replacementPriceExVat:snapshot.replacementPriceExVat,
    hours:snapshot.meter?.metric==='percentage'?null:snapshot.meter?.value,
    specsJson:{usageMetric:snapshot.meter?.metric,customAssetType:snapshot.family},
    photos:(history.photos ?? []).filter(keep),
    documents:(history.documents ?? []).filter((doc:{url:string})=>keep(doc.url)),
  },{client,register,historicalCopy:true});

  // Relink only unambiguous seller-owned records. Never move a live asset or
  // rewrite the original audit trail, even on repeat sales of the same asset.
  const single=await client.query(`SELECT 1 FROM asset_lifecycle_events
    WHERE owner_user_id=$1 AND asset_register_item_id=$2 AND id<>$3 AND event_type='disposed'
    UNION ALL SELECT 1 FROM asset_register_items WHERE user_id=$1 AND id=$2`,[owner,oldId,event.id]);
  if (!single.rows.length) {
    for(const table of ['asset_invoices','asset_invoice_documents','fuel_slips','fuel_storage_events','asset_cost_budgets','asset_cost_budget_history']) {
      if (!(await client.query('SELECT to_regclass($1) AS present',['public.'+table])).rows[0].present) continue;
      await client.query(`UPDATE public.${table} SET asset_register_item_id=$3 WHERE user_id=$1 AND asset_register_item_id=$2`,[owner,oldId,asset.id]);
    }
    await client.query(`UPDATE asset_lifecycle_events SET asset_register_item_id=$3
      WHERE owner_user_id=$1 AND asset_register_item_id=$2 AND event_type IN ('acquired','existing_added','disposal_reversed')`,[owner,oldId,asset.id]);
    await client.query(`UPDATE account_document_asset_links l SET asset_id=$3 FROM account_documents d
      WHERE d.user_id=$1 AND l.document_id=d.id AND l.asset_id=$2`,[owner,oldId,asset.id]);
  }
  for (const record of history.maintenance ?? []) {
    await client.query(`INSERT INTO asset_maintenance_records
      (user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,completed_at,completed_usage,usage_metric,completed_notes,maintenance_work)
      VALUES ($1,$2,$3,'date','done',$4,$5,$6,$7,$8,$9::jsonb)`,
      [owner,asset.id,record.maintenance_type,record.title,record.completed_at,record.completed_usage,record.usage_metric,record.completed_notes,JSON.stringify(record.maintenance_work)]);
  }
  await client.query(`UPDATE asset_lifecycle_events SET asset_register_item_id=$3,
    asset_snapshot_json=asset_snapshot_json || '{"sellerCopy":true}'::jsonb
    WHERE owner_user_id=$1 AND id=$2`,[owner,event.id,asset.id]);
  return asset.id;
}
