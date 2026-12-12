export const financeLabels = {
  yes:'Financed', paid:'Paid off', outright:'Bought outright', no:'Not financed', unknown:'Unknown', not_applicable:'Not applicable',
} as const;
export type AssetFinanceStatus = keyof typeof financeLabels;

export const financeUseReasons = [
  {value:'rented', label:'Rented from someone else', summary:'Rented in'},
  {value:'borrowed', label:'Borrowed', summary:'Borrowed'},
  {value:'held', label:'Held on behalf of someone else', summary:'Held for someone else'},
  {value:'other', label:'Other', summary:'Not applicable · Other'},
] as const;
export type FinanceUseReason = typeof financeUseReasons[number]['value'];

export function readFinanceUseReason(value:unknown) {
  return financeUseReasons.find(reason=>reason.value===value)?.value;
}

export function financePaperworkLabel(status:AssetFinanceStatus, reason?:FinanceUseReason) {
  if (status==='not_applicable') return financeUseReasons.find(option=>option.value===reason)?.summary ?? financeLabels.not_applicable;
  return status==='paid' ? 'Finance paid off' : financeLabels[status];
}

// Accept the decimal and grouped amounts used by owner and partner paperwork.
export function parseFinanceMoney(input: string | number | null | undefined): number | null {
  if (input == null || String(input).trim() === '') return null;
  const text = String(input).trim().replace(/^R\s*/i, '').replace(/\s/g, '');
  const normalized = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(normalized) ? Number(normalized) : NaN;
}

export function assetFinanceStatus(asset:{isFinanced?:boolean; specsJson?:Record<string,unknown> | null}):AssetFinanceStatus {
  const specs = asset.specsJson ?? {};
  return normalizeFinanceStatusChoice(specs.financeStatus ?? specs.finance_status ?? specs.financedStatus ?? specs.financed_status,
    asset.isFinanced === undefined ? 'unknown' : asset.isFinanced ? 'yes' : 'no');
}

export function normalizeFinanceStatusChoice(value:unknown, fallback:AssetFinanceStatus = 'unknown'):AssetFinanceStatus {
  const key = String(value ?? '')
    .trim().toLowerCase().replace(/[\s-]+/g,'_');
  if (Object.hasOwn(financeLabels,key)) return key as AssetFinanceStatus;
  if (['paid_off','settled','settled_in_full','fully_paid'].includes(key)) return 'paid';
  if (['bought_outright','paid_cash','cash_purchase','bought_cash'].includes(key)) return 'outright';
  if (['financed','true','y','is_financed'].includes(key)) return 'yes';
  if (['not_financed','unfinanced','false','n'].includes(key)) return 'no';
  if (['n/a','na','n_a','not_aplicable','not_relevant','does_not_apply'].includes(key)) return 'not_applicable';
  if (['not_sure','unsure','maybe'].includes(key)) return 'unknown';
  return fallback;
}

export function financeCardLabel(status:string | undefined) {
  return status === 'paid' || status === 'outright' ? financeLabels[status] : 'Financed';
}

export function withoutActiveFinance(status:AssetFinanceStatus) {
  return status === 'no' || status === 'paid' || status === 'outright';
}

export function isGroupFinance(value:unknown) {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g,'_');
  return ['bulk_group','bulk','group','group_finance'].includes(key);
}

export const ownFinancePledge = 'This asset’s finance agreement';
export const pledgeQuestion = 'What is this asset used as security for?';
export const pledgePurposes = [ownFinancePledge, 'An overdraft', 'Another loan or facility', 'Unsure'];

// Older revisions stored a facility type and a separate, sometimes contradictory, agreement link.
export function pledgePurpose(purpose = '', legacyAgreement = ''): string {
  if (pledgePurposes.includes(purpose)) return purpose;
  if (purpose === 'Overdraft') return 'An overdraft';
  if (purpose === 'Other' || purpose === 'Other loan' || legacyAgreement === 'Another facility') return 'Another loan or facility';
  if (legacyAgreement === 'This agreement') return ownFinancePledge;
  return purpose || legacyAgreement ? 'Unsure' : '';
}

export function financeQuestionApplies(key:string, status:string, group:boolean, security?:{pledged?:string;released?:string}) {
  const active = status === 'Financed';
  const history = active || status === 'Paid off';
  const securityApplies = history || status === 'Not financed';
  switch (key) {
    case 'financeUseReason':
    case 'financeStatus': return status==='Unknown' && !group;
    case 'pledged': return securityApplies;
    case 'securityHolder': case 'securityPurpose': case 'securityPurposeOther': case 'securityAmountBasis': case 'securityAmount':
      return securityApplies && (!security || security.pledged==='Yes');
    case 'financeNote': case 'agreementStart': return history;
    case 'paymentFrequency': case 'paymentFrequencyOther': case 'scheduledInstalment': return history && !group;
    case 'nextPayment': return active && !group;
    case 'financeOriginalAmountExVat': case 'financeMonthlyPaymentExVat': case 'financeInterestRatePercent':
    case 'financeTermMonths': case 'financeBalloonPaymentExVat': return active && !group;
    case 'facility': return securityApplies && (!security || group || security.pledged==='Yes');
    case 'released': return securityApplies && (!security || security.pledged==='Yes' || Boolean(security.released));
    case 'financierName': case 'financeReferenceNumber': return history;
    case 'settled': return history && (!group || status === 'Paid off');
    case 'agreementEnd': return active;
    case 'financeCurrentOutstandingExVat': case 'balanceDate': case 'quote': case 'quoteExpiry': return active && !group;
    default: return false;
  }
}
