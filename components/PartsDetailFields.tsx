"use client";
import {useStockList} from "./ListTypeContext";
import PartsStep from "./PartsStep";
import { StepFeedback } from "./asset-register/useAssetFlowTransition";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ShareModalCloseButton from "./asset-register/ShareModalCloseButton";
import { PART_DETAIL_PRESETS, validatePartFields, type PartDetailField } from "../lib/parts-network-csv";
import styles from "../app/dealer/parts/parts.module.css";

export function DetailIcon({kind}:{kind:string}) {
  const paths: Record<string,string> = {
    lock:"M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
    shared:"M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 3a4 4 0 0 1 0 8M17 14a5 5 0 0 1 5 5v2",
    description:"M4 6h16M4 12h16M4 18h10",
    quantity:"M8 3 6 21M18 3l-2 18M3 8h18M2 16h18",
    brand:"M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5",
    price:"M4 5h16v14H4V5Zm8 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM7 12h.01M17 12h.01",
    partNumber:"M4 4v16M8 4v16M12 4v16M17 4v16M20 4v16",
    alternative:"M4 7h14l-3-3m3 13H4l3 3M18 7l-3 3M4 17l3-3",
    compatibility:"M9 7H6a4 4 0 0 0 0 8h3m6-8h3a4 4 0 0 1 0 8h-3M7 11h10",
    condition:"m4 12 5 5L20 6",
    type:"M3 5h8l10 10-7 7L3 11V5Zm4 3h.01",
    notes:"M6 3h12v18H6V3Zm3 5h6m-6 4h6m-6 4h4",
    location:"M4 4h16v16H4V4Zm0 8h16M12 4v16",
    edit:"m16 3 5 5-12 12-6 1 1-6L16 3Zm-1 1 5 5",
    delete:"M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
    calendar:"M4 5h16v16H4zM4 10h16M8 3v4m8-4v4",
    gauge:"M4 18a9 9 0 1 1 16 0H4Zm8-5 4-4m-4 4h.01",
    ruler:"m3 16 13-13 5 5L8 21l-5-5Zm4-4 3 3m0-6 2 2m1-5 3 3",
    custom:"M12 4v16M4 12h16",
    addColumn:"M3 4h10v16H3V4Zm5 0v16M18 8v8m-4-4h8",
    columns:"M3 4h18v16H3V4Zm6 0v16m6-16v16",
    undo:"m9 5-5 5 5 5M4 10h10a5 5 0 0 1 0 10h-3",
    restore:"M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2",
  };
  return <span className={styles.detailIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind] || paths.custom}/></svg></span>;
}

export function detailPresets(stock:boolean):PartDetailField[] {
  if (!stock) return PART_DETAIL_PRESETS;
  return PART_DETAIL_PRESETS.map(f=>{
    switch(f.id) {
      case "alternative": return {...f,id:"stock-alternative",label:"Alternative stock code"};
      case "compatibility": return {...f,id:"category",label:"Category"};
      case "type": return {...f,id:"item-type",label:"Item type"};
      default: return f;
    }
  });
}

export const pickerStyle = [styles.detailPicker,styles.marketplaceChoiceModal,styles.columnPicker].join(" ");

export function AddPartField({fields,onAdd}:{fields:PartDetailField[];onAdd:(field:PartDetailField)=>void}) {
  const [open,setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if (!open) return;
    const el=dialog.current!;
    const opener=document.activeElement as HTMLElement;
    el.showModal();
    return ()=>{el.close();opener?.focus({preventScroll:true});};
  },[open]);
  return <>
    <button type="button" disabled={fields.length>=12} onClick={()=>setOpen(true)}>+ Add field</button>
    {open && createPortal(<dialog ref={dialog} className={`${styles.modal} ${styles.sheetToolDialog} ${pickerStyle}`}
      aria-label="Add field" onCancel={e=>{e.preventDefault();setOpen(false);}}>
      <FieldPicker fields={fields} onClose={()=>setOpen(false)} onAdd={f=>{onAdd(f);setOpen(false);}}>
        <ShareModalCloseButton aria-label="Close add field" onClick={()=>setOpen(false)}/>
      </FieldPicker>
    </dialog>,document.body)}
  </>;
}

