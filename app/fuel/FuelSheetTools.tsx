'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import { labels as storageLabels, slipLabels, fuelCellValue, serialKey, type FuelRow, type Column } from '../../lib/fuel-sheet';
import type { MissingFuelAsset } from './missing-fuel-entry-modal';
import { defaults, fields, groups, planEdit, slipGroups, slipDefaults, type Editable } from './batch-tools';
import parts from '../dealer/parts/parts.module.css';
import css from './batch-tools.module.css';

export type HistoryItem = import('./batch-tools').SlipIdentity & {
  storageId: string;
  supplierName?: string;
  paymentMethod?: string;
  cardType?: string;
  operatorName?: string;
  activityText?: string;
  workAreaText?: string;
};
type Props = {
  resetLayout:()=>void;
  tool: 'bulk' | 'columns';
  tank?: string;
  slips: boolean;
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
  serial: 'Type or paste serial', fuelType: 'Diesel, Petrol, Paraffin or AdBlue',
  cardLast4: 'Last four digits only', supplierName: 'Supplier or garage',
};
const historyKeys: Partial<Record<Editable, keyof HistoryItem>> = {
  operator: 'operatorName', place: 'workAreaText', activity: 'activityText',
  supplierName: 'supplierName', paymentMethod: 'paymentMethod', cardType: 'cardType',
};
const money = ['pricePerLitre', 'totalAmount', 'vatAmount'];

