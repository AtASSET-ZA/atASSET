import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '../../../lib/db';
import { isSectorKey, type SectorKey } from '../../../lib/equipment-types';
import { createBasicModelLookup, type ModelSearchRow } from '../../../lib/basic-model-search';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function loadIndex(sector: SectorKey) {
  const { rows } = await getDb().query<ModelSearchRow>(`
    select f.family_key as family, b.name as brand, m.model_name as model, m.power_kw as power,
      array_remove(array[m.model_name::text, m.display_name::text, m.variant_name::text,
        m.normalized_model_name::text] || coalesce(a.names, array[]::text[]), null) as names,
      case when jsonb_typeof(m.specs_json->'available_type_keys') = 'array'
                and m.specs_json->'available_type_keys' <> '[]'::jsonb
           then array(select jsonb_array_elements_text(m.specs_json->'available_type_keys'))
           else array_remove(array[m.specs_json->>'type_key', m.specs_json->>'motor_type',
             m.specs_json->>'cab_type', m.specs_json->>'body_type', m.specs_json->>'vehicle_type',
             m.specs_json->>'default_type_key', m.specs_json->>'truck_type', m.specs_json->>'motorcycle_type',
             m.specs_json->>'trailer_type', m.specs_json->>'bus_type'], null) end
        || array_remove(array[m.tractor_type::text, m.specs_json->>'tractor_type',
             m.specs_json->>'equipment_type', m.specs_json->>'machine_type',
             m.specs_json->>'fuel_type', m.specs_json->>'configuration',
             m.specs_json->>'undercarriage'], null) as types
    from public.equipment_models m
    join public.equipment_families f on f.id = m.equipment_family_id
    join public.sectors s on s.id = f.sector_id
    join public.brands b on b.id = m.brand_id
    left join (
      select equipment_model_id, array_agg(alias_text::text) || array_agg(normalized_alias::text) as names
      from public.equipment_model_aliases a
      where coalesce((to_jsonb(a)->>'is_active')::boolean, true)
      group by equipment_model_id
    ) a on a.equipment_model_id = m.id
    where s.sector_key = $1 and s.is_active and f.is_active and b.is_active
      and m.is_active and not coalesce(m.is_generic_fallback, false) and lower(b.slug) <> 'unknown'
  `, [sector]);
  return createBasicModelLookup(sector, rows);
}

// Share in-flight loads and keep the full model list on the server.
const cache = new Map<SectorKey, { expires: number; index: ReturnType<typeof loadIndex> }>();

export async function GET(request: NextRequest) {
  const sector = request.nextUrl.searchParams.get('sectorKey');
  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (!sector || !isSectorKey(sector) || query.length > 100 || query.replace(/[^a-z0-9]/gi, '').length < 2) {
    return NextResponse.json({ families: [] }, { status: 400 });
  }
  let entry = cache.get(sector);
  if (!entry || entry.expires < Date.now()) {
    entry = { expires: Date.now() + 300_000, index: loadIndex(sector) };
    cache.set(sector, entry);
  }
  try {
    const search = await entry.index;
    return NextResponse.json(search(query));
  } catch (error) {
    if (cache.get(sector) === entry) cache.delete(sector);
    console.error('Basic model search unavailable', error);
    return NextResponse.json({ families: [] }, { status: 503 });
  }
}
