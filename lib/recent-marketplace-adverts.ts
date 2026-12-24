import { changeDiscoveryPin, ensureDiscoveryPins, type PinChange } from "./discovery-pins";
import { discoveryMatch, discoveryTerms } from './discovery-search';
import { basicAssetFamilySql, basicAssetUsageSql } from './basic-asset-catalogue';
import { createHash } from 'node:crypto';
import { getDb } from './db';
import { ensureMarketplaceColumns } from './marketplace-db';
import { ensureMarketplaceOutcomeSchema } from './marketplace-outcomes';

export const RECENT_MARKETPLACE_ADVERT_STATUSES = [
  'available',
  'sold',
  'ended',
] as const;

export type RecentMarketplaceAdvertStatus =
  (typeof RECENT_MARKETPLACE_ADVERT_STATUSES)[number];

export type RecentMarketplaceAdvert = {
  pinned?: boolean;
  id: string;
  sourceAssetId: string | null;
  title: string;
  brand: string;
  model: string;
  year: string;
  usage: string;
  condition: string;
  type: string;
  province: string;
  area: string;
  description: string;
  advertiserName: string;
  advertiserType: 'business' | 'private';
  contactEligible: boolean;
  status: RecentMarketplaceAdvertStatus;
  statusLabel: 'Available' | 'Sold' | 'Advert ended';
  publishedAtIso: string;
  priceExVat: number | null;
  imageUrl: string;
  imageUrls: string[];
  marketplaceHref: string | null;
};

export type RecentMarketplaceAdvertOption = {
  value: string;
  label: string;
  count: number;
};

export type RecentMarketplaceAdvertSummary = {
  totalAdverts: number;
  years: number[];
  allCount: number;
  activeCount: number;
  historicalCount: number;
  advertiserCount: number;
  provinceCount: number;
};

export type RecentMarketplaceAdvertPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  rangeStart: number;
  rangeEnd: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

export type RecentMarketplaceAdvertListResult = {
  adverts: RecentMarketplaceAdvert[];
  typeOptions: RecentMarketplaceAdvertOption[];
  provinceOptions: RecentMarketplaceAdvertOption[];
  summary: RecentMarketplaceAdvertSummary;
  pagination: RecentMarketplaceAdvertPagination;
};

type RecentAdvertRow = {
  pin_time?: Date | null;
  id: unknown;
  source_asset_id: unknown;
  title: unknown;
  brand_name: unknown;
  model_name: unknown;
  year_label: unknown;
  usage_amount: unknown;
  usage_unit: unknown;
  condition_label: unknown;
  type_label: unknown;
  taxonomy_brand_name: unknown;
  taxonomy_model_name: unknown;
  taxonomy_type_label: unknown;
  taxonomy_usage_unit: unknown;
  province: unknown;
  public_province: unknown;
  area: unknown;
  description: unknown;
  advertiser_name: unknown;
  advertiser_type: unknown;
  contact_eligible: unknown;
  advert_status: unknown;
  published_at: unknown;
  asking_price_ex_vat: unknown;
  primary_image_url: unknown;
  image_urls: unknown;
};

type SummaryRow = {
  total_adverts: unknown;
  all_count: unknown;
  active_count: unknown;
  advertiser_count: unknown;
  province_count: unknown;
};

type OptionRow = {
  years?: number[];
  value: unknown;
  count: unknown;
};

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const MAX_SEARCH_LENGTH = 120;

const capturedUsageUnitSql = `case when listing.specs_json ? 'marketplaceFactsVersion'
  and listing.specs_json->>'usageUnit' in ('hours', 'km', 'percent', 'none')
  then listing.specs_json->>'usageUnit' end`;

// Marketplace serves linked live ads from the register, including legacy
// photo columns. Ended adverts and Studio ads only use their own snapshot.
function liveGallery(alias: 'asset' | 'current_asset') {
  return `jsonb_build_array(${alias}.photo_urls, to_jsonb(${alias})->'photos',
    to_jsonb(${alias})->'image_urls', to_jsonb(${alias})->'images',
    jsonb_build_array(to_jsonb(${alias})->>'primary_image_url'))`;
}

const linkedLive = "listing.status = 'live' and current_asset.marketplace_status = 'live'";

