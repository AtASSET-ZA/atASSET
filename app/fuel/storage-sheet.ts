import { checkFuelRow, fuelCellValue, labels, serialKey, type FuelRow } from '../../lib/fuel-sheet';
import type { MissingFuelAsset } from './missing-fuel-entry-modal';

export type StorageColumn = keyof typeof labels;
export type Editable = Exclude<StorageColumn, 'balance' | 'fuelType'>;
export const groups = {
  'Entry details': ['serial', 'litres', 'date', 'time', 'fuelType'],
  'Asset readings': ['before', 'after', 'unit', 'reading', 'balance'],
  'Additional details': ['operator', 'activity', 'place', 'notes'],
} satisfies Record<string, StorageColumn[]>;
export const fields: Editable[] = [
  'date', 'time', 'litres', 'operator', 'activity', 'place',
  'before', 'after', 'unit', 'reading', 'serial', 'notes',
];
export const defaults: StorageColumn[] = ['notes', 'fuelType'];
export function loadVisibility(key: string): StorageColumn[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(saved))
      return Object.values(groups).flat().filter(k => k !== 'serial' && saved.includes(k));
  } catch { /* Storage may be unavailable in private browsing. */ }
  return defaults;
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
  index: Map<string, MissingFuelAsset | null>,
) {
  const value = fuelCellValue(field, input);
  const next = rows.slice();
  let changed = 0;
  let error = '';
  if (value) for (const i of targets) {
    const row = rows[i];
    if ((!replace && row[field]?.trim()) || row[field] === value) continue;
    const candidate = { ...row, [field]: value };
    const { errors, metric } = checkFuelRow(candidate, false);
    const asset = index.get(serialKey(candidate.serial || ''));
    let issue = errors[field];
    if (field === 'serial' && !asset) issue = asset === null ? 'Ambiguous serial number.' : 'Serial number not found.';
    if ((field === 'serial' || field === 'unit') && asset && metric)
      issue ||= unitError(asset, metric);
    if (field === 'unit' && row.reading?.trim()) issue ||= errors.reading;
    if (field === 'before' && row.after?.trim()) issue ||= errors.after;
    if (field === 'date' && row.time?.trim()) issue ||= errors.time;
    if (issue && !error) error = 'Row ' + (i + 1) + ' · ' + issue;
    next[i] = candidate;
    changed++;
  }
  return { next, changed, error };
}
