'use client';

import { useState } from 'react';
import DateInput from './DateInput';
import styles from './FilterFlow.module.css';
import FilterFlow, { FilterQuestion } from './FilterFlow';

export type FilterChoice<K extends string> = { value: K; label: string };
export type FilterGroup<K extends string> = { label: string; section: 'status' | 'details' | 'disposal'; checkbox?:boolean; options: FilterChoice<K>[] };

export function replaceFilterGroup<K extends string>(current: K[], options: FilterChoice<K>[], value: K | ''): K[] {
  const remaining = current.filter((key) => !options.some((option) => option.value === key));
  return value ? [...remaining, value] : remaining;
}

export default function AssetFilterDialog<K extends string>({ groups, countMatches, onApplyDraft, selected, sort, sortOptions, onGroupChange, onSortChange, onClear, onClose }: {
  groups: FilterGroup<K>[];
  options: FilterChoice<K>[];
  selected: K[];
  sort: K;
  sortOptions: FilterChoice<K>[];
  resultCount: number;
  onApplyDraft?: (draft: K[]) => void;
  countMatches?: (filters: K[]) => number;
  onGroupChange: (options: FilterChoice<K>[], value: K | '') => void;
  onSortChange: (value: K) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(selected);
  const [draftSort, setDraftSort] = useState(sort);
  const count = countMatches?.(draft);
  const [clearVersion, setClearVersion] = useState(0);
  const from = draft.find(key => key.startsWith('from:'))?.slice(5) ?? '';
  const to = draft.find(key => key.startsWith('to:'))?.slice(3) ?? '';
  function setDate(prefix:'from:'|'to:', day:string) {
    setDraft(current => {
      const next = current.filter(key => !key.startsWith(prefix));
      return day ? [...next, (prefix+day) as K] : next;
    });
  }
  const sorting = <FilterQuestion label="Sort by" value={draftSort} options={sortOptions} onChange={(value) => setDraftSort(value as K)} />;
  return <FilterFlow grouped dimOnOpen activeCount={countMatches ? draft.length : undefined}
    applyLabel={count === undefined ? 'Show matching assets' : `Show ${count} ${count === 1 ? 'asset' : 'assets'}`} title="Filter assets" onClose={onClose} onClear={() => {
    setDraft([]);
    setClearVersion(version => version + 1);
    setDraftSort(sortOptions[0].value);
    if (!countMatches) onClear();
  }} onApply={() => {
    if (onApplyDraft) onApplyDraft(draft);
    else groups.forEach((group) => onGroupChange(group.options, draft.find((value) => group.options.some((option) => option.value === value)) ?? ''));
    onSortChange(draftSort);
    onClose();
  }}>
    {(['disposal', 'status', 'details'] as const).map(section => {
      const fields = groups.filter(group => group.section === section);
      const showSort = section === 'details' && sortOptions.length > 1;
      if (!fields.length && !showSort) return null;
      return <section key={section}>
        <h3 className={styles.sectionTitle}>{section === 'disposal' ? 'Disposal details' : section === 'status' ? 'Asset status' : 'Asset details and sorting'}</h3>
        <div className={styles.overviewGrid}>
          {fields.map((group) => group.checkbox && group.options.length===1 ?
            <label className={styles.filterCheckbox} key={group.label}>
              <input type="checkbox" checked={draft.includes(group.options[0].value)} onChange={event=>{
                const value=event.target.checked ? group.options[0].value : '';
                setDraft(current=>replaceFilterGroup(current,group.options,value));
              }}/>
              {group.options[0].label}
            </label> : <FilterQuestion clearable={Boolean(countMatches)} key={group.label} label={group.label} value={draft.find((value) => group.options.some((option) => option.value === value)) ?? ''} options={[{ value: '', label: 'All' }, ...group.options]} onChange={(value) => setDraft((current) => replaceFilterGroup(current, group.options, value as K | ''))} />)}
          {section === 'disposal' && <>
            <div className={styles.question} key={'from'+clearVersion}>
              <label htmlFor="disposal-from">Disposed from</label>
              <DateInput id="disposal-from" autoSlashes value={from} onValueChange={day => setDate('from:', day)} />
            </div>
            <div className={styles.question} key={'to'+clearVersion}>
              <label htmlFor="disposal-to">Disposed to</label>
              <DateInput id="disposal-to" autoSlashes value={to} min={from || undefined} onValueChange={day => setDate('to:', day)} />
            </div>
          </>}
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
