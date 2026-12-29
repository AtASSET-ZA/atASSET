import type { CostBudgetProgress } from './cost-budgets';

export type TrackedBudget = Pick<CostBudgetProgress, 'closedPeriod' | 'groupAssetIds' | 'members' | 'id' | 'assetId' | 'assetTitle' | 'period' | 'periodLabel' | 'periodKey' | 'revision' | 'periodEnd' | 'amount' | 'spent' | 'remaining' | 'overBy' | 'percentUsed' | 'warningPercent' | 'includeVat' | 'includeFuelSlipCosts' | 'status' | 'categories' | 'registerId' | 'expected' | 'includeRecurringCosts' | 'recurringCosts'>;
export type BudgetFilters = { year?: string; month?: string; asset: string; period: string; status: string };
export const EMPTY_BUDGET_FILTERS: BudgetFilters = { asset: 'all', period: 'all', status: 'all' };

// Financial history can outlive the asset in the current register.
export function budgetAssetUnavailable(budget: Pick<TrackedBudget, 'assetId'>, assets: readonly {id: string}[]) {
  return !!budget.assetId && !assets.some(asset => asset.id === budget.assetId);
}

export function budgetAssetReference(asset: {identifiers?: string[]}) {
  const values = asset.identifiers ?? [];
  // Keep the full public code searchable but prefer short references on screen.
  const readable = values.filter(value => !/^[a-f0-9]{32}$/i.test(value.trim()));
  return (readable.length ? readable : values).join(' · ');
}

// A forecast changes what is safe to spend, never the recorded ledger total.
export function budgetPosition(budget: TrackedBudget, included = budget.includeRecurringCosts !== false) {
  const reserved = included ? budget.expected ?? 0 : 0;
  const available = availableBudget(budget, included);
  const active = included ? (budget.recurringCosts ?? []).filter(cost => !cost.paused && cost.count > 0) : [];
  const overdue = active.reduce((total, cost) => total + (cost.overdueCount ?? 0), 0);
  const incomplete = active.some(cost => cost.allocationNeeded);
  const reached = available <= 0;
  const near = Math.round(available * 100) <= Math.floor(Math.round(budget.amount * 100) * (100 - budget.warningPercent) / 100);
  const status = reached ? 'over_budget' : near || incomplete || overdue ? 'warning' : 'on_track';
  const label = available < 0 ? (reserved ? 'Projected shortfall' : 'Over budget')
    : reached ? (reserved ? 'Fully committed' : 'Budget reached')
    : incomplete ? 'Allocation needed' : overdue ? 'Payment overdue'
    : near ? 'Approaching limit' : 'Within budget';
  const balanceLabel = available < 0 || reached ? label
    : incomplete ? 'Before unallocated costs'
    : !included && budget.expected ? 'Before scheduled payments' : 'Available to spend';
  return {reserved, available, overdue, incomplete, status, label, balanceLabel, near};
}

export function budgetStatusLabel(budget: TrackedBudget, included?: boolean) {
  return budgetPosition(budget, included).label;
}
export function filterTrackedBudgets(budgets: TrackedBudget[], query: string, filters: BudgetFilters, included?: boolean) {
  const term = query.trim().toLowerCase();
  return budgets.filter(budget => {
    const {status, label, overdue, near} = budgetPosition(budget, included);
    const matchesStatus = filters.status === 'all' || (filters.status === 'attention' ? status !== 'on_track'
      : filters.status === 'overdue' ? overdue > 0
      : filters.status === 'warning' ? near && status !== 'over_budget'
      : status === filters.status);
    return (filters.asset === 'all' || budget.groupAssetIds?.includes(filters.asset) || (!budget.groupAssetIds?.length && (budget.assetId || 'overall') === filters.asset))
      && (filters.period === 'all' || budget.period === filters.period)
      && matchesStatus
      && [budget.assetTitle, ...(budget.members ?? []).map(member => member.title), budget.period, budget.periodLabel, label, overdue ? 'overdue payments' : ''].join(' ').toLowerCase().includes(term);
  });
}

export const formatBudgetMoney = (value: number) => `R ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,/g, ' ').replace('.', ',')}`;
export const budgetAmountLabel = (value: number) => formatBudgetMoney(value).replace(/,00$/, '');

// Spending is recorded in cents. A fractional-cent threshold is first reached at the next cent.
export function budgetWarningPreview(amount: number, percent: number) {
  const cents = Math.round(amount * 100);
  const warningCents = Math.floor(cents / 100) * percent + Math.ceil((cents % 100) * percent / 100);
  const display = (value: number) => budgetAmountLabel(value / 100);
  return {
    limit: display(cents),
    warning: display(warningCents),
    remaining: display(cents - warningCents),
  };
}

export function availableBudget(budget: TrackedBudget, includeRecurring: boolean) {
  return Math.round((budget.amount - budget.spent - (includeRecurring ? budget.expected ?? 0 : 0)) * 100) / 100;
}

export function budgetPercentage(percent: number) {
  const value = percent > 0 && percent < 0.01 ? '<0,01'
    : percent.toLocaleString('en-US', {maximumFractionDigits: 2}).replace(/,/g, ' ').replace('.', ',');
  return `${value}%`;
}

export function budgetUsageLabel(percent: number) {
  return `${budgetPercentage(percent)} used`;
}

// The query uses an exclusive upper bound. Display the last covered calendar day.
export function budgetThroughDate(periodEnd: string) {
  const end = new Date(periodEnd + 'T00:00:00Z');
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function budgetMemberBreakdown(budget: Pick<TrackedBudget, 'members' | 'spent'>) {
  const members = [...(budget.members ?? [])].sort((a, b) => b.spent - a.spent || a.title.localeCompare(b.title));
  // A net credit makes percentage bars misleading. Keep the signed amounts visible.
  const hasCredits = members.some(member => member.spent < 0);
  const rows = members.map(member => ({
    ...member,
    share: hasCredits ? null : budget.spent > 0 ? Math.min(100, 100 * member.spent / budget.spent) : 0,
  }));
  return { rows, hasCredits };
}

export function budgetFilterLabel(filters: BudgetFilters, search = '') {
  const statuses: Record<string, string> = {on_track:'Within budget', attention:'Active alerts', overdue:'Overdue payments', warning:'Approaching limit', over_budget:'Limit reached or exceeded'};
  const month = Number(filters.month);
  const date = !filters.year ? 'Current period' : [
    month >= 1 && month <= 12 && new Date(2000, month - 1).toLocaleString('en-ZA', {month:'long'}),
    filters.year === 'all' ? 'All years' : filters.year
  ].filter(Boolean).join(' ');
  return [filters.period === 'monthly' ? 'Monthly' : filters.period === 'annual' ? 'Annual' : '',
    statuses[filters.status], date, search.trim() && 'Search “' + search.trim() + '”'].filter(Boolean).join(' · ');
}

export function adjustGroupAmount(amount:number, before:string[], after:string[]) {
  const original=new Set(before), selected=new Set(after);
  if (!original.size || !selected.size) return null;
  const added=[...selected].filter(id=>!original.has(id)).length;
  const removed=[...original].filter(id=>!selected.has(id)).length;
  if (!added && !removed) return null;
  const proportional=Math.round(amount*100*selected.size/original.size)/100;
  return {added,removed,before:original.size,after:selected.size,
    proportional:proportional>=1 && proportional<=999999999999.99 && proportional!==amount ? proportional : null};
}
