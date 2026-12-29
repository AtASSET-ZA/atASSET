// Advisory checks only. Always compare against the saved total, including credits.
type Cost = {
  id: string;
  assetId: string;
  assetTitle: string;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string | null;
  totalIncVat: number;
  usageMetric: string;
  usageReading: number | null;
};

export function ledgerTotal(rows: Pick<Cost, 'totalIncVat'>[]) {
  return rows.reduce((sum, row) => sum + Math.round(row.totalIncVat * 100), 0) / 100;
}

function normalize(value: string) {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function duplicateCost(rows: Cost[], draft: Pick<Cost, 'supplierName' | 'invoiceNumber'> & Partial<Pick<Cost,'invoiceDate'|'assetId'>> & {costCategory?:string}, total: number) {
  const number = normalize(draft.invoiceNumber);
  const supplier = normalize(draft.supplierName);
  if (!Number.isFinite(total) || !total) return;
  const sameDay = rows.find(row => draft.assetId && row.assetId === draft.assetId &&
    draft.invoiceDate && row.invoiceDate === draft.invoiceDate && Math.round(row.totalIncVat*100) === Math.round(total*100) &&
    ((number && normalize(row.invoiceNumber) === number) || (supplier && normalize(row.supplierName) === supplier && (!number || !normalize(row.invoiceNumber))) ||
     (draft.costCategory === 'fuel' && (row as Cost & {source?:string}).source === 'fuel_slip')));
  if (sameDay) return sameDay;
  if (!number || !supplier) return;
  return rows.find(row => normalize(row.invoiceNumber) === number && normalize(row.supplierName) === supplier
    && Math.round(row.totalIncVat * 100) === Math.round(total * 100));
}

type Meter = { id: string; usageReading: number | null; usageMetric: string };

export function meterNeighbours(rows: Cost[], assetId: string, date: string, metric: string) {
  if (!date || (metric !== 'hours' && metric !== 'km')) return {};
  // Same-day events have no reliable order. Compare the nearest dated entries on either side.
  type Reading = { date: string; value: number };
  let before: Reading | undefined;
  let after: Reading | undefined;
  for (const row of rows) {
    if (row.assetId !== assetId || row.usageMetric !== metric || row.usageReading == null || !Number.isFinite(row.usageReading) || row.usageReading < 0 || !row.invoiceDate) continue;
    const point = { date: row.invoiceDate, value: row.usageReading };
    if (point.date < date && (!before || point.date > before.date ||
      (point.date === before.date && point.value > before.value))) before = point;
    if (point.date > date && (!after || point.date < after.date ||
      (point.date === after.date && point.value < after.value))) after = point;
  }
  return { before, after };
}

export function formatCostDate(day: string) {
  const date = new Date(day);
  if (Number.isNaN(date.getTime())) return day;
  const month = date.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
  return `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

export function readingConflict(rows: Cost[], asset: Meter, date: string, metric: string, reading: number, today: string) {
  if (!Number.isFinite(reading)) return;
  if (metric === 'percentage' && reading > 100) return 'Usage exceeds 100%. Check the percentage.';
  if (!date || (metric !== 'hours' && metric !== 'km')) return;
  const { before, after } = meterNeighbours(rows, asset.id, date, metric);
  const units = (n: number) => n.toLocaleString('en-ZA') + ' ' + metric;
  if (before && reading < before.value) return 'This reading is below the earlier reading of ' + units(before.value) + ' on ' + formatCostDate(before.date) + '.';
  if (after && reading > after.value) return 'This reading exceeds the later reading of ' + units(after.value) + ' on ' + formatCostDate(after.date) + '.';
  if (asset.usageMetric === metric && asset.usageReading != null &&
    (date < today ? reading > asset.usageReading : reading < asset.usageReading)) {
    return 'Check the reading for this date. The asset currently shows ' + units(asset.usageReading) + '.';
  }
}
