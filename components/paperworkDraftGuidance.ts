import {licenceHasDetails,licenceCanRenew} from '../lib/licence-share-readiness';
import {licenceReview,insuranceReview} from '../lib/paperwork-review';
import type {PaperworkSection} from '../lib/register-paperwork';
import type {AssetStatusDraft} from './AssetPaperworkFields';
import type {SectionSummary} from './PaperworkSectionOverview';

// Basic shared cards only grant status and a subset of owner fields.
export function draftGuidance(section:PaperworkSection,d:AssetStatusDraft):SectionSummary {
  const pending=(field:string,caption:string):SectionSummary=>({field,caption,state:'partial'});
  if (section==='license') {
    if (d.licenseStatus==='unknown' || d.licenseStatus==='deregistration_pending') return pending('licenseStatus','Confirm licence status');
    if (licenceHasDetails(d.licenseStatus)) {
      const review=licenceReview('Licence details',d.licenseStatus,{licenseRenewalDate:d.licenseRenewalDate});
      if (review) return {...review,caption:review.review,state:'complete'};
      if (!d.licenseRegistrationNumber) return pending('licenseRegistrationNumber','Add registration number');
      if (licenceCanRenew(d.licenseStatus) && !d.licenseRenewalDate) return pending('licenseRenewalDate','Add disc expiry date');
    }
  }
  if (section==='insurance') {
    if (d.insuranceStatus==='unknown') return pending('insuranceStatus','Confirm insurance status');
    if (d.insuranceStatus==='yes') {
      const review=insuranceReview('Policy details',{insuranceRenewalDate:d.insuranceRenewalDate});
      if (review) return {...review,caption:review.review,state:'complete'};
      if (!d.insuredValueExVat) return pending('insuredValueExVat','Add insured amount');
      if (!d.insuranceInsurerName) return pending('insuranceInsurerName','Add insurer');
      if (!d.insurancePolicyNumber) return pending('insurancePolicyNumber','Add policy number');
      if (!d.insuranceRenewalDate) return pending('insuranceRenewalDate','Add renewal date');
    }
  }
  if (section==='finance') {
    if (d.financeStatus==='unknown') return pending('financeStatus','Confirm finance status');
    if (d.financeStatus==='yes' && !d.financierName) return pending('financierName','Add financier');
  }
  return {state:'complete',caption:''};
}
