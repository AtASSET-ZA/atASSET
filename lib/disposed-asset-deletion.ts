import { preserveFinancialHistory } from './financial-asset-history';
import { assetDocumentColumns, assetPhotoColumns } from './asset-register-attachment-columns';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { listInternalAssetRegisterUploadIds } from './asset-register-uploads';

type DeleteTarget = {owner: string; asset: string; version: string};
const catalogs = ['asset_register_uploads', 'asset_register_bucket_uploads'] as const;

async function exclusiveFiles(client: PoolClient, owner: string, asset: string) {
  // Old registers may have different attachment columns, including more than one alias.
  // Use the same fields for finding deletion candidates and protecting other assets' files.
  const supported = [...assetPhotoColumns, ...assetDocumentColumns];
  const schema = await client.query<{column_name:string}>(`SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='asset_register_items' AND column_name=ANY($1::text[])`, [supported]);
  const existing = new Set(schema.rows.map(row => row.column_name));
  const columns = supported.filter(column => existing.has(column));
  const item = await client.query(`SELECT ${['id', ...columns].join(', ')} FROM public.asset_register_items WHERE id=$1 AND user_id=$2`, [asset,owner]);
  const invoices = await client.query('SELECT upload_url,upload_id FROM asset_invoice_documents WHERE asset_register_item_id=$1 AND user_id=$2', [asset,owner]);
  const accounting = await client.query('SELECT upload_url,upload_id FROM asset_accountant_documents WHERE asset_register_item_id=$1 AND owner_user_id=$2', [asset,owner]);
  const attachments = [...invoices.rows, ...accounting.rows];
  const scans = await client.query('SELECT photo_urls FROM asset_scan_events WHERE asset_id=$1', [asset]);
  const urls = (value: unknown): string[] => {
    if (typeof value === 'string') {
      if (value.trimStart().startsWith('[')) {
        try { return urls(JSON.parse(value)); } catch { return []; }
      }
      return [value];
    }
    return Array.isArray(value) ? value.flatMap(entry => typeof entry === 'string' ? entry : entry?.url ?? []) : [];
  };
  const ids = [...new Set([...listInternalAssetRegisterUploadIds([
    ...columns.flatMap(column => urls(item.rows[0]?.[column])),
    ...scans.rows.flatMap(row => urls(row.photo_urls)), ...attachments.flatMap(row => urls(row.upload_url)),
  ]), ...attachments.map(row => row.upload_id).filter(Boolean)])];
  const files: {catalog: typeof catalogs[number]; id: string; name: string}[] = [];
  if (!ids.length) return files;
  const referencedByAsset = columns.map(column => `strpos(a.${column}::text,u.id::text)>0`).join(' OR ') || 'false';
  for (const catalog of catalogs) {
    const exists = await client.query('SELECT to_regclass($1) IS NOT NULL AS present', ['public.'+catalog]);
    if (!exists.rows[0].present) continue;
    const result = await client.query<{id:string; name:string}>(`SELECT u.id::text, u.file_name AS name FROM public.${catalog} u
      WHERE u.user_id=$1 AND u.id::text=ANY($3::text[])
        AND NOT EXISTS (SELECT 1 FROM account_documents d WHERE d.upload_id=u.id::text)
        AND NOT EXISTS (SELECT 1 FROM document_capture_files f WHERE f.promoted_upload_id=u.id::text)
        AND NOT EXISTS (SELECT 1 FROM fuel_slips f WHERE f.upload_id=u.id::text)
        AND NOT EXISTS (SELECT 1 FROM asset_invoice_documents i WHERE
          (i.upload_id=u.id::text OR strpos(i.upload_url,u.id::text)>0))
        AND NOT EXISTS (SELECT 1 FROM asset_accountant_documents i WHERE i.asset_register_item_id<>$2 AND i.upload_id=u.id::text)
        AND NOT EXISTS (SELECT 1 FROM asset_scan_events s WHERE s.asset_id<>$2 AND strpos(s.photo_urls::text,u.id::text)>0)
        AND NOT EXISTS (SELECT 1 FROM asset_register_items a WHERE a.id<>$2 AND
          (${referencedByAsset}))
      ORDER BY u.id FOR UPDATE OF u`, [owner,asset,ids]);
    for (const row of result.rows) files.push({...row,catalog});
  }
  return files;
}

/** Called with the current disposal event and its still-owned asset locked in one transaction. */
export async function disposedAssetDeletion(client: PoolClient, target: DeleteTarget, confirmation?: string) {
  const {owner,asset,version} = target;
  const files = await exclusiveFiles(client,owner,asset);
  const counts = await client.query<{expenses:number; maintenance:number; vault:number}>(`SELECT
    (SELECT count(*)::int FROM asset_invoices WHERE user_id=$1 AND asset_register_item_id=$2::uuid) AS expenses,
    (SELECT count(*)::int FROM asset_maintenance_records WHERE user_id=$1 AND asset_register_item_id=$2::uuid) AS maintenance,
    (SELECT count(*)::int FROM account_document_asset_links l JOIN account_documents d ON d.id=l.document_id
      WHERE d.user_id=$1 AND l.asset_id=$2::text) AS vault`, [owner,asset]);
  const preview = {...counts.rows[0], files:files.map(f => f.name || f.id),
    confirmation:createHash('sha256').update(JSON.stringify([target,files,counts.rows[0]])).digest('hex')};
  if (confirmation === undefined || confirmation !== preview.confirmation) return {preview,deleted:false};

  await client.query(`UPDATE document_capture_requests SET asset_register_item_id=NULL
    WHERE owner_user_id=$1 AND asset_register_item_id=$2`,[owner,asset]);
  await preserveFinancialHistory(client,owner,asset);
  for (const table of ['asset_finance_agreement_assets','asset_accounting_value_snapshots','asset_recurring_commitment_assets','asset_accounting_review_items']) {
    await client.query(`DELETE FROM public.${table} WHERE owner_user_id=$1 AND asset_register_item_id=$2`,[owner,asset]);
  }
  await client.query(`DELETE FROM account_document_asset_links l USING account_documents d
    WHERE d.id=l.document_id AND d.user_id=$1 AND l.asset_id=$2`,[owner,asset]);
  await client.query('DELETE FROM asset_scan_events WHERE asset_id=$1',[asset]);
  // Claimed receipts can belong to an earlier sale, even when an owner reacquires the same asset.
  await client.query(`DELETE FROM asset_lifecycle_events WHERE owner_user_id=$1 AND asset_register_item_id=$2
    AND (transfer_status IS DISTINCT FROM 'claimed' OR asset_snapshot_json->>'sellerCopy'='true')`,[owner,asset]);
  const deleted = await client.query(`DELETE FROM asset_register_items WHERE id=$2 AND user_id=$1
    AND lifecycle_state IN ('disposed','transfer_pending') RETURNING id`,[owner,asset]);
  if (!deleted.rows.length) throw new Error('Asset ownership changed during deletion.');
  // Cascades remove the asset's maintenance, group and paperwork rows first.
  await client.query('DELETE FROM asset_leads WHERE owner_user_id=$1 AND asset_register_item_id=$2',[owner,asset]);
  for (const catalog of catalogs) {
    const ids = files.filter(file=>file.catalog===catalog).map(file=>file.id);
    if (ids.length) await client.query(`DELETE FROM public.${catalog} WHERE user_id=$1 AND id::text=ANY($2::text[])`,[owner,ids]);
  }
  return {preview,deleted:true};
}
