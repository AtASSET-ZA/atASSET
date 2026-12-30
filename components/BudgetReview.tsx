'use client';

import { useState } from 'react';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import { budgetAmountLabel as money } from '../lib/budget-tracking';
import styles from './BudgetReview.module.css';

type Asset = { id: string; title: string };
type Props = {
  assets: Asset[];
  scope: string;
  period: string;
  total: number;
  perAsset?: (id: string) => number;
  shared: boolean;
  vat: boolean;
  costs: string;
  fuel?: boolean;
  saving: boolean;
  edit: (step: 0 | 2 | 3 | 4) => void;
};

const PAGE_SIZE = 3;

export function ReviewAssets({ assets, scope, perAsset }: Pick<Props, 'assets' | 'scope' | 'perAsset'>) {
  const [page, setPage] = useState(0);
  if (assets.length <= 1) return <div>{assets[0]?.title || scope}</div>;

  // The first asset stays visible on every page. Only page the remaining names.
  const remaining = assets.length - 1;
  const pages = Math.ceil(remaining / PAGE_SIZE);
  const index = Math.min(page, pages - 1);
  const start = 1 + index * PAGE_SIZE;
  function assetLine(asset: Asset) {
    return <span className={styles.assetLine}>
      <span>{asset.title}</span>
      {perAsset && <strong>{money(perAsset(asset.id))}</strong>}
    </span>;
  }

  return <details className={styles.list} onToggle={event => {
    if (!event.currentTarget.open) setPage(0);
  }}>
    <summary>
      {assetLine(assets[0])}
      <span className={styles.toggle}>
        <span className={styles.more}>+ See {remaining} more</span>
        <span className={styles.less}>Show less</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m3 6 5 5 5-5"/>
        </svg>
      </span>
    </summary>
    <ul>{assets.slice(start, start + PAGE_SIZE).map(asset =>
      <li key={asset.id}>{assetLine(asset)}</li>
    )}</ul>
    {pages > 1 && <div className={styles.pager}>
      <button type="button" disabled={index === 0} onClick={() => setPage(index - 1)}>Previous</button>
      <span aria-live="polite">{index + 1} of {pages}</span>
      <button type="button" disabled={index + 1 === pages} onClick={() => setPage(index + 1)}>Next assets</button>
    </div>}
  </details>;
}

export default function BudgetReview({ assets, scope, period, total, perAsset, shared, vat, costs, fuel, saving, edit }: Props) {
  const count = assets.length;
  const limit = !shared && count > 1 ? 'Combined ' : '';
  function action(step: 0 | 2 | 3 | 4, label: string) {
    return <button type="button" className={styles.edit} disabled={saving} onClick={() => edit(step)}>
      <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="m15 5 4 4M3 21l5-1L21 7a2.83 2.83 0 0 0-4-4L4 16Z"/>
      </svg>{label}
    </button>;
  }
  return <section className={styles.panel} aria-labelledby="budget-modal-title">
    <div className={styles.limit}>
      <div>
        <strong>{limit}{limit ? period.toLowerCase() : period} spending limit</strong>
        <div className={styles.amount}><b>{money(total)}</b>{vat ? 'VAT included' : 'VAT excluded'}</div>
        {count > 1 && <small>{shared ? 'One spending limit shared across ' + count + ' assets.' : 'Separate limits for ' + count + ' assets.'}</small>}
      </div>
      {action(4, 'Edit limit & VAT')}
    </div>
    <div className={styles.row}>
      <strong><AssetDetailIcon kind="cube"/>{count === 1 ? 'Selected asset' : 'Selected assets'}</strong>
      <ReviewAssets assets={assets} scope={scope} perAsset={perAsset}/>
      {action(0, count === 1 ? 'Edit asset' : 'Edit assets')}
    </div>
    <div className={styles.row}>
      <strong><AssetDetailIcon kind="calculator"/>Cost categories</strong>
      <div>{costs}{fuel !== undefined && <small>Fuel slips {fuel ? 'included' : 'excluded'}</small>}</div>
      {action(2, 'Edit costs')}
    </div>
    <div className={styles.row}>
      <strong><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/>
      </svg>Reset date</strong>
      <div>{period === 'Monthly' ? '1st of every month' : '1 January each year'}</div>
      {action(3, 'Edit period')}
    </div>
  </section>;
}
