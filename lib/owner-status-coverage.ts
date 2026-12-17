import {assetFinanceStatus} from './asset-finance-status';
import {insuranceStatusLabel} from './asset-insurance-cover';
import {reportedLicenceStatus} from './licence-share-readiness';
import {hasRegisterValuation} from './register-overview';

type Item = Parameters<typeof hasRegisterValuation>[0] & Parameters<typeof reportedLicenceStatus>[0] &
  {id:string;isFinanced?:boolean;isInsured?:boolean;specsJson:Record<string,unknown>};

// This measures the four status choices, not all questions in the paperwork editor.
// A default false flag by itself is not evidence that the owner answered "no".
export function coverageRows<T extends Item>(items:T[],classified?:Set<string>) {
  const rows:{label:string;assets:T[];field:string}[]=[];
  function split(yes:string,no:string,has:(item:T)=>boolean) {
    const present:T[]=[],absent:T[]=[];
    for(const item of items)(has(item)?present:absent).push(item);
    rows.push({label:yes,assets:present,field:'Details'},{label:no,assets:absent,field:'Details'});
  }
  split('atASSET valuations','Manual values',hasRegisterValuation);
  if(classified)split('All paperwork statuses set','Incomplete statuses',item=>
    classified.has(item.id) && reportedLicenceStatus(item)!=='unknown' &&
    assetFinanceStatus({...item,isFinanced:item.isFinanced || undefined})!=='unknown' &&
    insuranceStatusLabel({...item,isInsured:item.isInsured || undefined})!=='Unknown');
  return rows;
}
