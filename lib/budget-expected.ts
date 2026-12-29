import { postedPaymentMatches, type PaymentMatch } from './budget-matches';
import { listRecurringCommitments, type RecurringCommitmentRecord } from './accounting-collaboration';
import type { CostBudgetProgress } from './cost-budgets';

const intervalMonths = { monthly: 1, quarterly: 3, six_monthly: 6, annual: 12 };
export type BudgetRecurringCost = {
  id: string;
  description: string;
  category: string;
  frequency: RecurringCommitmentRecord['frequency'];
  paused: boolean;
  shared: boolean;
  editableAmount: number | null;
  allocationNeeded: boolean;
  instalment: number;
  count: number;
  nextDue: string | null;
  expected: number;
  overdueCount: number;
  payments: {date: string; match?: PaymentMatch; held?: boolean; state: 'upcoming' | 'overdue' | 'today' | 'recorded' | 'skipped'}[];
};

export function budgetRecurringCosts(budget: CostBudgetProgress, commitments: RecurringCommitmentRecord[], registers: Map<string, string>, today: string, matches?: Map<string,PaymentMatch>) {
  const costs: BudgetRecurringCost[] = [];
  for (const item of commitments) {
    if (!['active', 'paused'].includes(item.status) || !item.startDate || (item.endDate && item.endDate < (item.trackingFrom ?? today))) continue;
    if (budget.categories?.length && !budget.categories.includes(item.category)) continue;
    const scoped = item.assets.filter(asset => (!budget.assetId || asset.assetId === budget.assetId)
      && (!budget.groupAssetIds?.length || budget.groupAssetIds.includes(asset.assetId))
      && (!budget.registerId || registers.get(asset.assetId) === budget.registerId));
    if (!scoped.length) continue;
    const months = intervalMonths[item.frequency];
    const entireSchedule = scoped.length === item.assets.length;
    const instalment = entireSchedule ? item.amount
      : scoped.reduce((sum, asset) => sum + (asset.annualAllocation ?? 0) * months / 12, 0);
    const start = new Date(item.startDate + 'T00:00:00Z');
    const payments: BudgetRecurringCost['payments'] = [];
    const trackingFrom = item.trackingFrom ?? today;
    // Include unresolved instalments carried over from a previous budget period.
    const first = trackingFrom < budget.periodStart ? trackingFrom : budget.periodStart;
    const firstMonth = first.slice(0, 7) + '-01';
    for (const month = new Date(firstMonth + 'T00:00:00Z'); month.toISOString().slice(0,10) < budget.periodEnd; month.setUTCMonth(month.getUTCMonth() + 1)) {
      const elapsed = (month.getUTCFullYear() - start.getUTCFullYear()) * 12 + month.getUTCMonth() - start.getUTCMonth();
      if (elapsed < 0 || elapsed % months) continue;
      const lastDay = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
      const due = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), Math.min(lastDay, start.getUTCDate()))).toISOString().slice(0,10);
      if (due < trackingFrom || (item.endDate && due > item.endDate)) continue;
      if (item.pauseWindows?.some(window => due >= window.start && due < window.end)) continue;
      const manual = item.paymentStates?.[due]?.state;
      const evidence = matches?.get(item.id + '/' + due);
      const match = item.assets.every(asset => registers.has(asset.assetId)) ? evidence : undefined;
      const resolved = manual === 'reserved' ? undefined : manual || (evidence?.automatic ? 'recorded' : undefined);
      // A carried payment cleared this period must still be available for Undo.
      if (resolved && due < budget.periodStart && (item.paymentStates?.[due]?.clearedOn ?? '') < budget.periodStart) continue;
      payments.push({date: due, ...(match && !manual ? {match} : {}), ...(manual === 'reserved' ? {held:true} : {}), state: resolved ?? (due < today ? 'overdue' : due === today ? 'today' : 'upcoming')});
    }
    const dates = payments.filter(p => p.state !== 'recorded' && p.state !== 'skipped').map(p => p.date);
    costs.push({
      payments, overdueCount: dates.filter(date => date < today).length,
      id: item.id, description: item.description, category: item.category, frequency: item.frequency, paused: item.status === 'paused',
      shared: item.assets.length > 1, editableAmount: item.assets.every(asset => registers.has(asset.assetId)) ? item.amount : null,
      allocationNeeded: !entireSchedule && scoped.some(asset => asset.annualAllocation === null || asset.annualAllocation === undefined),
      instalment, count: dates.length, nextDue: dates[0] ?? null,
      expected: item.status === 'paused' ? 0 : Math.round(instalment * dates.length * 100) / 100,
    });
  }
  return costs.sort((a,b) => (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999') || a.description.localeCompare(b.description));
}

function forecastTotal(costs: BudgetRecurringCost[]) {
  return Math.round(costs.reduce((sum, cost) => sum + cost.expected, 0) * 100) / 100;
}

export function expectedCommitmentAmount(budget: CostBudgetProgress, commitments: RecurringCommitmentRecord[], registers: Map<string, string>, today: string) {
  return forecastTotal(budgetRecurringCosts(budget, commitments, registers, today));
}

export async function addBudgetForecasts(owner: string, budgets: CostBudgetProgress[], assets: Array<{id:string; registerId?:string | null}>) {
  if (!budgets.length) return budgets;
  const commitments = await listRecurringCommitments(owner, null, true);
  const registers = new Map(assets.map(asset => [asset.id, asset.registerId || '']));
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const matches = budgets.some(b=>!b.closedPeriod) ? await postedPaymentMatches(owner,commitments,today) : undefined;
  return budgets.map(budget => {
    if (budget.closedPeriod) return budget;
    const recurringCosts = budgetRecurringCosts(budget, commitments, registers, today, matches);
    return {...budget, expected: forecastTotal(recurringCosts), recurringCosts};
  });
}
