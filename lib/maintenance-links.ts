import type { PoolClient } from 'pg';
import { extractStandaloneIssueNoteText } from './asset-issue-notes';

type DB = Pick<PoolClient, 'query'>;

// Hold the report lock until the repair is committed. A normal service can coexist.
export async function reserveProblemRepair(db: DB, owner: string, asset: string, problem: string) {
  const report = await db.query(`
    SELECT e.note FROM public.asset_scan_events e
    JOIN public.asset_register_items a ON a.id=e.asset_id
    WHERE a.user_id=$1 AND a.id=$2::uuid AND e.id::text=$3 AND e.issue_noted_at IS NULL
      AND lower(e.note) LIKE '%notes%problems:%'
    FOR UPDATE OF a,e`, [owner, asset, problem]);
  if (!report.rows[0] || !extractStandaloneIssueNoteText(report.rows[0].note))
    throw Error('This problem is no longer available. Reopen the asset.');
  const open = await db.query(`SELECT id FROM public.asset_maintenance_records
    WHERE user_id=$1 AND linked_problem_id=$2 AND status='upcoming'`, [owner, problem]);
  if (open.rows.length) throw Error('A repair is already scheduled for this problem.');
}

export async function openRepairId(db: DB, owner: string, asset: string, problem: string): Promise<string | undefined> {
  const { rows } = await db.query(`SELECT id FROM public.asset_maintenance_records
    WHERE user_id=$1 AND asset_register_item_id=$2::uuid AND linked_problem_id=$3 AND status='upcoming'`,
    [owner, asset, problem]);
  return rows[0]?.id;
}

const visibleCost = `i.user_id=m.user_id AND i.asset_register_item_id=m.asset_register_item_id
  AND (i.created_by_dealer_user_id IS NULL OR i.owner_storage_status IN ('owner','approved'))`;

export async function readLinks(db: DB, owner: string, record: string, choose: boolean) {
  const result = await db.query(`
    SELECT m.asset_register_item_id AS asset, m.linked_problem_id AS problem,
      m.linked_cost_id AS linked, i.id, i.supplier_name AS supplier, i.invoice_number AS number,
      i.invoice_date::text AS date, i.total_inc_vat AS total,
      EXISTS (SELECT 1 FROM public.asset_maintenance_records other
        WHERE other.user_id=m.user_id AND other.asset_register_item_id=m.asset_register_item_id
          AND other.id<>m.id AND other.status='done' AND other.linked_cost_id=i.id) AS reused
    FROM public.asset_maintenance_records m
    JOIN public.asset_register_items a ON a.id=m.asset_register_item_id AND a.user_id=m.user_id
    LEFT JOIN public.asset_invoices i ON m.status='done' AND ${visibleCost}
      AND ($3::boolean OR i.id=m.linked_cost_id)
    WHERE m.user_id=$1 AND m.id=$2::uuid AND m.status IN ('upcoming','done')
    ORDER BY i.invoice_date DESC NULLS LAST, i.id`, [owner, record, choose]);
  const row = result.rows[0];
  if (!row) return null;
  const costs = result.rows.filter(r => r.id).map(({id,supplier,number,date,total,reused}) => ({id,supplier,number,date,total,reused}));
  return { asset:row.asset, problem:row.problem, linked:row.linked, costs };
}

// Only use for the owning account's private export. The caller opts into
// invoice details explicitly. One batch avoids an invoice lookup per row.
export async function reportLinks(db: DB, owner:string, ids:string[], includeCosts:boolean) {
  const details = new Map<string,string>();
  if (!ids.length) return details;
  const {rows} = await db.query(`SELECT m.id, e.note, e.issue_noted_at,
    ${includeCosts ? 'i.supplier_name, i.invoice_number, i.total_inc_vat' : 'NULL AS total_inc_vat'}
    FROM public.asset_maintenance_records m
    JOIN public.asset_register_items a ON a.id=m.asset_register_item_id AND a.user_id=m.user_id
    LEFT JOIN public.asset_scan_events e ON e.asset_id=a.id AND e.id::text=m.linked_problem_id
    ${includeCosts ? `LEFT JOIN public.asset_invoices i ON i.id=m.linked_cost_id AND m.status='done' AND ${visibleCost}` : ''}
    WHERE m.user_id=$1 AND m.id=ANY($2::uuid[])`, [owner,ids]);
  for (const row of rows) {
    const problem = row.note && extractStandaloneIssueNoteText(row.note);
    const lines:string[] = [];
    if (problem) lines.push((row.issue_noted_at ? 'Resolved' : 'Open problem')+' · '+problem);
    if (includeCosts && row.total_inc_vat!=null) lines.push(['Linked cost',row.supplier_name,row.invoice_number,
      Number(row.total_inc_vat).toLocaleString('en-ZA',{style:'currency',currency:'ZAR'})].filter(Boolean).join(' · '));
    if (lines.length) details.set(row.id,lines.join('\n'));
  }
  return details;
}

// Compare the previous link so an older tab cannot overwrite a newer choice.
export async function changeCostLink(db: DB, owner: string, record: string, previous: string|null, invoice: string|null) {
  const result = await db.query(`
    UPDATE public.asset_maintenance_records m SET linked_cost_id=$4::uuid
    WHERE m.user_id=$1 AND m.id=$2::uuid AND m.status='done'
      AND m.linked_cost_id IS NOT DISTINCT FROM $3::uuid
      AND EXISTS (SELECT 1 FROM public.asset_register_items a WHERE a.id=m.asset_register_item_id AND a.user_id=m.user_id)
      AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM public.asset_invoices i
        WHERE i.id=$4::uuid AND ${visibleCost})) RETURNING id`, [owner, record, previous, invoice]);
  return result.rows.length === 1;
}
