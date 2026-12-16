import {ownFinancePledge} from './asset-finance-status';
import {financeReview} from './paperwork-review';
import {paperworkDate} from './paperwork-date';
import type {Answers} from './register-paperwork';

type Summary = {state:'partial'|'deferred'|'complete'|'optional';caption:string;field?:string;review?:string};
const complete=(caption:string):Summary=>({state:'complete',caption});
const missing=(field:string,caption:string,waiting=false):Summary=>({state:waiting?'deferred':'partial',field,caption});

export function securitySummary(a:Answers, granted?:readonly string[]):Summary {
  const can=(key:string)=>!granted || granted.includes(key);
  if (a.pledged==='No') return complete(a.released ? 'Released · '+paperworkDate(a.released) : 'No current pledge');
  if (a.pledged!=='Yes') return missing('pledged',a.pledged==='Unknown' ? 'Pledge to confirm with lender' : 'Confirm whether this asset is pledged',a.pledged==='Unknown');
  if (can('securityPurpose')) {
    if (a.securityPurpose==='Unsure') return missing('securityPurpose','Security purpose to confirm',true);
    if (!a.securityPurpose) return missing('securityPurpose','Confirm what the asset secures');
    if (a.securityPurpose==='Another loan or facility' && can('securityPurposeOther') && !a.securityPurposeOther)
      return missing('securityPurposeOther','Describe the secured facility');
  }
  if (can('securityAmountBasis')) {
    if (!a.securityAmountBasis) return missing('securityAmountBasis','Confirm the secured amount basis');
    if (a.securityAmountBasis==='Unknown') return missing('securityAmountBasis','Secured amount to confirm',true);
    if (a.securityAmountBasis==='Amount stated' && can('securityAmount') && !a.securityAmount)
      return missing('securityAmount','Add the secured amount');
  }
  if (can('released') && a.released) return complete('Release scheduled · '+paperworkDate(a.released));
  return complete(a.securityPurpose==='An overdraft' ? 'Pledged against an overdraft' :
    a.securityPurpose===ownFinancePledge ? 'Secures this finance agreement' : a.securityPurposeOther || a.securityPurpose || 'Pledged');
}

export function sharedFinanceSummary(title:string,a:Answers,granted:readonly string[]):Summary {
  const review=financeReview(title,a);
  if (review && granted.includes(review.field)) return {...review,state:'partial',caption:review.review};
  if (title==='Security') return securitySummary(a,granted);
  if (title==='Notes') return a.financeNote?.trim() ? complete(a.financeNote) : {state:'optional',caption:'Add a finance note'};
  const keys:string[]=[];
  if (title==='Agreement details') {
    if (a.financeStatus==='Financed' && granted.includes('financeType') && !['asset_specific','bulk_group'].includes(a.financeType))
      return missing('sharedCoverage','Confirm the agreement cover',a.financeType==='unknown');
    keys.push('financierName');
  }
  if (title==='Agreement terms') {
    if (a.sharedFacility!=='Yes') keys.push('financeOriginalAmountExVat','financeInterestRatePercent');
    keys.push('agreementStart');
    if (!a.agreementEnd && !(a.sharedFacility!=='Yes' && granted.includes('financeTermMonths') && a.financeTermMonths))
      keys.push(granted.includes('agreementEnd') ? 'agreementEnd' : 'financeTermMonths');
  }
  if (title==='Balance') keys.push('financeCurrentOutstandingExVat','balanceDate');
  if (title==='Settlement') keys.push('settled');
  if (title==='Security release') keys.push('released');
  const field=keys.find(key=>granted.includes(key) && !a[key]);
  if (field) return missing(field,title==='Agreement details' ? 'Add the financier name' : 'Complete '+title.toLowerCase());
  return complete(title==='Agreement details' ? [a.financierName,a.financeReferenceNumber].filter(Boolean).join(' · ') : title+' recorded');
}
