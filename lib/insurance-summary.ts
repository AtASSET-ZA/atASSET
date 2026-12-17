import type {ReportRow} from './register-audience-report';

type Level = 'policy' | 'group' | 'asset';
const annualPremium = Symbol.for('atasset.summaryAnnualPremium');
const groupLimit = Symbol.for('atasset.summaryGroupLimit');
export function groupLimitMetric(row:ReportRow,amount:number) {
  if(Number.isFinite(amount) && amount>=0)Object.defineProperty(row,groupLimit,{value:Math.round(amount*100)});
  return row;
}
type PremiumRow = ReportRow & {[groupLimit]?:number;[annualPremium]?:{level:Level;cents:number}};
const money = new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',minimumFractionDigits:2,maximumFractionDigits:2});

function annualCents(amount:unknown,period:unknown) {
  if (period!=='Annual' && period!=='Monthly') return null;
  if (!String(amount ?? '').trim() || !Number.isFinite(Number(amount)) || Number(amount)<0) return null;
  return Math.round(Number(amount)*100)*(period==='Monthly' ? 12 : 1);
}

// The extra rows have already been scoped to the grant. Their opaque keys are
// deduplicated across links before aggregation. Keep the unrounded annual
// amount off the wire and never try to parse a formatted currency string.
export function premiumMetric(level:'policy'|'group',title:string,amount:string,period:string,fullOwner:boolean) {
  const Metric=(level==='policy' ? 'Whole policy premium · ' : 'Group premium · ')+title;
  const Count=money.format(Number(amount))+' '+(period || 'Frequency to confirm').toLowerCase();
  const row:PremiumRow={...(fullOwner ? {Section:'Insurance'} : {}),Metric,Count};
  const cents=annualCents(amount,period);
  if (cents!==null) Object.defineProperty(row,annualPremium,{value:{level,cents}});
  return row;
}

export function premiumTotals(metrics:PremiumRow[],assets:ReportRow[],canRead:(index:number)=>boolean):ReportRow[] {
  const totals = {policy:{count:0,cents:0},group:{count:0,cents:0},asset:{count:0,cents:0}};
  for (const metric of metrics) {
    const premium=metric[annualPremium];
    if (!premium) continue;
    totals[premium.level].count++;
    totals[premium.level].cents+=premium.cents;
  }
  assets.forEach((row,index)=>{
    if (!canRead(index)) return;
    const cents=annualCents(row['Premium for this asset'],row['Asset premium frequency']);
    if (cents===null) return;
    totals.asset.count++;
    totals.asset.cents+=cents;
  });
  // An asset premium may already be part of both a group and a policy.
  // Never add the three levels together.
  const rows:ReportRow[]=[];
  const limits=metrics.flatMap(row=>row[groupLimit]==null?[]:[row[groupLimit]]);
  if(limits.length)rows.push({Section:'Overview',Metric:'Group limits as recorded',
    Result:money.format(limits.reduce((a,b)=>a+b,0)/100),Coverage:limits.length+(limits.length===1?' group':' groups')});
  for (const level of ['policy','group','asset'] as const) {
    const {count,cents}=totals[level];
    if (!count) continue;
    const label={policy:'Policy',group:'Group',asset:'Asset'}[level];
    const included=level==='asset' ? count+' of '+assets.length+' assets'
      : level==='policy' ? count+(count===1 ? ' whole policy' : ' whole policies') : count+(count===1 ? ' group' : ' groups');
    rows.push({Section:'Overview',Metric:label+' premiums · monthly equivalent',Result:money.format(cents/1200),
      Coverage:money.format(cents/100)+' per year · '+included+(level==='policy' ? '' : ' · May be included in policy premiums')});
  }
  return rows;
}
