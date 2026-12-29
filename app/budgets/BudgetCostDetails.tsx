'use client';

import { useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import {
  budgetPosition, budgetAmountLabel as money, budgetUsageLabel,
  type TrackedBudget,
} from '../../lib/budget-tracking';
import BudgetAssetSpending, { AssetEntries } from './BudgetAssetSpending';
import styles from './page.module.css';
import ledger from '../my-invoices/page.module.css';

export function BudgetSummary({ budget, folded = false }: { budget: TrackedBudget; folded?: boolean }) {
  const limit = money(budget.amount);
  const { available, balanceLabel } = budgetPosition(budget);
  const balance = money(Math.abs(available));
  if (folded) return <div className={styles.availableBlock}>
    <strong className={ledger.invoiceTitle}>{balance}</strong>
    <span className={ledger.invoiceVatLabel}>{balanceLabel}</span>
  </div>;
  const usage = Math.max(0, Math.min(100, budget.percentUsed));
  const percentage = budgetUsageLabel(budget.percentUsed);
  const track = (
    <div className={styles.remainingMeter}>
      <div className={styles.track} role="progressbar" aria-label={budget.assetTitle + ' budget used'}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={usage}
        aria-valuetext={[percentage, balance + ' ' + balanceLabel.toLowerCase(),
          money(budget.spent) + ' spent of ' + limit].filter(Boolean).join(', ')}>
        <span style={{ width: usage + '%' }} />
      </div>
      <strong>{percentage}</strong>
    </div>
  );
  const spent = money(budget.spent);
  const wideAmounts = [limit, spent, balance].some(value => value.length > 14);
  return <>
    <dl className={styles.metrics} data-wide-amounts={wideAmounts || undefined}>
      <div><dt>{budget.period === 'monthly' ? 'Monthly' : 'Annual'} budget</dt><dd>{limit}</dd></div>
      <div><dt>Spent</dt><dd>{spent}</dd></div>
      <div className={styles.balance} data-shortfall={available < 0 || undefined}>
        <dt>{balanceLabel}</dt>
        <dd>{balance}</dd>
      </div>
    </dl>
    {track}
  </>;
}

export type BudgetSection = 'assets' | 'categories' | 'entries';
export default function BudgetCostDetails({ budget, photos, onRefresh, section, onSectionChange }: {
  photos?: Map<string,string|undefined>;
  section: BudgetSection | null; onSectionChange: (section: BudgetSection | null) => void;
  budget: TrackedBudget; onRefresh: () => Promise<void>;
}) {
  const [interacted, setInteracted] = useState(false);
  const panelId = useId();
  const desktop = useDesktopControls();
  const showCosts = !budget.closedPeriod && desktop.can('viewBudgets') && desktop.can('viewCosts') && desktop.can('viewFuelCosts');
  const assets = budget.members?.length ?? 0;
  function disclosure(key: BudgetSection, label: string, summary: React.ReactNode, content: React.ReactNode) {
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
      <BudgetAssetSpending photos={photos} budget={budget} onRefresh={onRefresh} />)}
    {disclosure('categories', 'Spending by category', String(budget.byCategory?.length ?? 0),
      budget.byCategory?.length ? <BudgetAssetSpending categories budget={budget} onRefresh={onRefresh} /> : <p>No costs recorded for this period.</p>)}
    {showCosts && disclosure('entries', 'Recorded costs', money(budget.spent),
      <AssetEntries key={budget.periodKey + '-' + budget.revision + '-' + budget.spent} budget={budget} onRefresh={onRefresh} />)}
  </>;
}
