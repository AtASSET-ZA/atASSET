import { outcomeLabel, type DisposalSummary } from './disposal-summary';

export type DisposalRow = DisposalSummary & {
  title: string; serial: string; assetType: string; counted: boolean;
};

export const emptyFilters = {
  method: '', type: '', from: '', to: '', status: '', amount: false, documents: false,
};
export type DisposalFilters = typeof emptyFilters;

export function financialPeriod(year: number, month: number) {
  // Year denotes the year in which the period ends.
  const end = new Date(Date.UTC(year, month, 0));
  const start = new Date(Date.UTC(year - 1, month, 1));
  return {from: start.toISOString().slice(0,10), to: end.toISOString().slice(0,10)};
}

export function matchesDisposal(row: DisposalRow, f: DisposalFilters) {
  return (!f.method || f.method === row.reason)
    && (!f.type || f.type === row.assetType)
    && (!f.from || row.day >= f.from) && (!f.to || row.day <= f.to)
    && (!f.status || (row.transferStatus || 'none') === f.status)
    && (!f.amount || row.amount === null)
    && (!f.documents || !row.documentCount);
}

export function disposalMetrics(rows: DisposalRow[]) {
  const count = (reason: string) => rows.filter(row => row.reason === reason).length;
  const included = rows.filter(row => row.counted);
  const sum = (list: DisposalRow[]) => list.reduce((n,row) => n + Math.round((row.amount ?? 0)*100),0)/100;
  return {
    total: sum(included), missing: rows.filter(row => row.amount === null).length,
    recovered: sum(included.filter(row => ['stolen','written_off'].includes(row.reason))),
    counts: {'Total assets':rows.length, Sold:count('sold'), 'Traded in':count('traded_in'),
      'Written off':count('written_off'), Scrapped:count('scrapped'), Stolen:count('stolen'),
      Donated:count('donated'), 'Transferred ownership':count('transferred')},
  };
}

export type DisposalFacts = {
  idealValueExVat?: number|null; value?: number|null; replacement?: number|null; condition?:string;
  meter?:{metric:string;value:number|null;estimated?:boolean};
  insured?:boolean; insuredValue?:number|string|null; insurer?:string; financed?:boolean;
  outstanding?:number|string|null; balanceDate?:string; recordedFor?:string;
  photos?:number; documents?:number; disposalDocuments?:number; maintenance?:number; expenses?:number;
};
export type LifetimeData = {
  facts?:DisposalFacts;
  eventId:string; purchase:number|null; acquired:string|null; costs: Record<string,number>;
  opening:number|null; closing:number|null; unit:string|null; undated:number;
};
// Use only the seller's frozen atASSET valuation. Register values may be manually
// set, and a legacy record may display a newer valuation elsewhere in the UI.
export function disposalPerformance(row: Pick<DisposalSummary, 'reason'|'amount'|'groupDetails'>, data: LifetimeData) {
  const value = data.facts?.idealValueExVat;
  if (row.reason !== 'sold' || row.groupDetails?.counted === false ||
      value == null || !Number.isFinite(value) || row.amount == null || !Number.isFinite(row.amount)) return null;
  const baseline = Math.round(value * 100);
  const price = Math.round(row.amount * 100);
  if (baseline <= 0 || price < 0) return null;
  const delta = price - baseline;
  return {value: baseline / 100, price: price / 100, difference: delta / 100, percent: delta * 100 / baseline};
}

export function lifetimeTotals(row: Pick<DisposalRow, 'amount'>, data: LifetimeData) {
  const ledger = Object.values(data.costs).reduce((sum,n)=>sum+Math.round(n*100),0);
  const net = data.purchase == null || row.amount == null || data.undated > 0 ? null :
    (Math.round(data.purchase*100)+ledger-Math.round(row.amount*100))/100;
  const usage = data.unit && data.opening != null && data.closing != null && data.closing > data.opening
    ? data.closing-data.opening : null;
  return { ledger: ledger/100, net, usage, rate: net != null && usage ? net/usage : null };
}

export const disposalMethod = (row: DisposalRow) => outcomeLabel(row.reason);
