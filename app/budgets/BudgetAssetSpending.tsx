'use client';

import AssetDetailIcon from '../../components/asset-register/AssetDetailIcon';
import ListPagination from '../../components/ListPagination';
import { Fragment, useEffect, useId, useState } from 'react';
import { useDesktopControls } from '../../components/DesktopWorkspace';
import { budgetAmountLabel as money, budgetMemberBreakdown, budgetPercentage, type TrackedBudget } from '../../lib/budget-tracking';
import type { BudgetCostEntry } from '../../lib/cost-budgets';
import styles from './page.module.css';

type Entries = { entries: BudgetCostEntry[]; total: number; pageSize: number };
type Refresh = () => Promise<void>;
const entryDate = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});

export function AssetEntries({ budget, assetId = 'all', category = '', onRefresh }: { budget: TrackedBudget; assetId?: string; category?: string; onRefresh: Refresh }) {
  const desktop = useDesktopControls();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Entries | null>(null);
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(null);
  const params = new URLSearchParams({assetId, category, page: String(page), periodKey: budget.periodKey, revision: String(budget.revision)});
  const url = `/api/my-invoices/budgets/${encodeURIComponent(budget.id)}/entries?${params}`;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailure(null);
    setResult(null);
    async function loadEntries() {
      try {
        const response = await desktop.request(url, { cache: 'no-store', signal });
        const data = await response.json();
        if (signal.aborted) return;
        if (!response.ok || !data?.ok || !Array.isArray(data.entries)) {
          setFailure({message: data?.error || 'Could not load costs.', stale: response.status === 409});
          return;
        }
        if (page > 1 && !data.entries.length) { setPage(1); return; }
        setResult(data);
      } catch {
        if (!signal.aborted) setFailure({message: 'Could not load costs. Please try again.', stale: false});
      }
    }
    void loadEntries();
    return () => controller.abort();
  }, [url, desktop.workspace, retry]);

  if (failure) return <div className={styles.entryMessage} role="alert">{failure.message}
    <button className={styles.manageCosts} type="button" onClick={async () => {
      if (failure.stale) {
        try { await onRefresh(); }
        catch { setFailure({message: 'Could not refresh this budget.', stale: true}); }
      } else setRetry(current => current + 1);
    }}>{failure.stale ? 'Refresh budget' : 'Try again'}</button>
  </div>;
  if (!result) return <p role="status">Loading costs…</p>;
  return <>
    {result.entries.length ? <ul className={styles.entries} aria-label="Cost entries">
      {result.entries.map(entry => <li key={entry.id}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M4 2h16v20l-4-3-4 3-4-3-4 3zM8 7h8M8 11h8M8 15h5"/>
        </svg>
        <div>
          <strong>{entry.supplier || entry.category}</strong>
          <span>{[entry.asset, (entry.source || 'manual').replace(/_/g,' '), entry.description].filter(Boolean).join(' · ')}</span>
          {!desktop.workspace && <a href={'/my-invoices?invoiceId=' + encodeURIComponent(entry.id)}>View original cost</a>}
          <span><time dateTime={entry.date}>{entryDate.format(new Date(entry.date + 'T00:00:00Z'))}</time>
            {entry.supplier && ` · ${entry.category}`}
            {entry.invoiceNumber && ` · Invoice #${entry.invoiceNumber.replace(/^#/, '')}`}
          </span>
        </div>
        <strong>{money(entry.amount)}</strong>
      </li>)}
    </ul> : <p>No costs recorded for this period.</p>}
    {result.total > result.pageSize && <ListPagination compact label="Budget cost pages" itemLabel="cost"
      itemCount={result.total} pageSize={result.pageSize} page={page}
      pageCount={Math.ceil(result.total / result.pageSize)} onPageChange={setPage} />}
  </>;
}

function AssetThumbnail({photo}:{photo?:string}) {
  const [failed,setFailed]=useState(false);
  return photo && !failed
    ? <img src={photo} alt="" loading="lazy" onError={()=>setFailed(true)} />
    : <span className={styles.assetCube}><AssetDetailIcon kind="cube" /></span>;
}

export default function BudgetAssetSpending({ budget, photos, categories = false, onRefresh }: { photos?: Map<string,string|undefined>; categories?: boolean; budget: TrackedBudget; onRefresh: Refresh }) {
  const [interacted, setInteracted] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const desktop = useDesktopControls();
  const canView = !budget.closedPeriod && desktop.can('viewBudgets') && desktop.can('viewCosts') && desktop.can('viewFuelCosts');
  const prefix = useId();
  const { rows, hasCredits } = budgetMemberBreakdown(categories ? {...budget,members:budget.byCategory} : budget);
  return <>
    <table className={styles.spending} aria-label={categories ? 'Spending by category' : 'Spending by asset'}
      onClick={event => {
        if (event.target instanceof Element && !event.target.closest('button, a, [data-open]')) setOpenId(null);
      }}
      onKeyDown={event => {
        if (openId && event.key === 'Escape') {
          event.stopPropagation();
          event.currentTarget.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
          setOpenId(null);
        }
      }}>
      <thead><tr><th scope="col">{categories ? 'Category' : 'Asset'}</th><th scope="col">Share of spending</th><th scope="col">Amount spent</th></tr></thead>
      <tbody>{rows.map(row => {
        // A credit can cancel a charge without removing either entry.
        const expandable = canView && (row.hasEntries ?? row.spent !== 0);
        const open = expandable && openId === row.id;
        const id = prefix + row.id;
        return <Fragment key={row.id}>
          <tr className={styles.assetRow} data-open={open || undefined}>
            <th scope="row"><span className={styles.assetLabel}>
              {!categories && <AssetThumbnail key={photos?.get(row.id)} photo={photos?.get(row.id)} />}
              {row.title || 'Saved asset'}
            </span></th>
            <td>{row.share === null ? '—' : <div className={styles.share}>
              <span aria-hidden="true"><span style={{width: `${row.share}%`}} /></span>
              {budgetPercentage(row.share)}
            </div>}</td>
            <td><div className={styles.assetAmount}>
              {money(row.spent)}
              {expandable && <button type="button" aria-label={`Costs for ${row.title || 'Saved asset'}`} aria-expanded={open} aria-controls={open ? id : undefined}
                data-cue={!interacted || undefined}
                onClick={() => { setInteracted(true); setOpenId(open ? null : row.id); }}>
                <svg className={styles.chevron} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></svg>
              </button>}
            </div></td>
          </tr>
          {/* Keep touch browsers from redirecting taps on an entry to the adjacent asset button at small scales. */}
          {open && <tr><td colSpan={3} id={id} className={styles.entryPanel} onClick={event => event.stopPropagation()}>
            <AssetEntries key={`${budget.periodKey}-${budget.revision}-${row.spent}`} budget={budget} assetId={categories ? undefined : row.id} category={categories ? row.id : undefined} onRefresh={onRefresh} />
          </td></tr>}
        </Fragment>;
      })}</tbody>
    </table>
    {hasCredits && <p className={styles.detailsNote}>Shares are hidden because this breakdown includes a net credit.</p>}
  </>;
}
