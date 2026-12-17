import type { AccountingSection } from '../components/accounting-paperwork-overview';
import type { FinanceSection } from '../components/FinancePaperworkOverview';
import type { InsuranceSection } from '../components/insurance-paperwork-overview';
import type { LicenceSection } from '../components/licence-paperwork-overview';
import { liabilityOnly } from './asset-insurance-cover';
import type { SpecialistView } from './owner-view-types';
import type { Audience, PaperworkSection } from './register-paperwork';

type Topics = {
  insurance: InsuranceSection;
  finance: FinanceSection;
  accounting: AccountingSection;
  licence: LicenceSection;
};
type Topic = Topics[SpecialistView];

// A fact's caption may vary with the record (e.g. a facility's name or a
// countdown). Its destination always identifies the underlying question.
const destinations = {
  insurance: {
    insuranceStatus: 'Insurance status',
    insuranceInsurerName: 'Policy details',
    insurancePolicyNumber: 'Policy details',
    insuranceRenewalDate: 'Policy details',
    cover: 'Policy schedule',
    listing: 'Policy schedule',
    claims: 'Claims history',
    scheduledAmount: 'Sum insured',
    assetGroupAmount: 'Group cover',
    groupLimit: 'Group cover',
    groupPremium: 'Group cover',
    liabilityLimit: 'Valuation, excess & premium',
    assetPremium: 'Valuation, excess & premium',
    excess: 'Valuation, excess & premium',
  },
  finance: {
    financeStatus: 'Finance status',
    financeUseReason: 'Finance status',
    financeType: 'Agreement details',
    financierName: 'Agreement details',
    financeReferenceNumber: 'Agreement details',
    settled: 'Agreement details',
    agreementPayments: 'Agreement details',
    pledged: 'Security',
    released: 'Security',
    balloonAmount: 'Agreement terms',
    financeTermMonths: 'Agreement terms',
    agreementEnd: 'Agreement terms',
    monthlyEstimate: 'Agreement terms',
    financeCurrentOutstandingExVat: 'Agreement terms',
    balanceDate: 'Agreement terms',
    sharedFacility: 'Shared facility',
  },
  accounting: {
    treatment: 'Accounting treatment',
    assetClass: 'Asset status',
    disposition: 'Asset status',
    disposalDate: 'Disposal details',
    inUse: 'Asset status',
    acquisitionDate: 'Acquisition details',
    acquisitionCost: 'Acquisition details',
    method: 'Depreciation setup',
    depreciates: 'Depreciation setup',
    carrying: 'Value in your accounts',
    accumulated: 'Value in your accounts',
    bookDate: 'Value in your accounts',
  },
  licence: {
    licenseStatus: 'Licence status',
    licenseRegistrationNumber: 'Licence details',
    licenseRenewalDate: 'Licence details',
    type: 'Licence details',
    registeredOwner: 'Licence details',
    titleholder: 'Licence details',
    deregistrationDate: 'Deregistration details',
    deregistrationReason: 'Deregistration details',
  },
} as const satisfies { [V in SpecialistView]: Record<string, Topics[V]> };

// Serial / VIN is edited in the main asset form, outside Paperwork.
export type OwnerViewField = 'serial' | { [V in SpecialistView]: keyof typeof destinations[V] }[SpecialistView];
export type OwnerViewDestination = { section: PaperworkSection; topic: Topic; field: OwnerViewField };

export function ownerViewDestination(view: SpecialistView, { destination: field }: { destination: OwnerViewField }): OwnerViewDestination | undefined {
  if (!Object.hasOwn(destinations, view) || typeof field !== 'string') return;
  const fields: Partial<Record<OwnerViewField, Topic>> = destinations[view];
  if (!Object.hasOwn(fields, field)) return;
  const topic = fields[field];
  if (topic) return { section: view === 'licence' ? 'license' : view, topic, field };
}

// The standard card only knows the net amount. Use the current paperwork to
// distinguish a standalone sum, an asset's share of a group and liability cover.
export function resolveInsuredAmount(entry: OwnerViewDestination, answers: Record<string, string>): OwnerViewDestination {
  if (entry.section !== 'insurance' || !['scheduledAmount', 'assetGroupAmount', 'liabilityLimit'].includes(entry.field)) return entry;
  const destination = liabilityOnly(answers) ? 'liabilityLimit'
    : answers.listing === 'Under a group' ? 'assetGroupAmount' : 'scheduledAmount';
  return ownerViewDestination('insurance', {destination}) ?? entry;
}

// A refreshed record may have different gates from the card snapshot.
// Offer the prerequisite instead of opening a hidden or empty editor.
export function availableOwnerTopic(destination: OwnerViewDestination, available: readonly Topic[]): Topic | undefined {
  if (available.includes(destination.topic)) return destination.topic;
  if (destination.section === 'insurance' && available.includes('Policy schedule')) return 'Policy schedule';
  if (destination.section === 'finance' && available.includes('Agreement details')) return 'Agreement details';
  return available[0]; // Section status or accounting treatment
}


// Summary actions use the report field, never translated labels, dates or
// visible asset titles. Reuse the card destinations and their live gates.
const followUpFields: Partial<Record<Audience, {view: SpecialistView; fields: Record<string,OwnerViewField>}>> = {
  Insurer: {view:'insurance', fields:{
    'Claims history':'claims', Status:'insuranceStatus', Insurer:'insuranceInsurerName',
    Policy:'insurancePolicyNumber', Renewal:'insuranceRenewalDate', 'How is it listed?':'listing',
    'Confirmed cover type':'cover', 'Sum insured as recorded':'scheduledAmount',
    'Liability limit':'liabilityLimit', 'This asset’s share':'assetGroupAmount',
  }},
  Financier: {view:'finance', fields:{
    Status:'financeStatus', 'Finance status':'financeStatus', 'Security release date':'released',
    'Outstanding balance excl. VAT':'financeCurrentOutstandingExVat', 'Facility balance':'financeCurrentOutstandingExVat',
    'Balance as at':'balanceDate', 'Next payment due':'agreementPayments', 'Agreement end date':'agreementEnd',
    'Balloon excl. VAT':'balloonAmount', 'Confirmed settlement date':'settled',
    Financier:'financierName', Agreement:'financeReferenceNumber',
    'Pledged as security?':'pledged', 'Finance type':'financeType',
  }},
  Accountant: {view:'accounting', fields:{
    'Carrying amount':'carrying', 'Book figure date':'bookDate', 'Still in use?':'inUse',
    'Acquisition date':'acquisitionDate', 'Disposal date':'disposalDate',
    'Acquisition cost':'acquisitionCost', 'Asset class':'assetClass',
  }},
  'Licence renewal partner': {view:'licence', fields:{
    Expiry:'licenseRenewalDate', Status:'licenseStatus', Registration:'licenseRegistrationNumber',
  }},
};

export function ownerSummaryDestination(audience:Audience, field?:string) {
  const entry=followUpFields[audience];
  if (!entry || !field || !Object.hasOwn(entry.fields,field)) return;
  return ownerViewDestination(entry.view, {destination:entry.fields[field]});
}
