"use client";
import PartsStep from "./PartsStep";
import { useStockList } from './ListTypeContext';
import PricingVatToggle from './PricingVatToggle';
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ShareModalCloseButton from "./asset-register/ShareModalCloseButton";
import { StepFeedback } from "./asset-register/useAssetFlowTransition";
import pulse from "./asset-register/RegisterFieldPulse.module.css";
import batch from "./parts-batch.module.css";
import { AddPartField, FieldPicker, pickerStyle, DetailIcon } from "./PartsDetailFields";
import { PART_DETAIL_PRESETS, type PartDetailField } from "../lib/parts-network-csv";
import VatPriceInput from "./VatPriceInput";
import priceStyles from "./asset-register/AssetDisposal.module.css";
import styles from "../app/dealer/parts/parts.module.css";

export type PartEditValue = {partNumber:string;brand:string;description:string;quantity:string;price:string;priceIncluded:boolean;extraFields:PartDetailField[];details:Record<string,string>};
type Props<T extends PartEditValue> = {
  value:T; onChange:(value:T)=>void; onSave:()=>void; onBack:()=>void; subtitle?:string;
  busy?:boolean; feedback?:ReactNode; backLabel?:string; submitLabel?:string;
};

function FieldManager({fields,hidden,onApply,onClose}:{
  fields:PartDetailField[]; hidden:string[]; onApply:(ids:string[],added:PartDetailField[])=>void; onClose:()=>void;
}) {
  const stock=useStockList();
  const dialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(hidden);
  const [added,setAdded]=useState<PartDetailField[]>([]);
  const [adding,setAdding]=useState(false);
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  const details=[...fields,...added];
  const options=[...details];
  for(const f of PART_DETAIL_PRESETS) {
    if((f.id==="condition" || f.id==="notes") && details.length<12 &&
      !details.some(old=>old.id===f.id || old.label.toLowerCase()===f.label.toLowerCase())) options.push(f);
  }
  const labels:Record<string,string>={code:stock?"Stock code":"Part number",description:"Description",brand:"Brand",quantity:"Quantity",price:"Unit price"};
  const primary=["code","description","brand"],extra:string[]=[];
  for(const f of options){
    const id="detail:"+f.id;
    labels[id]=f.label+(f.private?" (Private)":"");
    (f.id==="condition" || f.label.toLowerCase()==="condition" ? primary : extra).push(id);
  }
  const total=Object.keys(labels).length;
  function group(title:string,ids:string[]){
    return ids.length>0 && <section className={batch.fieldGroup}><h3>{title}</h3>
      {ids.map(id=><div key={id} className={batch.manageColumnRow}>
        {id==="code"||id==="quantity" ? <div className={batch.locked}><DetailIcon kind="lock"/><strong>{labels[id]}</strong><small>Required</small></div> :
          <label><input type="checkbox" checked={!draft.includes(id)} onChange={e=>setDraft(e.target.checked?draft.filter(k=>k!==id):[...draft,id])}/>
            <strong>{labels[id]}</strong></label>}
      </div>)}
    </section>;
  }
  const close=()=>adding?setAdding(false):onClose();
  return createPortal(<dialog ref={dialog} className={[styles.modal,styles.sheetToolDialog,adding?pickerStyle:batch.parts].join(" ")}
    data-managing={!adding||undefined} aria-label={adding?"Add field":"Manage fields"} onCancel={e=>{e.preventDefault();close();}}>
    {adding ? <FieldPicker fields={details} onClose={close} onAdd={f=>{
      setAdded([...added,f]);setDraft(draft.filter(k=>k!=="detail:"+f.id));setAdding(false);
    }}/> : <>
      <header className={styles.sheetToolHeader}>
        <div><h2>Manage fields</h2><p>Choose which fields to show. Hiding a field keeps its value.</p></div>
        <ShareModalCloseButton onClick={close}/>
      </header>
      <div className={styles.sheetToolBody}>
        <div className={batch.toolbar}>
          <strong>{total-draft.filter(id=>id in labels).length} of {total} fields visible</strong>
          <button onClick={()=>setDraft([])}>Show all</button>
          <button onClick={()=>setDraft([])}>Restore defaults</button>
          <button data-add-column disabled={details.length>=12} onClick={()=>setAdding(true)}>+ Add field</button>
        </div>
        <div className={batch.fieldGroups}>
          {group(stock?"Item details":"Part details",primary)}
          <div>{group("Stock & pricing",["quantity","price"])}{group("Additional details",extra)}</div>
        </div>
      </div>
      <footer className={styles.sheetToolFooter}><button className={styles.primary} onClick={()=>onApply(draft,added)}>Apply</button></footer>
    </>}
  </dialog>,document.body);
}

