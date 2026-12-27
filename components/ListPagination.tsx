'use client';

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import AdminSelect from './AdminSelect';
import styles from './ListPagination.module.css';

export type ListPageSize = 6 | 12 | 18 | 'all';

type Props<T extends number | 'all'> = {
  page: number;
  pageCount: number;
  pageSize: T;
  itemCount: number;
  itemLabel: string;
  pluralLabel?: string;
  pageSizeOptions?: readonly T[];
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: T) => void;
  label: string;
  sizeDescription?: string;
  summary?: ReactNode;
  disabled?: boolean;
  compact?: boolean;
  pageHrefPrefix?: string;
  /** Groups stay on every page while only standalone assets advance. */
  rangeLabel?: string;
};

const defaultSizes = [6, 12, 18, 'all'] as const;
const format = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export default function ListPagination<T extends number | 'all' = ListPageSize>({
  page, pageCount, pageSize, pageSizeOptions, itemCount, itemLabel, pluralLabel, rangeLabel,
  onPageChange, onPageSizeChange, label, sizeDescription, summary, disabled = false,
  pageHrefPrefix, compact = false,
}: Props<T>) {
  const total = Math.max(1, pageCount);
  const current = Math.min(Math.max(1, page), total);
  const limit = pageSize === 'all' ? itemCount : Number(pageSize);
  const first = itemCount ? (current - 1) * limit + 1 : 0;
  const last = Math.min(current * limit, itemCount);
  const range = first === last ? format(first) : `${format(first)}–${format(last)}`;
  const noun = itemCount === 1 ? itemLabel : pluralLabel ?? itemLabel + 's';
  const count = rangeLabel ?? (first > last || itemCount <= 1 ? `${format(itemCount)} ${noun}` : `${range} of ${format(itemCount)} ${noun}`);
  const sizes = pageSizeOptions ?? defaultSizes;

  function arrow(step: -1 | 1) {
    const next = current + step;
    const unavailable = disabled || next < 1 || next > total;
    const props = {className: styles.button, 'aria-label': step < 0 ? 'Previous page' : 'Next page'};
    const icon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d={step < 0 ? 'M20 12H4m7-7-7 7 7 7' : 'M4 12h16m-7-7 7 7-7 7'} /></svg>;
    if (pageHrefPrefix && !unavailable) return <Link {...props} href={pageHrefPrefix + next}>{icon}</Link>;
    return <button {...props} type="button" disabled={unavailable} onClick={() => onPageChange?.(next)}>{icon}</button>;
  }

  return <nav className={styles.bar} aria-label={label} data-compact={compact || undefined} data-page={current} data-pages={total}>
    {onPageSizeChange ? <span className={styles.sizes} title={sizeDescription}>
      <AdminSelect compact narrow aria-label="Show per page" value={pageSize} disabled={disabled} aria-description={sizeDescription}
        valueSuffix={pageSize === 'all' ? undefined : ' per page'}
        leadingIcon={<svg className={styles.listIcon} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 5h12M9 12h12M9 19h12M3 5h.1M3 12h.1M3 19h.1" />
        </svg>}
        onChange={event => {
          const size = sizes.find(option => String(option) === event.target.value);
          if (size !== undefined) onPageSizeChange(size as T);
        }}>
        {sizes.map(size => <option key={size} value={size}>{size === 'all' ? 'All' : size}</option>)}
      </AdminSelect>
    </span> : summary && <span className={styles.summary}>{summary}</span>}
    <div className={styles.navigation}>
      <PageJump key={`${current}-${total}-${itemCount}-${pageSize}-${disabled}`} current={current} total={total}
        count={count} disabled={disabled} onPageChange={onPageChange} prefix={pageHrefPrefix} />
      {total > 1 && <>{arrow(-1)}{arrow(1)}</>}
    </div>
  </nav>;
}

function PageJump({current, total, count, disabled, onPageChange, prefix}: {
  current: number; total: number; count: string; disabled: boolean;
  onPageChange?: (page: number) => void; prefix?: string;
}) {
  const [value, setValue] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const target = Number(value);
  const valid = /^\d+$/.test(value ?? '') && target >= 1 && target <= total;
  function close() {
    setValue(null);
    requestAnimationFrame(() => trigger.current?.focus({preventScroll:true}));
  }
  function jump() {
    if (!valid || disabled) return;
    close();
    if (target === current) return;
    if (prefix) window.location.assign(prefix + target);
    else onPageChange?.(target);
  }

  if (value !== null) return <div className={styles.jump} role="group" aria-label="Jump to page"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setValue(null); }}
    onKeyDown={event => {
      if (event.key === 'Escape' || event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') close();
        else jump();
      }
    }}>
    <label>Page <input autoFocus inputMode="numeric" aria-label={`Page number from 1 to ${total}`}
      value={value} aria-invalid={!valid} onFocus={e => e.target.select()}
      onChange={event => setValue(event.target.value)} /> of {format(total)}</label>
    <button type="button" className={styles.button} disabled={!valid} onMouseDown={e => e.preventDefault()} onClick={jump}>Go</button>
  </div>;

  return <span className={styles.count} aria-live="polite" aria-atomic="true">
    {total === 1 ? count : <button ref={trigger} type="button" disabled={disabled} data-tooltip="Jump to page"
      aria-label={`${count}. Page ${current} of ${total}. Jump to page`} onClick={() => setValue(String(current))}>
      {count}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>}
  </span>;
}
