import { getDb } from './db';
import { costCategories } from './cost-categories';
import { ensureMyInvoiceTables, listMyInvoicesData, type MyInvoiceListFilters } from './my-invoices';

// Select the matching IDs first. Only hydrate documents, blocks and equipment for one page.
// The comparison set deliberately includes other periods, even during a filtered search.
export async function ownerLedgerPage(owner:string, filters:MyInvoiceListFilters, query:URLSearchParams) {
  await ensureMyInvoiceTables();
  const size = query.get('size')==='all' ? 2147483647 : Math.min(500, Math.max(1, Math.trunc(Number(query.get('size'))) || 6));
  const page = query.get('size')==='all' ? 1 : Math.min(1e6, Math.max(1, Math.trunc(Number(query.get('page'))) || 1));
  const needle = query.get('q')?.trim().toLowerCase() || '';
  const categories = costCategories.filter(c => (c.label+' '+c.code).toLowerCase().includes(needle)).map(c=>c.value);
  const where = ['true'];
  const args:unknown[] = [owner];
  const param = (value:unknown) => { args.push(value); return '$'+args.length; };
  if (filters.assetId) where.push('asset='+param(filters.assetId)+'::uuid');
  if (filters.year) where.push('extract(year from invoice_date)='+param(filters.year));
  if (filters.month) where.push('extract(month from invoice_date)='+param(filters.month));
  for (const field of ['category','source','supplier']) {
    const value=query.get(field);
    if (value && (field==='supplier'||value!=='all')) where.push(field+'='+param(value));
  }
  if (query.get('from')) where.push('invoice_date >= '+param(query.get('from'))+'::date');
  if (query.get('to')) where.push('invoice_date <= '+param(query.get('to'))+'::date');
  if (needle) {
    const word=param(needle);
    where.push(`(category=any(${param(categories)}::text[]) or strpos(search_text,${word})>0
      or exists(select 1 from asset_invoice_blocks b where b.invoice_id=marked.id and strpos(lower(b.description),${word})>0))`);
  }
  const review=query.get('review')==='1';
  const {rows:[result]}=await getDb().query<{ids:string[]; flagged:string[]; total:number; amount:string; issues:number; years:number[]}>(`
    with base as (
      select i.id, coalesce(i.asset_register_item_id,i.historical_asset_id) asset,
        i.invoice_date,i.created_at,i.total_inc_vat,i.source,
        lower(regexp_replace(trim(coalesce(i.supplier_name,'')), '[[:space:]]+', ' ', 'g')) supplier,
        lower(regexp_replace(trim(coalesce(i.invoice_number,'')), '[[:space:]]+', ' ', 'g')) ref,
        case when i.source='fuel_slip' then 'fuel' else coalesce(i.cost_category,'other') end category
        ${needle ? `,lower(concat_ws(' ',i.supplier_name,i.invoice_number,ai.title,h.title,i.invoice_date,
          i.total_inc_vat,i.vat_amount,i.notes,i.created_by_display_name,i.source,
          case when i.total_inc_vat<0 then 'Credit note' end,
          case i.source when 'fuel_slip' then 'Fuel Slip' when 'automatic' then 'Automatically captured' else 'Manual entry' end,
          case when to_jsonb(ai)->>'lifecycle_state' in ('disposed','transfer_pending') then '(disposed)' end)) search_text` : ''}
      from public.asset_invoices i
      left join public.asset_register_items ai on ai.id=i.asset_register_item_id and ai.user_id=i.user_id
      left join public.financial_asset_history h on h.id=i.historical_asset_id and h.user_id=i.user_id
      where i.user_id=$1 and (ai.id is not null or h.id is not null)
        and (i.created_by_dealer_user_id is null or i.owner_storage_status in ('owner','approved'))
    ), marked as (
      select *, (
        (ref<>'' and supplier<>'' and count(*) over(partition by supplier,ref,total_inc_vat)>1)
        or (invoice_date is not null and count(*) over(partition by asset,invoice_date,total_inc_vat)>1)
      ) as suspect from base
    ), selected as (select * from marked where ${where.join(' and ')}),
    matched as (select * from selected ${review?'where suspect or invoice_date is null':''}),
    items as (select * from matched order by invoice_date desc nulls last,created_at desc,id desc
      limit ${param(size)} offset ${param((page-1)*size)})
    select array(select id from items) ids, array(select id from items where suspect) flagged,
      (select count(*) from selected where suspect or invoice_date is null)::int issues,
      array(select distinct extract(year from invoice_date)::int from base where invoice_date is not null) years,
      count(*)::int total, coalesce(sum(total_inc_vat),0) amount from matched
  `,args);
  const data=await listMyInvoicesData(owner,{...filters,pageIds:result.ids},query.get('disposedAssetId'));
  const flags=new Set(result.flagged);
  return {...data,invoices:data.invoices.map(i=>({...i,possibleDuplicate:flags.has(i.id)})),
    paging:{count:result.total,total:Number(result.amount),issues:result.issues,years:result.years}};
}
