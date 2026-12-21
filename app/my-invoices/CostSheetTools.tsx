'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ShareModalCloseButton from '../../components/asset-register/ShareModalCloseButton';
import { columns, dateInput, labels, required, type Key, type Row, type SheetAsset } from '../../lib/cost-sheet';
import { costCategories } from '../../lib/cost-categories';
import {
  amounts, displayTotal, financial, formatCell, groups, planEdit, target, totalCents,
  type Checked, type Prior,
} from './cost-tools';
import parts from '../dealer/parts/parts.module.css';
import css from '../fuel/batch-tools.module.css';
import styles from './cost-tools.module.css';

type Props = {
  resetLayout:()=>void;
  tool: 'bulk' | 'columns';
  checked: Checked;
  selected: ReadonlySet<number>;
  assets: SheetAsset[];
  invoices: Prior;
  today: string;
  hidden: Key[];
  onClose: () => void;
  onVisibility: (next: Key[]) => void;
  onApply: (rows: Row[], field: Key, first: number) => void;
};

function Impact({ before, after }: { before: Checked; after: Checked }) {
  const totals = amounts.map(key => ({ key, current: totalCents(before,key), next: totalCents(after,key) }));
  const {current, next} = totals[2];
  const delta = current === null || next === null ? null : next - current;
  return <div className={styles.impact}>
    <table aria-label="Financial impact on included costs">
      <thead><tr><th>Included costs</th><th>Current</th><th>After changes</th></tr></thead>
      <tbody>{totals.map(t => <tr key={t.key}>
        <th scope="row">{labels[t.key]}</th>
        <td>{displayTotal(t.current)}</td><td>{displayTotal(t.next)}</td>
      </tr>)}</tbody>
    </table>
    <strong>{delta === null ? 'Complete the amounts to compare totals.' : delta === 0
      ? 'Total incl. VAT stays the same' : displayTotal(Math.abs(delta)) + (delta > 0 ? ' increase' : ' decrease')}</strong>
  </div>;
}

