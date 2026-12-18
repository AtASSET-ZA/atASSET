'use client';

import { useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import RecurringCostsSwitch from '../../components/RecurringCostsSwitch';
import {
  availableBudget, budgetAmountLabel as money, budgetStatusLabel, budgetThroughDate,
  budgetPercentage, budgetWarningPreview, type TrackedBudget,
} from '../../lib/budget-tracking';
import BudgetAssetSpending from './BudgetAssetSpending';
import BudgetRecurringCosts from './BudgetRecurringCosts';
import styles from './page.module.css';
import ledger from '../my-invoices/page.module.css';

export function BudgetSummary({ budget, folded = false }: { budget: TrackedBudget; folded?: boolean }) {
  const { limit } = budgetWarningPreview(budget.amount, budget.warningPercent);
  const percent = Math.min(100, Math.max(0, budget.percentUsed));
  const used = budgetPercentage(budget.percentUsed) + ' spent';
  const status = budgetStatusLabel(budget);
  const track = (
    <div className={styles.track} role="progressbar" aria-label={`${budget.assetTitle} budget used`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      aria-valuetext={budget.overBy > 0 ? `${used}, ${money(budget.overBy)} over budget` : used}>
      <span style={{ width: `${percent}%` }} />
      <i style={{ left: `${budget.warningPercent}%` }} aria-hidden="true" />
    </div>
  );
  if (folded) return <>
    {track}
    <div className={styles.progressLabels}>
      <span>{status} · {limit} budget</span>
      <strong>{used}</strong>
    </div>
  </>;

  const included = budget.includeRecurringCosts !== false;
  const reserved = included ? budget.expected ?? 0 : 0;
  const available = availableBudget(budget, included);
  const spent = money(budget.spent);
  const reserve = money(reserved);
  const balance = money(Math.abs(available));
  const wideAmounts = [limit, spent, reserve, balance].some(label => label.length > 14);
  return <>
    <dl className={styles.metrics} data-wide-amounts={wideAmounts || undefined} data-reserved={reserved > 0 || undefined}>
      <div className={styles.balance} data-shortfall={available < 0 || undefined}>
        <dt>{available >= 0 ? 'Available to spend' : reserved ? 'Shortfall after reserves' : 'Over budget'}</dt>
        <dd>{balance}</dd>
      </div>
      <div><dt>{budget.period === 'monthly' ? 'Monthly budget' : 'Annual budget'}</dt><dd>{limit}</dd></div>
      <div><dt>Spent</dt><dd>{spent}</dd></div>
      {reserved > 0 && <div><dt>Set aside for payments</dt><dd>{reserve}</dd></div>}
    </dl>
    {track}
    <div className={styles.progressLabels}>
      <span>{used} · <strong>{status}</strong></span>
      <span>Alert at {budget.warningPercent}%</span>
    </div>
  </>;
}

export type BudgetSection = 'assets' | 'recurring';

export function BudgetPaymentSettings({ budget, onRefresh, onAddRecurring, onBack }: {
  onBack: () => void;
  budget: TrackedBudget; onRefresh: () => Promise<void>; onAddRecurring: () => void;
}) {
  const desktop = useDesktopControls();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const included = budget.includeRecurringCosts !== false;
  const hint = included
    ? `Set aside payments due by ${budgetThroughDate(budget.periodEnd)}.`
    : 'Scheduled payments are excluded from the available balance.';

  async function save(url: string, body: object, method: 'PATCH' | 'DELETE' = 'PATCH') {
    setBusy(true);
    setError('');
    try {
      const response = await desktop.request(url, {method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)});
      if (!response.ok) {
        if (response.status === 409) await onRefresh();
        throw new Error((await response.json()).error || 'The change could not be saved.');
      }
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
    <RecurringCostsSwitch plain checked={included} disabled={busy || !desktop.can('manageBudgets')} hint={hint}
      onChange={value => void save('/api/my-invoices/budgets/' + budget.id, {includeRecurringCosts: value})} />
    {error && <p role="alert" className={styles.negative}>{error}</p>}
    <BudgetRecurringCosts budget={budget} controls={{busy, save, onAdd: onAddRecurring}} />
    <footer className={styles.paymentFooter}>
      <button type="button" className={ledger.secondaryButton} disabled={busy} onClick={onBack}>Back</button>
    </footer>
  </div>;
}

export default function BudgetCostDetails({ budget, onRefresh, section, onSectionChange }: {
  section: BudgetSection | null; onSectionChange: (section: BudgetSection | null) => void;
  budget: TrackedBudget; onRefresh: () => Promise<void>;
}) {
  const [interacted, setInteracted] = useState(false);
  const panelId = useId();
  const assets = budget.members?.length ?? 0;
  const due = budget.includeRecurringCosts === false ? [] :
    (budget.recurringCosts ?? []).filter(cost => !cost.paused && cost.count > 0);
  const payments = due.reduce((total, cost) => total + cost.count, 0);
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
    {payments > 0 && disclosure('recurring', 'Upcoming payments',
      payments + (payments === 1 ? ' payment' : ' payments') + (date ? ' · ' + (payments > 1 ? 'Next ' : '') + date : ''),
      <BudgetRecurringCosts budget={budget} />)}
  </>;
}
