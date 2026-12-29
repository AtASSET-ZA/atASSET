export const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

export type AdvertMetric = 'views' | 'shares' | 'whatsapp';
export type AdvertTotals = Record<AdvertMetric, number>;
export type AdvertReport = Record<string, {
  total: AdvertTotals;
  marketplace: AdvertTotals;
  showroom: AdvertTotals;
  previous: AdvertTotals;
}>;

export function emptyTotals(): AdvertTotals {
  return { views: 0, shares: 0, whatsapp: 0 };
}

export function emptyReport() {
  return { total: emptyTotals(), marketplace: emptyTotals(), showroom: emptyTotals(), previous: emptyTotals() };
}

export function parseActivity(body: unknown) {
  if (!body || typeof body !== 'object') return null;
  const { id, source, metric } = body as Record<string, unknown>;
  if (typeof id !== 'string' || !/^(asset-)?[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)
    || (source !== 'marketplace' && source !== 'showroom')
    || (metric !== 'views' && metric !== 'shares' && metric !== 'whatsapp')) return null;
  return { id, source, metric };
}

export function summarise(rows: Array<{
  reference: string; source: 'marketplace' | 'showroom'; previous: boolean;
  views: string; shares: string; whatsapp: string;
}>) {
  const result: AdvertReport = Object.create(null);
  for (const row of rows) {
    const item = result[row.reference] ??= emptyReport();
    for (const metric of ['views', 'shares', 'whatsapp'] as const) {
      if (row.previous) item.previous[metric] += Number(row[metric]);
      else {
        item[row.source][metric] += Number(row[metric]);
        item.total[metric] += Number(row[metric]);
      }
    }
  }
  return result;
}
