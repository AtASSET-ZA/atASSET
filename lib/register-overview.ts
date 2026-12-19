import {staleValuationNeedsAction} from './automatic-valuation-status';
import {licenceLabels, reportedLicenceStatus} from './licence-share-readiness';

type OverviewAsset = Parameters<typeof reportedLicenceStatus>[0] & {
  value: number;
  selectedMethod: string;
  valuationRunId: number | null;
  aim4priceValueExVat: number | null;
  equipmentFamilyKey?: string;
  equipmentFamilyLabel?: string;
  typedModelName?: string;
  normalizedTypedModelName?: string;
  brandName?: string;
  modelName?: string;
};

export type OverviewField = 'Details' | 'Replacement' | 'Insured' | 'Finance' | 'Licence' | 'Value' | 'Revalue' | 'Mapped' | 'Photos' | 'Documents';

export type OverviewMetric<T> = {
  label: string;
  field: OverviewField;
  assets: T[];
  amount: number | null;
  included: number;
};

export function hasRegisterCoordinates(asset: {lastKnownLat?: unknown; lastKnownLng?: unknown}) {
  if (asset.lastKnownLat == null || asset.lastKnownLng == null) return false;
  const lat = Number(asset.lastKnownLat);
  const lng = Number(asset.lastKnownLng);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);
}

export function hasRegisterValuation(asset: Pick<OverviewAsset,'valuationRunId'|'selectedMethod'|'aim4priceValueExVat'>) {
  return asset.valuationRunId != null || asset.selectedMethod === 'aim4price' || asset.aim4priceValueExVat != null;
}

function assetCategory(asset: OverviewAsset) {
  switch (asset.kind) {
    case 'property': case 'tools': case 'stock': case 'boat': case 'other': return asset.kind;
    case 'vehicle': return 'vehicles';
  }
  const specs = asset.specsJson ?? {};
  if (specs.valuationAssetKind) return 'equipment';
  // Older assets may only have the vehicle category in the catalogue metadata.
  const description = [
    asset.kind, asset.equipmentFamilyKey, asset.equipmentFamilyLabel, asset.typedModelName,
    asset.normalizedTypedModelName, asset.brandName, asset.modelName, specs.assetType, specs.asset_type,
    specs.category, specs.assetCategory, specs.asset_category, specs.sector, specs.sectorKey, specs.sector_key,
    specs.equipmentType, specs.equipment_type, specs.vehicleType, specs.vehicle_type,
  ].join(' ').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ');
  return /\b(vehicle|motor|cars?|bakkies?|ldv|trucks?|trailers?|bus|buses|motorcycles?|quads?|atv|utv|sxs|side by side|suv|sedan|hatch|hatchback|van|taxi)\b/.test(description)
    ? 'vehicles' : 'equipment';
}

type OverviewInputs<T> = {
  counted: (asset: T) => boolean;
  replacement: (asset: T) => number | null;
  insuredValue: (asset: T) => number | null;
  insured: (asset: T) => boolean;
  financed: (asset: T) => boolean;
  photos: (asset: T) => boolean;
  documents: (asset: T) => boolean;
};

/** Shared by the register cards, the six owner tabs, and PDF and spreadsheet summaries.
 * A metric retains the exact assets counted so opening it never runs a different filter.
 */
