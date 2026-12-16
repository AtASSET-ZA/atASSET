import { costCategories } from './cost-categories';
import { duplicateCost, readingConflict } from '../app/my-invoices/ledger-checks';

export const maxCosts = 250;
export const labels = {
  asset: 'Asset identifier',
  supplierName: 'Supplier name',
  invoiceNumber: 'Invoice number',
  invoiceDate: 'Invoice date',
  costCategory: 'Cost category',
  subtotalExVat: 'Subtotal excl. VAT',
  vatAmount: 'VAT amount',
  totalIncVat: 'Total incl. VAT',
  usageReading: 'Usage reading',
  maintenanceWorkDone: 'Maintenance work done',
  partsSupplied: 'Parts supplied',
  repairWorkDone: 'Repair work done',
  notes: 'Description and notes',
};
export type Key = keyof typeof labels;
export const columns = Object.keys(labels) as Key[];
export const required: Key[] = ['asset', 'supplierName', 'invoiceDate', 'costCategory', 'totalIncVat'];
export type Row = Partial<Record<Key, string>> & { assetId?: string; excluded?: boolean };
export type SheetAsset = {
  id: string;
  title: string;
  serialNumber?: string;
  identifiers?: string[];
  usageMetric: string;
  usageReading: number | null;
};
const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
const token = (v: string) => norm(v).replace(/[ ._*/()-]/g, '');
const aliases: Record<Key, string[]> = {
  asset: [
    'asset',
    'asset name',
    'asset code',
    'asset reference',
    'registration',
    'registration number',
    'reg no',
    'VIN',
    'serial number',
    'serial/VIN',
    'asset ID',
  ],
  supplierName: ['supplier', 'vendor', 'payee'],
  invoiceNumber: ['invoice', 'invoice no', 'invoice #', 'bill number'],
  invoiceDate: ['date', 'bill date'],
  costCategory: ['category', 'type'],
  subtotalExVat: ['subtotal', 'excl VAT', 'amount excl VAT', 'net'],
  vatAmount: ['VAT', 'tax'],
  totalIncVat: ['total', 'total inc VAT', 'amount incl VAT', 'gross'],
  usageReading: ['usage', 'reading', 'meter reading'],
  maintenanceWorkDone: ['maintenance', 'service'],
  partsSupplied: ['parts'],
  repairWorkDone: ['repairs', 'repair'],
  notes: ['notes', 'description'],
};
export function heading(value: string) {
  return (
    columns.find((key) => [labels[key], key, ...aliases[key]].some((v) => token(v) === token(value))) ?? ''
  );
}
export function categoryKey(value: string) {
  if (!token(value)) return '';
  return (
    costCategories.find((c) =>
      [c.label, c.value, c.code, 'shortLabel' in c ? c.shortLabel : ''].some(
        (v) => token(v || '') === token(value),
      ),
    )?.value ?? ''
  );
}
export function invoiceDay(value: string) {
  const input = value.trim();
  const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(input);
  const iso = local ? [local[3], local[2].padStart(2, '0'), local[1].padStart(2, '0')].join('-') : input;
  if (iso.startsWith('0000-') || !/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(Date.parse(iso)))
    return '';
  return new Date(iso).toISOString().slice(0, 10) === iso ? iso : '';
}
export function amount(value: string, currency = true) {
  let text = value.trim();
  if (!text) return null;
  if (currency) text = text.replace(/^(?:ZAR|R)\s*/i, '');
  // Only accept unambiguous currency, including SA grouped thousands and decimal commas.
  if (!/^(?:\d+|\d{1,3}(?:\s\d{3})+)(?:[.,]\d{1,2})?$/.test(text)) {
    if (!/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(text)) return NaN;
    text = text.replace(/,/g, '');
  }
  const n = Number(text.replace(/\s/g, '').replace(',', '.'));
  return n < 1e12 ? n : NaN;
}
export function assetIndex(assets: SheetAsset[]) {
  const index = new Map<string, SheetAsset[]>();
  for (const asset of assets) {
    for (const key of new Set(
      [asset.id, asset.title, asset.serialNumber || '', ...(asset.identifiers ?? [])].map(norm).filter(Boolean),
    )) {
      const found = index.get(key) ?? [];
      found.push(asset);
      index.set(key, found);
    }
  }
  return index;
}
type Prior = Parameters<typeof duplicateCost>[0];
export function checkCosts(rows: Row[], assets: SheetAsset[], prior: Prior, today: string) {
  const index = assetIndex(assets);
  const parsed = rows.map((row, i) => {
    const errors: Partial<Record<Key, string>> = {};
    const warnings: string[] = [];
    const get = (k: Key) => row[k]?.trim() || '';
    const matches = index.get(norm(get('asset'))) ?? [];
    const asset = row.assetId
      ? assets.find((a) => a.id === row.assetId)
      : matches.length === 1
        ? matches[0]
        : undefined;
    if (!asset)
      errors.asset =
        matches.length > 1 ? 'Review required. Choose the correct asset.' : 'Unmatched. Choose a saved asset.';
    const supplierName = get('supplierName'),
      invoiceNumber = get('invoiceNumber'),
      invoiceDate = invoiceDay(get('invoiceDate')),
      costCategory = categoryKey(get('costCategory'));
    if (!supplierName) errors.supplierName = 'Enter a supplier.';
    if (!invoiceDate) errors.invoiceDate = 'Enter DD/MM/YYYY or YYYY-MM-DD.';
    if (!costCategory) errors.costCategory = 'Choose a category.';
    for (const key of columns) {
      const limit = key === 'supplierName' ? 180 : key === 'invoiceNumber' ? 120 : 5000;
      if (get(key).length > limit) errors[key] = 'Use at most ' + limit + ' characters.';
    }
    for (const key of ['subtotalExVat', 'vatAmount', 'totalIncVat'] as const) {
      if (Number.isNaN(amount(get(key)))) errors[key] = 'Enter a non-negative amount with up to two decimals.';
    }
    const totalIncVat = amount(get('totalIncVat')) ?? 0,
      vatAmount = amount(get('vatAmount')),
      subtotalExVat = amount(get('subtotalExVat'));
    if (totalIncVat <= 0) errors.totalIncVat = 'Enter a positive total.';
    const usageMetric = asset?.usageMetric ?? 'none';
    const usageReading = amount(
      usageMetric === 'percentage' ? get('usageReading').replace(/%$/, '') : get('usageReading'),
      false,
    );
    if (
      Number.isNaN(usageReading) ||
      (usageReading !== null &&
        (usageMetric === 'none' ||
          usageMetric === 'not_applicable' ||
          (usageMetric === 'percentage' && usageReading > 100)))
    )
      errors.usageReading = 'Check the reading and asset unit.';
    const cents = (n: number) => Math.round(n * 100);
    if (
      !errors.totalIncVat &&
      !errors.vatAmount &&
      !errors.subtotalExVat &&
      ((subtotalExVat !== null &&
        vatAmount !== null &&
        cents(subtotalExVat) + cents(vatAmount) !== cents(totalIncVat)) ||
        (vatAmount ?? 0) > totalIncVat ||
        (subtotalExVat ?? 0) > totalIncVat)
    )
      warnings.push('Check the subtotal, VAT and total.');
    const data = {
      assetId: asset?.id ?? '',
      supplierName,
      invoiceNumber,
      invoiceDate,
      costCategory,
      subtotalExVat,
      vatAmount,
      totalIncVat,
      usageMetric,
      usageReading,
      notes: get('notes'),
      repairWorkDone: get('repairWorkDone'),
      partsSupplied: get('partsSupplied'),
      maintenanceWorkDone: get('maintenanceWorkDone'),
    };
    return { data, asset, errors, warnings, i, row };
  });
  const batch = parsed
    .filter((r) => !r.row.excluded && !Object.keys(r.errors).length)
    .map((r) => ({ ...r.data, id: String(r.i), assetTitle: r.asset!.title }));
  for (const r of parsed) {
    if (r.row.excluded) continue;
    const others = batch.filter((b) => b.id !== String(r.i));
    const d = r.data;
    const duplicate = (rows: Prior) =>
      duplicateCost(rows, d, d.totalIncVat) ||
      (!d.invoiceNumber &&
        d.assetId &&
        d.supplierName &&
        rows.some(
          (old) =>
            !old.invoiceNumber &&
            old.assetId === d.assetId &&
            old.invoiceDate === d.invoiceDate &&
            norm(old.supplierName) === norm(d.supplierName) &&
            old.totalIncVat === d.totalIncVat,
        ));
    if (duplicate(prior)) r.warnings.push('Possible duplicate in the ledger.');
    if (duplicate(others)) r.warnings.push('Possible duplicate in this sheet.');
    if (r.asset && d.usageReading !== null && !r.errors.usageReading) {
      const message = readingConflict(
        [...prior, ...others],
        r.asset,
        d.invoiceDate,
        d.usageMetric,
        d.usageReading,
        today,
      );
      if (message) r.warnings.push(message);
    }
  }
  return parsed;
}
