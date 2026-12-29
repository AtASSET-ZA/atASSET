import type { PoolClient, Pool } from 'pg';

export type StockFilters = {
  minPrice: string;
  maxPrice: string;
  priceMode: '' | 'request' | 'range';
  priceBasis: 'incl' | 'excl';
  detailFilters: string;
  brand: string;
  condition: string;
  availability: 'in' | 'out' | '';
  sort: 'part' | 'description' | 'brand' | 'quantity' | 'price' | 'dealer' | 'updated' | 'list' | '';
  direction: 'asc' | 'desc';
};
export type StockChoices = { brands: string[]; conditions: string[]; detailChoices?: {label:string; values:string[]}[] };

type StockScope =
  | { kind: 'list'; id: string; actor: string; mine: boolean }
  | { kind: 'lookup'; actor: string; allowed: string[] | null }
  | { kind: 'link'; id: string; owner: string };

// Every path uses the same matching and ordering before pagination. Never use
// the search-friendly key to join, save, merge or identify an individual part.
export async function readStock(
  db: Pool | PoolClient, scope: StockScope, search: string, page: number,
  limit: number | 'all', options: Record<string, unknown> = {}, download = false,
) {
  const args: unknown[] = [];
  function bind(value: unknown) {
    args.push(value);
    return '$' + args.length;
  }
  const actor = bind(scope.kind === 'link' ? scope.owner : scope.actor);
  const publicStock = "m.status='active' AND m.visible AND r.quantity>0";
  const joins = `FROM parts_network_rows r
    JOIN parts_network_members m ON m.network_id=r.network_id AND m.dealer_id=r.dealer_id
    JOIN parts_networks n ON n.id=r.network_id`;
  const base = ['NOT n.archived', '(NOT n.list_mode OR r.dealer_id=n.created_by)'];
  if (scope.kind !== 'link') {
    // Apply the current grant and membership to the rows AND the filter choices.
    base.push(`EXISTS (SELECT 1 FROM parts_network_members reader WHERE reader.network_id=r.network_id
      AND reader.dealer_id=${actor} AND reader.status='active')`);
  }
  if (scope.kind === 'lookup') {
    if (scope.allowed !== null) base.push(`n.id=ANY(${bind(scope.allowed)}::uuid[])`);
    base.push(`(r.dealer_id=${actor} OR (${publicStock}))`);
  } else {
    base.push(`r.network_id=${bind(scope.id)}`);
    if (scope.kind === 'link' || scope.mine) base.push(`r.dealer_id=${actor}`);
    if (scope.kind === 'link' || !scope.mine) base.push(publicStock);
  }
  const query = search.trim().slice(0,200).toUpperCase();
  let ranking = '';
  if (query) {
    const literal = bind(query);
    const matches = [`strpos(r.part_key,${literal})>0`, `strpos(upper(r.description),${literal})>0`, `strpos(upper(r.brand),${literal})>0`];
    ranking = `(r.part_key=${literal}) DESC, `;
    const compact = query.replace(/[.\s-]/g,'');
    if (compact) {
      const key = "regexp_replace(r.part_key,'[.[:space:]-]','','g')";
      const term = bind(compact);
      matches.push(`strpos(${key},${term})>0`);
      ranking += `(${key}=${term}) DESC, `;
    }
    base.push('(' + matches.join(' OR ') + ')');
  }
  const brand = "btrim(r.brand)";
  // A private condition must never affect another business's options or counts.
  const readPrivate = scope.kind === 'link' ? 'false' : `r.dealer_id=${actor}`;
  const condition = `btrim(r.details->>(SELECT f->>'id' FROM jsonb_array_elements(m.extra_fields) f
    WHERE (f->>'id'='condition' OR lower(f->>'label')='condition')
      AND (${readPrivate} OR coalesce(f->>'private','false')='false') LIMIT 1))`;
  const baseArgs = [...args];
  // Match labels across suppliers even when the custom IDs differ. Never use
  // unlisted JSON values, notes or private fields to generate or apply facets.
  const eligible = `f->>'private'='false' AND f->>'id' NOT IN ('condition','notes')
    AND lower(btrim(f->>'label')) NOT IN ('condition','notes')
    AND length(btrim(r.details->>(f->>'id'))) BETWEEN 1 AND 80`;
  const filters = ['true'];
  if (typeof options.detailFilters === 'string' && options.detailFilters) {
    let selected: unknown;
    try { selected = JSON.parse(options.detailFilters); } catch { selected = null; }
    const entries = selected && typeof selected === 'object' && !Array.isArray(selected) ? Object.entries(selected) : [];
    if (!entries.length || entries.length > 12) filters.push('false');
    else for (const [label,value] of entries) {
      if (typeof value !== 'string' || value.length > 80 || label.length > 60) {
        filters.push('false');
        continue;
      }
      filters.push(`EXISTS (SELECT 1 FROM jsonb_array_elements(m.extra_fields) f
        WHERE ${eligible} AND lower(btrim(f->>'label'))=lower(${bind(label)}::text)
        AND btrim(r.details->>(f->>'id'))=${bind(value)})`);
    }
  }
  const gross = '(CASE WHEN m.vat_included THEN r.price ELSE r.price * 1.15 END)';
  if (options.priceMode === 'request') filters.push('r.price IS NULL');
  if (options.priceMode === 'range') {
    const displayed = options.priceBasis === 'incl' ? gross : '(CASE WHEN m.vat_included THEN r.price / 1.15 ELSE r.price END)';
    for (const [key,operator] of [['minPrice','>='],['maxPrice','<=']] as const) {
      const value = options[key];
      if (value === '' || value == null) continue;
      if (typeof value !== 'string' || !/^\d{1,15}(?:\.\d{1,2})?$/.test(value)) filters.push('false');
      else filters.push(`round(${displayed}::numeric,2) ${operator} ${bind(value)}::numeric`);
    }
  }
  for (const [key, expr] of [['brand', brand], ['condition', condition]] as const) {
    const value = options[key];
    if (typeof value === 'string' && value.trim()) filters.push(`${expr}=${bind(value.trim().slice(0,2000))}`);
  }
  if (options.availability === 'in') filters.push('r.quantity>0');
  if (options.availability === 'out') filters.push('r.quantity=0');
  const where = base.join(' AND ');
  const filter = filters.join(' AND ');
  // Sort numeric prices on one VAT basis even when suppliers use different bases.
  const columns = {
    part: 'r.part_key', description: 'lower(r.description)', brand: 'lower(r.brand)',
    quantity: 'r.quantity', price: gross,
    dealer: 'lower(m.business_name)', updated: 'm.uploaded_at', list: 'lower(n.name)',
  };
  const sort = typeof options.sort === 'string' && Object.hasOwn(columns, options.sort)
    ? columns[options.sort as keyof typeof columns] : '';
  const order = sort ? `${sort} ${options.direction === 'desc' ? 'DESC' : 'ASC'} NULLS LAST, ` : ranking;
  const select = scope.kind === 'lookup'
    ? `n.id AS network_id,n.name AS list_name,m.business_name,m.town,m.vat_included,(r.dealer_id=${actor}) AS own_stock,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',f->>'id','label',f->>'label','value',r.details->>(f->>'id')) ORDER BY pos)
          FROM jsonb_array_elements(m.extra_fields) WITH ORDINALITY AS fields(f,pos)
          WHERE f->>'private'='false' AND btrim(r.details->>(f->>'id'))<>''
        ),'[]'::jsonb) AS public_fields`
    : scope.kind === 'link' ? 'r.details'
    : `r.product_photo IS NOT NULL AS has_photo,r.dealer_id,r.details,m.extra_fields,
        m.business_name,m.town,m.phone,m.email,m.vat_included,m.uploaded_at`;
  const offset = limit === 'all' || download ? 0 : Math.max(0, Math.floor(page) || 0) * limit;
  const rows = (await db.query(`SELECT r.part_number,r.description,r.brand,r.quantity,r.price,${select}
    ${joins} WHERE ${where} AND ${filter}
    ORDER BY ${order} r.part_key,m.business_name,r.dealer_id,r.network_id
    LIMIT $${args.length+1} OFFSET $${args.length+2}`, [...args,limit === 'all' ? null : limit,offset])).rows;
  if (download) return { rows, total: rows.length, brands: [], conditions: [] };
  const summary = (await db.query<StockChoices & {total:number}>(`
    SELECT count(*) FILTER (WHERE ${filter})::int AS total,
      coalesce(array_remove(array_agg(DISTINCT nullif(${brand},'') ORDER BY nullif(${brand},'')),NULL),'{}') AS brands,
      coalesce(array_remove(array_agg(DISTINCT nullif(${condition},'') ORDER BY nullif(${condition},'')),NULL),'{}') AS conditions
    ${joins} WHERE ${where}`,args)).rows[0];
  // Use the full authorised search before pagination, independent of current selections.
  const detailChoices = (await db.query<{label:string; values:string[]}>(`
    SELECT min(label) AS label, array_agg(DISTINCT val ORDER BY val) AS values
    FROM (SELECT btrim(f->>'label') AS label, btrim(r.details->>(f->>'id')) AS val
      ${joins} CROSS JOIN LATERAL jsonb_array_elements(m.extra_fields) f
      WHERE ${where} AND ${eligible}) details
    GROUP BY lower(label) HAVING count(DISTINCT val) BETWEEN 2 AND 30
    ORDER BY lower(label) LIMIT 12`,baseArgs)).rows;
  return { rows, ...summary, detailChoices };
}
