'use client';

import { useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import RecurringCostsSwitch from '../../components/RecurringCostsSwitch';
import {
  budgetPosition, budgetAmountLabel as money, budgetThroughDate,
  budgetPercentage, budgetWarningPreview, type TrackedBudget,
} from '../../lib/budget-tracking';
import BudgetAssetSpending, { AssetEntries } from './BudgetAssetSpending';
import BudgetRecurringCosts from './BudgetRecurringCosts';
import styles from './page.module.css';
import ledger from '../my-invoices/page.module.css';

export function BudgetSummary({ budget, folded = false }: { budget: TrackedBudget; folded?: boolean }) {
  const { limit, warning } = budgetWarningPreview(budget.amount, budget.warningPercent);
  const percent = Math.min(100, Math.max(0, budget.percentUsed));
  const used = budgetPercentage(budget.percentUsed) + ' spent';
  const { available, reserved, incomplete, overdue, label, balanceLabel, near } = budgetPosition(budget);
  const balance = money(Math.abs(available));
  const summary = available < 0 ? balance + (reserved ? ' projected shortfall' : ' over budget')
    : incomplete ? 'Allocation needed' : available === 0 ? label : balance + (budget.includeRecurringCosts === false && budget.expected ? ' before payments' : ' available');
  const explanation = incomplete ? 'Allocate shared costs to see the full impact on this budget.'
    : available < 0 && reserved ? `After scheduled payments, you’ll be ${balance} over budget.`
    : reserved && available === 0 ? 'Scheduled payments use the rest of this budget.'
    : budget.includeRecurringCosts === false && budget.expected ? 'Scheduled payments are excluded from this balance.'
    : '';
  const reserveWidth = budget.amount > 0 ? Math.max(0, Math.min(100 - percent, reserved / budget.amount * 100)) : 0;
  const track = (
    <div className={styles.track} role="progressbar" aria-label={`${budget.assetTitle} budget used`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      aria-valuetext={[used + ' of ' + limit, reserved > 0 && money(reserved) + ' reserved', summary].filter(Boolean).join(', ')}>
      <span style={{ width: `${percent}%` }} />
      {reserveWidth > 0 && <b aria-hidden="true" style={{ left: percent + '%', width: reserveWidth + '%' }} />}
      <i style={{ left: `${budget.warningPercent}%` }} aria-hidden="true" />
    </div>
  );
  if (folded) return <>
    {track}
    <div className={styles.progressLabels}>
      <span>{money(budget.spent)} spent of {limit} ({budgetPercentage(budget.percentUsed)})</span>
      {reserved > 0 && <span className={styles.reserved}>{money(reserved)} reserved</span>}
      <span className={styles.markerLabel}>Alert at {budget.warningPercent}%</span>
      {available > 0 && (near || incomplete) && <strong>{incomplete ? 'Allocation needed' : 'Approaching limit'}</strong>}
    </div>
  </>;

  const spent = money(budget.spent);
  const reserve = money(reserved);
  const wideAmounts = [limit, spent, reserve, balance].some(value => value.length > 14);
  return <>
    <dl className={styles.metrics} data-wide-amounts={wideAmounts || undefined} data-reserved={reserved > 0 || undefined}>
      <div><dt>{budget.period === 'monthly' ? 'Monthly' : 'Annual'} budget</dt><dd>{limit}</dd></div>
      <div><dt>Spent</dt><dd>{spent}</dd></div>
      {reserved > 0 && <div><dt><span className={styles.reserved}>Reserved for payments</span></dt><dd>{reserve}</dd></div>}
      <div className={styles.balance} data-shortfall={available < 0 || undefined}>
        <dt>{balanceLabel}</dt>
        <dd>{balance}</dd>
      </div>
    </dl>
    {track}
    <div className={styles.progressLabels}>
      <span>{used}{available > 0 && !incomplete && !overdue && <strong> · {label}</strong>}</span>
      <span>Alert at {budget.warningPercent}% · {warning}</span>
    </div>
    {explanation && <p className={styles.forecastNote}>{explanation}</p>}
  </>;
}

export type BudgetSection = 'assets' | 'recurring';

export function BudgetPaymentSettings({ budget, onRefresh, onAddRecurring, onBack, overdueOnly }: {
  overdueOnly?: boolean;
  onBack: () => void;
  budget: TrackedBudget; onRefresh: () => Promise<void>; onAddRecurring: () => void;
}) {
  const desktop = useDesktopControls();
  const [initialCost] = useState(() => {
    const due = budget.recurringCosts?.filter(cost => !cost.paused && cost.overdueCount > 0) ?? [];
    return overdueOnly && due.length === 1 && due[0].editableAmount !== null &&
      (desktop.can('editCosts') || desktop.can('deleteCosts')) ? due[0].id : '';
  });
  const [activeCost, setActiveCost] = useState(initialCost);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const included = budget.includeRecurringCosts !== false;
  const hint = included
    ? `Reserve unpaid amounts due through ${budgetThroughDate(budget.periodEnd)}.`
    : 'The available balance ignores scheduled payments.';

  async function save(url: string, body: object, method: 'PATCH' | 'DELETE' = 'PATCH') {
    setBusy(true);
    setError('');
    try {
      const response = await desktop.request(url, {method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)});
      if (!response.ok) {
        if (response.status === 409) await onRefresh();
        throw new Error((await response.json()).error || 'The change could not be saved.');
      }
      if (method === 'DELETE') setActiveCost('');
      try { await onRefresh(); }
      catch { setError('Change saved. Refresh to see the latest figures.'); }
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The change could not be saved.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.paymentSettings}>
    {!activeCost && !overdueOnly && <RecurringCostsSwitch plain checked={included} disabled={busy || !desktop.can('manageBudgets')} hint={hint}
      onChange={value => void save('/api/my-invoices/budgets/' + budget.id, {includeRecurringCosts: value})} />}
    {error && <p role="alert" className={styles.negative}>{error}</p>}
    <BudgetRecurringCosts budget={budget} controls={{busy, save, onAdd: onAddRecurring, activeCost, setActiveCost, overdueOnly}} />
    <footer className={styles.paymentFooter}>
      <button type="button" className={ledger.secondaryButton} disabled={busy} onClick={() => {
        if (activeCost && !initialCost) { setError(''); setActiveCost(''); }
        else onBack();
      }}>Back</button>
    </footer>
  </div>;
}

export default function BudgetCostDetails({ budget, onRefresh, section, onSectionChange, onPayments }: {
  onPayments?: () => void; section: BudgetSection | null; onSectionChange: (section: BudgetSection | null) => void;
  budget: TrackedBudget; onRefresh: () => Promise<void>;
}) {
  const [interacted, setInteracted] = useState(false);
  const panelId = useId();
  const desktop = useDesktopControls();
  const showCosts = desktop.can('viewBudgets') && desktop.can('viewCosts') && desktop.can('viewFuelCosts');
  const assets = budget.members?.length ?? 0;
  const due = budget.includeRecurringCosts === false ? [] :
    (budget.recurringCosts ?? []).filter(cost => !cost.paused && cost.count > 0);
  const payments = due.reduce((total, cost) => total + cost.count, 0);
  const { overdue } = budgetPosition(budget);
  const next = due.find(cost => cost.nextDue)?.nextDue;
  const date = next && new Date(next + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });

  function disclosure(key: BudgetSection, label: string, summary: string, content: React.ReactNode) {
    const id = panelId + '-' + key;
    const open = section === key;
    return <div className={styles.disclosure} data-open={open || undefined}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          onSectionChange(null);
          document.getElementById(id)?.focus();
        }
      }}>
      <button type="button" id={id} aria-expanded={open} aria-controls={id + '-panel'}
        data-cue={!interacted || undefined}
        onClick={() => { setInteracted(true); onSectionChange(open ? null : key); }}>
        {label}<span>{summary}</span>
        <svg className={styles.chevron} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <section id={id + '-panel'} aria-labelledby={id} hidden={!open}>
        {open && content}
      </section>
    </div>;
  }

  return <>
    {assets > 0 && disclosure('assets', 'Spending by asset', assets + (assets === 1 ? ' asset' : ' assets'),
      <BudgetAssetSpending budget={budget} onRefresh={onRefresh} />)}
    {!assets && budget.assetId && showCosts && disclosure('assets', 'Recorded costs', money(budget.spent),
      <AssetEntries key={`${budget.periodKey}-${budget.revision}-${budget.spent}`} budget={budget} assetId={budget.assetId} onRefresh={onRefresh} />)}
    {payments > 0 && disclosure('recurring', overdue ? 'Payments due' : 'Upcoming payments',
      overdue ? overdue + ' overdue · ' + money(budget.expected ?? 0) + ' reserved' :
      payments + (payments === 1 ? ' payment' : ' payments') + (date ? ' · ' + (payments > 1 ? 'Next ' : '') + date : ''),
      <><BudgetRecurringCosts budget={budget} />
      {onPayments && <button type="button" className={styles.manageCosts} onClick={onPayments}>Manage recurring costs</button>}</>)}
  </>;
}
