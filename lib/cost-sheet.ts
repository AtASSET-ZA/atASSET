import { costCategories } from './cost-categories';
import { type duplicateCost, readingConflict } from '../app/my-invoices/ledger-checks';

export const maxCosts = 250;
export const labels = {
  asset: 'Serial number',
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
export type Row = Partial<Record<Key, string>> & { file?: File; excluded?: boolean };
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
  asset: ['asset', 'asset identifier', 'serial', 'VIN', 'serial/VIN', 'asset serial number'],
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
const categoryAliases: Record<string, string[]> = {
  service: ['maintenance', 'servicing', 'onderhoud', 'diens', 'dienste'],
  repair: ['herstel', 'herstelwerk', 'herstelkoste', 'reparasie', 'reparasies', 'breakdown repairs'],
  tyres: ['tires', 'tyre', 'tires and tracks', 'bande', 'rusperbande'],
  fuel: ['petrol', 'diesel', 'brandstof', 'charging', 'laai'],
  insurance: ['versekering', 'premiums', 'premies'],
  licence: ['license', 'lisensie', 'lisensies', 'permit', 'lisensiëring'],
  finance: ['interest', 'rente', 'finansieringskoste', 'bank charges'],
  lease: ['lease payments', 'bruikhuur'],
  rental: ['hire', 'short term hire', 'huur', 'verhuring'],
  transport: ['vervoer', 'insleep', 'towing', 'haulage', 'recovery'],
  storage: ['stoor', 'berging', 'sekuriteit', 'security', 'parking'],
  tracking: ['opsporing', 'gps', 'gps tracking'],
  extended_warranty: ['extended guarantee', 'verlengde waarborg'],
  service_plan: ['diensplan', 'maintenance plan', 'onderhoudsplan'],
  subscription: ['subscriptions', 'intekening', 'intekeninge', 'subskripsie'],
  other: ['ander', 'overig', 'miscellaneous'],
};
const categoryNames = new Map<string, string>();
for (const c of costCategories) {
  for (const name of [
    c.label,
    c.value,
    c.code,
    'shortLabel' in c ? c.shortLabel : '',
    ...(categoryAliases[c.value] ?? []),
  ]) {
    const key = token(name || '');
    if (key)
      categoryNames.set(key, categoryNames.has(key) && categoryNames.get(key) !== c.value ? '' : c.value);
  }
}
export function categoryKey(value: string) {
  return categoryNames.get(token(value)) || '';
}
export function dateInput(value: string) {
  if (/^(?:\d{3,8}|\d{2}\/\d{3,6})$/.test(value))
    return value
      .replaceAll('/', '')
      .replace(/^(\d\d)(?=\d)/, '$1/')
      .replace(/^(\d\d\/\d\d)(?=\d)/, '$1/');
  return value;
}
export function invoiceDay(value: string) {
  const input = dateInput(value.trim());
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
  const negative = currency && text.startsWith('-');
  if (negative) text = text.slice(1).replace(/^(?:ZAR|R)\s*/i, '');
  // Only accept unambiguous currency, including SA grouped thousands and decimal commas.
  if (!/^(?:\d+|\d{1,3}(?:\s\d{3})+)(?:[.,]\d{1,2})?$/.test(text)) {
    if (!/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(text)) return NaN;
    text = text.replace(/,/g, '');
  }
  const n = Number(text.replace(/\s/g, '').replace(',', '.'));
  return n < 1e12 ? (negative ? -n : n) : NaN;
}
export function assetIndex(assets: SheetAsset[]) {
  const index = new Map<string, SheetAsset[]>();
  for (const asset of assets) {
    const key = (asset.serialNumber || '').trim().toLowerCase();
    if (key) {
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
    const matches = index.get(get('asset').toLowerCase()) ?? [];
    const asset = matches.length === 1 ? matches[0] : undefined;
    if (!asset)
      errors.asset =
        matches.length > 1 ? 'Review duplicate serial numbers in the register.' : 'Unmatched serial number.';
    const supplierName = get('supplierName'),
      invoiceNumber = get('invoiceNumber'),
      invoiceDate = invoiceDay(get('invoiceDate')),
      costCategory = categoryKey(get('costCategory'));
    if (!supplierName) errors.supplierName = 'Enter a supplier.';
    if (!invoiceDate) errors.invoiceDate = 'Enter DD/MM/YYYY or YYYY-MM-DD.';
    if (!costCategory) errors.costCategory = 'Enter a recognised category or code.';
    for (const key of columns) {
      const limit = key === 'supplierName' ? 180 : key === 'invoiceNumber' ? 120 : 5000;
      if (get(key).length > limit) errors[key] = 'Use at most ' + limit + ' characters.';
    }
    for (const key of ['subtotalExVat', 'vatAmount', 'totalIncVat'] as const) {
      if (Number.isNaN(amount(get(key))))
        errors[key] = 'Use at most two decimals. Enter credits as negative amounts.';
    }
    let totalIncVat = amount(get('totalIncVat')),
      vatAmount = amount(get('vatAmount')),
      subtotalExVat = amount(get('subtotalExVat'));
    const cents = (n: number) => Math.round(n * 100);
    if (!errors.totalIncVat && !errors.subtotalExVat && !errors.vatAmount) {
      if (totalIncVat === null && subtotalExVat !== null && vatAmount !== null) {
        totalIncVat = (cents(subtotalExVat) + cents(vatAmount)) / 100;
        if (Math.abs(totalIncVat) >= 1e12) errors.totalIncVat = 'Total is too large.';
      } else if (totalIncVat !== null && subtotalExVat !== null && vatAmount === null) {
        if (Math.abs(subtotalExVat) > Math.abs(totalIncVat)) errors.subtotalExVat = 'Subtotal exceeds total.';
        else vatAmount = (cents(totalIncVat) - cents(subtotalExVat)) / 100;
      } else if (totalIncVat !== null && vatAmount !== null && subtotalExVat === null) {
        if (Math.abs(vatAmount) > Math.abs(totalIncVat)) errors.vatAmount = 'VAT exceeds total.';
        else subtotalExVat = (cents(totalIncVat) - cents(vatAmount)) / 100;
      }
    }
    totalIncVat ??= 0;
    if (totalIncVat === 0) errors.totalIncVat = 'Enter a non-zero total.';
    if (totalIncVat < 0) warnings.push('Credit note. This reduces spending.');
    const usageMetric = asset?.usageMetric ?? 'none';
    const usageReading = amount(
      get('usageReading').replace(
        usageMetric === 'hours'
          ? /\s*(?:h|hrs?|hours?|uur|ure)$/i
          : usageMetric === 'km'
            ? /\s*(?:kms?|kilomet(?:res?|ers?))$/i
            : /%$/,
        '',
      ),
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
    if (
      !errors.totalIncVat &&
      !errors.vatAmount &&
      !errors.subtotalExVat &&
      ((subtotalExVat !== null &&
        vatAmount !== null &&
        cents(subtotalExVat) + cents(vatAmount) !== cents(totalIncVat)) ||
        [vatAmount, subtotalExVat].some(n => n != null && (n * totalIncVat < 0 || Math.abs(n) > Math.abs(totalIncVat))))
    ) {
      errors.totalIncVat = 'Subtotal plus VAT must equal the total.';
      // Retain the row-level correction controls even when a column is hidden.
      warnings.push('Check the subtotal, VAT and total.');
    }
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
      (d.assetId &&
        d.invoiceNumber &&
        d.supplierName &&
        rows.some(
          (old) =>
            old.assetId === d.assetId &&
            Math.sign(old.totalIncVat) === Math.sign(d.totalIncVat) &&
            norm(old.invoiceNumber || '') === norm(d.invoiceNumber) &&
            norm(old.supplierName) === norm(d.supplierName),
        )) ||
      (!d.invoiceNumber &&
        d.assetId &&
        d.supplierName &&
        rows.some(
          (old) =>
            Math.sign(old.totalIncVat) === Math.sign(d.totalIncVat) &&
            old.assetId === d.assetId &&
            old.invoiceDate === d.invoiceDate &&
            norm(old.supplierName) === norm(d.supplierName) &&
            old.totalIncVat === d.totalIncVat,
        ));
    if (duplicate(prior) || prior.some(old => old.assetId === d.assetId && old.totalIncVat === d.totalIncVat &&
        old.invoiceDate === d.invoiceDate && (!old.invoiceNumber || !d.invoiceNumber) &&
        (norm(old.supplierName || '') === norm(d.supplierName) || d.costCategory === 'fuel'))) r.warnings.push('Possible duplicate in the ledger.');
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
