import {visibleQuestion, type Answers, type PaperworkField, type PaperworkSection} from './register-paperwork';
import type { RepaymentData } from './finance-repayments';
import { canUpdate, canView, type PermissionSelection } from './asset-permissions';

// One mapping for the specialist editor, its API and recipient reports. Unknown
// fields stay private on scoped links until their category has been specified.
const categories: Record<PaperworkSection, Record<string, readonly string[]>> = {
  insurance: {
    policy: ['insuranceStatus','insuranceInsurerName','insurancePolicyNumber','insuranceStartDate','insuranceRenewalDate',
      'listing','group','section','cover','agriculturalMotorLevel','insuranceNote','coverProfile','scheduleEntryId'],
    insured: ['scheduledAmount','insuredValueExVat','groupAllocation','assetGroupAmount','groupLimit',
      'basis','vatBasis','liabilityLimit','excess','coverTerms','scheduleCoverLimits','ownerManagedCovers'],
    premiums: ['policyPremium','policyPremiumPeriod','assetPremium','assetPremiumPeriod','groupPremium','groupPremiumPeriod'],
    location: ['usualLocation','siteProfile','assetSite','siteFixed','siteAllowsNoBase','savedSite'],
  },
  accounting: {
    purchase: ['acquisitionDate','acquisitionCost','acquisitionGross','supplier','reference','vatBasis'],
    classification: ['assetClass','treatment','customTreatment','inUse','note','specialistTreatment'],
    books: ['depreciates','earlyStartConfirmed','available','start','method','methodOther','depreciationRate',
      'estimatedUnits','unitName','life','residual','residualVat','fullyDepreciated','bookDate','carrying','accumulated',
      'carryingVat','accumulatedVat','bookDraft','provisionalDate','provisionalCarrying','provisionalAccumulated',
      'provisionalBookStatus','provisionalCarryingVat','provisionalDepreciation','provisionalDepreciationVat'],
    disposal: ['disposition','disposalDate','proceeds','proceedsVat','disposalReference'],
  },
  finance: {
    agreement: ['financeStatus','financeUseReason','financierName','financeReferenceNumber','financeType','sharedFacility',
      'financeOriginalAmountExVat','financeMonthlyPaymentExVat','financeInterestRatePercent','financeTermMonths',
      'financeBalloonPaymentExVat','financeNote','agreementStart','agreementEnd','paymentFrequency',
      'paymentFrequencyOther','scheduledInstalment','nextPayment'],
    balance: ['financeCurrentOutstandingExVat','balanceDate','settled','quote','quoteExpiry'],
    security: ['pledged','securityHolder','securityPurpose','securityPurposeOther','facility','securityAmountBasis',
      'securityAmount','released','legacySecuredFacilities'],
  },
  license: {
    licence: ['licenseStatus','licenseRenewalDate','type','deregistrationReason','deregistrationDate','licenseNote'],
    registration: ['licenseRegistrationNumber','engineNumber'],
    ownership: ['registeredOwner','titleholder','titleholderSameAsOwner'],
  },
};

export function paperworkPermission(section: PaperworkSection, key: string): string {
  for (const [category, fields] of Object.entries(categories[section])) if (fields.includes(key)) return category;
  return '';
}

export function allowedPaperworkField(selection: PermissionSelection | undefined, section: PaperworkSection,
    key: string, mode: 'view' | 'update' = 'update'): boolean {
  if (!selection) return true;
  const allows = mode === 'view' ? canView : canUpdate;
  const category = paperworkPermission(section, key);
  if (!category || !allows(selection, category)) return false;
  // A cover term carries both the policy's cover name and its financial limits.
  return section !== 'insurance' || !['coverTerms','scheduleCoverLimits','ownerManagedCovers'].includes(key) ||
    allows(selection,'policy');
}

// The API checks applicability against the unredacted record. A recipient
// must still be able to edit a permitted amount when the policy is private.
export function editorQuestionVisible(section:PaperworkSection, field:PaperworkField, answers:Answers,
    allowedFields?:readonly string[], ownerNotes=false) {
  if (allowedFields) {
    if (!allowedFields.includes(field.key)) return false;
    if ((section==='insurance' && !Object.hasOwn(answers,'insuranceStatus')) ||
        (section==='license' && !Object.hasOwn(answers,'licenseStatus'))) return true;
    if (section==='accounting' && !Object.hasOwn(answers,'treatment') && allowedFields.includes('depreciates')) {
      // Use the availability of depreciation for local branching only.
      return visibleQuestion(field,{...answers,treatment:'Fixed asset'},ownerNotes);
    }
  }
  return visibleQuestion(field,answers,ownerNotes);
}

export function sharedRepaymentFields(data:RepaymentData, selection?:PermissionSelection):RepaymentData {
  if (!selection) return data;
  return {...data, balanceAccess:canUpdate(selection,'balance') ? 'update' : canView(selection,'balance') ? 'view' : 'hidden',
    ...(!canView(selection,'balance') ? {agreed:null,statement:{amount:'',day:''}} : {})};
}
