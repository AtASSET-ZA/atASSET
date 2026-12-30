import type { CostBudgetProgress } from './cost-budgets';

export type TrackedBudget = Pick<CostBudgetProgress, 'closedPeriod' | 'groupAssetIds' | 'members' | 'id' | 'assetId' | 'assetTitle' | 'period' | 'periodLabel' | 'periodKey' | 'revision' | 'periodEnd' | 'amount' | 'spent' | 'remaining' | 'overBy' | 'percentUsed' | 'includeVat' | 'includeFuelSlipCosts' | 'status' | 'categories' | 'registerId' | 'byCategory' | 'entries'>;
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

export function budgetPosition(budget: Pick<TrackedBudget, 'amount' | 'spent'>) {
  const available = availableBudget(budget);
  const status: CostBudgetProgress['status'] = available < 0 ? 'over_budget' : available === 0 ? 'reached'
    : Math.round(budget.spent * 100) * 5 >= Math.round(budget.amount * 100) * 4 ? 'approaching' : 'on_track';
  const label = {over_budget:'Over budget', reached:'Budget reached', approaching:'Approaching limit', on_track:'Within budget'}[status];
  return {available, status, label, balanceLabel: available <= 0 ? label : 'Budget remaining'};
}

export function budgetStatusLabel(budget: TrackedBudget) {
  return budgetPosition(budget).label;
}
export function filterTrackedBudgets(budgets: TrackedBudget[], query: string, filters: BudgetFilters) {
  const term = query.trim().toLowerCase();
  return budgets.filter(budget => {
    const {status, label} = budgetPosition(budget);
    const matchesStatus = filters.status === 'all' || status === filters.status;
    return (filters.asset === 'all' || budget.groupAssetIds?.includes(filters.asset) || (!budget.groupAssetIds?.length && (budget.assetId || 'overall') === filters.asset))
      && (filters.period === 'all' || budget.period === filters.period)
      && matchesStatus
      && [budget.assetTitle, ...(budget.members ?? []).map(member => member.title), budget.period, budget.periodLabel, label].join(' ').toLowerCase().includes(term);
  });
}

export const formatBudgetMoney = (value: number) => `R ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,/g, ' ').replace('.', ',')}`;
export const budgetAmountLabel = (value: number) => formatBudgetMoney(value).replace(/,00$/, '');

export function availableBudget(budget: Pick<TrackedBudget,'amount'|'spent'>) {
  return Math.round((budget.amount - budget.spent) * 100) / 100;
}

export function budgetPercentage(percent: number) {
  // Rounding across an alert threshold must never imply that it was crossed.
  for (const limit of [80, 90, 100]) {
    if (percent < limit && percent >= limit - 0.005) return '<' + limit + '%';
  }
  if (percent > 100 && percent < 100.005) return '>100%';
  if (percent < 0 && percent > -0.005) return '−<0,01%';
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

export function budgetFilterLabel(filters: BudgetFilters, search = '', explicit = false) {
  const statuses: Record<string, string> = {on_track:'Within budget', approaching:'Approaching limit', reached:'Budget reached', over_budget:'Over budget'};
  const month = Number(filters.month);
  const date = !filters.year ? 'Current period' : [
    month >= 1 && month <= 12 && new Date(2000, month - 1).toLocaleString('en-ZA', {month:'long'}),
    filters.year === 'all' ? 'All years' : filters.year
  ].filter(Boolean).join(filters.year === 'all' ? ' · ' : ' ');
  return [filters.period === 'monthly' ? 'Monthly' : filters.period === 'annual' ? 'Annual' : explicit ? 'Monthly and annual' : '',
    statuses[filters.status] || (explicit ? 'All statuses' : ''), date, search.trim() && 'Search “' + search.trim() + '”'].filter(Boolean).join(' · ');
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
