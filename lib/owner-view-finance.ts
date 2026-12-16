import { savedDetail } from './asset-display-details';
import { agreementEndFromTerm, financeDay, formatFinanceDate } from './finance-repayments';
import { financeAmount, financeCardDetails, financeCardMoney, type FacilityBalance } from './finance-summary';
import type { OwnerViewFact, OwnerViewSummary } from './owner-view-types';
import type { ReportRow } from './register-audience-report';

const missing = 'Not recorded';

// An agreement's original term isn't the number of months left. Only count
// down when we can establish a maturity date, and never infer settlement.
function remainingTerm(row: ReportRow, today: string) {
  const start = savedDetail(row['Agreement start date']);
  const end = savedDetail(row['Agreement end date']) || agreementEndFromTerm(start, savedDetail(row['Term in months']));
  if (!financeDay(today) || !financeDay(end) || (financeDay(start) && (start > today || start >= end))) return '';
  const days = (Date.parse(end) - Date.parse(today)) / 86_400_000;
  if (days <= 0) return '';
  if (days <= 31) return days === 1 ? '1 day' : days + ' days';
  const [year, month, day] = today.split('-').map(Number);
  const [endYear, endMonth, endDay] = end.split('-').map(Number);
  const months = (endYear - year) * 12 + endMonth - month + Number(endDay > day);
  return months + ' months';
}

export function financeView(row: ReportRow, today: string, facilities: FacilityBalance[] = []): OwnerViewSummary {
  const { status, classification, headline, amounts, pledge } = financeCardDetails(row, facilities);
  const facts: OwnerViewSummary['facts'] = [];
  const add = (label: string, value: string, icon: string, destination: OwnerViewFact['destination'], editable = false) =>
    facts.push({ label, value: value || missing, icon, destination, inlineValue: editable ? value : undefined });
  const date = (value: unknown) => financeDay(value) ? formatFinanceDate(value) : '';
  const active = status === 'Financed';
  const shared = row['Finance type'] === 'Shared facility';

  if (!active) add('Finance status', status, 'status', 'financeStatus');
  if (active || status === 'Paid off') {
    add('Financier', savedDetail(row.Financier), 'bank', 'financierName', !shared);
    add('Agreement type', savedDetail(row['Finance type']), 'finance', 'financeType');
    if (savedDetail(row.Agreement)) add('Agreement reference', savedDetail(row.Agreement), 'registration', 'financeReferenceNumber', !shared);
  }
  if (pledge) add('Security', pledge, 'insurance', 'pledged');
  if (!active) {
    const reason = savedDetail(row['Reason for not applicable']);
    if (reason) add('Reason', reason, 'info', 'financeUseReason');
    if (status === 'Paid off') add('Paid off on', date(row['Confirmed settlement date']), 'year', 'settled');
    return {
      subtitle: [reason || classification || status, pledge].filter(Boolean).join(' • '),
      figure: row.Status === 'Unknown' ? 'To confirm' : status, caption: 'Finance status', facts,
    };
  }

  const term = remainingTerm(row, today);
  if (term) add('Term remaining', term, 'clock', date(row['Agreement end date']) ? 'agreementEnd' : 'financeTermMonths');
  else if (date(row['Agreement end date'])) add('Agreement end', date(row['Agreement end date']), 'year', 'agreementEnd');
  const subtitle = [savedDetail(row.Financier), savedDetail(row['Finance type']), term && term + ' remaining']
    .filter(Boolean).join(' • ') || status;

  // A shared facility is a whole agreement amount. Never show its balance
  // as this asset's debt, or sum several facility balances on one asset.
  if (shared && facilities.length > 1) {
    for (const facility of facilities) {
      const money = financeCardMoney(facility.balance, 'Shared facility balance', false);
      add(facility.name, [money.value, money.basis, date(facility.date)].filter(Boolean).join(' · '), 'finance', 'sharedFacility');
    }
    return { subtitle, figure: String(facilities.length), caption: 'Shared facilities', facts };
  }

  const estimated = headline === 'Estimated balance excl. VAT';
  const label = shared ? 'Shared facility balance' : estimated ? 'Estimated balance' : 'Outstanding balance';
  const amount = headline ? financeAmount(amounts[headline]) : null;
  const money = headline && amount != null ? financeCardMoney(amount, headline, false) : undefined;
  add(label, money ? money.value + ' · ' + money.basis : missing, 'finance',
    estimated ? 'monthlyEstimate' : 'financeCurrentOutstandingExVat');
  const asAt = shared ? facilities[0]?.date : row[estimated ? 'Estimate as at' : 'Balance as at'];
  add(estimated ? 'Estimate as at' : 'Balance as at', date(asAt), 'year', estimated ? 'monthlyEstimate' : 'balanceDate');
  if (date(row['Next payment due'])) add('Next payment due', date(row['Next payment due']), 'year', 'agreementPayments');
  return { subtitle, figure: money?.value ?? missing, caption: money ? label + ' · ' + money.basis : label, facts };
}
