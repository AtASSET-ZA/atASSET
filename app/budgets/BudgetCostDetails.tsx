'use client';

import { useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import RecurringCostsSwitch from '../../components/RecurringCostsSwitch';
import {
  availableBudget, budgetAmountLabel as money, budgetStatusLabel, budgetThroughDate,
  budgetUsageLabel, budgetWarningPreview, type TrackedBudget,
} from '../../lib/budget-tracking';
import BudgetAssetSpending from './BudgetAssetSpending';
import BudgetRecurringCosts from './BudgetRecurringCosts';
import styles from './page.module.css';

export function BudgetSummary({ budget, folded = false }: { budget: TrackedBudget; folded?: boolean }) {
  const { limit, warning } = budgetWarningPreview(budget.amount, budget.warningPercent);
  const percent = Math.min(100, Math.max(0, budget.percentUsed));
  const used = budgetUsageLabel(budget.percentUsed);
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
    <dl className={styles.metrics} data-wide-amounts={wideAmounts || undefined}>
      <div><dt>{budget.period === 'monthly' ? 'Monthly budget' : 'Annual budget'}</dt><dd>{limit}</dd></div>
      <div><dt>Spent</dt><dd>{spent}</dd></div>
      <div><dt>{included ? 'Reserved' : 'Recurring costs excluded'}</dt><dd>{reserve}</dd></div>
      <div className={styles.balance} data-shortfall={available < 0 || undefined}>
        <dt>{available >= 0 ? 'Available to spend' : reserved ? 'Shortfall after reserves' : 'Over budget'}</dt>
        <dd>{balance}</dd>
      </div>
    </dl>
    {track}
    <div className={styles.progressLabels}>
      <span>{used} · <strong>{status}</strong></span>
      <span>Warning at {budget.warningPercent}% · {warning}</span>
    </div>
  </>;
}

type Section = 'assets' | 'recurring';

export default function BudgetCostDetails({ budget, onRefresh, onAddRecurring }: {
  budget: TrackedBudget; onRefresh: () => Promise<void>; onAddRecurring: () => void;
}) {
  const desktop = useDesktopControls();
  const [section, setSection] = useState<Section | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panelId = useId();
  const included = budget.includeRecurringCosts !== false;
  const hasMembers = Boolean(budget.members?.length);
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

  function disclosure(key: Section, label: string) {
    return <button type="button" id={panelId + '-' + key} disabled={busy}
      aria-expanded={section === key} aria-controls={panelId + '-' + key + '-panel'}
      onClick={() => setSection(current => current === key ? null : key)}>
      {label}
      <svg className={styles.chevron} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
    </button>;
  }

  return <>
    <div className={styles.detailControls}>
      <RecurringCostsSwitch plain checked={included} disabled={busy || !desktop.can('manageBudgets')} hint={hint}
        onChange={async value => {
          if (await save('/api/my-invoices/budgets/' + budget.id, {includeRecurringCosts: value}) && !value) {
            setSection(current => current === 'recurring' ? null : current);
          }
        }} />
      {(hasMembers || included) && <div className={styles.disclosures}>
        {hasMembers && disclosure('assets', 'Spending by asset')}
        {included && disclosure('recurring', 'View payments')}
      </div>}
    </div>
    {error && <p role="alert" className={styles.negative}>{error}</p>}
    {hasMembers && <section id={panelId + '-assets-panel'} aria-labelledby={panelId + '-assets'} hidden={section !== 'assets'}>
      {section === 'assets' && <BudgetAssetSpending budget={budget} onRefresh={onRefresh} />}
    </section>}
    {included && <section id={panelId + '-recurring-panel'} aria-labelledby={panelId + '-recurring'} hidden={section !== 'recurring'}>
      {section === 'recurring' && <BudgetRecurringCosts budget={budget} busy={busy} save={save} onAdd={onAddRecurring} />}
    </section>}
  </>;
}
