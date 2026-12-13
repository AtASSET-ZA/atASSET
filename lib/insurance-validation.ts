import {liabilityOnly} from './asset-insurance-cover';
import type {Answers} from './register-paperwork';

export function renewalBeforeStart(a:Answers) {
  return Boolean(a.insuranceStartDate && a.insuranceRenewalDate && a.insuranceRenewalDate<a.insuranceStartDate);
}

export function exceedsGroupLimit(a:Answers) {
  const share=a.assetGroupAmount ?? a.scheduledAmount;
  return Boolean(a.groupLimit && share && !liabilityOnly(a) && Number(share)>Number(a.groupLimit));
}

// A previously recorded conflict must not prevent unrelated edits or partial saves.
export function insuranceChangeIssue(previous:Answers,next:Answers) {
  if (next.insuranceStatus!=='Insured') return '';
  if ((previous.insuranceStartDate!==next.insuranceStartDate || previous.insuranceRenewalDate!==next.insuranceRenewalDate)
      && renewalBeforeStart(next)) return 'Renewal cannot be before the policy start date.';
  if (next.listing==='Under a group' && exceedsGroupLimit(next) &&
      (previous.listing!==next.listing || previous.assetGroupAmount!==next.assetGroupAmount ||
       previous.groupLimit!==next.groupLimit || !exceedsGroupLimit(previous)))
    return 'This asset’s share exceeds the group limit. Check the amounts and VAT basis.';
  return '';
}