export default function FuelSheetTools({
  tool, tank, slips, history, index, rows, targets, selected, hidden, resetLayout, onVisibility, onChange, onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reset,setReset]=useState(false);
  const [draft, setDraft] = useState(hidden);
  const [field, setField] = useState<Editable>();
  const [value, setValue] = useState('');
  const [replace, setReplace] = useState(false);
  const last = useRef<Editable>();
  const columns = tool === 'columns';
  const count = targets.length;
  const labels = { ...storageLabels, ...slipLabels, time:'Time' };
  const columnGroups: Record<string, Column[]> = slips ? slipGroups : groups;
  const size = Object.values(columnGroups).flat().length;
  const singular = slips ? 'slip' : 'entry';
  const plural = slips ? 'slips' : 'entries';
  const title = columns ? 'Manage columns' : field
    ? 'Edit ' + labels[field].toLowerCase().replace('vat', 'VAT') : 'Bulk edit';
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

  const plan = field && planEdit(rows, targets, field, value, replace, index, slips);
  const historyKey = field && historyKeys[field];
  const suggestions = field && historyKey
    ? [...new Set([...rows.map(r => r[field]), ...history.map(e => e[historyKey])]
        .map(v => typeof v === "string" ? v.trim() : "").filter(Boolean))]
    : [];
  function fieldButton(k: Editable) {
    return <button key={k} data-field={k} onClick={() => {
      last.current = k;
      setField(k);
      setReplace(false);
      setValue('');
    }}>{labels[k]}</button>;
  }
  const asset = field === 'serial' && index.get(serialKey(value));
  const suffix = field === 'litres' ? 'L' : field === 'before' || field === 'after' || field === 'vatRate' ? '%' : '';
  const modes = ['Fill empty cells only', 'Replace existing values'];
  const noun = field === 'operator' ? 'names' : 'values';

  return createPortal(
    <dialog ref={dialog} className={parts.modal+' '+parts.sheetToolDialog+' '+css.dialog}
      data-slips={slips} data-managing={columns} data-editing={!!field} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
      <header className={parts.sheetToolHeader}>
        <div>
          <h2>{title}</h2>
          <p>{columns ? 'Hidden columns keep their values.' :
            (tank || 'Fuel Slips')+' · '+count+' '+(count === 1 ? singular : plural)+
            (selected ? ' selected' : ' with data')}</p>
        </div>
        <ShareModalCloseButton aria-label="Close sheet tools" onClick={onClose}/>
      </header>
      <section className={parts.sheetToolBody}>
        {columns ? <>
          <div className={css.tools}>
            <strong>{size - draft.length} of {size} columns visible</strong>
            <button onClick={() => {setReset(false);setDraft([]);}}>Show all</button>
            <button onClick={() => {setReset(true);setDraft(slips ? slipDefaults : defaults);}}>Restore defaults</button>
            {reset && <small role="status">Apply will also reset column order and widths.</small>}
          </div>
          <div className={css.groups}>
            {Object.entries(columnGroups).map(([group, keys]) => (
              <div key={group}>
                <h3>{group}</h3>
                {keys.map((k) => (
                  <label key={k} className={css.choice}>
                    <input type="checkbox" checked={!draft.includes(k)} disabled={k === 'serial'}
                      onChange={e => setDraft(e.target.checked ? draft.filter(v => v !== k) : [...draft,k])}/>
                    <strong>{labels[k]}</strong>
                    {k === 'serial' && <>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>
                      </svg>
                      <small>Required</small>
                    </>}
                  </label>
                ))}
              </div>
            ))}
          </div>
        </> : !field ? <>
          <h3>What would you like to edit?</h3>
          {slips ? <div className={css.groups}>
            {Object.entries(slipGroups).map(([heading,keys]) => (
              <div key={heading} className={css.slipFields}>
                <h4>{heading}</h4>
                {keys.map(fieldButton)}
              </div>
            ))}
          </div> : <div className={css.fields}>{fields.map(fieldButton)}</div>}
        </> : plan && <>
          <div>
            <label className={css.caption} htmlFor="batch-edit-value">{labels[field]}</label>
            {field === 'vatIncluded' ?
              <div className={css.vat} role="group" aria-label="VAT included">
                {['Yes', 'No'].map(answer => <button key={answer} data-value aria-pressed={value === answer}
                  onClick={() => setValue(answer)}>{answer}</button>)}
              </div> : field === 'notes' ?
              <textarea data-value id="batch-edit-value" rows={3} value={value}
                onChange={e => setValue(e.target.value)} aria-invalid={!!plan.error}/> :
              <div className={css.input}>
                {money.includes(field) && <strong>R</strong>}
                <input data-value id="batch-edit-value" value={value} autoComplete="off"
                  aria-invalid={!!plan.error} placeholder={slips && field === 'unit' ? 'km, Hours, N/A' : placeholders[field]}
                  list={suggestions.length ? 'batch-suggestions' : undefined}
                  inputMode={field === 'reading' || field === 'litres' || money.includes(field) || field === 'vatRate' ? 'decimal' :
                    suffix || field === 'cardLast4' || field === 'date' || field === 'time' ? 'numeric' : 'text'}
                  onChange={e => setValue(fuelCellValue(field,e.target.value,true))}
                  onBlur={() => setValue(fuelCellValue(field,value))}/>
                {suffix && <span>{suffix}</span>}
                {suggestions.length > 0 && <datalist id="batch-suggestions">
                  {suggestions.map(s => <option key={s} value={s}/>)}
                </datalist>}
              </div>}
            {asset && <p>{asset.title}</p>}
          </div>
          <div role="radiogroup" aria-label="How should this change apply?">
            <h3>How should this change apply?</h3>
            <div className={css.modes}>
              {modes.map((text,i) => <label key={text} className={css.choice}>
                <input type="radio" name="batch-mode" checked={replace === !!i} onChange={() => setReplace(!!i)}/>
                <span>{text}<small>{i ? 'Use this '+(field === 'operator' ? 'name' : 'value')+(count === 2 ? ' for both '+plural : count === 1 ? ' for this '+singular : ' for all '+count+' '+plural) :
                  'Keep existing '+noun}</small></span>
              </label>)}
            </div>
          </div>
          <p aria-live="polite" className={plan.error ? css.error : css.preview}>
            {plan.error || (!value.trim() ? 'Enter a value to preview changes.' :
              plan.changed+' '+(plan.changed === 1 ? singular : plural)+' will change · '+
              (count-plan.changed)+' will stay unchanged')}
          </p>
        </>}
      </section>
      <footer className={parts.entryFooter}>
        <button className={css.back} onClick={() => field ? setField(undefined) : onClose()}>{field ? 'Back' : 'Cancel'}</button>
        {columns && <button className={parts.primary} onClick={() => {if(reset)resetLayout();onVisibility(draft);}}>Apply</button>}
        {field && plan && <button className={parts.primary} disabled={!plan.changed || !!plan.error}
          onClick={() => onChange(plan.next,field)}>Apply changes</button>}
      </footer>
    </dialog>, document.body,
  );
}