const RECENT_ADVERTS_CTE = `
  with marketplace_advert_history as (
    select
      listing.id::text as id,
      listing.user_id,
      listing.asset_register_item_id::text as source_asset_id,
      case
        when listing.asset_register_item_id is not null
          then 'asset:' || listing.asset_register_item_id::text
        when listing.specs_json->>'studioSourceAsset' is not null
          then 'asset:' || (listing.specs_json->>'studioSourceAsset')
        else 'listing:' || listing.id::text
      end as asset_key,
      lower(coalesce(nullif(trim(listing.status), ''), 'ended')) as status,
      coalesce(nullif(trim(listing.title), ''), 'atASSET listing') as title,
      coalesce(listing.description, '') as description,
      greatest(coalesce(listing.asking_price_ex_vat, 0), 0) as asking_price_ex_vat,
      coalesce(listing.province, '') as province,
      coalesce(listing.area, '') as area,
      coalesce(listing.seller_name, '') as seller_name,
      coalesce(listing.seller_company, '') as seller_company,
      case when ${linkedLive} then '' else coalesce(listing.primary_image_url, '') end as primary_image_url,
      case when ${linkedLive} then ${liveGallery('current_asset')}
        else jsonb_build_array(listing.image_urls) end as image_urls,
      coalesce(listing.published_at, listing.created_at, listing.updated_at) as published_at,
      listing.created_at,
      listing.sector_id,
      listing.equipment_family_id,
      listing.brand_id,
      listing.equipment_model_id,
      coalesce(listing.brand_name_snapshot, '') as brand_name_snapshot,
      coalesce(listing.model_name_raw, '') as model_name_raw,
      coalesce(listing.specs_json, '{}'::jsonb) as specs_json,
      case when listing.specs_json->>'year_model_unknown' = 'true' or listing.specs_json->>'yearModelUnknown' = 'true' then ''
        when listing.specs_json ? 'marketplaceFactsVersion' then listing.specs_json->>'yearModel'
        else coalesce(nullif(trim(listing.specs_json->>'yearModel'), ''), listing.specs_json->>'year')
      end as year_label,
      case when listing.specs_json ? 'marketplaceFactsVersion' then listing.specs_json->>'usageAmount'
        when listing.specs_json ? 'advertStudioId' and listing.specs_json->>'usageAmount' = '0' then null
        else coalesce(
          case when ${basicAssetUsageSql('listing.specs_json')} = 'percent' or listing.specs_json->>'usageUnit' = 'percent' then
            coalesce(case when listing.specs_json->>'usageUnit' = 'percent' then nullif(listing.specs_json->>'usageAmount', '') end,
              nullif(listing.specs_json->>'lifeWorkedPercent', '')) end,
          nullif(trim(listing.specs_json->>'usageAmount'), ''),
          nullif(trim(listing.specs_json->>'hours'), ''),
          nullif(trim(listing.specs_json->>'kilometres'), '')
        )
      end as usage_amount,
      case when listing.specs_json ? 'marketplaceFactsVersion' then listing.specs_json->>'conditionLabel'
        else coalesce(nullif(trim(listing.specs_json->>'conditionLabel'), ''), listing.specs_json->>'condition')
      end as condition_label,
      outcome.outcome_reason
    from public.marketplace_listings listing
    left join public.marketplace_listing_outcomes outcome
      on outcome.marketplace_listing_id = listing.id
    left join public.asset_register_items current_asset
      on current_asset.id = listing.asset_register_item_id
     and current_asset.user_id = listing.user_id
    where lower(trim(coalesce(listing.status, ''))) <> 'draft'
      and (listing.published_at is not null
       or lower(coalesce(listing.status, '')) in ('live', 'withdrawn'))
      and (listing.asset_register_item_id is null or (
        current_asset.id is not null
        and coalesce(to_jsonb(current_asset)->>'lifecycle_state', 'active') = 'active'
      ))

      and (listing.specs_json->>'studioSourceAsset' is null or exists (
        select 1 from public.asset_register_items source
        where source.id::text = listing.specs_json->>'studioSourceAsset'
          and source.user_id = listing.user_id
          and coalesce(to_jsonb(source)->>'lifecycle_state', 'active') = 'active'
      ))

    union all

    select
      'current:' || asset.id::text as id,
      asset.user_id,
      asset.id::text as source_asset_id,
      'asset:' || asset.id::text as asset_key,
      'live'::text as status,
      coalesce(nullif(trim(asset.title), ''), 'atASSET listing') as title,
      coalesce(asset.marketplace_notes, '') as description,
      greatest(coalesce(asset.marketplace_price_ex_vat, 0), 0) as asking_price_ex_vat,
      coalesce(asset.marketplace_province, '') as province,
      coalesce(asset.marketplace_area, '') as area,
      coalesce(asset.marketplace_seller_name, '') as seller_name,
      coalesce(asset.marketplace_seller_company, '') as seller_company,
      ''::text as primary_image_url,
      ${liveGallery('asset')} as image_urls,
      coalesce((to_jsonb(asset)->>'marketplace_published_at')::timestamptz, asset.created_at, asset.updated_at) as published_at,
      asset.created_at,
      asset.sector_id,
      asset.equipment_family_id,
      asset.brand_id,
      asset.equipment_model_id,
      ''::text as brand_name_snapshot,
      coalesce(asset.typed_model_name, '') as model_name_raw,
      coalesce(asset.specs_json, '{}'::jsonb) as specs_json,
      coalesce(asset.year_model::text, '') as year_label,
      coalesce(
        case when ${basicAssetUsageSql('asset.specs_json')} = 'percent' then asset.life_worked_percent::text end,
        nullif(trim(asset.specs_json->>'usageAmount'), ''),
        asset.hours::text,
        ''
      ) as usage_amount,
      coalesce(nullif(trim(asset.condition), ''), '') as condition_label,
      null::text as outcome_reason
    from public.asset_register_items asset
    where coalesce(asset.marketplace_status, 'draft') = 'live'
      and coalesce(to_jsonb(asset)->>'lifecycle_state', 'active') = 'active'
      and not exists (
        select 1
        from public.marketplace_listings saved_listing
        where saved_listing.asset_register_item_id = asset.id
          and saved_listing.status = 'live'
      )
  ),
  ranked_marketplace_adverts as (
    select
      history.*,
      row_number() over (
        partition by history.asset_key
        order by
          case when history.status = 'live' then 0 else 1 end,
          history.published_at desc nulls last,
          history.created_at desc nulls last,
          history.id desc
      ) as advert_rank
    from marketplace_advert_history history
  ),
  recent_marketplace_adverts as (
    select
      listing.id,
      listing.asset_key,
      listing.user_id as advertiser_user_id,
      listing.source_asset_id,
      listing.title,
      coalesce(
        nullif(trim(listing.brand_name_snapshot), ''),
        nullif(trim(brand.name), ''),
        'Unknown brand'
      ) as brand_name,
      coalesce(
        nullif(trim(listing.model_name_raw), ''),
        nullif(trim(model.model_name), ''),
        'Unknown model'
      ) as model_name,
      listing.year_label,
      listing.usage_amount,
      coalesce(
        ${capturedUsageUnitSql},
        ${basicAssetUsageSql('listing.specs_json')},
        nullif(trim(listing.specs_json->>'usageUnit'), ''),
        case when listing.specs_json ? 'kilometres' then 'km' end,
        nullif(trim(family.usage_metric_type), ''),
        ''
      ) as usage_unit,
      listing.condition_label,
      coalesce(
        case when listing.specs_json ? 'marketplaceFactsVersion' then nullif(listing.specs_json->>'familyLabel', '') end,
        ${basicAssetFamilySql("listing.specs_json", 'label')},
        nullif(trim(family.family_label), ''),
        nullif(trim(listing.specs_json->>'familyLabel'), ''),
        nullif(trim(listing.specs_json->>'assetType'), ''),
        nullif(trim(sector.sector_label), ''),
        'Equipment'
      ) as type_label,
      coalesce(nullif(trim(brand.name), ''), '') as taxonomy_brand_name,
      coalesce(nullif(trim(model.model_name), ''), nullif(trim(to_jsonb(model)->>'display_name'), ''), '') as taxonomy_model_name,
      coalesce(
        ${basicAssetFamilySql("listing.specs_json", 'label')},
        nullif(trim(family.family_label), ''),
        -- Older ads lack family IDs. Only return fixed equipment labels,
        -- never the original free text, including in search and filters.
        case
          when listing.title ~* '\\mtip(ping|per)? trailer(s)?\\M' then 'Tip Trailer'
          when listing.title ~* '\\mtrailers?\\M' then 'Trailer'
          when listing.title ~* '\\mslashers?\\M' then 'Slasher'
          when listing.title ~* '\\mbalers?\\M' then 'Baler'
          when listing.title ~* '\\m(tractor|trekker)s?\\M' then 'Tractor'
          when listing.title ~* '\\m(generator|genset)s?\\M' then 'Generator'
          when listing.title ~* '\\m(combine harvester|combine|harvester)s?\\M' then 'Harvester'
          when listing.title ~* '\\m(excavator)s?\\M' then 'Excavator'
          when listing.title ~* '\\m(dam scoop|damscoop)s?\\M' then 'Dam Scoop'
        end,
        nullif(trim(sector.sector_label), ''),
        'Equipment'
      ) as taxonomy_type_label,
      coalesce(${capturedUsageUnitSql}, ${basicAssetUsageSql('listing.specs_json')}, nullif(trim(family.usage_metric_type), ''), 'hours')
        as taxonomy_usage_unit,
      coalesce(nullif(trim(listing.province), ''), 'South Africa') as province,
      case lower(trim(listing.province))
        when 'eastern cape' then 'Eastern Cape'
        when 'free state' then 'Free State'
        when 'gauteng' then 'Gauteng'
        when 'kwazulu-natal' then 'KwaZulu-Natal'
        when 'kwazulu natal' then 'KwaZulu-Natal'
        when 'kzn' then 'KwaZulu-Natal'
        when 'limpopo' then 'Limpopo'
        when 'mpumalanga' then 'Mpumalanga'
        when 'north west' then 'North West'
        when 'northern cape' then 'Northern Cape'
        when 'western cape' then 'Western Cape'
        else 'South Africa'
      end as public_province,
      coalesce(nullif(trim(listing.area), ''), 'Location not saved') as area,
      coalesce(nullif(trim(listing.description), ''), '') as description,
      coalesce(
        nullif(trim(listing.seller_company), ''),
        nullif(trim(listing.specs_json#>>'{marketplaceAdBrand,businessName}'), ''),
        case when listing.status <> 'live' then nullif(trim(listing.seller_name), '') end,
        nullif(trim(advertiser.business_name), ''),
        nullif(trim(listing.seller_name), ''),
        nullif(trim(advertiser.marketplace_seller_name), ''),
        nullif(trim(advertiser.display_name), ''),
        'Private advertiser'
      ) as advertiser_name,
      case
        when coalesce(
          nullif(trim(listing.seller_company), ''),
          nullif(trim(advertiser.business_name), ''),
          nullif(trim(listing.specs_json#>>'{marketplaceAdBrand,businessName}'), '')
        ) is null then 'private'
        else 'business'
      end as advertiser_type,
      (
        advertiser.account_type = 'dealer'
        and lower(trim(coalesce(advertiser.account_subtype, ''))) in (
          'machinery-dealer',
          'motor-dealer',
          'equipment-middleman'
        )
      ) as contact_eligible,
      case
        when listing.status = 'live' then 'available'
        when listing.outcome_reason = 'sold' then 'sold'
        else 'ended'
      end as advert_status,
      listing.published_at,
      listing.asking_price_ex_vat,
      listing.primary_image_url,
      listing.image_urls
    from ranked_marketplace_adverts listing
    join public.account_profiles advertiser
      on advertiser.user_id = listing.user_id
     and advertiser.account_status = 'active'
     and advertiser.account_type in ('owner', 'dealer')
    left join public.equipment_families family
      on family.id = listing.equipment_family_id
    left join public.sectors sector
      on sector.id = coalesce(listing.sector_id, family.sector_id)
    left join public.equipment_models model
      on model.id = listing.equipment_model_id
    left join public.brands brand
      on brand.id = coalesce(listing.brand_id, model.brand_id)
    where listing.advert_rank = 1
      and listing.user_id <> $1
      and coalesce(listing.outcome_reason, '') <> 'created_by_mistake'
  )
`;

