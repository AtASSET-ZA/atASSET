import {insuranceReview,localDay} from '../lib/paperwork-review';
import type {Answers} from '../lib/register-paperwork';
import {agriculturalMotor, liabilityOnly} from '../lib/asset-insurance-cover';
import {formatInsuranceExcess} from '../lib/insurance-excess';
import {formatCurrencyInput} from '../lib/grouped-currency';
import {replacementGap,scheduledAmountExVat,scheduleVatLabel} from '../lib/insurance-schedule';
import {coverTerms} from '../lib/insurance-cover-terms';
import type {SectionSummary, SectionTile} from './PaperworkSectionOverview';

const icons = {
  'Insurance status':'briefcase', 'Policy schedule':'receipt', 'Policy details':'briefcase',
  'Sum insured':'tag', 'Group cover':'box', 'Valuation, excess & premium':'receipt', 'Cover terms':'receipt', 'Usual location':'place', 'Claims history':'clock', Notes:'receipt', Documents:'box',
} as const;
export type InsuranceSection = keyof typeof icons;
export type InsuranceOverviewContext = {replacementPriceExVat?:number|null; statusRecorded:boolean; documents:number; queuedDocuments:number; draft?:boolean};

const ready = (caption:string):SectionSummary=>({state:'optional',caption});
const deferred = (caption:string):SectionSummary=>({state:'deferred',caption});
const partial = (caption:string):SectionSummary=>({state:'partial',caption});
const complete = (caption:string):SectionSummary=>({state:'complete',caption});
const rand = (value:string) => 'R '+formatCurrencyInput(value);

function premium(amount:string, period?:string) {
  const price = rand(amount).replace(/\.\d$/, cents => cents+'0').replace(/\.00$/, '');
  if (period === 'Monthly') return price + '/month';
  if (period === 'Annual') return price + '/year';
  return price + ' · Confirm frequency';
}

export function insuredAmountCaption(amount:string, basis:string) {
  return 'Insured for '+rand(amount)+' '+scheduleVatLabel(basis);
}

