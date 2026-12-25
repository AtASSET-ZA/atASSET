import { checkFuelRow, fuelCellValue, labels, slipLabels, type Column, serialKey, type FuelRow } from '../../lib/fuel-sheet';
import type { MissingFuelAsset } from './missing-fuel-entry-modal';

export type StorageColumn = keyof typeof labels;
type SlipColumn = keyof typeof slipLabels;
export type Editable = Exclude<Column, 'balance'>;
export const slipGroups = {
  'Slip details': ['serial', 'supplierName', 'date', 'time', 'fuelType', 'litres', 'pricePerLitre',
    'totalAmount', 'slipNumber', 'transactionNumber'],
  'Asset and work': ['before', 'after', 'unit', 'reading', 'operator', 'activity', 'place', 'notes'],
  'Payment and VAT': ['paymentMethod', 'cardType', 'cardLast4', 'supplierVatNumber', 'vatIncluded',
    'vatRate', 'vatAmount', 'merchantNumber', 'terminalNumber', 'siteNumber'],
} satisfies Record<string, SlipColumn[]>;

export function optionalColumn(key: Column, slips: boolean) {
  return (
    (!slips && key === 'fuelType') ||
    key === 'notes' ||
    key === 'time' ||
    (slips &&
      [
        'slipNumber',
        'transactionNumber',
        'paymentMethod',
        'cardType',
        'cardLast4',
        'supplierVatNumber',
        'vatIncluded',
        'vatRate',
        'vatAmount',
        'merchantNumber',
        'terminalNumber',
        'siteNumber',
      ].includes(key))
  );
}

export const groups = {
  'Entry details': ['serial', 'litres', 'date', 'time', 'fuelType'],
  'Asset readings': ['before', 'after', 'unit', 'reading', 'balance'],
  'Additional details': ['operator', 'activity', 'place', 'notes'],
} satisfies Record<string, StorageColumn[]>;
export const fields: Exclude<StorageColumn, "balance" | "fuelType">[] = [
  'date', 'time', 'litres', 'operator', 'activity', 'place',
  'before', 'after', 'unit', 'reading', 'serial', 'notes',
];
export const defaults: StorageColumn[] = ['notes', 'fuelType'];
export const slipDefaults = (Object.keys(slipLabels) as SlipColumn[]).filter(k => k !== 'time' && optionalColumn(k,true));
export function loadVisibility(key: string, slips = false): Column[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(saved))
      return Object.values(slips ? slipGroups : groups).flat().filter(k => k !== 'serial' && saved.includes(k));
  } catch { /* Storage may be unavailable in private browsing. */ }
  return slips ? slipDefaults : defaults;
}

export function bulkTargets(rows: FuelRow[], selected: number[]) {
  const selection = new Set(selected);
  return rows.flatMap((row, i) =>
    (!selection.size || selection.has(i)) && Object.values(row).some(v => v?.trim()) ? [i] : [],
  );
}

export function unitError(asset: MissingFuelAsset, metric: string) {
  if (metric && metric !== 'none' &&
    !(asset.usageMetric === 'both' ? metric === 'hours' || metric === 'km' : metric === asset.usageMetric))
    return 'Check usage unit for ' + asset.title + ' (' + asset.usageMetric + ').';
}

// Preview and Apply use the same rows. Incomplete unrelated cells can be filled in later.
export function planEdit(
  rows: FuelRow[], targets: number[], field: Editable, input: string, replace: boolean,
  index: Map<string, MissingFuelAsset | null>, slips = false,
) {
  const value = fuelCellValue(field, input);
  if (!(slips ? field in slipLabels : fields.some(k => k === field)))
    return { next: rows, changed: 0, error: 'Choose an editable field.' };
  const next = rows.slice();
  let changed = 0;
  let error = '';
  if (value) for (const i of targets) {
    const row = rows[i];
    if ((!replace && row[field]?.trim()) || row[field] === value) continue;
    const candidate = { ...row, [field]: value };
    const { errors, metric } = checkFuelRow(candidate, slips);
    const asset = index.get(serialKey(candidate.serial || ''));
    let issue = errors[field];
    if (field === 'serial' && !asset) issue = asset === null ? 'Ambiguous serial number.' : 'Serial number not found.';
    if ((field === 'serial' || field === 'unit') && asset && metric)
      issue ||= unitError(asset, metric);
    if (field === 'unit' && row.reading?.trim()) issue ||= errors.reading;
    if (field === 'before' && row.after?.trim()) issue ||= errors.after;
    if (field === 'date' && row.time?.trim()) issue ||= errors.time;
    if (slips && (field === 'pricePerLitre' || field === 'totalAmount' || field === 'litres')) {
      // Permit entering price before litres, but reject inconsistent explicit amounts.
      if (field !== 'litres' && !candidate.litres?.trim() && Number(value.replace(',', '.')) > 0)
        issue = checkFuelRow({ litres: '1', [field]: value }, true).errors[field];
      if (candidate.litres?.trim() && candidate.pricePerLitre?.trim() && candidate.totalAmount?.trim())
        issue ||= errors.totalAmount || errors.pricePerLitre;
      if (candidate.vatAmount?.trim()) issue ||= errors.vatAmount;
    }
    if (issue && !error) error = 'Row ' + (i + 1) + ' · ' + issue;
    next[i] = candidate;
    changed++;
  }
  return { next, changed, error };
}

export type SlipIdentity = {
  assetId?:string; supplierName?:string; slipNumber?:string; transactionNumber?:string;
  documentDate?:string; documentTime?:string|null; litres?:number|null; totalAmount?:number|null;
};
export function slipWarnings(entries:SlipIdentity[], prior:SlipIdentity[], files:(File|undefined)[]) {
  const seen=new Map<string,string>();
  const normal=(s?:string)=>s?.trim().toLowerCase();
  function inspect(s:SlipIdentity, origin:string, file?:File) {
    const keys:string[]=[];
    const supplier=normal(s.supplierName);
    if(supplier) {
      for(const k of ['slipNumber','transactionNumber'] as const)
      {
        const ref = normal(s[k])?.replace(/[\s./_-]+/g, '');
        if (ref) keys.push(JSON.stringify([supplier,k,ref]));
      }
      if(s.assetId && s.documentDate && s.litres && s.totalAmount)
        keys.push(JSON.stringify([s.assetId,s.documentDate,s.litres,Math.round(s.totalAmount*100)]));
    }
    if(file)keys.push(JSON.stringify(['file',file.name,file.size,file.lastModified]));
    let match='';
    for(const key of keys) {
      const other=seen.get(key);
      if(other && !match)match=(key.startsWith('["file",')?'Similar attachment':'Possible duplicate slip')+' · matches '+other;
      if(!other)seen.set(key,origin);
    }
    return match;
  }
  prior.forEach(s=>inspect(s,'a saved slip'));
  return entries.map((s,i)=>inspect(s,'row '+(i+1),files[i]));
}
