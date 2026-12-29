import { randomUUID } from 'node:crypto';
import { getDb } from './db';
import { ensureMyInvoiceTables, accountingUsageAtImport, createMyInvoice, type AccountingUsage } from './my-invoices';
import { costCategory } from './cost-categories';

export type AllocationDetails = {
  supplier: string;
  invoice: string;
  date: string;
  description: string;
  category: string;
  total: number;
  vat?: number | null;
};

export type LedgerMatch = {
  id: string; assetId: string; supplier: string; invoice: string; date: string;
  total: number; description: string; source: string;
};
export type Allocation = AllocationDetails & { matches?: LedgerMatch[]; id: string; provider: string; version: number; suggestedAsset: string | null; needsCategory: boolean };
export type ImportSource = { provider: string; company: string; bill: string; line: string };

const fields = `id, provider, version, supplier, invoice, to_char(invoice_date,'YYYY-MM-DD') as date,
  description, category, total::float8 as total, vat::float8 as vat, suggested_asset::text as "suggestedAsset", needs_category as "needsCategory"`;
let ready: Promise<void> | undefined;
async function ensureTable() {
  ready ??= getDb().query(`create table if not exists public.accounting_cost_imports (
    id uuid primary key default gen_random_uuid(),
    owner_id text not null references public."user"(id) on delete cascade,
    provider text not null, company text not null, bill_key text not null, line_key text not null,
    supplier text not null, invoice text not null, invoice_date date not null,
    description text not null, category text not null, total numeric(15,2) not null,
    suggested_asset uuid, needs_category boolean not null default false,
    vat numeric(15,2), constraint accounting_cost_imports_signed_check check
      (total <> 0 and (vat is null or (abs(vat) <= abs(total) and vat * total >= 0))),
    state text not null default 'pending' check(state in ('pending','posted','deleted')),
    version integer not null default 1,
    unique(owner_id,provider,company,bill_key,line_key)
  )`).then(() => getDb().query(`alter table public.accounting_cost_imports
    add column if not exists imported_day date, add column if not exists usage_snapshot jsonb`))
    .then(()=>getDb().query(`do $$ begin
    if not exists(select 1 from pg_constraint where conrelid='public.accounting_cost_imports'::regclass
      and conname='accounting_cost_imports_signed_check') then
    alter table public.accounting_cost_imports
    drop constraint if exists accounting_cost_imports_total_check,
    drop constraint if exists accounting_cost_imports_check,
    drop constraint if exists accounting_cost_imports_vat_check,
    add constraint accounting_cost_imports_signed_check check
      (total <> 0 and (vat is null or (abs(vat) <= abs(total) and vat * total >= 0)));
    end if; end $$`)).then(() => undefined).catch(error => { ready = undefined; throw error; });
  return ready;
}

function values(d: AllocationDetails) {
  if (!Number.isFinite(d.total) || d.total === 0 || Math.abs(d.total) > 9999999999999 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !costCategory(d.category)) throw new Error('Check the date, category and amount.');
  if (d.vat != null && (!Number.isFinite(d.vat) || d.vat * d.total < 0 || Math.abs(d.vat) > Math.abs(d.total))) throw new Error('Check the VAT amount.');
  if (!d.supplier.trim() || !d.invoice.trim()) throw new Error('Enter the supplier and invoice number.');
  return [d.supplier.trim().slice(0,180), d.invoice.trim().slice(0,120), d.date,
    d.description.trim().slice(0,5000), d.category, d.total, d.vat ?? null];
}

export async function countAllocations(owner: string) {
  await ensureTable();
  return (await getDb().query<{count:number}>(`select count(*)::int as count
    from public.accounting_cost_imports where owner_id=$1 and state='pending'`, [owner])).rows[0].count;
}