export function insuranceTile(title: InsuranceSection, a: Answers, recorded: boolean, context:InsuranceOverviewContext): SectionTile<InsuranceSection> {
  const covers = (a.cover || '').split('\n').filter(Boolean);
  function summary(): SectionSummary {
    switch (title) {
      case 'Insurance status':
        if (!recorded) return partial('Choose the current cover status');
        if (!a.insuranceStatus || a.insuranceStatus==='Unknown') return deferred('Insurance status to confirm');
        return complete([a.insuranceStatus, a.insuranceStatus==='Insured' && a.listing && a.listing!=='Unknown' && (a.listing==='Under a group' ? 'Listed together' : a.listing)].filter(Boolean).join(' · '));
      case 'Policy schedule':
        if (a.listing==='Unknown') return deferred('Policy listing to confirm');
        if ( (!a.listing && (a.section || covers.length))) return partial('Confirm how the asset is listed');
        if (!a.listing) return partial('Choose listing and cover');
        if (!covers.length) return partial('Add the cover shown on the schedule');
        if (covers.includes(agriculturalMotor)) {
          if (a.agriculturalMotorLevel==='To confirm') return deferred('Motor cover level to confirm');
          if (!a.agriculturalMotorLevel) return partial('Confirm the agricultural motor cover level');
          if (covers.length===1) return complete(agriculturalMotor+' · '+a.agriculturalMotorLevel);
        }
        return complete((a.listing==='Under a group' ? 'Listed together' : a.listing)+' · '+(covers.length===1 ? covers[0] : covers.length+' covers'));
      case 'Policy details':
        if (!a.insuranceInsurerName && !a.insurancePolicyNumber && !a.insuranceRenewalDate) return partial('Add insurer and policy number');
        if (!a.insuranceInsurerName) return partial('Add the insurer');
        if (!a.insurancePolicyNumber) return partial('Add the policy number');
        if (!a.insuranceRenewalDate) return partial('Add the renewal date');
        return complete([a.insuranceInsurerName,a.insurancePolicyNumber,a.policyPremium && 'Policy premium '+premium(a.policyPremium,a.policyPremiumPeriod)].filter(Boolean).join(' · '));
      case 'Sum insured':
        if (!a.scheduledAmount) return partial('Add this asset’s scheduled amount');
        if (a.vatBasis==='Unknown') return deferred('Sum insured VAT basis to confirm');
        if (!a.vatBasis) return partial('Confirm the VAT basis');
        return complete(rand(a.scheduledAmount)+' '+scheduleVatLabel(a.vatBasis));
      case 'Group cover': {
        if (a.groupLimit && !a.group?.trim()) return partial('Add the reference for the group limit');
        const share = a.assetGroupAmount || a.scheduledAmount;
        const members = a.groupAssetIds?.split(',').filter(Boolean).length || 0;
        const details = [
          [a.group, members>1 && members+' assets'].filter(Boolean).join(' · '),
          !liabilityOnly(a) && ('This asset’s share · '+(share ? rand(share)+' '+scheduleVatLabel(a.vatBasis) : 'Not recorded')),
          'Group limit · '+(a.groupLimit ? rand(a.groupLimit) : 'Not recorded'),
          a.groupPremium && 'Group premium · '+premium(a.groupPremium,a.groupPremiumPeriod),
        ].filter(Boolean).join('\n');
        if (liabilityOnly(a)) return ready(details);
        if (!share && a.groupAllocation==='To confirm') return deferred('Individual allocation to confirm');
        if (a.groupAllocation==='No individual allocation' && !share)
          return complete(['No individual allocation',a.groupLimit && 'Group limit · '+rand(a.groupLimit)].filter(Boolean).join(' · '));
        if (share && (!a.vatBasis || a.vatBasis==='Unknown')) return deferred('Confirm VAT on the insured share');
        return a.groupLimit || share ? complete(details) : partial(details);
      }
      case 'Valuation, excess & premium': {
        if (liabilityOnly(a) && !a.liabilityLimit) return partial('Add the liability limit from the schedule');
        if (a.basis==='Unsure') return deferred('Valuation basis to confirm');
        const details = [a.basis,a.excess && 'Excess '+formatInsuranceExcess(a.excess),
          a.assetPremium && 'Asset premium '+premium(a.assetPremium,a.assetPremiumPeriod),
          a.liabilityLimit && 'Liability limit '+rand(a.liabilityLimit)].filter(Boolean);
        return details.length ? complete(details.join(' · ')) : ready('Add the terms shown on the schedule');
      }
      case 'Cover terms': {
        const terms=coverTerms(a.coverTerms).filter(term=>covers.includes(term.cover));
        const valueTerms=terms.filter(t=>!liabilityOnly({...a,cover:t.cover}));
        const missing=valueTerms.find(t=>(t.basis==='First loss' || t.basis==='Specific limit') && !t.limit && !t.percent);
        if (missing?.basis==='Specific limit') return partial(missing.cover+' · Add the limit amount or percentage');
        if (missing) return partial(covers.length===1 ? 'Add the first-loss amount or percentage' : missing.cover+' · Add first-loss limit');
        if (valueTerms.some(t=>t.basis==='To confirm')) return deferred('Cover limit basis to confirm');
        if (covers.length===1 && valueTerms[0]?.basis) {
          const term=valueTerms[0];
          return complete([term.cover===agriculturalMotor && a.agriculturalMotorLevel,term.basis,term.limit && rand(term.limit),term.percent && term.percent+'%'].filter(Boolean).join(' · '));
        }
        if (terms.length) return complete('Terms recorded for '+terms.length+(terms.length===1?' cover':' covers'));
        return ready('Add a cover limit or special terms');
      }
      case 'Usual location': return a.usualLocation ? complete(a.usualLocation) : ready('Confirm the insured location');
      case 'Claims history': return ready('Record or review claims');
      case 'Notes': return a.insuranceNote?.trim() ? complete(a.insuranceNote.trim()) : ready('Add an insurance note');
      case 'Documents':
        if (context.queuedDocuments) return partial('Documents awaiting upload');
        return context.documents ? complete(context.documents+(context.documents===1?' document attached':' documents attached')) : ready('Attach policy documents');
    }
  }
  const detail = summary();
  let review=insuranceReview(title,a);
  if (title==='Sum insured' && a.insuranceStatus==='Insured' && a.listing==='Individually' && !liabilityOnly(a) &&
      /^(replacement|replacement (cost|value))$/i.test(a.basis || '') &&
      !coverTerms(a.coverTerms).some(t=>covers.includes(t.cover) && ['First loss','Specific limit'].includes(t.basis || ''))) {
    const gap=replacementGap(scheduledAmountExVat(a.scheduledAmount,a.vatBasis),context.replacementPriceExVat);
    if (gap) review={field:'scheduledAmount',review:gap};
  }
  if (title==='Policy details' && a.insuranceRenewalDate && !review) {
    const days=(Date.parse(a.insuranceRenewalDate)-Date.parse(localDay()))/86400000;
    if (days>=0 && days<=60) detail.caption+=(days ? ' · Renews in '+days+(days===1?' day':' days') : ' · Renewal due today');
  }
  if (review) return {title,icon:icons[title],...detail,...review,state:'partial'};
  if (context.draft && detail.state==='complete' && title!=='Documents') {
    return {title,icon:icons[title],...partial(detail.caption+' · Save with asset')};
  }
  return {title,icon:icons[title],...detail};
}
