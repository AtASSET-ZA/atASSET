import {accountingReview} from './paperwork-review';
import {canDepreciate, purchaseExVat} from './accounting-paperwork';
import type {Answers} from './register-paperwork';

type Estimate = {message:string} | {carrying:string; accumulated:string; basis:string};

export function usesStraightLine(a: Answers) {
  return canDepreciate(a.treatment) && a.depreciates === 'Yes' && a.method === 'Straight-line';
}

function utcDay(value: string) {
  const timestamp = Date.parse(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0,10) === value ? timestamp : NaN;
}

// Each service year earns one annual charge. Prorate the part-year through the
// end of the reporting day using the actual length of that service year.
function elapsedServiceYears(start: number, report: number) {
  const origin = new Date(start);
  const end = report + 86400000;
  const anniversary = (year:number) => Date.UTC(year, origin.getUTCMonth(), origin.getUTCDate());
  let year = new Date(end).getUTCFullYear();
  if (anniversary(year) > end) year--;
  return Math.max(0, year - origin.getUTCFullYear() + (end - anniversary(year)) / (anniversary(year + 1) - anniversary(year)));
}

export function straightLineEstimate(a: Answers, day: string): Estimate {
  return estimateBooks(a,day,false);
}

export function bookEstimate(a: Answers, day: string): Estimate {
  return estimateBooks(a,day,a.method==='Diminishing balance');
}

// A mixed entry needs a separate decision about the figure still supplied by the calculator.
export function estimatedCompanion(estimate: Estimate, values: Answers, prior: Answers, edits: Answers) {
  if ('message' in estimate || !values.carrying?.trim()) return;
  const matches = (key:'carrying'|'accumulated') => Boolean(values[key]?.trim()) &&
    Number(values[key])===Number(estimate[key]) && values[key+'Vat']===estimate.basis;
  const carrying=matches('carrying');
  if (carrying===matches('accumulated')) return;
  const key=carrying ? 'carrying' : 'accumulated';
  if (!prior[key]?.trim() && !Object.hasOwn(edits,key)) return key;
}

function estimateBooks(a: Answers, day: string, diminishing:boolean): Estimate {
  for (const topic of ['Depreciation setup','Depreciation terms','Disposal details']) {
    const problem=accountingReview(topic,a);
    // A machine can be ready before purchase. This advisory alone does not change the charge.
    if (problem && problem.field!=='available') return {message:problem.review};
  }
  const missing = [];
  if (!a.acquisitionCost?.trim()) missing.push('purchase cost');
  if (!a.start) missing.push('depreciation start date');
  if (diminishing) {
    if (!(Number(a.depreciationRate)>0 && Number(a.depreciationRate)<=100)) missing.push('annual rate above 0% and up to 100%');
  } else if (!Number.isFinite(Number(a.life)) || !(Number(a.life) > 0)) missing.push('useful life in years');
  if (!a.residual?.trim()) missing.push('residual value in Depreciation terms (enter R0 if zero)');
  if (missing.length) return {message:'To estimate, enter '+missing.join(', ')+'.'};
  if (!day) return {message:'Choose a reporting date to see the estimate.'};
  const start = utcDay(a.start);
  const report = utcDay(day);
  if (!Number.isFinite(start) || !Number.isFinite(report)) return {message:'Check the reporting date and depreciation start date.'};
  if (a.acquisitionDate && day < a.acquisitionDate) return {message:'Choose a reporting date on or after acquisition.'};
  if (a.disposition === 'Disposed' && (!a.disposalDate || day >= a.disposalDate))
    return {message:'Use the figures from your accounts for a disposed asset.'};
  if (a.vatBasis === 'Unknown') return {message:'Confirm the purchase VAT basis in Acquisition details.'};
  if (Number(a.residual) > 0 && (!a.residualVat || a.residualVat === 'Unknown'))
    return {message:'Confirm the residual value VAT basis in Depreciation terms.'};
  // Acquisition cost is stored excluding VAT even when entered gross.
  const cost = Math.round(Number(a.acquisitionCost) * 100);
  const residual = Math.round(Number(a.residualVat === 'Including VAT' ? purchaseExVat(a.residual) : a.residual) * 100);
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(residual) || cost < 0 || residual < 0)
    return {message:'Check the purchase cost and residual value.'};
  const years=elapsedServiceYears(start,report);
  const rate=Number(a.depreciationRate)/100;
  const whole=Math.floor(years);
  // Apply the annual rate to each opening balance, then prorate the current service year.
  const charge=diminishing
    ? cost-Math.max(residual,Math.round(cost*(1-rate)**whole*(1-rate*(years-whole))))
    : Math.round(Math.max(0,cost-residual)*Math.min(1,years/Number(a.life)));
  return {carrying:((cost - charge) / 100).toFixed(2), accumulated:(charge / 100).toFixed(2),
    basis:a.vatBasis === 'No VAT' ? 'No VAT' : 'Excluding VAT'};
}
