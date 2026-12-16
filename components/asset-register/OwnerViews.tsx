'use client';

import {useEffect, useState, type ReactNode} from 'react';
import {ownerViews, type OwnerView, type OwnerViewSummary} from '../../lib/owner-view-types';
import AssetDetailIcon from './AssetDetailIcon';
import card from './AssetCardDetails.module.css';
import register from '../../app/asset-register/page.module.css';
import styles from './OwnerViews.module.css';

type Items = Record<string, OwnerViewSummary>;
type Result = {key: string; items: Items; failed: boolean};

// Only load the visible page, or a single asset when the open panel has its own view.
// The register replaces its asset array on edits and refreshes, including paperwork saves.
export function useOwnerViewRows(view: OwnerView, ids: string[], revision: readonly unknown[]) {
  const key = view === 'asset' || !ids.length ? '' : JSON.stringify([view, ids]);
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!key) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const {signal} = controller;
    const [, selected]: [OwnerView, string[]] = JSON.parse(key);
    setResult(undefined);
    async function load() {
      const items: Items = {};
      let failed = false;
      for (let start = 0; start < selected.length; start += 50) {
        const assetIds = selected.slice(start, start + 50);
        try {
          const response = await fetch('/api/asset-register/views', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
            headers: {'Content-Type': 'application/json'}, body: JSON.stringify({view, assetIds}),
          });
          if (!response.ok) throw Error();
          const data = await response.json();
          if (!data.ok || data.view !== view || !assetIds.every(id => Array.isArray(data.items?.[id]?.facts))) throw Error();
          Object.assign(items, data.items);
        } catch {
          if (signal.aborted) return;
          failed = true;
        }
        if (signal.aborted) return;
        setResult({key, items: {...items}, failed});
      }
    }
    void load();
    return () => controller.abort();
  }, [key, view, revision, attempt]);

  const current = result?.key === key ? result : undefined;
  return {items: current?.items, failed: current?.failed, retry: () => setAttempt(n => n + 1)};
}

type ViewSelectorProps = {view: OwnerView; onChange: (view: OwnerView) => void; local?: boolean};

export function OwnerViewSelector({view, onChange, local}: ViewSelectorProps) {
  return (
    <label className={styles.selector} data-local={local || undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
      </svg>
      <span aria-hidden="true">{ownerViews[view]} view</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      <select aria-label={local ? 'View for this asset' : 'Register view'} value={view}
        onChange={event => onChange(event.target.value as OwnerView)}>
        {Object.entries(ownerViews).map(([key, label]) => <option key={key} value={key}>{label} view</option>)}
      </select>
    </label>
  );
}

export function ViewLoadError({view, retry}: {view: OwnerView; retry: () => void}) {
  return <div className={styles.error} role="alert">
    <span>Couldn’t load {ownerViews[view].toLowerCase()} details.</span>
    <button type="button" onClick={retry}>Retry</button>
  </div>;
}

// Mounted only while this card is open. The key in the register resets local choices
// when the register view changes, without resetting the gallery or document actions.
export function OwnerCardDetails({enabled, assetId, registerView, page, revision, children}: {
  enabled: boolean; assetId: string; registerView: OwnerView;
  page: ReturnType<typeof useOwnerViewRows>; revision: readonly unknown[]; children: ReactNode;
}) {
  const [view, setView] = useState(registerView);
  const usePage = view === registerView;
  const override = useOwnerViewRows(!enabled || usePage ? 'asset' : view, [assetId], revision);
  if (!enabled) return children;
  const source = usePage ? page : override;
  const row = source.items?.[assetId];
  return <>
    <div className={styles.heading}>
      <h3>{ownerViews[view]} details</h3>
      <OwnerViewSelector local view={view} onChange={setView}/>
    </div>
    {view === 'asset' ? children : row ? (
      <div className={styles.facts}>
        {row.facts.map(({label, value, icon}, index) => (
          <div key={label + index} className={register.assetDetailRow}>
            <span className={card.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    ) : source.failed ? <ViewLoadError view={view} retry={source.retry}/> :
      <div role="status" className={styles.loading}>Loading {ownerViews[view].toLowerCase()} details…</div>}
  </>;
}