export function FieldPicker({fields,onAdd,onClose,column=false,children}:{
  fields:PartDetailField[];onAdd:(field:PartDetailField)=>void;onClose:()=>void;column?:boolean;children?:ReactNode;
}) {
  const stock=useStockList();
  const noun=column?"column":"field";
  const title="Add "+noun;
  const [choice,choose]=useState<PartDetailField>();
  const [name,setName]=useState("");
  const [privateField,setPrivate]=useState(true);
  const [error,setError]=useState("");
  const examples:Record<string,string>={
    alternative:"Cross-reference code",compatibility:"Compatible asset models",type:"Genuine or aftermarket",
    "stock-alternative":"Another code for this item",category:"Group similar items","item-type":"Product or material type",
    condition:"New, used or reconditioned",notes:"Additional information",location:"Storage location · Private",
    custom:`Choose your own ${noun} name`
  };
  const icons:Record<string,string>={"stock-alternative":"alternative",category:"brand","item-type":"type"};
  const custom=choice?.id==="custom";
  const subtitle=choice ? (custom ? `Name your ${noun} and choose who can see it.` : `Choose who can see this ${noun}.`)
    : `Choose a ${noun} for your ${stock?"stocklist":"parts list"}.`;
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(!custom) heading.current?.focus({preventScroll:true});},[choice,custom]);
  function add(){
    if(!choice)return;
    const f={id:custom?"custom-"+crypto.randomUUID():choice.id,label:custom?name.trim():choice.label,private:privateField};
    try {
      if(stock && f.label.toLowerCase()==="stock code") throw new Error("Stock code already exists.");
      validatePartFields([...fields,f]);
      onAdd(f);
    }catch(e){setError((e as Error).message);}
  }
  return <>
    <header className={styles.sheetToolHeader}>
      <div><h2 tabIndex={-1} ref={heading}>{title}</h2><p>{subtitle}</p></div>
      <PartsStep step={choice?2:1} label={title}/>
      {children ?? <ShareModalCloseButton aria-label={"Close add "+noun} onClick={onClose}/>}
    </header>
    {choice && <StepFeedback label="Field settings…"/>}
    <div key={choice?.id} className={styles.sheetToolBody}>
      {!choice ? <div className={styles.detailPickerChoices}>
        {[...detailPresets(stock),{id:"custom",label:"Custom "+noun,private:true}].map(f=>{
          const used=f.id!=="custom" && fields.some(old=>old.id===f.id || old.label.toLowerCase()===f.label.toLowerCase());
          return <button type="button" key={f.id} data-detail={f.id} disabled={used} title={used?"Already added":undefined}
            onClick={()=>{choose(f);setPrivate(f.private);setError("");}}>
            <DetailIcon kind={icons[f.id] || f.id}/><span><strong>{f.label}</strong><small>{examples[f.id]}</small></span>
          </button>;
        })}
      </div> : <div className={styles.detailFieldSettings}>
        <label>{column?"Column":"Field"} name
          <input autoFocus={custom} readOnly={!custom} aria-label={custom?"Custom "+noun+" name":noun+" name"}
            maxLength={60} value={custom?name:choice.label} placeholder="e.g. Dimensions" onChange={e=>setName(e.target.value)}/>
        </label>
        <fieldset className={styles.audience}><legend>Who can see this {noun}?</legend>
          <div>{[true,false].map(priv=><button key={String(priv)} type="button" aria-pressed={priv===privateField} onClick={()=>setPrivate(priv)}>
            <DetailIcon kind={priv?"lock":"shared"}/>
            <span><strong>{priv?"Private":"Shared"}</strong><small>{priv?`Only your business can see this ${noun}.`:`Recipients with access can see this ${noun} and include it in permitted downloads.`}</small></span>
            {priv===privateField && <i aria-hidden="true">✓</i>}
          </button>)}</div>
        </fieldset>
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>}
    </div>
    {choice && <footer className={styles.sheetToolFooter}>
      <button type="button" onClick={()=>choose(undefined)}>Back</button>
      <button type="button" className={styles.primary} disabled={custom&&!name.trim()} onClick={add}>{title}</button>
    </footer>}
  </>;
}
