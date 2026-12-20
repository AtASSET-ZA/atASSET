'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import { labels, fuelCellValue, serialKey, type FuelRow, type Column } from '../../lib/fuel-sheet';
import type { MissingFuelAsset } from './missing-fuel-entry-modal';
import { defaults, fields, groups, planEdit, type Editable, type StorageColumn } from './storage-sheet';
import parts from '../dealer/parts/parts.module.css';
import css from './storage-tools.module.css';

export type HistoryItem = {
  storageId: string;
  operatorName?: string;
  activityText?: string;
  workAreaText?: string;
};
type Props = {
  tool: 'bulk' | 'columns';
  tank: string;
  history: HistoryItem[];
  index: Map<string, MissingFuelAsset | null>;
  rows: FuelRow[];
  targets: number[];
  selected: boolean;
  hidden: Column[];
  onVisibility: (hidden: Column[]) => void;
  onChange: (next: FuelRow[], field: Editable) => void;
  onClose: () => void;
};
const placeholders: Partial<Record<Editable, string>> = {
  date: 'DD/MM/YYYY', time: 'HH:MM', unit: 'km, Hours, %, N/A',
  operator: 'Name or N/A', place: 'Place, route or work area', activity: 'Enter a specific activity',
  serial: 'Type or paste serial',
};
const historyKeys = { operator: 'operatorName', place: 'workAreaText', activity: 'activityText' } as const;

export default function StorageSheetTools({
  tool, tank, history, index, rows, targets, selected, hidden, onVisibility, onChange, onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(hidden);
  const [field, setField] = useState<Editable>();
  const [value, setValue] = useState('');
  const [replace, setReplace] = useState(false);
  const last = useRef<Editable>();
  const columns = tool === 'columns';
  const count = targets.length;
  const title = columns ? 'Manage columns' : field ? 'Edit ' + labels[field].toLowerCase() : 'Bulk edit';
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const node = dialog.current!;
    node.querySelector('section')?.scrollTo(0, 0);
    if (field) node.querySelector<HTMLElement>('[data-value]')?.focus();
    else if (last.current) node.querySelector<HTMLElement>('[data-field="'+last.current+'"]')?.focus();
  }, [field]);

  const plan = field && planEdit(rows, targets, field, value, replace, index);
  const suggestions = field === 'operator' || field === 'activity' || field === 'place'
    ? [...new Set([...rows.map(r => r[field]), ...history.map(e => e[historyKeys[field]])]
        .map(v => v?.trim()).filter(Boolean))]
    : [];
  const asset = field === 'serial' && index.get(serialKey(value));
  const suffix = field === 'litres' ? 'L' : field === 'before' || field === 'after' ? '%' : '';
  const modes = ['Fill empty cells only', 'Replace existing values'];
  const noun = field === 'operator' ? 'names' : 'values';

  return createPortal(
    <dialog ref={dialog} className={parts.modal+' '+parts.sheetToolDialog+' '+css.dialog}
      data-editing={!!field} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
      <header className={parts.sheetToolHeader}>
        <div>
          <h2>{title}</h2>
          <p>{columns ? 'Hidden columns keep their values.' :
            tank+' · '+count+(count === 1 ? ' entry' : ' entries')+
            (selected ? ' selected' : ' with data')}</p>
        </div>
        <ShareModalCloseButton aria-label="Close sheet tools" onClick={onClose}/>
      </header>
      <section className={parts.sheetToolBody}>
        {columns ? <>
          <div className={css.tools}>
            <strong>{Object.keys(labels).length - draft.length} of {Object.keys(labels).length} columns visible</strong>
            <button onClick={() => setDraft([])}>Show all</button>
            <button onClick={() => setDraft(defaults)}>Restore defaults</button>
          </div>
          <div className={css.groups}>
            {Object.entries(groups).map(([group, keys]) => (
              <div key={group}>
                <h3>{group}</h3>
                {keys.map((k: StorageColumn) => (
                  <label key={k} className={css.choice}>
                    <input type="checkbox" checked={!draft.includes(k)} disabled={k === 'serial'}
                      onChange={e => setDraft(e.target.checked ? draft.filter(v => v !== k) : [...draft,k])}/>
                    {labels[k]}
                    {k === 'serial' && <svg role="img" aria-label="Always visible" width="17" height="17"
                      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v3"/>
                    </svg>}
                  </label>
                ))}
              </div>
            ))}
          </div>
        </> : !field ? <>
          <h3>What would you like to edit?</h3>
          <div className={css.fields}>
            {fields.map(k => <button key={k} data-field={k} onClick={() => {
              last.current = k;
              setField(k);
              setReplace(false);
              setValue('');
            }}>{labels[k]}</button>)}
          </div>
        </> : plan && <>
          <div>
            <label className={css.caption} htmlFor="storage-edit-value">{labels[field]}</label>
            {field === 'notes' ?
              <textarea data-value id="storage-edit-value" rows={3} value={value}
                onChange={e => setValue(e.target.value)} aria-invalid={!!plan.error}/> :
              <div className={css.input}>
                <input data-value id="storage-edit-value" value={value} autoComplete="off"
                  aria-invalid={!!plan.error} placeholder={placeholders[field]}
                  list={suggestions.length ? 'storage-suggestions' : undefined}
                  inputMode={field === 'reading' || field === 'litres' ? 'decimal' :
                    suffix || field === 'date' || field === 'time' ? 'numeric' : 'text'}
                  onChange={e => setValue(fuelCellValue(field,e.target.value,true))}
                  onBlur={() => setValue(fuelCellValue(field,value))}/>
                {suffix && <span>{suffix}</span>}
                {suggestions.length > 0 && <datalist id="storage-suggestions">
                  {suggestions.map(s => <option key={s} value={s}/>)}
                </datalist>}
              </div>}
            {asset && <p>{asset.title}</p>}
          </div>
          <div role="radiogroup" aria-label="How should this change apply?">
            <h3>How should this change apply?</h3>
            <div className={css.modes}>
              {modes.map((text,i) => <label key={text} className={css.choice}>
                <input type="radio" name="storage-mode" checked={replace === !!i} onChange={() => setReplace(!!i)}/>
                <span>{text}<small>{i ? 'Use this '+(field === 'operator' ? 'name' : 'value')+(count === 2 ? ' for both entries' : count === 1 ? ' for this entry' : ' for all '+count+' entries') :
                  'Keep existing '+noun}</small></span>
              </label>)}
            </div>
          </div>
          <p aria-live="polite" className={plan.error ? css.error : css.preview}>
            {plan.error || (!value.trim() ? 'Enter a value to preview changes.' :
              plan.changed+' '+(plan.changed === 1 ? 'entry' : 'entries')+' will change · '+
              (count-plan.changed)+' will stay unchanged')}
          </p>
        </>}
      </section>
      <footer className={parts.entryFooter}>
        <button className={css.back} onClick={() => field ? setField(undefined) : onClose()}>{field ? 'Back' : 'Cancel'}</button>
        {columns && <button className={parts.primary} onClick={() => onVisibility(draft)}>Apply</button>}
        {field && plan && <button className={parts.primary} disabled={!plan.changed || !!plan.error}
          onClick={() => onChange(plan.next,field)}>Apply changes</button>}
      </footer>
    </dialog>, document.body,
  );
}
