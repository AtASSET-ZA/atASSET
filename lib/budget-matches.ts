import type { RecurringCommitmentRecord as Schedule } from './accounting-collaboration';
import { getDb } from './db';

type Entry = {asset: string; category: string; date: string; total: number; reference: string; bill: string};
export type PaymentMatch = {automatic: boolean; date: string; total: number; count: number};
export const paymentKey = (id: string, due: string) => id + '/' + due;
const cents = (value: number) => Math.round(value * 100);
const normal = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const months = {monthly:1, quarterly:3, six_monthly:6, annual:12};

function dueInMonth(item: Schedule, date: string) {
  const [year, month] = date.split('-').map(Number);
  const [y, m, day] = item.startDate.split('-').map(Number);
  const elapsed = (year-y)*12 + month-m;
  if (elapsed < 0 || elapsed % months[item.frequency]) return;
  const due = date.slice(0,8) + String(Math.min(day, new Date(Date.UTC(year,month,0)).getUTCDate())).padStart(2,'0');
  if (due < (item.trackingFrom || item.startDate) || (item.endDate && due > item.endDate)
    || item.pauseWindows?.some(w => due >= w.start && due < w.end)) return;
  return due;
}

// Recalculate from live posted invoices. Reversing an import restores its reserve.
// Match before filtering to individual budgets so one line cannot clear two schedules.
export function matchPayments(items: Schedule[], entries: Entry[]) {
  const index = new Map<string, Schedule[]>();
  for (const item of items) {
    if (item.status !== 'active') continue;
    for (const a of item.assets) {
      const key = a.assetId + '/' + item.category;
      const bucket = index.get(key) ?? [];
      bucket.push(item);
      index.set(key,bucket);
    }
  }
  type Candidate = { item: Schedule; due: string; rows: Entry[] };
  const candidates = new Map<string,Candidate>();
  const used = new Map<Entry,number>();
  for (const entry of entries) {
    for (const item of index.get(entry.asset + '/' + entry.category) ?? []) {
      const due = dueInMonth(item,entry.date);
      if (!due || item.paymentStates?.[due]?.state === 'skipped') continue;
      const key = paymentKey(item.id,due);
      const candidate = candidates.get(key) ?? {item,due,rows:[]};
      candidate.rows.push(entry);
      candidates.set(key,candidate);
      used.set(entry,(used.get(entry) ?? 0)+1);
    }
  }
  const result = new Map<string,PaymentMatch>();
  for (const [key,{item,due,rows}] of candidates) {
    if (item.paymentStates?.[due]) continue;
    const total = rows.reduce((sum,row)=>sum+cents(row.total),0);
    const first = rows[0];
    const reference = normal(item.sourceReference);
    const description = normal(item.description);
    const automatic = total === cents(item.amount) && item.assets.length === rows.length &&
      item.assets.every(asset => {
        const row = rows.find(r => r.asset === asset.assetId);
        if (!row || used.get(row)!==1 || row.bill!==first.bill || row.date!==first.date) return false;
        if (item.assets.length>1 && (asset.annualAllocation == null ||
          cents(asset.annualAllocation * months[item.frequency] / 12)!==cents(row.total))) return false;
        const details = ' '+normal(row.reference)+' ';
        const identified = reference ? details.includes(' '+reference+' ')
          : row.date === due || (description.length>=4 && details.includes(' '+description+' '));
        return identified;
      });
    result.set(key,{automatic, date:first.date, total:total/100, count:rows.length});
  }
  return result;
}

export async function postedPaymentMatches(owner: string, schedules: Schedule[], today: string) {
  const active = schedules.filter(item=>item.status==='active' && item.assets.length);
  if (!active.length) return new Map<string,PaymentMatch>();
  const db = getDb();
  // The import table is created lazily when an account first uses accounting.
  if (!(await db.query("select to_regclass('public.accounting_cost_imports') as imports")).rows[0].imports)
    return new Map<string,PaymentMatch>();
  const from = active.reduce((min,s)=>s.trackingFrom && s.trackingFrom<min ? s.trackingFrom : min,today);
  const ids = [...new Set(active.flatMap(s=>s.assets.map(a=>a.assetId)))];
  const {rows} = await db.query<Entry>(`select i.asset_register_item_id::text as asset,
    i.cost_category as category, i.invoice_date::text as date, i.total_inc_vat::float8 as total,
    concat_ws(' ',i.supplier_name,i.invoice_number,i.notes) as reference,
    json_build_array(a.provider,a.company,a.bill_key)::text as bill
    from public.asset_invoices i join public.accounting_cost_imports a
      on a.owner_id=i.user_id and a.id=i.capture_request_id and a.state='posted'
    where i.user_id=$1 and i.asset_register_item_id=any($2::uuid[]) and i.total_inc_vat>0
      and i.created_by_dealer_user_id is null and i.invoice_date >= $3::date and i.invoice_date <= $4::date
    order by i.invoice_date, i.id`,[owner,ids,from,today]);
  return matchPayments(active,rows);
}