function text(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function integer(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function bool(value: unknown): boolean {
  return value === true || text(value).toLowerCase() === 'true';
}

function money(value: unknown): number | null {
  if (value === null || typeof value === 'undefined' || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
}

function iso(value: unknown): string {
  const parsed = value instanceof Date ? value : new Date(String(value ?? ''));
  return Number.isNaN(parsed.getTime())
    ? ''
    : parsed.toISOString();
}

function cleanStatus(value: unknown): RecentMarketplaceAdvertStatus {
  const candidate = text(value).toLowerCase();
  return RECENT_MARKETPLACE_ADVERT_STATUSES.includes(
    candidate as RecentMarketplaceAdvertStatus,
  )
    ? (candidate as RecentMarketplaceAdvertStatus)
    : 'ended';
}

function statusLabel(
  status: RecentMarketplaceAdvertStatus,
): RecentMarketplaceAdvert['statusLabel'] {
  if (status === 'available') return 'Available';
  if (status === 'sold') return 'Sold';
  return 'Advert ended';
}

function photoColumn(value: unknown): unknown[] {
  let values: unknown[] = [];
  if (Array.isArray(value)) {
    values = value;
  } else if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      values = Array.isArray(parsed) ? parsed : [];
    } catch {
      values = [];
    }
  }

  return values;
}

function gallery(primary: unknown, columns: unknown): string[] {
  // Older listings can store a single URL instead of a JSON array.
  const urls = [primary, ...photoColumn(columns).flatMap(column =>
    typeof column === 'string' && /^(https:\/\/|\/)/i.test(column.trim())
      ? [column] : photoColumn(column))]
    .filter((value): value is string => typeof value === 'string')
    .map(value => value.trim())
    .filter(url => /^https:\/\//i.test(url) || /^\/(?![\/\\])/.test(url));
  return [...new Set(urls)].slice(0, 12);
}

function displayUsage(row: RecentAdvertRow): string {
  const amount = text(row.usage_amount);
  if (!amount) return '';
  const numeric = Number(amount.replace(/[^0-9.-]/g, ''));
  const formatted = Number.isFinite(numeric)
    ? numeric.toLocaleString('en-ZA', { maximumFractionDigits: 2 })
    : amount;
  const unit = text(row.usage_unit).toLowerCase();
  if (['none', 'not_applicable', 'n/a'].includes(unit)) return '';
  if (unit.includes('percent')) return `${formatted}% worked`;
  return `${formatted} ${unit === 'km' || unit.includes('kilo') ? 'km' : 'hours'}`;
}

function safePublicYear(value: unknown): string {
  const candidate = text(value);
  if (!/^\d{4}$/.test(candidate)) return '';
  const year = Number(candidate);
  return year >= 1900 && year <= new Date().getUTCFullYear() + 2
    ? String(year)
    : '';
}

function safePublicUsage(row: RecentAdvertRow): string {
  const candidate = text(row.usage_amount).replace(/,/g, '');
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(candidate)) return '';
  const amount = Number(candidate);
  if (!Number.isFinite(amount) || amount < 0) return '';

  const formatted = amount.toLocaleString('en-ZA', { maximumFractionDigits: 2 });
  const taxonomyUnit = text(row.taxonomy_usage_unit).toLowerCase();
  if (taxonomyUnit === 'none') return '';
  if (taxonomyUnit.includes('percent')) return `${formatted}% worked`;
  return `${formatted} ${taxonomyUnit === 'km' || taxonomyUnit.includes('kilo') ? 'km' : 'hours'}`;
}

function safePublicCondition(value: unknown): string {
  const candidate = text(value).toLowerCase();
  const labels: Record<string, string> = {
    new: 'New',
    'as new': 'As new',
    excellent: 'Excellent',
    'very good': 'Very good',
    good: 'Good',
    fair: 'Fair',
    refurbished: 'Refurbished',
    damaged: 'Damaged',
    'requires attention': 'Requires attention',
    poor: 'Poor',
    used: 'Used',
  };
  return labels[candidate] ?? '';
}

function safePublicTitle(input: {
  year: string;
  brand: string;
  model: string;
  type: string;
}): string {
  const equipmentName = [input.brand, input.model].filter(Boolean).join(' ')
    || input.type
    || 'Equipment';
  return [input.year, equipmentName].filter(Boolean).join(' ');
}

function publicAdvertId(value: unknown): string {
  return `public-${createHash('sha256')
    .update(text(value))
    .digest('hex')
    .slice(0, 32)}`;
}

function mapAdvert(
  row: RecentAdvertRow,
  identityVisible: boolean,
): RecentMarketplaceAdvert {
  const status = cleanStatus(row.advert_status);
  // Live advert content is already public; identity/contact fields remain gated.
  const publicListing = status === 'available';
  const displayDetails = identityVisible || publicListing;
  const listingReference = text(row.source_asset_id)
    ? `asset-${text(row.source_asset_id)}` : text(row.id);
  const sourceAssetId = identityVisible
    ? text(row.source_asset_id) || null
    : null;
  const publicBrand = text(row.taxonomy_brand_name);
  const publicModel = text(row.taxonomy_model_name);
  const publicType = text(row.taxonomy_type_label) || 'Equipment';
  const publicYear = safePublicYear(row.year_label);
  const imageUrls = publicListing ? gallery(row.primary_image_url, row.image_urls) : [];
  const imageUrl = publicListing ? imageUrls[0] ?? '' : '';

  return {
    // Current Marketplace adverts use `current:<asset id>` internally. Give
    // public viewers an opaque, stable key so the redacted source asset id is
    // not recoverable through the generic advert id field.
    id: identityVisible ? text(row.id) : publicAdvertId(row.id),
    sourceAssetId,
    title: displayDetails
      ? text(row.title) || 'atASSET listing'
      : safePublicTitle({
          year: publicYear,
          brand: publicBrand,
          model: publicModel,
          type: publicType,
        }),
    brand: displayDetails ? text(row.brand_name) : publicBrand,
    model: displayDetails ? text(row.model_name) : publicModel,
    year: publicYear,
    usage: displayDetails ? displayUsage(row) : safePublicUsage(row),
    condition: displayDetails
      ? text(row.condition_label)
      : safePublicCondition(row.condition_label),
    type: displayDetails
      ? text(row.type_label) || 'Equipment'
      : publicType,
    province: identityVisible
      ? text(row.province) || 'South Africa'
      : text(row.public_province) || 'South Africa',
    area: identityVisible
      ? text(row.area) || 'Location not saved'
      : 'Area hidden',
    // Historical free-form advert copy can contain contact details. Only return
    // it while the advert still has a public Marketplace destination.
    description:
      identityVisible && status === 'available' && sourceAssetId
        ? text(row.description)
        : '',
    advertiserName: identityVisible
      ? text(row.advertiser_name) || 'Private advertiser'
      : 'Advertiser details hidden',
    advertiserType:
      (identityVisible
        ? text(row.advertiser_type).toLowerCase() === 'business'
        : bool(row.contact_eligible))
        ? 'business'
        : 'private',
    contactEligible: bool(row.contact_eligible),
    status,
    statusLabel: statusLabel(status),
    publishedAtIso: iso(row.published_at),
    priceExVat: money(row.asking_price_ex_vat),
    imageUrl,
    imageUrls,
    marketplaceHref:
      publicListing && listingReference
        ? `/marketplace/browse?listing=${encodeURIComponent(listingReference)}`
        : null,
  };
}

function option(row: OptionRow): RecentMarketplaceAdvertOption {
  const value = text(row.value);
  return { value, label: value, count: Math.max(0, integer(row.count)) };
}

function pageNumber(value: unknown, fallback: number): number {
  const parsed = integer(value, fallback);
  return parsed > 0 ? parsed : fallback;
}

function pageSizeNumber(value: unknown): number {
  return Math.min(MAX_PAGE_SIZE, pageNumber(value, DEFAULT_PAGE_SIZE));
}

function filterValue(value: unknown): string {
  return text(value).slice(0, MAX_SEARCH_LENGTH);
}


// Inclusive South African calendar days, ending just before the next midnight.
export function advertDateBounds(period: string | undefined, now = new Date()) {
  const day = 86400000;
  const offset = 2 * 3600000;
  const local = new Date(now.getTime() + offset);
  const end = Math.floor(local.getTime() / day) * day + day - offset;
  if (period && ['7', '30', '90', '365'].includes(period)) {
    return [new Date(end - Number(period) * day), new Date(end)];
  }
  if (period && /^20[0-9]{2}$/.test(period)) {
    const year = Number(period);
    return [new Date(Date.UTC(year, 0, 1) - offset), new Date(Date.UTC(year + 1, 0, 1) - offset)];
  }
  return [null, null];
}

export async function setAdvertPin(change: PinChange) {
  await ensureMarketplaceColumns();
  await ensureMarketplaceOutcomeSchema();
  return changeDiscoveryPin(change, 'adverts', `${RECENT_ADVERTS_CTE}
    select asset_key as target_key from recent_marketplace_adverts where id = $4`);
}

export async function listRecentMarketplaceAdverts(input: {
  pinActor?: string;
  viewerUserId?: string | null;
  identityVisible?: boolean;
  condition?: string;
  minYear?: string;
  maxYear?: string;
  minPrice?: string;
  maxPrice?: string;
  pinned?: boolean;
  search?: string;
  status?: string;
  period?: string;
  type?: string;
  province?: string;
  page?: number;
  pageSize?: number;
}): Promise<RecentMarketplaceAdvertListResult> {
  const requestedViewerUserId = text(input.viewerUserId);
  const identityVisible = Boolean(
    input.identityVisible && requestedViewerUserId,
  );
  // Public Discovery reads must remain SELECT-only. Runtime schema repair is
  // reserved for authenticated viewers whose full advert identity is exposed.
  if (identityVisible) {
    await ensureMarketplaceColumns();
    await ensureMarketplaceOutcomeSchema();
  }
  const viewerUserId = identityVisible
    ? requestedViewerUserId
    : '__public_recent_marketplace_viewer__';

  const search = discoveryTerms(filterValue(input.search));
  const requestedStatus = text(input.status).toLowerCase();
  const status = requestedStatus === 'historical' || RECENT_MARKETPLACE_ADVERT_STATUSES.includes(
    requestedStatus as RecentMarketplaceAdvertStatus,
  )
    ? requestedStatus
    : 'all';
  const type = filterValue(input.type) || 'all';
  const province = filterValue(input.province) || 'all';
  const requestedPage = pageNumber(input.page, 1);
  const pageSize = pageSizeNumber(input.pageSize);
  const actor = identityVisible && input.pinActor;
  if (actor) await ensureDiscoveryPins();
  const filters = [viewerUserId, search, status, type, province, ...advertDateBounds(input.period)];
  const extra:string[] = [];
  const year = "case when trim(year_label) ~ '^[0-9]{4}$' then trim(year_label)::int end";
  for(const [op,value] of [[">=",input.minYear],["<=",input.maxYear]] as const) {
    if(value && /^\d{4}$/.test(value)) {
      filters.push(value);
      extra.push(`${year} between 1900 and extract(year from now()) + 2 and ${year} ${op} $${filters.length}::int`);
    }
  }
  for(const [op,value] of [[">=",input.minPrice],["<=",input.maxPrice]] as const) {
    if(value && /^\d{1,15}$/.test(value)) {
      filters.push(value);
      extra.push(`asking_price_ex_vat > 0 and round(asking_price_ex_vat) ${op} $${filters.length}::numeric`);
    }
  }
  if (input.condition) {
    filters.push(input.condition);
    const visible = identityVisible || safePublicCondition(input.condition) ? "" : "advert_status = 'available' and ";
    extra.push(`${visible}lower(trim(condition_label)) = lower($${filters.length})`);
  }
  if (actor && input.pinned) {
    filters.push(actor);
    extra.push(`exists (select 1 from public.discovery_pins p where p.user_id=$1 and p.actor=$${filters.length}
      and p.tab='adverts' and p.target_key=advert.asset_key)`);
  }
  const typeColumn = identityVisible ? 'type_label' : 'taxonomy_type_label';
  const provinceColumn = identityVisible ? 'province' : 'public_province';
  const searchHaystack = identityVisible
    ? `concat_ws('|', title, brand_name, model_name, year_label, type_label,
        province, area, advertiser_name, condition_label, usage_amount, usage_unit)`
    : `concat_ws('|', taxonomy_brand_name, taxonomy_model_name,
        taxonomy_type_label, public_province, advert_status,
        case when advert_status = 'available' then concat_ws('|', title, brand_name, model_name, year_label, type_label, condition_label, usage_amount, usage_unit) end)`;
  const match = discoveryMatch('$2', typeColumn, searchHaystack,
    identityVisible ? 'model_name' : 'taxonomy_model_name');
  const statusMatch = `($3::text = 'all' or advert_status = $3
    or ($3 = 'historical' and advert_status in ('sold', 'ended')))`;
  const filteredWhere = `
    where ${match.where}
      and ($6::timestamptz is null or published_at >= $6)
      and ($7::timestamptz is null or published_at < $7)
      and ($4::text = 'all' or ${typeColumn} = $4)
      and ($5::text = 'all' or ${provinceColumn} = $5)
      ${extra.map(test => 'and ' + test).join(' ')}
  `;

  const db = getDb();
  const summaryResult = await db.query<SummaryRow>(
    `${RECENT_ADVERTS_CTE}
     select
       count(*)::int as all_count,
       count(*) filter (where advert_status = 'available')::int as active_count,
       count(*) filter (where ${statusMatch})::int as total_adverts,
       count(distinct advertiser_user_id) filter (where ${statusMatch})::int as advertiser_count,
       count(distinct ${provinceColumn}) filter (where ${statusMatch})::int as province_count
     from recent_marketplace_adverts advert
     ${filteredWhere}`,
    filters,
  );
  const totalItems = Math.max(0, integer(summaryResult.rows[0]?.total_adverts));
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;


  const [advertResult, typeResult, provinceResult] = await Promise.all([
    db.query<RecentAdvertRow>(
      `${RECENT_ADVERTS_CTE}
       select advert.* ${actor ? ', pin.pinned_at as pin_time' : ''}
       from recent_marketplace_adverts advert
       ${actor ? `left join public.discovery_pins pin on pin.user_id = $1 and pin.actor = $${filters.length+3}
         and pin.tab = 'adverts' and pin.target_key = advert.asset_key` : ''}
       ${filteredWhere} and ${statusMatch}
       order by ${actor ? 'pin_time desc nulls last,' : ''} ${search === '[]' ? '' : match.rank} published_at desc, id desc
       limit $${filters.length+1} offset $${filters.length+2}`,
      [...filters, pageSize, offset, ...(actor ? [actor] : [])],
    ),
    db.query<OptionRow>(
      `${RECENT_ADVERTS_CTE}
       select ${typeColumn} as value, count(*)::int as count,
              array_agg(distinct extract(year from published_at at time zone 'Africa/Johannesburg')::int) as years
       from recent_marketplace_adverts
       where ${match.where}
       group by ${typeColumn}
       order by ${typeColumn}`,
      [viewerUserId, search],
    ),
    db.query<OptionRow>(
      `${RECENT_ADVERTS_CTE}
       select ${provinceColumn} as value, count(*)::int as count
       from recent_marketplace_adverts
       where ${match.where}
       group by ${provinceColumn}
       order by ${provinceColumn}`,
      [viewerUserId, search],
    ),
  ]);

  const summaryRow = summaryResult.rows[0];
  const allCount = integer(summaryRow?.all_count);
  const activeCount = integer(summaryRow?.active_count);
  const rangeStart = totalItems ? offset + 1 : 0;
  const rangeEnd = totalItems ? Math.min(offset + pageSize, totalItems) : 0;

  return {
    adverts: advertResult.rows.map((row) => ({
      ...mapAdvert(row, identityVisible),
      ...(actor ? { pinned: Boolean(row.pin_time) } : {}),
    })),
    typeOptions: typeResult.rows.map(option).filter((item) => item.value),
    provinceOptions: provinceResult.rows.map(option).filter((item) => item.value),
    summary: {
      totalAdverts: totalItems,
      years: [...new Set(typeResult.rows.flatMap(row => row.years ?? []))].filter(year => year >= 2000 && year < 2100).sort((a, b) => b - a),
      allCount, activeCount, historicalCount: allCount - activeCount,
      advertiserCount: Math.max(0, integer(summaryRow?.advertiser_count)),
      provinceCount: Math.max(0, integer(summaryRow?.province_count)),
    },
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages,
      rangeStart,
      rangeEnd,
      hasPreviousPage: page > 1,
      hasNextPage: page < totalPages,
    },
  };
}

