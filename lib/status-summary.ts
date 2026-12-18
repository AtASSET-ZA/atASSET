import type {ReportRow} from './register-audience-report';
import type {Audience} from './register-paperwork';

export type StatusGroup = {label:string; rows:ReportRow[]; field?:string; section?:string};
export type StatusTotal = {label:string; value:string; note?:string};

export const informationPairs=[
  ['Map location','Mapped','Unmapped'],
  ['Photos','With photos','Without photos'],
  ['Documents','With documents','Without documents'],
  ['Serial numbers','With serial numbers','Without serial numbers'],
  ['Usage readings','With usage readings','Without usage readings'],
  ['Paperwork statuses','All paperwork statuses set','Incomplete statuses'],
] as const;

// Use only the per-link projection. An absent column is private, not an unknown status.
export function statusSummary(audience:Audience, summary:ReportRow[]) {
  const assets=summary.filter(row=>row.Section==='Asset list');
  const groups:StatusGroup[]=[{label:'All assets',rows:assets}];
  const totals:StatusTotal[]=[];
  function statuses(key:string,labels:string[],field?:string) {
    const visible=assets.filter(row=>Object.hasOwn(row,key));
    if(!visible.length)return;
    const buckets=new Map(labels.map(label=>[label,[] as ReportRow[]]));
    for(const row of visible) {
      const raw=String(row[key]);
      const status=key==='Finance status' && raw==='Bought outright' ? 'Not financed' : raw;
      (buckets.get(status) ?? buckets.get('Unknown'))?.push(row);
    }
    for(const [label,rows] of buckets) {
      // Do not imply a zero balance for an accounting category the recipient cannot see.
      if(!rows.length && key==='Accounting status' && !assets.some(row=>
        Object.hasOwn(row,label==='Written off'?'Disposal date':'Book date')))continue;
      if(!rows.length && ['Unknown','Deregistration pending','Deregistered','Disposed','Not started yet'].includes(label))continue;
      groups.push({label,rows,field});
    }
  }
  if(audience==='Insurer')statuses('Status',['Insured','Not insured','Not applicable','Unknown'],'Policy');
  if(audience==='Financier')statuses('Finance status',['Financed','Not financed','Paid off','Not applicable','Unknown'],'Status');
  if(audience==='Accountant')statuses('Accounting status',['Being depreciated','Fully depreciated','Written off','Not started yet','Disposed','Not applicable','Unknown']);
  if(audience==='Licence renewal partner')statuses('Licence status',['Licensed','Unlicensed','Expired','Deregistration pending','Deregistered','Not applicable','Unknown'],'Expiry');
  if(audience==='Dealer') {
    for(const [key,yes,no,field] of [
      ['Service alerts','Service due','No service due','Maintenance due'],
      ['Open problems','Open problems','No open problems','Unresolved problems'],
    ]) {
      const visible=assets.filter(row=>typeof row[key]==='number');
      if(visible.length)groups.push({label:yes,rows:visible.filter(row=>Number(row[key])>0),field},
        {label:no,rows:visible.filter(row=>row[key]===0)});
    }
  }
  if(audience==='Licence renewal partner' && assets.some(row=>Object.hasOwn(row,'Licence status'))) {
    for(const range of ['0–30 days','31–60 days']) {
      const rows=summary.filter(row=>row.Section==='Renewals' && row.Window==='Due in '+range);
      groups.push({label:'Expiring in '+range,rows,field:'Expiry',section:'Upcoming expiries'});
    }
  }

  // Only use already scoped, deduplicated amounts. A premium at asset level
  // can also be included in a group and again in the policy.
  const metrics=summary.filter(row=>row.Section==='Overview' && row.Result!=null && row.Result!=='Not available');
  function add(key:string,label:string,note?:string) {
    const row=metrics.find(row=>row.Metric===key);
    if (!row)return;
    const coverage=String(row.Coverage ?? '').split(' · ');
    const included=coverage.filter(part=>/^(?:[0-9]+ (?:of |individual |instalment|group)|Facilities counted once)/.test(part));
    totals.push({label,value:String(row.Result),note:note ?? (included.join(' · ') || undefined)});
  }
  if(audience==='Insurer') {
    add('Individual sums insured excl. VAT','Individual sums insured excl. VAT');
    add('Group limits as recorded','Group limits as recorded');
    const levels=['Policy','Group','Asset'];
    for(const level of levels) {
      const key=level+' premiums · monthly equivalent';
      const row=metrics.find(row=>row.Metric===key);
      if(row)add(key,level+' premiums per month',String(row.Coverage ?? '').split(' · ')[1]);
    }
  }
  if(audience==='Financier') {
    add('Total recorded debt excl. VAT','Recorded debt excl. VAT');
    add('Monthly instalments excl. VAT','Monthly instalments excl. VAT');
  }
  if(audience==='Accountant') {
    add('Acquisition cost excl. VAT','Acquisition cost excl. VAT');
    for(const row of metrics) {
      const key=String(row.Metric);
      if(key.startsWith('Net book value · '))add(key,key);
    }
  }
  if(audience==='Dealer') {
    for(const key of ['Current value excl. VAT','Replacement value excl. VAT'])add(key,key);
  }
  return {groups,totals};
}