export function PartEditor<T extends PartEditValue>({value,onChange,onSave,onBack,subtitle,busy,feedback,backLabel="Back",submitLabel="Save changes",adding=false,startOnDetails=false}:Props<T> & {adding?:boolean;startOnDetails?:boolean}) {
  const stock = useStockList();
  const noun = stock ? "item" : "part";
  const id = useId();
  const [more,setMore] = useState(startOnDetails);
  const [manage,setManage] = useState(false);
  const [hidden,setHidden] = useState<string[]>([]);
  const body = useRef<HTMLDivElement>(null);
  const title = (adding ? "Add " : "Edit ") + noun;
  const code = stock ? "Stock code" : "Part number";
  const invalidCode = !value.partNumber.trim();
  const active = invalidCode ? "partNumber" : !value.quantity.trim() ? "quantity" : "";
  const visible = (key:string)=>!hidden.includes(key);
  const accessible = (label:string)=>adding ? label+" 1" : label;

  // Presets only become list columns after a value is entered. Respect existing private fields and the 12-column limit.
  const fields = [...value.extraFields];
  for (const preset of PART_DETAIL_PRESETS) {
    if ((preset.id==="condition" || preset.id==="notes") && value.extraFields.length<12 &&
      !fields.some(f=>f.id===preset.id || f.label.toLowerCase()===preset.label.toLowerCase())) fields.push(preset);
  }
  const condition = fields.find(f=>f.id==="condition" || f.label.toLowerCase()==="condition");
  const additional = fields.filter(f=>f!==condition && visible("detail:"+f.id));
  useEffect(()=>{
    body.current?.scrollTo(0,0);
    body.current?.querySelector<HTMLInputElement>("input")?.focus({preventScroll:true});
  },[more]);

  function detail(f:PartDetailField) {
    const key = "detail:"+f.id;
    if (!visible(key)) return null;
    return <label key={key}>{f.label}{f.private && " (Private)"}
      <input aria-label={f.label} placeholder="Optional" maxLength={500} value={value.details[f.id] || ""}
        onChange={e=>onChange({...value,details:{...value.details,[f.id]:e.target.value},
          extraFields:value.extraFields.some(old=>old.id===f.id)?value.extraFields:[...value.extraFields,f]})}/>
    </label>;
  }
  return <>
    <header className={`${styles.dialogHeader} ${styles.itemHeader}`}>
      <h2>{title}</h2>
      <p>{subtitle}</p>
      <PartsStep step={more ? 2 : 1} label={title}/>
    </header>
    <form className={styles.partEditorForm} onSubmit={e=>{
      e.preventDefault();
      if (busy || manage) return;
      if (!more) setMore(true);
      else onSave();
    }}>
      {more && <StepFeedback label="Additional details"/>}
      <div key={String(more)} ref={body} className={`${styles.partEditorBody} ${styles.itemBody}`}>
        {more && <h3>Additional details <small>(optional)</small></h3>}
        <div className={styles.partEditFields}>
          {more ? <>
            {additional.map(detail)}
            {!additional.length && <p>Select Add detail to include more information.</p>}
          </> : <>
            <label><span>{code} <b aria-hidden="true">*</b></span>
              <input required pattern=".*\S.*" maxLength={100} aria-label={accessible(code)}
                className={pulse.target} data-register-pulse={active==="partNumber"||undefined}
                value={value.partNumber} onChange={e=>onChange({...value,partNumber:e.target.value})}/>
            </label>
            {visible("brand") && <label>Brand<input placeholder="Optional" maxLength={100} aria-label={accessible("Brand")} value={value.brand} onChange={e=>onChange({...value,brand:e.target.value})}/></label>}
            {visible("description") && <label>Description<input placeholder="Optional" maxLength={500} aria-label={accessible("Description")} value={value.description} onChange={e=>onChange({...value,description:e.target.value})}/></label>}
            {condition && detail(condition)}
            <label><span>Quantity <b aria-hidden="true">*</b></span>
              <input required type="number" min="0" max="999999999" step="1" inputMode="numeric" aria-label={accessible("Quantity")}
                className={pulse.target} data-register-pulse={active==="quantity"||undefined}
                value={value.quantity} onChange={e=>onChange({...value,quantity:e.target.value})}/>
            </label>
            {visible("price") && <div className={styles.partEditPrice}>
              <label htmlFor={id}>Unit price</label>
              <div className={`${priceStyles.amountControl} ${styles.partEditPriceControl}`}>
                <VatPriceInput id={id} valueExVat={value.price} included={value.priceIncluded} vatRate={0.15} onValueChange={price=>onChange({...value,price})}
                  placeholder="Price on request" aria-label={adding ? "Unit price 1" : `Unit price, ${value.priceIncluded ? "including" : "excluding"} VAT`}/>
                <PricingVatToggle label="Unit price VAT basis" included={value.priceIncluded} onChange={priceIncluded=>onChange({...value,priceIncluded})}/>
              </div>
            </div>}
          </>}
        </div>
      </div>
      {feedback}
      <footer className={`${styles.actions} ${styles.partEditFooter} ${styles.itemFooter}`}>
        <div className={styles.detailFooterAction}>
          <button type="button" disabled={busy} onClick={()=>setManage(true)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" strokeWidth="2" fill="none"><path d="M2 7h5m4 0h11M2 17h11m4 0h5"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>
            Manage fields
          </button>
          {more && <AddPartField fields={value.extraFields} onAdd={field=>{
            onChange({...value,extraFields:[...value.extraFields,field]});
            setHidden(hidden.filter(key=>key!=="detail:"+field.id));
            if (field.id==="condition") setMore(false);
            else requestAnimationFrame(()=>body.current?.querySelectorAll("input").forEach(input=>{
              if(input.getAttribute("aria-label")===field.label) input.focus();
            }));
          }}/>}
        </div>
        <button type="button" disabled={busy} onClick={more ? ()=>setMore(false) : onBack}>{more?"Back":backLabel}</button>
        <button type="submit" disabled={busy} className={styles.primary}>{busy?"Saving…":more?submitLabel:"Continue"}</button>
      </footer>
    </form>
    {manage && <FieldManager fields={value.extraFields} hidden={hidden} onClose={()=>setManage(false)} onApply={(ids,added)=>{
      if(added.length){
        onChange({...value,extraFields:[...value.extraFields,...added]});
        const last=added[added.length-1];
        if(!ids.includes("detail:"+last.id)) setMore(last.id!=="condition" && last.label.toLowerCase()!=="condition");
      }
      setHidden(ids);setManage(false);
    }}/>}
  </>;
}

export default function PartEditDialog<T extends PartEditValue>({onClose,...props}:Props<T> & {onClose:()=>void}) {
  const stock=useStockList();
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const opener=document.activeElement as HTMLElement|null;const node=dialog.current;node?.showModal();return()=>{node?.close();if(opener?.isConnected)opener.focus();};},[]);
  return createPortal(<dialog ref={dialog} className={`${styles.modal} ${styles.sheetToolDialog} ${styles.partEditorModal} ${styles.sharedPartEditor}`} role="dialog" aria-modal="true" aria-label={stock?"Edit item":"Edit part"} onCancel={e=>{e.preventDefault();if(!props.busy)onClose();}}>
    <div className={styles.closeWrap}><ShareModalCloseButton onClick={onClose} disabled={props.busy}/></div>
    <PartEditor {...props}/>
  </dialog>,document.body);
}