// Return matches for all eligible assets so changing the selection updates the comparison.
const matchCondition = `i.user_id = a.owner_id
  and (i.created_by_dealer_user_id is null or i.owner_storage_status in ('owner','approved'))
  and sign(i.total_inc_vat) = sign(a.total)
  and ((lower(trim(i.supplier_name)) = lower(trim(a.supplier))
      and ((lower(trim(i.invoice_number)) = lower(trim(a.invoice)) and i.total_inc_vat=a.total)
        or (nullif(trim(i.invoice_number),'') is null and i.invoice_date=a.invoice_date and i.total_inc_vat=a.total)))
    or (i.invoice_date = a.invoice_date and i.total_inc_vat = a.total and (
      (nullif(trim(i.invoice_number),'') is not null and lower(trim(i.invoice_number))=lower(trim(a.invoice)))
      or (i.source = 'fuel_slip' and a.category='fuel')))
    or (i.created_by_dealer_user_id is not null and (
      (nullif(trim(i.invoice_number),'') is not null and lower(trim(i.invoice_number))=lower(trim(a.invoice))
        and (lower(trim(i.supplier_name))=lower(trim(a.supplier)) or i.invoice_date=a.invoice_date))
      or (i.invoice_date=a.invoice_date and i.total_inc_vat=a.total))))`;

export async function listAllocations(owner: string) {
  await Promise.all([ensureTable(), ensureMyInvoiceTables()]);
  return (await getDb().query<Allocation>(`select ${fields},
    array(select json_build_object('id',i.id,'assetId',i.asset_register_item_id,
      'supplier',i.supplier_name,'invoice',i.invoice_number,'date',to_char(i.invoice_date,'YYYY-MM-DD'),
      'total',i.total_inc_vat,'description',i.notes,'source',coalesce(i.created_by_display_name,i.source))
      from public.asset_invoices i where ${matchCondition} order by i.id) as matches
    from public.accounting_cost_imports a
    where owner_id=$1 and state='pending' order by invoice_date desc,id`,[owner])).rows;
}

export async function editAllocation(owner: string, id: string, version: number, details: AllocationDetails) {
  await ensureTable();
  const r = await getDb().query(`update public.accounting_cost_imports set supplier=$4, invoice=$5,
    invoice_date=$6, description=$7, category=$8, total=$9, vat=$10, needs_category=false, version=version+1
    where owner_id=$1 and id=$2 and version=$3 and state='pending'`,[owner,id,version,...values(details)]);
  if (!r.rowCount) throw new Error('This cost has changed. Reopen the allocation list.');
}

export async function dismissAllocation(owner: string, id: string, version: number) {
  await ensureTable();
  const r = await getDb().query(`update public.accounting_cost_imports set state='deleted',version=version+1
    where owner_id=$1 and id=$2 and version=$3 and state='pending'`,[owner,id,version]);
  if (!r.rowCount) throw new Error('This cost has changed. Reopen the allocation list.');
}

function importDay() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Johannesburg' });
}

export async function postAllocation(owner: string, id: string, version: number, assetId: string, category?: string, reviewedIds: string[] = []) {
  await ensureTable();
  const item = (await getDb().query<Allocation & {snapshot: AccountingUsage | null; day: string | null}>(`select ${fields},
    usage_snapshot as snapshot, to_char(imported_day,'YYYY-MM-DD') as day from public.accounting_cost_imports
    where id=$1 and owner_id=$2 and state='pending' and version=$3`,[id,owner,version])).rows[0];
  if (!item) throw new Error('This cost has changed. Reopen the allocation list.');
  if (item.needsCategory && !costCategory(category)) throw new Error('Choose a cost category.');
  // An approval on a later day cannot supply the original day's meter reading.
  const accountingUsage = item.snapshot?.assetId === assetId ? item.snapshot
    : item.day && item.day === importDay() && item.suggestedAsset !== assetId
      ? await accountingUsageAtImport(owner, assetId, item.day) : null;
  await createMyInvoice(owner,{
    captureRequestId:id,assetId,source:'automatic',supplierName:item.supplier,invoiceNumber:item.invoice,
    invoiceDate:item.date,totalIncVat:item.total,vatAmount:item.vat,costCategory:item.needsCategory ? category : item.category,notes:item.description,
  }, {displayName:item.provider, accountingUsage}, {
    before: async client => {
      const locked = await client.query(`select id from public.accounting_cost_imports
        where id=$1 and owner_id=$2 and version=$3 and state='pending' for update`,[id,owner,version]);
      if (!locked.rowCount) throw new Error('This cost has changed. Reopen the allocation list.');
      const asset = await client.query(`select id from public.asset_register_items where id=$1 and user_id=$2 for update`,[assetId,owner]);
      if (!asset.rowCount) throw new Error('Choose an asset in your register.');
      // Serialise approvals for this asset and check again after acquiring the lock.
      const matches = await client.query<{id:string}>(`select i.id from public.accounting_cost_imports a
        join public.asset_invoices i on ${matchCondition}
        where a.id=$1 and a.owner_id=$2 and i.asset_register_item_id=$3 for share of i`,[id,owner,assetId]);
      if (!Array.isArray(reviewedIds) || matches.rows.some(match => !reviewedIds.includes(match.id))) {
        throw new Error('Review possible duplicates before approving.');
      }
    },
    after: async client => {
      await client.query("update public.accounting_cost_imports set state='posted',version=version+1 where id=$1 and owner_id=$2",[id,owner]);
    },
  });
}

