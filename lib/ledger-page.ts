import { getDb } from './db';
import { costCategories } from './cost-categories';
import { ensureMyInvoiceTables, listMyInvoicesData, type MyInvoiceListFilters } from './my-invoices';

const columns = `select i.id, i.updated_at, coalesce(i.asset_register_item_id,i.historical_asset_id) asset,
        i.invoice_date,i.created_at,i.total_inc_vat,i.source,
        lower(regexp_replace(trim(coalesce(i.supplier_name,'')), '[[:space:]]+', ' ', 'g')) supplier,
        lower(regexp_replace(trim(coalesce(i.invoice_number,'')), '[[:space:]]+', ' ', 'g')) ref,
        case when i.source='fuel_slip' then 'fuel' else coalesce(i.cost_category,'other') end category`;
const visible = `from public.asset_invoices i
      left join public.asset_register_items ai on ai.id=i.asset_register_item_id and ai.user_id=i.user_id
      left join public.financial_asset_history h on h.id=i.historical_asset_id and h.user_id=i.user_id
      where i.user_id=$1 and (ai.id is not null or h.id is not null)
        and (i.created_by_dealer_user_id is null or i.owner_storage_status in ('owner','approved'))`;

// UNION deduplicates pairs matching both rules. No inferred links between unrelated group members.
const pairQuery = `candidates as (
  select l.id as a,r.id as b from base l join base r
    on l.id<r.id and l.asset=r.asset and l.invoice_date=r.invoice_date and l.total_inc_vat=r.total_inc_vat
  union
  select l.id,r.id from base l join base r
    on l.id<r.id and l.supplier=r.supplier and l.ref=r.ref and l.total_inc_vat=r.total_inc_vat
    where l.supplier<>'' and l.ref<>''
), pairs as (
  select a,b from candidates
  join base l on l.id=a join base r on r.id=b
  where not exists (select 1 from public.ledger_kept_pairs k
    where k.first_id=a and k.second_id=b and k.first_version=l.updated_at and k.second_version=r.updated_at)
)`;

export type ReviewPair = {ids: string[]; versions: string[]};

export async function checkReviewPair(client: import('pg').PoolClient, owner: string, pair: ReviewPair, keep: boolean) {
  // Lock in a consistent order and re-read after waiting for any concurrent edits or decisions.
  await client.query('select id from public.asset_invoices where user_id=$1 and id=any($2::uuid[]) order by id for update', [owner,pair.ids]);
  const result = await client.query(`
    with base as (${columns} ${visible}
      and i.id=any($2::uuid[])
      and date_trunc('milliseconds',i.updated_at)=($3::timestamptz[])[array_position($2::uuid[],i.id)]),
    ${pairQuery}
    ${keep ? `insert into public.ledger_kept_pairs(first_id,second_id,first_version,second_version)
      select a,b,l.updated_at,r.updated_at from pairs join base l on l.id=a join base r on r.id=b
      on conflict(first_id,second_id) do update set first_version=excluded.first_version, second_version=excluded.second_version
      returning first_id` : 'select a from pairs'}
  `,[owner,pair.ids,pair.versions]);
  if (!result.rowCount) throw new StaleReview();
}
export class StaleReview extends Error {}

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
  const grouped = review && query.get('grouped') === '1';
  const {rows:[result]}=await getDb().query<{
    ids:string[]; outside_ids:string[]; flagged:string[]; total:number; amount:string; issues:number; years:number[];
    duplicates:number; undated:number; pairs:number; groups: string[][];
  }>(`
    with base as (
      ${columns}
        ${needle ? `,lower(concat_ws(' ',i.supplier_name,i.invoice_number,ai.title,h.title,i.invoice_date,
          i.total_inc_vat,i.vat_amount,i.notes,i.created_by_display_name,i.source,
          case when i.total_inc_vat<0 then 'Credit note' end,
          case i.source when 'fuel_slip' then 'Fuel Slip' when 'automatic' then 'Automatically captured' else 'Manual entry' end,
          case when to_jsonb(ai)->>'lifecycle_state' in ('disposed','transfer_pending') then '(disposed)' end)) search_text` : ''}
      ${visible}
    ), ${pairQuery},
    marked as (
      select base.*, flagged.id is not null as suspect from base
      left join (select a as id from pairs union select b from pairs) flagged using(id)
    ), selected as (select * from marked where ${where.join(' and ')}),
    matched as (select * from selected ${review?'where suspect or invoice_date is null':''}),
    review_pairs as (
      select a,b from pairs where a in (select id from selected) or b in (select id from selected)
    ),
    items as (${grouped ? `
      select a as id,b as partner from review_pairs
      union all select id,null::uuid from matched where not suspect
      order by partner desc nulls last,id desc` : `
      select id,null::uuid as partner from matched order by invoice_date desc nulls last,created_at desc,id desc`}
      limit ${param(size)} offset ${param((page-1)*size)}),
    page_ids as (select id from items union select partner from items where partner is not null)
    select array(select id from page_ids) ids,
      array(select id from page_ids except select id from selected) outside_ids,
      array(select id from marked where suspect and id in (select id from page_ids)) flagged,
      (select json_agg(array_remove(array[id,partner],null)) from items) as groups,
      (select count(*) from review_pairs)::int pairs,
      (select count(*) from selected where suspect)::int duplicates,
      (select count(*) from selected where invoice_date is null)::int undated,
      (select count(*) from selected where suspect or invoice_date is null)::int issues,
      array(select distinct extract(year from invoice_date)::int from base where invoice_date is not null) years,
      count(*)::int total, coalesce(sum(total_inc_vat),0) amount from matched
  `,args);
  // Context rows outside the filters appear only in the grouped review, never in totals or downloads.
  const data=await listMyInvoicesData(owner,{...(grouped ? {} : filters),pageIds:result.ids},query.get('disposedAssetId'));
  const flags=new Set(result.flagged);
  return {...data,invoices:data.invoices.map(i=>({...i,possibleDuplicate:flags.has(i.id)})),
    paging:{count:result.total,total:Number(result.amount),issues:result.issues,years:result.years,
      duplicates:result.duplicates,undated:result.undated,pairs:result.pairs,
      ...(grouped ? {groups:result.groups ?? [],outside:result.outside_ids} : {})}};
}
