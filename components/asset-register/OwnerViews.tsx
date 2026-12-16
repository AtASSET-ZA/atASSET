'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode} from 'react';
import {ownerViews, type OwnerView, type OwnerViewSummary, type OwnerViewFact} from '../../lib/owner-view-types';
import {ownerViewDestination, type OwnerViewDestination} from '../../lib/owner-view-destinations';
import {ownerInlineLengths, type OwnerInlineField} from '../../lib/owner-inline-fields';
import {guardViewClick} from './guardViewClick';
import {OwnerDetailRow} from './OwnerDetailRow';
import {currentWebsiteScale} from '../../lib/website-canvas';
import DropdownOverlay from '../DropdownOverlay';
import switcher from '../leads/FinanceViewButton.module.css';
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

const viewKeys = Object.keys(ownerViews) as OwnerView[];
const viewHints: Record<OwnerView, string> = {
  asset: 'Year, usage and condition',
  insurance: 'Insurer, cover and premiums',
  finance: 'Lender, repayments and balance',
  accounting: 'Net book value and depreciation',
  licence: 'Registration and licence expiry',
};
const viewIcons: Record<OwnerView, string> = {
  asset: 'cube', insurance: 'insurance', finance: 'finance', accounting: 'calculator', licence: 'license',
};

export function OwnerViewSelector({view, onChange, local}: ViewSelectorProps) {
  const label = local ? 'View for this asset' : 'Register view';
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState<OwnerView | null>(null);
  const [menuScale, setMenuScale] = useState(1);
  const open = active !== null;
  const activeId = open ? `${menuId}-${active}` : undefined;

  // On phones the website fits a desktop canvas into the screen. Keep the
  // open options at least finger-sized without changing the toolbar layout.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => setMenuScale(Math.max(1, 1 / currentWebsiteScale()));
    measure();
    window.addEventListener('aim4price:canvas-geometry', measure);
    return () => window.removeEventListener('aim4price:canvas-geometry', measure);
  }, [open]);

  // Keep keyboard focus on the trigger while navigating the portalled list.
  useEffect(() => {
    if (!activeId) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(activeId)?.scrollIntoView({block: 'nearest'});
    });
    return () => cancelAnimationFrame(frame);
  }, [activeId]);

  function choose(next: OwnerView) {
    setActive(null);
    trigger.current?.focus({preventScroll: true});
    onChange(next);
  }

  function handleKeys(event: KeyboardEvent<HTMLButtonElement>) {
    setDismissed(true);
    if (event.key === 'Tab' || event.ctrlKey || event.metaKey) return;
    const index = viewKeys.indexOf(active ?? view);
    switch (event.key) {
      case 'Escape':
        if (!open) return;
        setActive(null);
        break;
      case 'Enter':
      case ' ':
        if (open) choose(active);
        else setActive(view);
        break;
      case 'ArrowUp':
      case 'ArrowDown': {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive(open ? viewKeys[(index + step + viewKeys.length) % viewKeys.length] : view);
        break;
      }
      case 'Home': setActive(viewKeys[0]); break;
      case 'End': setActive(viewKeys[viewKeys.length - 1]); break;
      default: {
        if (event.key.length !== 1 || event.altKey) return;
        const ordered = [...viewKeys.slice(index + 1), ...viewKeys.slice(0, index + 1)];
        const match = ordered.find(key => key.startsWith(event.key.toLowerCase()));
        if (!match) return;
        setActive(match);
      }
    }
    event.preventDefault();
    event.stopPropagation();
  }

  return <>
    <button type="button" ref={trigger} role="combobox" value={view}
      className={`${styles.selector} ${switcher.viewTrigger}`} data-local={local || undefined}
      data-tooltip={open ? undefined : local ? 'Change view for this asset' : 'Change view for all assets'}
      aria-label={label} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open ? menuId : undefined} aria-activedescendant={activeId}
      data-dismissed={dismissed || undefined} onPointerDown={() => setDismissed(true)}
      onKeyDown={handleKeys} onBlur={() => setActive(null)}
      onClick={event => {
        event.stopPropagation();
        if (!open) guardViewClick(event);
        setDismissed(true);
        event.currentTarget.focus({preventScroll: true});
        setActive(open ? null : view);
      }}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
      </svg>
      <span>{ownerViews[view]} view</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    {open && <DropdownOverlay id={menuId} anchorRef={trigger} minimumWidth={252 * menuScale}
      maxHeight={320 * menuScale} gap={8 * menuScale} style={{fontSize: `${menuScale}rem`}}
      role="listbox" aria-label={label} className={styles.menu}
      onMouseDown={event => event.preventDefault()} onClick={event => event.stopPropagation()}>
      {viewKeys.map(key => (
        <button key={key} id={`${menuId}-${key}`} role="option" value={key} type="button" tabIndex={-1}
          className={styles.option} aria-selected={key === view} data-active={key === active || undefined}
          data-tooltip={viewHints[key]} onClick={event => { guardViewClick(event); choose(key); }}>
          <AssetDetailIcon kind={viewIcons[key]}/>
          {ownerViews[key]} view
          {key === view && <svg className={styles.check} viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 12 4 4 10-10"/>
          </svg>}
        </button>
      ))}
    </DropdownOverlay>}
  </>;
}

export function ViewLoadError({view, retry}: {view: OwnerView; retry: () => void}) {
  return <div className={styles.error} role="alert">
    <span>Couldn’t load {ownerViews[view].toLowerCase()} details.</span>
    <button type="button" onClick={retry}>Retry</button>
  </div>;
}

// Mounted only while this card is open. The key in the register resets local choices
// when the register view changes, without resetting the gallery or document actions.
export function OwnerCardDetails({enabled, assetId, registerView, page, revision, children, assetTitle,
  onPaperwork, onSerial, canLicense, inlineEditor}: {
  assetTitle: string;
  onPaperwork: (destination: OwnerViewDestination, trigger: HTMLButtonElement) => void;
  onSerial?: (trigger: HTMLButtonElement) => void;
  canLicense: boolean;
  inlineEditor: (field: OwnerInlineField, value: string) => React.ComponentProps<typeof OwnerDetailRow>['inline'];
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
        {row.facts.map((fact: OwnerViewFact, index) => {
          const {label, icon, value, inlineValue, destination: field} = fact;
          const destination = ownerViewDestination(view, fact);
          const key = `${view}-${field}-${index}`;
          const open = destination && (destination.section !== 'license' || canLicense)
            ? (trigger: HTMLButtonElement) => onPaperwork(destination, trigger)
            : view === 'licence' && field === 'serial' ? onSerial : undefined;
          if (!open) return (
            <div key={key} className={register.assetDetailRow}>
              <span className={card.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>
              <strong>{value}</strong>
            </div>
          );
          const editable = field === 'serial' ? 'serialNumber' : field;
          return <OwnerDetailRow key={key} label={label} icon={icon} value={value} assetTitle={assetTitle}
            returnAction={field === 'serial' ? 'detail-serial' : key} onOpen={open}
            inline={typeof inlineValue === 'string' && Object.hasOwn(ownerInlineLengths, editable)
              ? inlineEditor(editable as OwnerInlineField, inlineValue) : undefined}/>;
        })}
      </div>
    ) : source.failed ? <ViewLoadError view={view} retry={source.retry}/> :
      <div role="status" className={styles.loading}>Loading {ownerViews[view].toLowerCase()} details…</div>}
  </>;
}
