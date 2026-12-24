import { NextRequest, NextResponse } from 'next/server';
import { listConversionFamilies, listValuationOptions } from '../../../lib/asset-options-db';
import { basicBrandLookup, type BrandLink } from '../../../lib/basic-brand-search';
import { getDb } from '../../../lib/db';
import { withBasicTypeNames } from '../../../lib/basic-type-names';
import { listEquipmentFamilies } from '../../../lib/equipment-catalog';
import { isSectorKey, type SectorKey } from '../../../lib/equipment-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// One catalogue lookup per Basic request. Include imported models even when
// their brand has no explicit family link. Never source terms from user assets.
async function loadBrandLinks(sector: string | null) {
  try {
    const result = await getDb().query<BrandLink>(`
      with links as (
        select equipment_family_id, brand_id from public.equipment_family_brands
        where coalesce(is_active, true)
        union
        select equipment_family_id, brand_id from public.equipment_models
        where is_active and not coalesce(is_generic_fallback, false)
      )
      select s.sector_key as sector, f.family_key as family, b.name
      from links l
      join public.equipment_families f on f.id = l.equipment_family_id
      join public.sectors s on s.id = f.sector_id
      join public.brands b on b.id = l.brand_id
      where s.is_active and f.is_active and b.is_active and lower(b.slug) <> 'unknown'
        and ($1::text is null or s.sector_key = $1)
    `, [sector]);
    return result.rows;
  } catch (error) {
    console.error('Basic brand search unavailable', error);
    return [];
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const sectorKeyParam = searchParams.get('sectorKey');
    const includeInactive = searchParams.get('includeInactive') === 'true';

    if (sectorKeyParam && !isSectorKey(sectorKeyParam)) {
      return NextResponse.json({ ok: false, error: 'Invalid sectorKey.' }, { status: 400 });
    }

    const experience = searchParams.get('experience');
    if (experience === 'conversion') {
      return NextResponse.json({ ok: true, families: await listConversionFamilies() });
    }
    const families = experience === 'basic' || experience === 'advanced'
      ? await listValuationOptions(experience, sectorKeyParam, includeInactive)
      : await listEquipmentFamilies({
      sectorKey: (sectorKeyParam as SectorKey | null) ?? null,
      includeInactive,
    });

    const brands = experience === 'basic' ? basicBrandLookup(await loadBrandLinks(sectorKeyParam)) : null;
    return NextResponse.json({
      ok: true,
      count: families.length,
      families: brands ? families.map(family => {
        const named = withBasicTypeNames(family);
        return { ...named, basicType: { ...named.basicType, brands: brands(family.sectorKey, family.familyKey) } };
      }) : families,
    });
  } catch (error) {
    console.error('equipment-families route failed', error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to load equipment families.',
      },
      { status: 500 },
    );
  }
}

