import { savedDetail } from './asset-display-details';
import { scheduleVatLabel } from './insurance-schedule';
import type { OwnerViewSummary } from './owner-view-types';
import type { ReportRow } from './register-audience-report';
import { insuranceCard, insuranceMoney } from './shared-insurance-card';

export function insuranceView(row: ReportRow, today: string): OwnerViewSummary {
  const policy = insuranceCard(row, today);
  const missing = 'Not recorded';
  if (!policy.active) {
    const status = policy.status === 'Unknown' ? 'Insurance status to confirm' : policy.status;
    return {
      subtitle: status,
      figure: policy.status === 'Unknown' ? missing : 'Not applicable',
      caption: 'Sum insured',
      facts: [{ label: 'Insurance status', value: status, icon: 'status', destination: 'insuranceStatus' }],
    };
  }

  const text = (field: string) => savedDetail(row[field]);
  const cover = text('Confirmed cover type');
  const [first, ...more] = cover.split(' · ');
  const shortCover = first.replace(/^Agricultural motor \((.+)\)$/, '$1');
  const subtitle = [
    policy.insurer,
    more.length ? `${shortCover} + ${more.length} more` : shortCover,
    policy.status,
  ].filter(Boolean).join(' • ');

  // Keep the schedule's VAT basis, even when the normal asset view uses a different one.
  // A direct register value may exist before the owner has filled in the listing question.
  const recorded = insuranceMoney(row[policy.key]);
  const amount = recorded || (policy.netAmount !== null ? insuranceMoney(policy.netAmount) : '');
  const basis = scheduleVatLabel(recorded ? text('Scheduled amount VAT basis') : 'Excluding VAT');
  const vat = amount && !policy.liability ? ' · ' + basis[0].toUpperCase() + basis.slice(1) : '';
  const unallocated = policy.grouped && !policy.liability && !amount;
  const allocation = text('Individual allocation') || 'Allocation to confirm';
  const figure = unallocated ? 'Group cover' : amount || missing;
  const caption = unallocated ? allocation : policy.label + vat;

  const facts: OwnerViewSummary['facts'] = [
    { label: 'Insurer', value: policy.insurer || missing, icon: 'insurance', destination: 'insuranceInsurerName',
      inlineValue: policy.grouped ? undefined : policy.insurer },
    { label: 'Policy number', value: policy.policy || missing, icon: 'registration', destination: 'insurancePolicyNumber',
      inlineValue: policy.grouped ? undefined : policy.policy },
    { label: 'Cover', value: cover || missing, icon: 'insurance', destination: 'cover' },
    { label: policy.label, value: unallocated ? allocation : figure + vat, icon: 'finance',
      destination: policy.liability ? 'liabilityLimit' : policy.grouped ? 'assetGroupAmount' : 'scheduledAmount' },
    { label: 'Renewal date', value: policy.renewal || missing, icon: 'year', destination: 'insuranceRenewalDate' },
  ];
  const limit = policy.grouped && insuranceMoney(row['Group limit']);
  if (limit) facts.push({ label: 'Group limit', value: limit, icon: 'finance', destination: 'groupLimit' });
  const assetPremium = insuranceMoney(row['Premium for this asset']);
  const premium = assetPremium || (policy.grouped && insuranceMoney(row['Shared group premium']));
  if (premium) {
    const period = text(assetPremium ? 'Asset premium frequency' : 'Group premium frequency');
    const value = [premium, period].filter(Boolean).join(' · ');
    facts.push({ label: assetPremium ? 'Asset premium' : 'Group premium', value, icon: 'recurring',
      destination: assetPremium ? 'assetPremium' : 'groupPremium' });
  }
  const excess = text('Excess for this asset');
  if (excess) facts.push({ label: 'Excess', value: excess, icon: 'insurance', destination: 'excess' });
  return { subtitle, figure, caption, facts };
}
