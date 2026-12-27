import {getDb} from './db';
import type {LifetimeData} from './disposal-report';
import type {DisposalSummary} from './disposal-summary';
import {ensureAccountDocumentTables} from './account-documents';
import {ensureMyInvoiceTables} from './my-invoices';

export async function countEvidence(owner:string, rows:DisposalSummary[]) {
  if (!rows.length) return;
  await ensureAccountDocumentTables();
  const result = await getDb().query<{event:string; count:number}>(`
    SELECT e.id AS event, count(DISTINCT d.id)::int AS count
    FROM asset_lifecycle_events e JOIN account_documents d ON d.user_id=e.owner_user_id
      AND d.deleted_at IS NULL AND (d.disposal_event_id=e.id OR d.id::text=e.source_document_reference)
    WHERE e.owner_user_id=$1 AND e.id=ANY($2::uuid[]) GROUP BY e.id`,[owner,rows.map(row=>row.eventId)]);
  const counts = new Map(result.rows.map(r=>[r.event,r.count]));
  for (const row of rows) row.documentCount=counts.get(row.eventId) ?? 0;
}

export async function lifetimeData(owner:string, ids:string[]) {
  await Promise.all([ensureMyInvoiceTables(),ensureAccountDocumentTables()]);
  // Never read the buyer's live asset, readings or invoices for a claimed receipt.
  const result = await getDb().query<LifetimeData>(`
    SELECT e.id AS "eventId",
      jsonb_strip_nulls(jsonb_build_object(
        'idealValueExVat',s->'idealValueExVat',
        'value',s->'value','replacement',s->'replacementPriceExVat','meter',s->'meter','financed',s->'isFinanced',
        'condition',h->'condition','insured',h->'insured','insuredValue',h->'insuredValue','insurer',h->'insurer',
        'outstanding',h->'outstanding','balanceDate',h->'balanceDate','recordedFor',h->'recordedFor',
        'photos',jsonb_array_length(h->'photos'),'documents', CASE WHEN jsonb_typeof(h->'documents')='array' OR jsonb_typeof(h->'vault')='array' THEN (
          SELECT count(DISTINCT file_key) FROM (
            SELECT coalesce(nullif(doc->>'uploadId',''), substring(doc->>'url' from '/api/asset-register/uploads/([^/?#]+)'),
              nullif(doc->>'url',''), 'asset:'||position_id) AS file_key
            FROM jsonb_array_elements(nullif(h->'documents','null'::jsonb)) WITH ORDINALITY AS direct(doc,position_id)
            UNION ALL
            SELECT coalesce(nullif(doc->>'upload_id',''),doc->>'id','vault:'||position_id)
            FROM jsonb_array_elements(nullif(h->'vault','null'::jsonb)) WITH ORDINALITY AS vault(doc,position_id)
            WHERE NOT EXISTS (SELECT 1 FROM account_documents d WHERE d.user_id=e.owner_user_id
              AND d.id::text=doc->>'id' AND (d.disposal_event_id IS NOT NULL OR d.id::text=e.source_document_reference))
          ) files
        ) END,
        'disposalDocuments',(SELECT count(*) FROM account_documents d WHERE d.user_id=e.owner_user_id
          AND d.deleted_at IS NULL AND (d.disposal_event_id=e.id OR d.id::text=e.source_document_reference)),
        'maintenance',jsonb_array_length(h->'maintenance'),'expenses',jsonb_array_length(h->'expenses')
      )) AS facts, a.amount_ex_vat::float8 AS purchase, a.effective_date::text AS acquired,
      CASE WHEN a.asset_snapshot_json#>>'{meter,metric}' = e.asset_snapshot_json#>>'{meter,metric}'
        AND e.asset_snapshot_json#>>'{meter,metric}' IN ('km','hours')
        AND coalesce(a.asset_snapshot_json#>>'{meter,estimated}','false')='false'
        AND coalesce(e.asset_snapshot_json#>>'{meter,estimated}','false')='false'
        THEN e.asset_snapshot_json#>>'{meter,metric}' END AS unit,
      a.asset_snapshot_json#>'{meter,value}' AS opening, e.asset_snapshot_json#>'{meter,value}' AS closing,
      coalesce(t.costs,'{}') AS costs, coalesce(t.undated,0)::int AS undated
    FROM asset_lifecycle_events e
    CROSS JOIN LATERAL (SELECT e.asset_snapshot_json AS s,e.asset_snapshot_json->'history' AS h) snap
    LEFT JOIN LATERAL (
      SELECT * FROM asset_lifecycle_events x WHERE x.owner_user_id=$1
        AND x.asset_register_item_id=e.asset_register_item_id AND x.event_type IN ('acquired','existing_added')
        AND x.effective_date<=e.effective_date AND x.created_at<=e.created_at
      ORDER BY x.created_at DESC LIMIT 1
    ) a ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_object_agg(category,total) AS costs, sum(missing) AS undated FROM (
        SELECT CASE WHEN source='fuel_slip' THEN 'fuel' ELSE coalesce(cost_category,'other') END AS category,
          sum(CASE WHEN invoice_date IS NULL THEN 0 ELSE coalesce(subtotal_ex_vat,total_inc_vat-coalesce(vat_amount,0)) END) AS total,
          count(*) FILTER (WHERE invoice_date IS NULL) AS missing
        FROM asset_invoices WHERE user_id=$1 AND asset_register_item_id=e.asset_register_item_id
          AND (created_by_dealer_user_id IS NULL OR owner_storage_status IN ('owner','approved'))
          AND (invoice_date IS NULL OR (invoice_date<=e.effective_date AND (a.effective_date IS NULL OR invoice_date>=a.effective_date)))
        GROUP BY 1
      ) c
    ) t ON true
    WHERE e.owner_user_id=$1 AND e.id=ANY($2::uuid[]) AND e.event_type='disposed'`,[owner,ids]);
  return result.rows;
}
