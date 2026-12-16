import {liabilityOnly} from './asset-insurance-cover';
import {coverTerms, type CoverTerm} from './insurance-cover-terms';
import type {Answers} from './register-paperwork';

export const scheduleFields = ['insuranceInsurerName','insurancePolicyNumber','insuranceStartDate','insuranceRenewalDate',
  'section','group','groupPremium','groupPremiumPeriod','cover','agriculturalMotorLevel'] as const;

// Changing the shared cover never turns an old asset value into a liability limit.
// This applies to both the editing asset and each member projected from the schedule.
export function clearLiabilityOnlyValues(answers: Answers) {
  if (answers.listing !== 'Under a group' || !liabilityOnly(answers)) return;
  for (const key of ['scheduledAmount','assetGroupAmount','insuredValueExVat','vatBasis','basis','groupAllocation'])
    answers[key] = '';
}

// “Applies to” describes the limit. Special wording, excess and effective dates are entered per asset.
const limitFields = ['basis','basisWording','scope','period','limit','percent','percentOf','declared'] as const;

function limitOnly(term: CoverTerm): CoverTerm {
  const limit: CoverTerm = {cover:term.cover};
  for (const key of limitFields) if (term[key]) limit[key] = term[key];
  return limit;
}

export function sharedCoverLimits(previous: Answers, next: Answers) {
  const limits = new Map(coverTerms(previous.scheduleCoverLimits).map(term=>[term.cover,term]));
  // A previously shared limit edited back to an item limit stops being shared.
  for (const term of coverTerms(previous.coverTerms)) if (term.scope==='Group') limits.delete(term.cover);
  for (const term of coverTerms(next.coverTerms)) if (term.scope==='Group') limits.set(term.cover,limitOnly(term));
  const active = new Set((next.cover || '').split('\n'));
  const result = [...limits.values()].filter(term=>active.has(term.cover)).sort((a,b)=>a.cover.localeCompare(b.cover));
  return result.length ? JSON.stringify(result) : '';
}

export function withScheduleDetails(local: Answers, source: Answers, entryId: string, limits: string): Answers {
  const next: Answers = {...local, insuranceStatus:'Insured', listing:'Under a group', scheduleEntryId:entryId, scheduleCoverLimits:limits};
  next.assetGroupAmount = local.scheduledAmount ?? local.assetGroupAmount ?? '';
  for (const key of scheduleFields) next[key] = source[key] || '';
  clearLiabilityOnlyValues(next);
  const terms = new Map(coverTerms(local.coverTerms).map(term=>[term.cover,{...term}]));
  for (const term of terms.values()) {
    if (term.scope==='Group') for (const key of limitFields) delete term[key];
  }
  for (const shared of coverTerms(limits)) {
    const own = terms.get(shared.cover);
    // A separately stated item limit can coexist with the schedule limit.
    if (!own || !limitFields.some(key=>own[key])) terms.set(shared.cover,{...own,...shared});
  }
  const activeTerms = [...terms.values()].filter(term=>Object.keys(term).some(key=>key!=='cover' && key!=='updated'));
  return {...next,coverTerms:activeTerms.length ? JSON.stringify(activeTerms) : ''};
}

export function withoutScheduleLink(answers: Answers): Answers {
  const next = {...answers};
  delete next.scheduleEntryId;
  delete next.scheduleCoverLimits;
  if (answers.scheduleEntryId) {
    next.coverTerms = withScheduleDetails(answers,answers,'','').coverTerms;
    next.group = '';
    next.groupPremium = '';
    next.groupPremiumPeriod = '';
    delete next.groupLimit;
  }
  return next;
}
