'use client';

import {financeReview} from '../lib/paperwork-review';
import {projectionIssue,scheduleIssue,instalmentProposal,isDated,rand,type RepaymentData} from '../lib/finance-repayments';
import {financePaperworkLabel, financeLabels, ownFinancePledge, type AssetFinanceStatus} from '../lib/asset-finance-status';
import type {Answers} from '../lib/register-paperwork';
import type {AssetStatusDraft} from './AssetPaperworkFields';
import PaperworkSectionOverview, {type SectionSummary} from './PaperworkSectionOverview';

const sections = {
  'Finance status': 'receipt', 'Agreement details': 'briefcase', 'Agreement terms': 'receipt', 'Shared facility': 'box',
  Security: 'key', Notes: 'receipt', Documents: 'box',
} as const;
export type FinanceSection = keyof typeof sections;
export type FinanceOverviewContext = {
  repayments?: RepaymentData;
  savedDraft?: AssetStatusDraft;
  statusRecorded: boolean;
  documents: number;
  queuedDocuments: number;
  facility?: {members: number; changed: boolean};
};
const ready = (caption: string): SectionSummary => ({state:'ready', caption});
const optional = (caption:string):SectionSummary => ({state:'optional',caption});
const deferred = (caption:string):SectionSummary => ({state:'deferred',caption});
const partial = (caption: string): SectionSummary => ({state:'partial', caption});
const complete = (caption: string): SectionSummary => ({state:'complete', caption});

export function financeSectionSummary(section: FinanceSection, draft: AssetStatusDraft, status: AssetFinanceStatus, a: Answers, context: FinanceOverviewContext): SectionSummary {
  const detail=financeDetail(section,draft,status,a,context);
  const plan=context.repayments?.plan;
  const problem=section==='Agreement terms' && plan && !plan.revolving && (scheduleIssue(plan) || (plan.balloonDate && !Number(plan.balloon) ? '' : projectionIssue(plan)));
  const review=section==='Finance status' && status==='yes' && a.settled
    ? {review:'Check active finance against the settlement date',field:'financeStatus'}
    : financeReview(section,a);
  const conflict=review || (problem ? {review:problem,field:problem.includes('balloon')?'balloonAmount':'agreementEnd'} : undefined);
  return conflict ? {...detail,...conflict,state:'partial'} : detail;
}