export async function importAccountingLine(owner: string, source: ImportSource, details: AllocationDetails, assetId: string | null, needsCategory = false, sageConnection?: string) {
  await ensureTable();
  if (![source.company,source.bill,source.line].every(value => value && value.length <= 500)) throw new Error('This line needs a stable invoice and line reference.');
  const params=[owner,source.provider,source.company,source.bill,source.line,...values(details)];
  const prior = await getDb().query(`select 1 from public.accounting_cost_imports where owner_id=$1 and provider=$2
    and company=$3 and bill_key=$4 and line_key=$5`,params.slice(0,5));
  if (prior.rowCount) return 'This line has already been imported.';
  const id=randomUUID();
  const day=importDay();
  const accountingUsage=assetId ? await accountingUsageAtImport(owner, assetId, day) : null;
  const insert = `insert into public.accounting_cost_imports
    (owner_id,provider,company,bill_key,line_key,supplier,invoice,invoice_date,description,category,total,vat,id,state,suggested_asset,needs_category,imported_day,usage_snapshot)
    select $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::date,$18::jsonb
    ${sageConnection ? 'where exists (select 1 from public.sage_za_connections where owner_id=$1 and connection_id=$19 and company_id::text=$3 and sync_register is not null for share)' : ''}
    on conflict(owner_id,provider,company,bill_key,line_key) do nothing returning id`;
  async function queueForReview() {
    const r=await getDb().query(insert,[...params,id,'pending',assetId,needsCategory,day,accountingUsage,...(sageConnection ? [sageConnection] : [])]);
    return r.rowCount ? 'Added to Needs approval for allocation.' : 'This line has already been imported.';
  }
  if (!assetId || needsCategory) return queueForReview();
  const possibleDuplicate = new Error('Review existing invoice');
  // Reserve the provider line and write the ledger cost in the same transaction.
  // A second import or failure cannot leave an unallocated copy of a matched line.
  const duplicate = new Error('Already imported');
  try {
    await createMyInvoice(owner,{
      assetId,captureRequestId:id,source:'automatic',supplierName:details.supplier,
      invoiceNumber:details.invoice,invoiceDate:details.date,totalIncVat:details.total,vatAmount:details.vat,
      costCategory:details.category,notes:details.description,
    },{displayName:source.provider,accountingUsage},{
      before:async client=>{
        // Serialise matched imports and owner approvals for this asset. Recheck inside
        // the transaction so a concurrent posting cannot bypass the comparison.
        const asset = await client.query('select id from public.asset_register_items where id=$1 and user_id=$2 for update',[assetId,owner]);
        if (!asset.rowCount) throw new Error('Choose an asset in your register.');
        const r=await client.query(insert,[...params,id,'posted',assetId,false,day,accountingUsage,...(sageConnection ? [sageConnection] : [])]);
        if (!r.rowCount) throw duplicate;
        const match = await client.query(`select i.id from public.accounting_cost_imports a
          join public.asset_invoices i on ${matchCondition}
          where a.id=$1 and a.owner_id=$2 and i.asset_register_item_id=$3 limit 1`,[id,owner,assetId]);
        if (match.rowCount) throw possibleDuplicate;
      },
      after:async()=>{},
    });
  } catch(error) {
    // createMyInvoice has rolled back the reservation. The unique source key
    // still makes retries harmless when another worker queues this line first.
    if (error===possibleDuplicate) return queueForReview();
    if (error===duplicate) return 'This line has already been imported.';
    throw error;
  }
  return 'Saved to the Cost Ledger.';
}
