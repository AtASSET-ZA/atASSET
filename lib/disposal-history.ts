import type {PoolClient} from 'pg';
import type {AssetRegisterItem} from './asset-register-db';
import {listInternalAssetRegisterUploadIds} from './asset-register-uploads';

// This stays on the seller's event. Never put private history in a transfer offer or shared asset.
export async function disposalHistory(client:PoolClient, owner:string, asset:AssetRegisterItem, day:string) {
  const {rows:[tables]} = await client.query(`SELECT
    to_regclass('public.asset_paperwork_revisions') IS NOT NULL AS paperwork,
    to_regclass('public.asset_maintenance_records') IS NOT NULL AS maintenance,
    to_regclass('public.asset_invoices') IS NOT NULL AS ledger,
    to_regclass('public.account_documents') IS NOT NULL AND
    to_regclass('public.account_document_asset_links') IS NOT NULL AS vault`);
  const params = [owner,asset.id,day];
  const paperwork = tables.paperwork ? (await client.query(`
    SELECT DISTINCT ON (section) section, answers FROM asset_paperwork_revisions
    WHERE owner_id=$1 AND asset_id=$2::uuid AND section IN ('insurance','finance')
      AND recorded_at < (($3::date+1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
    ORDER BY section,id DESC`,params)).rows : [];
  const maintenance = tables.maintenance ? (await client.query(`
    SELECT id,maintenance_type,title,completed_at,completed_usage,usage_metric,completed_notes,maintenance_work
    FROM asset_maintenance_records WHERE user_id=$1 AND asset_register_item_id=$2::uuid
      AND completed_at < (($3::date+1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
    ORDER BY completed_at DESC,id`,params)).rows : [];
  const expenses = tables.ledger ? (await client.query(`
    SELECT id,invoice_date,invoice_number,supplier_name,source,to_jsonb(i)->>'cost_category' AS category,
      coalesce(subtotal_ex_vat,total_inc_vat-coalesce(vat_amount,0)) AS amount
    FROM asset_invoices i WHERE user_id=$1 AND asset_register_item_id=$2::uuid
      AND (created_by_dealer_user_id IS NULL OR owner_storage_status IN ('owner','approved'))
      AND (invoice_date IS NULL OR invoice_date <= $3::date) ORDER BY invoice_date DESC,id`,params)).rows : [];
  const vault = tables.vault ? (await client.query(`
    SELECT d.id,d.title,d.file_name,d.upload_id FROM account_documents d
    JOIN account_document_asset_links l ON l.document_id=d.id
    WHERE d.user_id=$1 AND l.asset_id::text=$2 AND d.deleted_at IS NULL AND d.disposal_event_id IS NULL`,[owner,asset.id])).rows : [];
  const answers = Object.fromEntries(paperwork.map(row=>[row.section,row.answers]));
  const specs = asset.specsJson ?? {};
  return {
    recordedFor:day, condition:asset.condition, insured:asset.isInsured,
    insuredValue:answers.insurance?.insuredValueExVat ?? asset.insuredValueExVat,
    insurer:answers.insurance?.insuranceInsurerName ?? specs.insuranceInsurerName,
    outstanding:answers.finance?.financeCurrentOutstandingExVat ?? specs.financeCurrentOutstandingExVat,
    balanceDate:answers.finance?.balanceDate ?? specs.balanceDate,
    paperwork:answers, maintenance, expenses, vault, photos:asset.photos, documents:asset.documents,
    uploadIds:listInternalAssetRegisterUploadIds([...asset.photos,...asset.documents.map(doc=>doc.url)]),
  };
}
