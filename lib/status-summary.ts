import type {ReportRow} from './register-audience-report';
import type {Audience} from './register-paperwork';

export type StatusGroup = {label:string; rows:ReportRow[]; field?:string};
export type StatusTotal = {label:string; value:string};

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
  for(const row of summary) {
    if(row.Section!=='Overview' || row.Result==null || row.Result==='Not available')continue;
    const key=String(row.Metric);
    if((audience==='Insurer' && key==='Individual sums insured excl. VAT') ||
       (audience==='Financier' && key==='Total recorded debt excl. VAT') ||
       (audience==='Accountant' && key.startsWith('Net book value · ')) ||
       (audience==='Dealer' && /^(Current|Replacement).*excl\. VAT$/.test(key))) {
      totals.push({label:key,value:String(row.Result)});
    }
  }
  return {groups,totals};
}
