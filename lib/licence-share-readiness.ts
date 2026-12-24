export const licenceLabels = {
  yes: 'Licensed',
  expired: 'Expired',
  no: 'Unlicensed',
  deregistration_pending: 'Deregistration pending',
  deregistered: 'Deregistered',
  unknown: 'Unknown',
  not_applicable: 'Not applicable',
} as const;

export type LicenceStatus = keyof typeof licenceLabels;
type EquipmentDescriptor = {
  specsJson?: Record<string, unknown> | null;
  equipmentFamilyKey?: string;
  equipmentFamilyLabel?: string;
};
type LicenceAsset = EquipmentDescriptor & { kind?: unknown; isLicensed?: unknown };

// These families describe installed equipment. A fixed telehandler or a stationary
// concrete pump can still travel between jobs and does not belong in this list.
const installedEquipment = new Set([
  'dock_leveller', 'fixed_lift_table', 'overhead_travelling_crane', 'industrial_bucket_elevator',
  'stationary_asphalt_plant', 'stationary_concrete_batching_plant',
]);

export function equipmentFamilyKey(asset: EquipmentDescriptor): string {
  const specs = asset.specsJson ?? {};
  const catalogue = specs.basic_catalogue as {familyKey?: string} | undefined;
  const family = asset.equipmentFamilyKey || specs.familyKey || specs.family_key || specs.basic_family_key ||
    catalogue?.familyKey || asset.equipmentFamilyLabel || specs.basic_family_label || '';
  return String(family).toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

export function isInstalledEquipmentFamily(family: string): boolean {
  return /^(centre|center)_pivot/.test(family) || installedEquipment.has(family);
}

export function licenceApplies(kind: unknown) {
  return kind === 'vehicle' || kind === 'tractor' || kind === 'equipment';
}

export function parseLicenceStatus(value: unknown): LicenceStatus | undefined {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (Object.hasOwn(licenceLabels, key)) return key as LicenceStatus;
  if (['licensed','licenced','true','y','is_licensed'].includes(key)) return 'yes';
  if (['unlicensed','unlicenced','not_licensed','not_licenced','false','n'].includes(key)) return 'no';
  if (key === 'scrapped_/_deregistered') return 'deregistered';
  if (['n/a','na','n_a','not_aplicable','not_relevant','does_not_apply'].includes(key)) return 'not_applicable';
  if (['not_sure','unsure'].includes(key)) return 'unknown';
}

export function assetLicenceStatus(asset: LicenceAsset): LicenceStatus {
  if (asset.kind && !licenceApplies(asset.kind)) return 'not_applicable';
  const specs = asset.specsJson ?? {};
  const status = [specs.licenseStatus,specs.license_status,specs.licensedStatus,specs.licensed_status,
    specs.licenceStatus,specs.licence_status,specs.licencedStatus,specs.licenced_status].map(parseLicenceStatus).find(Boolean);
  if (status && status!=='unknown') return status;
  if (asset.isLicensed===true) return 'yes';
  if (asset.kind==='equipment' && isInstalledEquipmentFamily(equipmentFamilyKey(asset))) return 'not_applicable';
  return status || 'unknown';
}

export function licenceCanRenew(status: LicenceStatus) {
  return status === 'yes' || status === 'expired';
}

export function licenceHasDetails(status: LicenceStatus) {
  return licenceCanRenew(status) || status === 'deregistered';
}

export function licenceShowsRegistration(status: LicenceStatus) {
  return status !== 'unknown' && status !== 'not_applicable';
}

export function licenceShareRenewalDate(asset: LicenceAsset): string {
  const specs = asset.specsJson ?? {};
  return String(specs.licenseRenewalDate || specs.license_renewal_date || specs.licenceRenewalDate || specs.licence_renewal_date || '').trim();
}

function validDiscDate(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === date;
}

export function licenceRenewalConflict(status: string | undefined, expiry?: string,
  today = new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'})) {
  // A disc remains valid through its expiry date. Only the user can confirm a renewal.
  return status === 'expired' && !!expiry && validDiscDate(expiry) && expiry >= today;
}

export const confirmLicenceRenewal = 'Mark the disc as Licensed or correct the expiry date.';

export function licenceShareMissingDetails(asset: LicenceAsset, today?: string): string[] {
  const missing: string[] = [];
  const status = assetLicenceStatus(asset);
  if (!licenceCanRenew(status)) missing.push('Licensed or expired status');
  const date = licenceShareRenewalDate(asset);
  if (!validDiscDate(date)) missing.push('Valid renewal / expiry date');
  else if (licenceRenewalConflict(status,date,today)) missing.push('Licence status matching the expiry date');
  return missing;
}

// Only compare identifiers already visible in this register or share.
export function licenceDuplicates(rows:{registration?:string;serial?:string}[]) {
  const clean=(value='')=>value.toUpperCase().replace(/[\s-]/g,'');
  const keys=rows.map(row=>[clean(row.registration),clean(row.serial)]);
  const counts=[new Map<string,number>(),new Map<string,number>()];
  for (const pair of keys) pair.forEach((key,i)=>{
    if (key && !['N/A','UNKNOWN','NOTAVAILABLE','NOTRECORDED','NONE'].includes(key))
      counts[i].set(key,(counts[i].get(key) || 0)+1);
  });
  return keys.map(([reg,serial])=>[(counts[0].get(reg) || 0)>1 && 'registration number',
    (counts[1].get(serial) || 0)>1 && 'serial / VIN'].filter(Boolean).join(' and '));
}

const discCalendar = new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Johannesburg'});
export function licenceDiscExpired(expiry: string, date?: string) {
  return !!expiry && validDiscDate(expiry) && expiry < (date ?? discCalendar.format());
}

export function reportedLicenceStatus(asset:LicenceAsset, date?:string):LicenceStatus {
  const recorded = assetLicenceStatus(asset);
  return recorded === 'yes' && licenceDiscExpired(licenceShareRenewalDate(asset), date) ? 'expired' : recorded;
}

export function licenceStatusCounts(assets: readonly LicenceAsset[], date?:string) {
  const counts = new Map<LicenceStatus,number>();
  for (const asset of assets) {
    const status = reportedLicenceStatus(asset,date);
    counts.set(status,(counts.get(status) ?? 0) + 1);
  }
  return Object.entries(licenceLabels).flatMap(([status,label]) => {
    const count = counts.get(status as LicenceStatus);
    return count ? [{label,count}] : [];
  });
}