const hints: Partial<Record<Key,string>> = {
  asset: 'Type or paste serial', invoiceDate: 'DD/MM/YYYY', costCategory: 'Category or code',
  supplierName: 'Type or choose a supplier', usageReading: 'Reading in the asset’s unit',
};
export default function CostSheetTools({
  tool, checked, selected, assets, invoices, today, hidden, onClose, resetLayout, onVisibility, onApply,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const last = useRef<Key>();
  const [reset,setReset]=useState(false);
  const [draft,setDraft] = useState(hidden);
  const [field,setField] = useState<Key>();
  const [value,setValue] = useState('');
  const [focused,setFocused] = useState(false);
  const [replace,setReplace] = useState(false);
  const manage = tool === 'columns';
  const count = checked.filter(item=>target(item) && (!selected.size || selected.has(item.i))).length;
  const title = manage ? 'Manage columns' : field
    ? 'Edit ' + labels[field].toLowerCase().replace('vat','VAT') : 'Bulk edit';
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const node = dialog.current!;
    node.querySelector('section')?.scrollTo(0,0);
    if (field) node.querySelector<HTMLElement>('[data-value]')?.focus();
    else if (last.current) node.querySelector<HTMLElement>('[data-field="'+last.current+'"]')?.focus();
  }, [field]);

  const plan = field && planEdit(checked, assets, invoices, today, field, value, replace, selected);
  const changed = plan?.changed.length ?? 0;
  const match = field === 'asset' && plan?.after[plan.changed[0]]?.asset;
  const suppliers = field === 'supplierName'
    ? [...new Set([...invoices.map(r => r.supplierName), ...checked.map(r => r.row.supplierName)]
        .map(v => v?.trim()).filter(Boolean))].sort()
    : [];
  const multiline = field && groups['Work details'].some(k => k === field) && field !== 'usageReading';

  return createPortal(
    <dialog ref={dialog} className={parts.modal+' '+parts.sheetToolDialog+' '+css.dialog}
      data-managing={manage} data-editing={!!field} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}>
      <header className={parts.sheetToolHeader}>
        <div><h2>{title}</h2>
          <p>{manage ? 'Hidden columns keep their values.' :
            'Cost Ledger · '+count+(count === 1 ? ' cost included' : ' costs included')+(selected.size?' in selection':'')}</p>
        </div>
        <ShareModalCloseButton aria-label="Close sheet tools" onClick={onClose}/>
      </header>
      <section className={parts.sheetToolBody}>
        {!field ? <>
          {manage ? <div className={css.tools}>
            <strong>{columns.length-draft.length} of {columns.length} columns visible</strong>
            <button onClick={() => {setReset(false);setDraft([]);}}>Show all</button>
            <button onClick={() => {setReset(true);setDraft([]);}}>Restore defaults</button>
            {reset && <small role="status">Apply will also reset column order and widths.</small>}
          </div> : <h3>What would you like to edit?</h3>}
          <div className={css.groups}>
            {Object.entries(groups).map(([group,keys]) => (
              <div key={group} className={manage ? undefined : css.slipFields}>
                {manage ? <h3>{group}</h3> : <h4>{group}</h4>}
                {keys.map((k: Key) => manage ? (
                  <label key={k} className={css.choice}>
                    <input type="checkbox" checked={!draft.includes(k)} disabled={required.includes(k)}
                      onChange={e => setDraft(e.target.checked ? draft.filter(v => v !== k) : [...draft,k])}/>
                    <strong>{labels[k]}</strong>
                    {required.includes(k) && <>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>
                      </svg>
                      <small>Required</small>
                    </>}
                  </label>
                ) : <button key={k} data-field={k} onClick={() => {
                  last.current = k;
                  setField(k);
                  setReplace(false);
                  setValue('');
                }}>{labels[k]}</button>)}
              </div>
            ))}
          </div>
        </> : plan && <>
          <div>
            <label htmlFor="cost-edit-value" className={css.caption}>{labels[field]}</label>
            {multiline ? <textarea id="cost-edit-value" data-value rows={3} value={value}
              onChange={e => setValue(e.target.value)} aria-invalid={!!plan.error}/> :
              <div className={css.input}>
                <input id="cost-edit-value" data-value autoComplete="off" aria-invalid={!!plan.error}
                  inputMode={financial(field) || field === 'usageReading' ? 'decimal' :
                    field === 'invoiceDate' ? 'numeric' : 'text'}
                  list={field === 'supplierName' || field === 'costCategory' ? 'cost-edit-options' : undefined}
                  placeholder={financial(field) ? 'R 0,00' : hints[field]}
                  value={focused ? value : formatCell(field,value)}
                  onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                  onChange={e => setValue(field === 'invoiceDate' ? dateInput(e.target.value) : e.target.value)}/>
                {field === 'supplierName' && <datalist id="cost-edit-options">
                  {suppliers.map(s => <option key={s} value={s}/>)}
                </datalist>}
                {field === 'costCategory' && <datalist id="cost-edit-options">
                  {costCategories.map(c => <option key={c.code} value={c.label}>{c.code}</option>)}
                </datalist>}
              </div>}
            {match && <p>{match.title}</p>}
          </div>
          <div role="radiogroup" aria-label="How should this change apply?">
            <h3>How should this change apply?</h3>
            <div className={css.modes}>
              {['Fill empty cells only','Replace existing values'].map((text,i) =>
                <label key={text} className={css.choice}>
                  <input type="radio" name="cost-mode" checked={replace === !!i} onChange={() => setReplace(!!i)}/>
                  <span>{text}<small>{i ? (selected.size?'Replace values in selected, included costs only':'Use this value for every included cost') :
                    financial(field) ? 'Keep entered and calculated amounts' : 'Keep existing values'}</small></span>
                </label>)}
            </div>
          </div>
          {financial(field) && value.trim() && !plan.error && <Impact before={checked} after={plan.after}/>}
          <div aria-live="polite">
            <p className={plan.error ? css.error : css.preview}>{plan.error ||
              (!value.trim() ? 'Enter a value to preview changes.' :
                changed+(changed === 1 ? ' cost' : ' costs')+' will change · '+(count-changed)+' will stay unchanged')}</p>
            {plan.warnings.map(w => <p key={w} className={styles.warning}>{w}</p>)}
          </div>
        </>}
      </section>
      <footer className={parts.entryFooter}>
        <button className={css.back} onClick={() => field ? setField(undefined) : onClose()}>{field ? 'Back' : 'Cancel'}</button>
        {manage && <button className={parts.primary} onClick={() => {if(reset)resetLayout();onVisibility(draft);}}>Apply</button>}
        {field && plan && <button className={parts.primary} disabled={!changed || !!plan.error}
          onClick={() => onApply(plan.rows,field,plan.changed[0])}>Apply changes</button>}
      </footer>
    </dialog>, document.body,
  );
}
