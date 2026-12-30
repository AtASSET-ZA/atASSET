'use client';

import { FieldPicker, pickerStyle } from "./PartsDetailFields";
import type { PartDetailField } from "../lib/parts-network-csv";
import PartsStep from "./PartsStep";
import { StepFeedback } from "./asset-register/useAssetFlowTransition";
import { entryLabel, useStockList } from './ListTypeContext';
import AtAssetSelect from './AdminSelect';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PartsToolProps } from './PartsSheetTools';
import { RowActionsIcon } from './SheetColumnHeader';
import PricingVatToggle from './PricingVatToggle';
import ShareModalCloseButton from './asset-register/ShareModalCloseButton';
import { PART_LABELS, displayPartPrice } from '../lib/parts-editor';
import { convertPrice, percentage, planParts, rand, stockImpact, type NumberEdit, type Operation } from '../lib/parts-batch';
import parts from '../app/dealer/parts/parts.module.css';
import css from '../app/fuel/batch-tools.module.css';
import table from '../app/my-invoices/cost-tools.module.css';
import styles from './parts-batch.module.css';

function ColumnActions({label,removable,onAction}:{
  label:string;
  removable:boolean;
  onAction:(kind:'clear'|'delete')=>void;
}) {
  const [open,setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const clear = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open) return;
    clear.current?.focus({preventScroll:true});
    function outside(e:PointerEvent) {
      if(!trigger.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown',outside,true);
    return ()=>document.removeEventListener('pointerdown',outside,true);
  },[open]);
  return <div className={styles.options}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}
    onKeyDown={e=>{
      if(e.key==='Escape' && open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
    <button type="button" ref={trigger} aria-label={'Options for '+label} aria-expanded={open}
      onClick={()=>setOpen(!open)}><RowActionsIcon/></button>
    {open && <div role="group" aria-label={label+' actions'} className={styles.actions}>
      <button type="button" ref={clear} aria-label={'Clear '+label+' values'} title="Clear values" onClick={()=>onAction('clear')}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 21l-5-5a2 2 0 0 1 0-3L13 3a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8ZM7 9l8 8m-4 4h10"/>
        </svg>
      </button>
      <button type="button" aria-label={'Delete '+label+' column'} disabled={!removable}
        title={removable?'Delete column':'Delete existing columns in the sheet editor'} onClick={()=>onAction('delete')}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>
        </svg>
      </button>
    </div>}
  </div>;
}

type Impact = ReturnType<typeof stockImpact>;
function ImpactTable({current,after}:{current:Impact;after:Impact}) {
  const isStock = useStockList();
  const diff = after.gross-current.gross;
  const amount = (stock:Impact,key:'net'|'vat'|'gross') => stock.invalid ? '—' : rand(stock[key]);
  return <div className={table.impact}>
    <table aria-label="Stock preview">
      <thead><tr><th>Draft stock</th><th>Current</th><th>After changes</th></tr></thead>
      <tbody>
        <tr><th>Units</th><td>{current.invalid?'—':current.units}</td><td>{after.invalid?'—':after.units}</td></tr>
        {(['net','vat','gross'] as const).map((key,i)=><tr key={key}>
          <th>{['Value excl. VAT','VAT (15%)','Value incl. VAT'][i]}</th>
          <td>{amount(current,key)}</td><td>{amount(after,key)}</td>
        </tr>)}
        {!!(current.unpriced || after.unpriced) && <tr><th>{isStock ? "Unpriced items" : "Unpriced parts"}</th><td>{current.unpriced}</td><td>{after.unpriced}</td></tr>}
      </tbody>
    </table>
    {current.invalid || after.invalid ? <strong>Complete the quantities and prices to compare values.</strong> :
      <strong>{diff === BigInt(0) ? 'No change in stock value' : rand(diff)+(diff>0?' increase':' decrease')} incl. VAT</strong>}
    {!!(current.unpriced || after.unpriced) && <small>{isStock ? "Stock value excludes unpriced items." : "Stock value excludes unpriced parts."}</small>}
  </div>;
}

function operations(field:number):[Operation,string][] {
  const options:[Operation,string][] = [['fill','Fill empty cells only'],['replace',field===2?'Set quantity':field===3?'Set unit price':'Replace existing values']];
  if (field===3) options.push(['upPercent','Increase by %'],['downPercent','Decrease by %']);
  if (field===2 || field===3) options.push(['increase',field===2?'Increase by units':'Increase by rand'],['decrease',field===2?'Decrease by units':'Decrease by rand']);
  if (field!==2) options.push(['clear','Clear values']);
  return options;
}

export default function PartsBatchTools({tool,rows,selected,hidden,vatIncluded,onHidden,onApply,onClose,resetLayout,onVisibility,
  labels:baseLabels=PART_LABELS,extraFields:existing=[],listName,removableFieldIds}:PartsToolProps) {
  const isStock = useStockList();
  const dialog = useRef<HTMLDialogElement>(null);
  const manage = tool.kind==='columns';
  const [adding,setAdding]=useState(false);
  const [added,setAdded]=useState<PartDetailField[]>([]);
  const labels=[...baseLabels,...added.map(f=>f.label)];
  const extraFields=[...existing,...added];
  const close=()=>adding?setAdding(false):onClose();
  const [reset,setReset] = useState(false);
  const [draft,setDraft] = useState(hidden);
  const [action,setAction] = useState<{index:number;kind:'clear'|'delete'}|null>(null);
  const [scope,setScope] = useState(selected.length?'selected':'all');
  const [field,setField] = useState(-1);
  const [page,setPage] = useState(0);
  const [reviewing,setReviewing] = useState(false);
  const [drafts,setDrafts] = useState<Record<number,{op:Operation;value:string}>>({});
  const {op,value} = drafts[field] || {op:'fill',value:''};
  const update = (op:Operation,value:string) => {setPage(0);setDrafts({...drafts,[field]:{op,value}});};
  const [included,setIncluded] = useState(vatIncluded);
  const [mode,setMode] = useState<NumberEdit['mode']>('remove');
  const [affixes,setAffixes] = useState({add:{prefix:'',suffix:''},remove:{prefix:'',suffix:''}});
  const [trim,setTrim] = useState(false);
  const [casing,setCasing] = useState<NumberEdit['casing']>('keep');
  const all = useMemo(()=>rows.flatMap((row,i)=>row.some(v=>v.trim())?[i]:[]),[rows]);
  const chosen = useMemo(()=>{const ids=new Set(selected);return all.filter(i=>ids.has(i));},[selected,all]);
  const targets = scope==='all' || action?.kind==='delete' ? all : chosen;
  const count = targets.length;
  const plan = useMemo(()=>planParts(rows,targets,field,op,value,included,vatIncluded,{mode,...affixes[mode],trim,casing}),
    [rows,targets,field,op,value,included,vatIncluded,mode,affixes,trim,casing]);
  const {changed,next,error} = plan;
  const financial = field===2 || field===3;
  const details=extraFields.map((_,i)=>5+i);
  const condition=details.filter(i=>extraFields[i-5].id==="condition" || extraFields[i-5].label.toLowerCase()==="condition");
  const groups:[string,number[]][] = manage ? [
    ["Standard columns",[0,1,4,2,3,...condition]],
    ["Additional details",details.filter(i=>!condition.includes(i))]
  ] : [[(isStock ? "Item details" : "Part details"),[0,1,4]],['Stock & pricing',[2,3]],['Additional details',details]];
  const title = action ? (action.kind==='clear'?'Clear values?':'Delete column?') :
    manage?'Manage columns':field<0?(isStock ? "Bulk edit items" : "Bulk edit parts"):'Edit '+(field>=5?labels[field]:labels[field].toLowerCase());
  useEffect(()=>{
    const opener=document.activeElement as HTMLElement|null;
    const el=dialog.current!;
    el.showModal();
    return ()=>{el.close();opener?.focus();};
  },[]);
  useEffect(()=>{
    dialog.current?.querySelector('section')?.scrollTo(0,0);
    dialog.current?.querySelector('h2')?.focus();
    setPage(0);
  },[field,action,reviewing]);
  const scopeControl = <div className={css.tools}>
    {manage ? <strong>{count} {scope==='selected'?'selected ':''}{entryLabel(isStock, count)}</strong> : <strong>What would you like to change?</strong>}
    {!!selected.length && <button onClick={()=>{setScope(scope==='all'?'selected':'all');setPage(0);}}>
      {scope==='all'?(isStock ? "Use selected items" : "Use selected parts"):(isStock ? "Use all items" : "Use all parts")} ({scope==='all'?chosen.length:all.length})
    </button>}
  </div>;
  const affected = action ? targets.filter(i=>rows[i][action.index]?.trim()).length : 0;
  function applyAction(){
    if(!action)return;
    const {index,kind}=action;
    if(kind==='delete' && index>=5) {
      onApply(rows.map(row=>row.filter((_,i)=>i!==index)),false,extraFields.filter((_,i)=>i!==index-5));
    } else {
      const ids=new Set(targets);
      onApply(rows.map((row,i)=>ids.has(i)?row.map((v,j)=>j===index?'':v):row));
      if(kind==='delete')onHidden([...new Set([...hidden,index])]);
    }
    onClose();
  }
  function apply(){
    if(!reviewing || !changed.length || error)return;
    onApply(next);
    if(hidden.includes(field))onHidden(hidden.filter(i=>i!==field));
    onClose();
  }
  const first = Math.min(page,Math.max(0,Math.ceil(changed.length/3)-1));
  const display = (v:string) => !v?'Empty':field===3?displayPartPrice(v):v;
  const money = field===3 && !percentage(op);
  const inputLabel=percentage(op)?'Percentage':op==='increase'||op==='decrease'?(money?'Amount (R)':'Units'):labels[field];
  return createPortal(<dialog ref={dialog} className={[parts.modal,parts.sheetToolDialog,adding?pickerStyle:css.dialog,adding?'':styles.parts].join(' ')}
    data-managing={manage && !adding && !action || undefined} data-editing={field>=0 || !!action} aria-label={adding?"Add column":title} onCancel={e=>{e.preventDefault();close();}}>
    {adding ? <FieldPicker column fields={extraFields} onClose={close} onAdd={f=>{setAdded([...added,f]);setAdding(false);}}/> : <>
    <header className={parts.sheetToolHeader}><div>
      <h2 tabIndex={-1}>{reviewing ? 'Review changes' : title}</h2>
      <p>{action?labels[action.index]:manage?'Choose which columns to show. Hiding a column keeps its values.':(listName || (isStock ? "Items" : "Parts"))+' · '+count+(count===1?(isStock ? " item" : " part"):(isStock ? " items" : " parts"))+(scope==='selected'?' selected':' in this sheet')}</p>
    {field>=0 && <p>{reviewing ? labels[field] : "Choose a change"}</p>}</div>
    {field>=0 && <PartsStep step={reviewing?2:1} label={reviewing ? labels[field] : "Choose a change"}/>}
    <ShareModalCloseButton aria-label="Close sheet tool" onClick={onClose}/></header>
    {reviewing && <StepFeedback label="Reviewing changes…"/>}
    <section className={manage && !action ? styles.manager : parts.sheetToolBody} data-columns-body={manage||undefined} data-bulk-body={!manage||undefined}>
      {action ? <>
        {action.kind==='clear' && scopeControl}
        <strong>{affected} {affected===1?(isStock ? "item has a value" : "part has a value"):(isStock ? "items have values" : "parts have values")} in this column.</strong>
        <p>{action.kind==='clear'?'Clearing removes these values and keeps the column.':'This removes the column and its values from the entire sheet.'} You can undo this before saving.</p>
      </> : field<0 ? <>
        {manage ? <div className={css.tools+' '+styles.toolbar}>
          <strong>{labels.length-draft.length} of {labels.length} columns visible</strong>
          <button onClick={()=>{setDraft([]);setReset(false);}}>Show all</button>
          <button onClick={()=>{setDraft([]);setReset(true);}}>Restore defaults</button>
          <button data-add-column aria-label="Add column" disabled={extraFields.length>=12} onClick={()=>setAdding(true)}>+ Add column</button>
          {added.length>0 && <small role="status">Apply to finish adding columns before clearing or deleting values.</small>}
          {reset && <small role="status">Apply will also reset column order and widths.</small>}
        </div> : selected.length ? scopeControl : <h3>What would you like to change?</h3>}
        <div data-column-grid={manage||undefined} className={manage ? parts.sheetToolBody+" "+styles.fieldGroups : css.groups}>
          {groups.map(([name,ids])=>ids.length>0 && <div key={name} className={manage ? styles.fieldGroup : css.slipFields}>
            <h3>{name}</h3>
            {ids.map(i=>{
              const locked=i===0||i===2;
              const removable=i<5||!removableFieldIds||removableFieldIds.includes(extraFields[i-5].id);
              return manage ? <div className={styles.manageColumnRow} key={i}>
                {locked ? <div className={styles.locked}>
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>
                  </svg>
                  <strong>{labels[i]}</strong><small>Required</small>
                </div> : <>
                  <label>
                    <input aria-label={labels[i]} type="checkbox" checked={!draft.includes(i)}
                      onChange={e=>setDraft(e.target.checked?draft.filter(j=>j!==i):[...draft,i])}/>
                    <strong>{labels[i]}{extraFields[i-5]?.private && " (Private)"}</strong>
                  </label>
                  {!added.length && <ColumnActions label={labels[i]} removable={removable} onAction={kind=>setAction({index:i,kind})}/>}
                </>}
              </div> : <button key={i} data-field={i} onClick={()=>setField(i)}>{labels[i]}</button>;
            })}
          </div>)}
        </div>
      </> : <>
        {!reviewing && (field===0 ? <>
          <div className={css.modes}>{(['remove','add'] as const).map(m=><label className={css.choice} key={m}>
            <input type="radio" name="mode" value={m} checked={mode===m} onChange={()=>setMode(m)}/>
            {m==='add'?'Add prefix or suffix':'Remove prefix or suffix'}
          </label>)}</div>
          <div className={css.modes}>{(['prefix','suffix'] as const).map(k=>{
            const label=(mode==='add'?'Add ':'Remove ')+k;
            return <label key={k}>{label}<span className={css.input}><input aria-label={label} value={affixes[mode][k]}
              placeholder={mode==='remove'?(k==='prefix'?'e.g. 01.':'e.g. .1'):(k==='prefix'?'e.g. LAN-':'e.g. -A')}
              onChange={e=>setAffixes({...affixes,[mode]:{...affixes[mode],[k]:e.target.value}})}/></span></label>;
          })}</div>
          <div className={css.modes}>
            <label className={css.choice}><input type="checkbox" checked={trim} onChange={e=>setTrim(e.target.checked)}/>Trim surrounding spaces</label>
            <label className={css.choice}>Case<AtAssetSelect value={casing} onChange={e=>setCasing(e.target.value as NumberEdit['casing'])}>
              <option value="keep">Keep original</option><option value="upper">Uppercase</option><option value="lower">Lowercase</option>
            </AtAssetSelect></label>
          </div>
          {plan.identityChanged && <p className={table.warning}>{isStock ? "Photos stay with their original stock codes. Reattach them for new numbers." : "Photos stay with their original part numbers. Reattach them for new numbers."}</p>}
        </> : <>
          <div className={css.modes}>{operations(field).map(([id,label])=><label className={css.choice} key={id}>
            <input type="radio" name="operation" value={id} checked={op===id}
              onChange={()=>update(id,percentage(id)===percentage(op)?value:'')}/>{label}
          </label>)}</div>
          {op==='clear'?<strong className={table.warning}>This will clear {changed.length} values. You can undo before saving.</strong>:
          <div>
            <label className={css.caption} htmlFor="part-batch-value">{inputLabel}</label>
            <div className={styles.value}>
              <div className={css.input}><input id="part-batch-value" data-value="" inputMode={field===2?'numeric':field===3?'decimal':'text'}
                value={value} onChange={e=>update(op,e.target.value)}/></div>
              {money && <PricingVatToggle included={included} label="Bulk unit price VAT" onChange={v=>{
                try {if(value.trim())update(op,(convertPrice(value,included,v)/100).toFixed(2));}
                catch { /* Keep the invalid draft visible for correction. */ }
                setIncluded(v);
              }}/>}
            </div>
          </div>}
        </>)}
        {error ? <p role="alert" className={css.error}>{error}</p> : <>
          {reviewing && financial && <ImpactTable current={stockImpact(rows,targets,vatIncluded)} after={stockImpact(next,targets,vatIncluded)}/>}
          <div role="status" className={css.preview}>{changed.length} will change · {count-changed.length} unchanged</div>
          {reviewing && !!changed.length && <details open className={table.impact}>
            <summary>Review individual changes</summary>
            <table><thead><tr><th>{isStock ? "Stock code" : "Part number"}</th><th>Current value</th><th>New value</th></tr></thead>
              <tbody>{changed.slice(first*3,first*3+3).map(i=><tr key={i}>
                <th>{rows[i][0]||'Row '+(i+1)}</th><td>{display(rows[i][field])}</td><td>{display(next[i][field])}</td>
              </tr>)}</tbody>
            </table>
            {changed.length>3 && <nav className={parts.bulkPager} aria-label="Changes preview">
              <button disabled={!first} onClick={()=>setPage(first-1)}>Previous</button>
              <span>{first+1} / {Math.ceil(changed.length/3)}</span>
              <button disabled={(first+1)*3>=changed.length} onClick={()=>setPage(first+1)}>Next</button>
            </nav>}
          </details>}
        </>}
      </>}
    </section>
    <footer className={parts.entryFooter}>
      {(!manage || action) && <button className={css.back} onClick={()=>reviewing?setReviewing(false):action?setAction(null):field>=0?setField(-1):onClose()}>{action||field>=0?'Back':'Cancel'}</button>}
      {action ? <button className={parts.sheetDelete} disabled={action.kind==='clear'&&!affected} onClick={applyAction}>{action.kind==='delete'?'Delete column from sheet':'Clear values in sheet'}</button> :
        manage ? <button className={parts.primary} onClick={()=>{onVisibility(draft,added);if(reset)resetLayout();onClose();}}>Apply</button> :
        field>=0 && !reviewing ? <button className={parts.primary} disabled={!changed.length||!!error} onClick={()=>setReviewing(true)}>Review changes</button> :
        reviewing && <button className={op==='clear'?parts.sheetDelete:parts.primary} disabled={!changed.length||!!error} onClick={apply}>Apply changes</button>}
    </footer>
    </>}
  </dialog>,document.body);
}