export function registerOverview<T extends OverviewAsset & {lastKnownLat?: unknown; lastKnownLng?: unknown}>(
  assets: T[], read: OverviewInputs<T>, date = new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}),
) {
  const metric = (label: string, field: OverviewField = 'Details'): OverviewMetric<T> =>
    ({label, field, assets: [], amount: null, included: 0});
  const all = metric('Total assets');
  const replacement = metric('Replacement value', 'Replacement');
  const insured = metric('Assets insured', 'Insured');
  const missingCover = metric('Insured amount missing', 'Insured');
  const financed = metric('Assets financed', 'Finance');
  const valued = metric('atASSET assets', 'Value');
  const manual = metric('Manual assets', 'Value');
  const stale = metric('Valuation needs updating', 'Revalue');
  const licences = Object.entries(licenceLabels).map(([status,label]) => ({status, row: metric(label, 'Licence')}));
  const byStatus = new Map(licences.map(({status,row}) => [status,row]));
  const categories = {
    property: metric('Property'), equipment: metric('Equipment'), tools: metric('Tools'),
    stock: metric('Stock'), vehicles: metric('Vehicles'), boat: metric('Boats'), other: metric('Other'),
  };
  const replacements = new Map(Object.values(categories).map(row => [row, metric(row.label, 'Replacement')]));
  const mapped = metric('Assets mapped', 'Mapped');
  const unmapped = metric('Location missing', 'Mapped');
  const photos = metric('Assets with photos', 'Photos');
  const missingPhotos = metric('Photos missing', 'Photos');
  const documents = metric('Assets with documents', 'Documents');
  const missingDocuments = metric('Documents missing', 'Documents');
  for (const asset of assets) {
    const counted = read.counted(asset);
    const current = counted && Number.isFinite(asset.value) ? Math.round(asset.value) : null;
    const add = (row: OverviewMetric<T>, amount: number | null = current) => {
      row.assets.push(asset);
      if (amount != null) {
        row.included++;
        row.amount = (row.amount ?? 0) + amount;
      }
    };
    add(all);
    const type = categories[assetCategory(asset)];
    add(type);
    add(hasRegisterValuation(asset) ? valued : manual);
    const specs = asset.specsJson ?? {};
    if (asset.selectedMethod !== 'manual' && (asset.valuationRunId != null || specs.automaticValuationStatus)
        && staleValuationNeedsAction(specs) && /^(1|true|yes)$/i.test(String(specs.valuationNeedsUpdate ?? specs.valuation_needs_update).trim())) add(stale);
    const price = read.replacement(asset);
    if (price != null && Number.isFinite(price)) {
      add(replacement, counted ? price : null);
      add(replacements.get(type)!, counted ? price : null);
    }
    if (read.financed(asset)) add(financed);
    if (read.insured(asset)) {
      // An item may still have its own cover when its market value is counted with a primary asset.
      const amount = read.insuredValue(asset);
      add(insured, amount);
      if (amount == null) add(missingCover, null);
    }
    add(byStatus.get(reportedLicenceStatus(asset,date))!);
    add(hasRegisterCoordinates(asset) ? mapped : unmapped);
    add(read.photos(asset) ? photos : missingPhotos);
    add(read.documents(asset) ? documents : missingDocuments);
  }
  const licensed = {...byStatus.get('yes')!, label:'Assets licensed'};
  const recordedCover = {...insured, label: 'Recorded insured value'};
  const financedValue = {...financed, label: 'Value of financed assets'};
  const sections = {
    values: {title:'Register values', rows:[all, replacement, recordedCover, financedValue]},
    status: {title:'Status', rows:[insured, licensed, financed, missingCover]},
    licences: {title:'Licence status', rows:licences.map(({row})=>row).filter(row=>row.assets.length), hasValueColumn:false},
    valuation: {title:'Valuation source', rows:[valued,manual,stale]},
    types: {title:'Asset types', rows:Object.values(categories)},
    supporting: {title:'Supporting information', rows:[mapped,unmapped,photos,missingPhotos,documents,missingDocuments], hasValueColumn:false},
  };
  function typeRow(row: OverviewMetric<T>, prices: OverviewMetric<T>) {
    return {
      label: row === all ? 'All assets' : row.label,
      count: row.assets.length,
      current: row.amount, currentCount: row.included,
      replacement: prices.amount, replacementCount: prices.included,
      share: all.amount && row.amount != null ? row.amount / all.amount : null,
    };
  }
  const typeValues = {
    rows: sections.types.rows.filter(row => row.assets.length).map(row => typeRow(row, replacements.get(row)!)),
    total: typeRow(all, replacement),
  };
  return {all, replacement, insured, financed, licensed, valued, manual, sections, typeValues};
}

export function overviewMetricLabel<T>(row: OverviewMetric<T>) {
  const count = row.assets.length;
  if (row.included === count || row.label === 'Insured amount missing') return row.label;
  return row.label + ' (' + row.included + ' of ' + count + ' included)';
}

/** The owner, selected asset and group print previews all use this same explanation. */
export function insuredAmountNote<T>(row: OverviewMetric<T>, money: (amount: number) => string) {
  if (row.amount == null) return 'No insured amount recorded';
  const coverage = row.included === row.assets.length ? '' : ' · ' + row.included + ' of ' + row.assets.length + ' included';
  return money(row.amount) + ' excl. VAT' + coverage;
}

/** Shared by the owner dialog and its printable status sheet. */
export function informationRows<T extends {serialNumber?:string|null}>(
  assets:T[], supporting:OverviewMetric<T>[], hasUsage:(asset:T)=>boolean,
) {
  const labels=['Mapped','Unmapped','With photos','Without photos','With documents','Without documents'];
  const rows:{label:string;field:string;assets:T[]}[]=supporting.map(({assets,field},index)=>({label:labels[index],assets,field}));
  for(const [label,field,has] of [
    ['serial numbers','Serial / VIN',(asset:T)=>!!asset.serialNumber?.trim()],
    ['usage','Details',hasUsage],
  ] as const) {
    const present:T[]=[],absent:T[]=[];
    assets.forEach(asset=>(has(asset)?present:absent).push(asset));
    rows.push({label:'With '+label,field,assets:present},{label:'Without '+label,field,assets:absent});
  }
  return rows;
}
