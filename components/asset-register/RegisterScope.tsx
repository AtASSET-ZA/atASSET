'use client';

import { useState } from 'react';
import styles from './RegisterScope.module.css';

export type RegisterSelection = { kind: 'all' } | { kind: 'filtered' | 'selected'; ids: string[] };

export function selectedRows<T extends { id: string }>(rows: T[], scope: RegisterSelection) {
  if (scope.kind === 'all') return rows;
  const ids = new Set(scope.ids);
  return rows.filter(row => ids.has(row.id));
}

export function scopeLabel(scope: RegisterSelection, count: number) {
  return (scope.kind === 'all' ? 'All assets' : scope.kind === 'filtered' ? 'Filtered assets' : 'Selected assets') + ' (' + count + ')';
}

type Row = { id: string; title: string; serialNumber?: string | null };
export default function RegisterScope<T extends Row>({rows, filtered, scope, change, search, detail, disabled}: {
  rows: T[]; filtered?: T[]; scope: RegisterSelection; change: (next: RegisterSelection) => void;
  search: (rows: T[], term: string) => T[]; detail: (row: T) => string; disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [term, setTerm] = useState('');
  const selected = new Set(scope.kind === 'selected' ? selectedRows(rows, scope).map(row => row.id) : []);
  const visible = editing ? search(rows, term) : [];
  return <fieldset className={styles.scope} disabled={disabled} aria-label="Assets to include">
    <div className={styles.options}>
      <button type="button" aria-pressed={scope.kind === 'all'} onClick={() => {setEditing(false); change({kind:'all'});}}>All assets ({rows.length})</button>
      {filtered && <button type="button" aria-pressed={scope.kind === 'filtered'} disabled={!filtered.length}
        onClick={() => {setEditing(false); change({kind:'filtered',ids:filtered.map(row=>row.id)});}}>Filtered assets ({filtered.length})</button>}
      <button type="button" aria-expanded={editing} aria-pressed={scope.kind === 'selected'} onClick={() => {
        if (!editing && scope.kind !== 'selected') change({kind:'selected', ids:[]});
        setEditing(!editing);
      }}>{scope.kind === 'selected' ? scopeLabel(scope, selected.size) : 'Choose assets'}</button>
    </div>
    {editing && <div className={styles.picker}>
      <input aria-label="Search assets to include" placeholder="Search assets" value={term} onChange={e=>setTerm(e.target.value)} />
      <div className={styles.list}>
        {visible.map(row=><label key={row.id}>
          <input type="checkbox" checked={selected.has(row.id)} onChange={e=>{
            if (e.target.checked) selected.add(row.id);
            else selected.delete(row.id);
            change({kind:'selected',ids:Array.from(selected)});
          }} />
          <span>{row.title}<small>{detail(row)}{row.serialNumber ? ' · '+row.serialNumber : ''}</small></span>
        </label>)}
        {!visible.length && <p>No matching assets</p>}
      </div>
      <button type="button" disabled={!selected.size} onClick={()=>setEditing(false)}>Done ({selected.size})</button>
    </div>}
  </fieldset>;
}
