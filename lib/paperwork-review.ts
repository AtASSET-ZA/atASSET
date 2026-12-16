import {renewalBeforeStart,exceedsGroupLimit} from './insurance-validation';
import {settlementDateIssue} from './finance-repayments';
import {purchaseExVat, depreciationDateIssue} from './accounting-paperwork';
import {licenceRenewalConflict} from './licence-share-readiness';
import type {Answers} from './register-paperwork';

export type Review = {review:string; field:string};
const issue = (field:string, review:string):Review => ({field, review});
export function localDay() {
  return new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
}

// A review concerns consistency, independently of how many answers are present.
export function accountingReview(title:string,a:Answers):Review|undefined {
  if (title==='Asset status' && a.disposition==='Disposed' && a.inUse==='Yes' && a.disposedUseConfirmed!=='Yes')
    return issue('inUse','Confirm continued use after disposal');
  if (title==='Disposal details' && a.disposition==='Disposed' && a.acquisitionDate && a.disposalDate && a.disposalDate<a.acquisitionDate)
    return issue('disposalDate','Disposal predates acquisition');
  if (title==='Depreciation setup') {
    // Old dates may remain on file when the owner changes depreciation status.
    if (a.depreciates && a.depreciates!=='Yes') return;
    const dateIssue=depreciationDateIssue(a);
    if (dateIssue) return issue('start',dateIssue);
    if (a.start && a.acquisitionDate && a.start<a.acquisitionDate && a.earlyStartConfirmed!=='Confirmed by accountant')
      return issue('start','Depreciation starts before acquisition. Check both dates.');
    if (a.start && a.disposition==='Disposed' && a.disposalDate && a.start>a.disposalDate)
      return issue('start','Depreciation starts after disposal');
    if (a.available && a.acquisitionDate && a.available<a.acquisitionDate)
      return issue('available','Ready for use before acquisition. Check both dates.');
  }
  if (title==='Depreciation terms' && a.residual && a.acquisitionCost && a.residualVat && a.residualVat!=='Unknown') {
    const net=a.residualVat==='Including VAT' ? purchaseExVat(a.residual) : a.residual;
    if (Number(net)>Number(a.acquisitionCost)) return issue('residual','Residual value exceeds acquisition cost');
  }
  if (title==='Value in your accounts' && a.bookDate && a.acquisitionDate && a.bookDate<a.acquisitionDate)
    return issue('bookDate','Reporting date predates acquisition');
}

export function insuranceReview(title:string,a:Answers,today=localDay()):Review|undefined {
  if (title==='Policy details' && a.insuranceRenewalDate) {
    if (renewalBeforeStart(a))
      return issue('insuranceRenewalDate','Renewal predates policy start');
    if (a.insuranceRenewalDate<today) return issue('insuranceRenewalDate','Renewal date passed. Confirm current cover.');
  }
  if (title==='Group cover' && exceedsGroupLimit(a))
    return issue('assetGroupAmount','Share exceeds group limit. Check VAT and amounts.');
  if (title==='Insurance status' && a.insuranceStatus==='Not insured' && (a.cover || a.scheduledAmount))
    return issue('insuranceStatus','Check status against recorded cover');
}

export function licenceReview(title:string,status:string,a:Answers,today=localDay()):Review|undefined {
  if (title==='Licence details' && a.licenseRenewalDate) {
    if (licenceRenewalConflict(status,a.licenseRenewalDate,today)) return issue('licenseRenewalDate','Disc date conflicts with Expired status');
    if (status==='yes' && a.licenseRenewalDate<today)
      return issue('licenseRenewalDate','Disc expired. Update the date or status.');
  }
  if (title==='Deregistration details' && a.deregistrationDate>today)
    return issue('deregistrationDate','Confirmation date is in the future');
}

export function financeReview(title:string,a:Answers,today=localDay()):Review|undefined {
  if (title==='Security' && a.pledged==='Yes' && a.released && a.released<=today)
    return issue('released','Release date reached. Confirm release.');
  if (title==='Agreement terms' && a.agreementEnd && a.agreementStart && a.agreementEnd<a.agreementStart)
    return issue('agreementEnd','Agreement ends before it starts');
  if (title==='Agreement terms' && Number(a.financeInterestRatePercent)>100)
    return issue('financeInterestRatePercent','Annual interest exceeds 100%. Check the rate against the agreement.');
  if (title==='Agreement details' || title==='Settlement') {
    const problem=settlementDateIssue(a.settled,a.agreementStart,today);
    if (problem) return issue('settled',problem);
  }
}
