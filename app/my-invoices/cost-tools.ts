import {
  amount, categoryKey, checkCosts, columns, invoiceDay, required,
  type Key, type Row, type SheetAsset,
} from '../../lib/cost-sheet';
import { costCategories } from '../../lib/cost-categories';

export const groups = {
  'Invoice details': ['asset', 'supplierName', 'invoiceNumber', 'invoiceDate', 'costCategory'],
  'Financial details': ['subtotalExVat', 'vatAmount', 'totalIncVat'],
  'Work details': ['usageReading', 'maintenanceWorkDone', 'partsSupplied', 'repairWorkDone', 'notes'],
} satisfies Record<string, Key[]>;
export const money = new Intl.NumberFormat('af-ZA', { style: 'currency', currency: 'ZAR' });
export const amounts = ['subtotalExVat', 'vatAmount', 'totalIncVat'] as const;
type AmountKey = (typeof amounts)[number];
export const financial = (key: Key): key is AmountKey => amounts.some(k => k === key);
export function formatCell(k: Key, value: string) {
  if (k === 'invoiceDate') return invoiceDay(value)?.split('-').reverse().join('/') || value;
  if (k === 'costCategory') return costCategories.find(c => c.value === categoryKey(value))?.label || value;
  if (financial(k)) {
    const n = amount(value);
    if (n !== null && Number.isFinite(n)) return money.format(n);
  }
  return value;
}

const preference = 'atasset:cost-sheet:hidden';
export const optionalColumns: Key[] = groups['Work details'];
export function loadVisibility(): Key[] {
  try {
    const saved = JSON.parse(localStorage.getItem(preference) ?? 'null');
    if (Array.isArray(saved)) return columns.filter(k => !required.includes(k) && saved.includes(k));
  } catch { /* The sheet also works without browser storage. */ }
  return [...optionalColumns];
}
export function saveVisibility(keys: Key[]) {
  try { localStorage.setItem(preference, JSON.stringify(keys)); } catch { /* Session only. */ }
}

export type Checked = ReturnType<typeof checkCosts>;
export type Prior = Parameters<typeof checkCosts>[2];
export function target({ row }: Checked[number]) {
  return !row.excluded && (Boolean(row.file) || columns.some(k => row[k]?.trim()));
}
export function totalCents(checked: Checked, key: AmountKey) {
  let sum = 0;
  for (const item of checked) {
    if (!target(item)) continue;
    const value = item.data[key];
    if (amounts.some(k => item.errors[k]) || value === null || !Number.isFinite(value)) return null;
    sum += Math.round(value * 100);
    if (!Number.isSafeInteger(sum)) return null;
  }
  return sum;
}
export const displayTotal = (cents: number | null) => cents === null ? '—' : money.format(cents / 100);

// A computed amount is visible in the sheet, even when its source cell is empty.
function occupied(item: Checked[number], key: Key) {
  return !!item.row[key]?.trim() || (financial(key) && !item.errors[key] && item.data[key] !== null);
}

export function planEdit(
  checked: Checked, assets: SheetAsset[], invoices: Prior, today: string,
  key: Key, input: string, replace: boolean, selected?: ReadonlySet<number>,
) {
  const value = input.trim();
  const changed: number[] = [];
  const rows = checked.map(item => {
    if ((selected?.size && !selected.has(item.i)) || !value || !target(item) || (!replace && occupied(item, key))) return item.row;
    const previous = item.row[key]?.trim() || '';
    if (previous === value || (key === 'invoiceDate' || key === 'costCategory' || financial(key)) &&
        formatCell(key, previous) === formatCell(key, value)) return item.row;
    if (financial(key) && !previous && !item.errors[key] && item.data[key] === amount(value)) return item.row;
    changed.push(item.i);
    return { ...item.row, [key]: value };
  });
  const after = changed.length ? checkCosts(rows, assets, invoices, today) : checked;
  let error = '';
  const warnings = new Set<string>();
  for (const i of changed) {
    const { errors, warnings: alerts, row } = after[i];
    let issue = errors[key];
    if (key === 'asset' && row.usageReading?.trim()) issue ||= errors.usageReading;
    if (financial(key)) {
      for (const k of amounts) {
        // A subtotal or VAT alone is a legitimate intermediate draft.
        if (k === 'totalIncVat' && !row.totalIncVat?.trim() &&
            (!row.subtotalExVat?.trim() || !row.vatAmount?.trim())) continue;
        issue ||= errors[k];
      }
    }
    if (issue && !error) error = 'Row ' + (i + 1) + ' · ' + issue;
    for (const warning of alerts) warnings.add(warning);
  }
  return { rows, changed, error, warnings: [...warnings], after };
}