// Only fetch this payload when the viewer opens an ended advert. Reuse the
// history query so that a guessed ID cannot bypass ranking or lifecycle rules.
export async function readSharedArchive(viewerUserId: string, listingId: string) {
  if (!viewerUserId || !/^[0-9a-f-]{36}$/i.test(listingId)) return null;
  const result = await getDb().query<{
    marketplace_phone: string | null;
    marketplace_email: string | null;
    primary_image_url: string;
    image_urls: unknown;
  }>(`${RECENT_ADVERTS_CTE}
    select profile.marketplace_phone, profile.marketplace_email,
           advert.primary_image_url, advert.image_urls
      from recent_marketplace_adverts advert
      join public.account_profiles profile on profile.user_id = advert.advertiser_user_id
     where advert.id = $2 and advert.advert_status in ('sold', 'ended')
       and profile.share_archived_adverts is true
     limit 1`, [viewerUserId, listingId]);
  const row = result.rows[0];
  if (!row) return null;

  const phone = text(row.marketplace_phone);
  const email = text(row.marketplace_email);
  const digits = phone.replace(/\D/g, '');
  const number = /^0\d{9}$/.test(digits) ? '27' + digits.slice(1) : digits;
  const validPhone = /^\+?[0-9() .-]+$/.test(phone) && /^[1-9]\d{7,14}$/.test(number) && !/^270+$/.test(number);
  const imageUrls = gallery(row.primary_image_url, row.image_urls);
  return {
    imageUrls,
    phone: validPhone ? phone : '',
    number: validPhone ? number : '',
    email: /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email) ? email : '',
  };
}