function financeDetail(section:FinanceSection,draft:AssetStatusDraft,status:AssetFinanceStatus,a:Answers,context:FinanceOverviewContext):SectionSummary {
  const group = draft.financeType === 'bulk_group';
  const saved = context.savedDraft;
  const lender = draft.financierName.trim();
  const coverage = group ? 'Several assets' : draft.financeType === 'asset_specific' ? 'This asset only' : '';
  const pending = (keys: (keyof AssetStatusDraft)[]) => !saved || keys.some(key => saved[key] !== draft[key]);
  switch (section) {
    case 'Finance status':
      if (status === 'unknown') return context.statusRecorded ? deferred('Finance status to confirm') : partial('Choose finance status');
      if (status==='not_applicable' && !draft.financeUseReason) return partial('Choose why this asset is on your register');
      if (pending(status === 'yes' ? ['financeStatus','financeType'] : status==='not_applicable' ? ['financeStatus','financeUseReason'] : ['financeStatus'])) return partial(financeLabels[status] + ' · Awaiting save');
      return complete([financePaperworkLabel(status,draft.financeUseReason), status === 'yes' && coverage].filter(Boolean).join(' · '));
    case 'Agreement details':
      if (status==='yes' && !coverage) return draft.financeType==='unknown' ? deferred('Agreement scope to confirm') : partial('Choose which assets the agreement covers');
      if (status==='paid' && !a.settled) return partial('Add the settlement date');
      if (!lender) return partial('Add the financier name');
      if (pending(['financierName','financeReferenceNumber','financeType'])) return partial('Agreement details awaiting save');
      return complete([lender, draft.financeReferenceNumber].filter(Boolean).join(' · '));
    case 'Agreement terms': {
      const plan = context.repayments?.plan;
      if (plan?.revolving) return complete('Revolving facility');
      if (plan && !plan.original) return partial('Add the original loan amount');
      if (plan && !plan.rate) return partial('Confirm the interest rate');
      if (plan && !plan.start) return partial('Add the agreement start date');
      if (plan && !plan.end && !plan.term) return partial('Add the end date or term');
      if (plan?.balloonDate && !Number(plan.balloon)) return partial('Confirm the balloon amount');
      if (plan && !plan.revolving && !isDated(plan.frequency) && !instalmentProposal(plan)) {
        return partial('Enter agreement terms');
      }
      if (context.repayments?.statement.amount && !context.repayments.statement.day) return partial('Add the statement date');
      const original = group ? plan?.original : draft.financeOriginalAmountExVat;
      const rate = group ? plan?.rate : draft.financeInterestRatePercent;
      const caption = [original && rand(original.replace(/\s/g,'')), rate && Number(rate)+'% interest'].filter(Boolean).join(' · ');
      if (caption) return complete(caption);
      if (a.agreementStart || a.agreementEnd || (!group && draft.financeTermMonths)) return complete('Agreement terms recorded');
      return optional('Add the original loan amount, interest rate and dates');
    }
    case 'Shared facility': {
      const facility = context.facility;
      if (!facility) return ready('Open shared facility details');
      if (facility.members < 2) return partial('Choose at least two assets');
      if (facility.changed || pending(['financeType','financeStatus'])) return partial('Save the shared facility');
      return complete(facility.members + ' assets on this facility');
    }
    case 'Security': {
      if (a.pledged === 'No') return complete(a.released ? 'Released · ' + a.released : 'No current pledge');

      if (a.pledged === 'Unknown') return deferred('Pledge to confirm with lender');
      if (a.pledged !== 'Yes') return partial('Confirm whether this asset is pledged');
      if (a.securityPurpose==='Unsure') return deferred('Security purpose to confirm');
      if (!a.securityPurpose) return partial('Confirm what the asset secures');
      if (a.securityPurpose === 'Another loan or facility' && !a.securityPurposeOther) return partial('Describe the secured facility');
      if (a.securityAmountBasis === 'Amount stated' && !a.securityAmount) return partial('Add the secured amount');
      if (a.securityAmountBasis === 'Unknown') return deferred('Secured amount to confirm');
      if (!a.securityAmountBasis) return partial('Confirm the secured amount basis');
      if (a.released) return complete('Release scheduled · ' + a.released);
      return complete(a.securityPurpose === 'An overdraft' ? 'Pledged against an overdraft' :
        a.securityPurpose === ownFinancePledge ? 'Secures this finance agreement' : a.securityPurposeOther || a.securityPurpose);
    }
    case 'Notes':
      if (!draft.financeNote.trim()) return optional('Add a finance note');
      if (pending(['financeNote'])) return partial('Finance note awaiting save');
      return complete(draft.financeNote.trim());
    case 'Documents':
      if (context.queuedDocuments) return partial('Documents awaiting upload');
      return context.documents ? complete(context.documents + (context.documents === 1 ? ' document attached' : ' documents attached')) :
        optional('Attach finance documents');
  }
}

export default function FinancePaperworkOverview({topics, draft, status, answers, context, busy, onOpen, lastSection}: {
  topics: FinanceSection[]; draft: AssetStatusDraft; status: AssetFinanceStatus; answers: Answers; context: FinanceOverviewContext;
  busy: boolean; onOpen: (topic: FinanceSection) => void; lastSection?: string;
}) {
  const tiles = topics.map(title=>({title, icon:sections[title], ...financeSectionSummary(title,draft,status,answers,context)}));
  return <PaperworkSectionOverview kind="Finance" tiles={tiles} busy={busy} onOpen={onOpen} lastSection={lastSection}/>;
}
