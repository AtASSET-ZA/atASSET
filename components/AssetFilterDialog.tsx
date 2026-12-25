'use client';

import { useState } from 'react';
import styles from './FilterFlow.module.css';
import FilterFlow, { FilterQuestion } from './FilterFlow';

export type FilterChoice<K extends string> = { value: K; label: string };
export type FilterGroup<K extends string> = { label: string; section: 'status' | 'details'; checkbox?:boolean; options: FilterChoice<K>[] };

export function replaceFilterGroup<K extends string>(current: K[], options: FilterChoice<K>[], value: K | ''): K[] {
  const remaining = current.filter((key) => !options.some((option) => option.value === key));
  return value ? [...remaining, value] : remaining;
}

export default function AssetFilterDialog<K extends string>({ groups, countMatches, selected, sort, sortOptions, onGroupChange, onSortChange, onClear, onClose }: {
  groups: FilterGroup<K>[];
  options: FilterChoice<K>[];
  selected: K[];
  sort: K;
  sortOptions: FilterChoice<K>[];
  resultCount: number;
  countMatches?: (filters: K[]) => number;
  onGroupChange: (options: FilterChoice<K>[], value: K | '') => void;
  onSortChange: (value: K) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(selected);
  const [draftSort, setDraftSort] = useState(sort);
  const count = countMatches?.(draft);
  const sorting = <FilterQuestion label="Sort by" value={draftSort} options={sortOptions} onChange={(value) => setDraftSort(value as K)} />;
  return <FilterFlow grouped dimOnOpen activeCount={countMatches ? draft.length : undefined}
    applyLabel={count === undefined ? 'Show matching assets' : `Show ${count} ${count === 1 ? 'asset' : 'assets'}`} title="Filter assets" onClose={onClose} onClear={() => {
    setDraft([]);
    setDraftSort(sortOptions[0].value);
    if (!countMatches) onClear();
  }} onApply={() => {
    groups.forEach((group) => onGroupChange(group.options, draft.find((value) => group.options.some((option) => option.value === value)) ?? ''));
    onSortChange(draftSort);
    onClose();
  }}>
    {(['status', 'details'] as const).map(section => {
      const fields = groups.filter(group => group.section === section);
      const showSort = section === 'details' && sortOptions.length > 1;
      if (!fields.length && !showSort) return null;
      return <section key={section}>
        <h3 className={styles.sectionTitle}>{section === 'status' ? 'Asset status' : 'Asset details and sorting'}</h3>
        <div className={styles.overviewGrid}>
          {fields.map((group) => group.checkbox && group.options.length===1 ?
            <label className={styles.filterCheckbox} key={group.label}>
              <input type="checkbox" checked={draft.includes(group.options[0].value)} onChange={event=>{
                const value=event.target.checked ? group.options[0].value : '';
                setDraft(current=>replaceFilterGroup(current,group.options,value));
              }}/>
              {group.options[0].label}
            </label> : <FilterQuestion clearable={Boolean(countMatches)} key={group.label} label={group.label} value={draft.find((value) => group.options.some((option) => option.value === value)) ?? ''} options={[{ value: '', label: 'All' }, ...group.options]} onChange={(value) => setDraft((current) => replaceFilterGroup(current, group.options, value as K | ''))} />)}
          {showSort && sorting}
        </div>
      </section>;
    })}
  </FilterFlow>;
}

export function ActiveAssetFilters<K extends string>({ selected, sort, options, sortOptions, onRemove, onResetSort, onClear }: {
  selected: K[];
  sort: K;
  options: FilterChoice<K>[];
  sortOptions: FilterChoice<K>[];
  onRemove: (value: K) => void;
  onResetSort: () => void;
  onClear: () => void;
}) {
  const sorted = sort !== sortOptions[0]?.value;
  if (!selected.length && !sorted) return null;
  return <div className={styles.activeFilters} role="group" aria-label="Active asset filters">
    <span className={styles.activeLabel}>Showing</span>
    {selected.map((value) => {
      const label = options.find((option) => option.value === value)?.label ?? value;
      return <button key={value} type="button" onClick={() => onRemove(value)} aria-label={`Remove filter: ${label}`}>{label}<span aria-hidden="true">×</span></button>;
    })}
    {sorted ? <button type="button" onClick={onResetSort} aria-label="Reset asset sorting">Sort: {sortOptions.find((option) => option.value === sort)?.label}<span aria-hidden="true">×</span></button> : null}
    <button type="button" className={styles.clearAll} onClick={onClear}>Clear all</button>
  </div>;
}
