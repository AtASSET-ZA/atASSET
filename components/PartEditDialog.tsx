"use client";
import { useStockList } from './ListTypeContext';
import PricingVatToggle from './PricingVatToggle';
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ShareModalCloseButton from "./asset-register/ShareModalCloseButton";
import { AddPartField } from "./PartsDetailFields";
import type { PartDetailField } from "../lib/parts-network-csv";
import VatPriceInput from "./VatPriceInput";
import priceStyles from "./asset-register/AssetDisposal.module.css";
import styles from "../app/dealer/parts/parts.module.css";

const fieldsPerSlide = 6;

export type PartEditValue = {partNumber:string;brand:string;description:string;quantity:string;price:string;priceIncluded:boolean;extraFields:PartDetailField[];details:Record<string,string>};
export default function PartEditDialog<T extends PartEditValue>({value,onChange,onSave,onClose,onBack,subtitle,busy=false,feedback,backLabel="Cancel",submitLabel="Save changes"}:{
 value:T;onChange:(value:T)=>void;onSave:()=>void;onClose:()=>void;onBack:()=>void;subtitle?:string;busy?:boolean;feedback?:ReactNode;backLabel?:string;submitLabel?:string;
}) {
  const isStock = useStockList();
 const dialog=useRef<HTMLDialogElement>(null);
 const id=useId();
 const [page,setPage]=useState(0);
 const [removed,setRemoved]=useState<string[]>([]);
 const [menu,setMenu]=useState<string|null>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const fields=value.extraFields.filter(f=>!removed.includes(f.id));
 const last=Math.max(1,Math.ceil(fields.length/fieldsPerSlide));
 const start=(page-1)*fieldsPerSlide;

 function goTo(next:number) {
   setMenu(null);
   setPage(next);
 }
 useEffect(()=>{
   if (heading.current) {
     heading.current.parentElement!.scrollTop=0;
     heading.current.focus({preventScroll:true});
   }
 },[page]);

 function addField(field:PartDetailField) {
   const extraFields=value.extraFields.some(f=>f.id===field.id) ? value.extraFields : [...value.extraFields,field];
   const visible=extraFields.filter(f=>f.id===field.id || !removed.includes(f.id));
   setRemoved(removed.filter(id=>id!==field.id));
   onChange({...value,extraFields});
   goTo(1+Math.floor(visible.findIndex(f=>f.id===field.id)/fieldsPerSlide));
 }
 function removeField(key:string) {
   setRemoved([...removed,key]);
   onChange({...value,details:{...value.details,[key]:""}});
   goTo(page>1 && fields.length===start+1 ? page-1 : page);
 }
 useEffect(()=>{const opener=document.activeElement as HTMLElement|null; const node=dialog.current;node?.showModal();return()=>{node?.close();if(opener?.isConnected)opener.focus();};},[]);
 return createPortal(<dialog ref={dialog} className={`${styles.modal} ${styles.sheetToolDialog} ${styles.partEditorModal} ${styles.sharedPartEditor}`} role="dialog" aria-modal="true" aria-label={isStock ? "Edit item" : "Edit part"} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
   <div className={styles.closeWrap}><ShareModalCloseButton onClick={onClose} disabled={busy}/></div>
   <header className={styles.dialogHeader}><h2>{isStock ? "Edit item" : "Edit part"}</h2>{subtitle && <p>{subtitle}</p>}</header>
   <form className={styles.partEditorForm} onSubmit={e=>{
     e.preventDefault();
     if (!busy) onSave();
   }}>
     <div className={styles.partEditorBody} key={page}>
       <h3 className={styles.editSlideTitle} ref={heading} tabIndex={-1}>
         {page===0 ? (isStock ? "Item details" : "Part details") : "Additional details"}
         <span>{page+1} of {last+1}</span>
       </h3>
       {page===0 ? <div className={styles.partEditFields}>
         <label>{isStock ? "Stock code" : "Part number"}<input required pattern=".*\S.*" maxLength={100} aria-label={isStock ? "Stock code" : "Part number"} value={value.partNumber} onChange={e=>onChange({...value,partNumber:e.target.value})}/></label>
         <label>Brand<input placeholder="Optional" maxLength={100} aria-label="Brand" value={value.brand} onChange={e=>onChange({...value,brand:e.target.value})}/></label>
         <label className={styles.partEditDescription}>Description<input placeholder="Optional" maxLength={500} aria-label="Description" value={value.description} onChange={e=>onChange({...value,description:e.target.value})}/></label>
         <label>Quantity<input placeholder="Optional" type="number" min="0" max="999999999" step="1" aria-label="Quantity" value={value.quantity} onChange={e=>onChange({...value,quantity:e.target.value})} aria-describedby={`${id}-quantity-hint`}/>
           <small id={`${id}-quantity-hint`}>Leave blank to keep the current quantity.</small>
         </label>
         <div className={styles.partEditPrice}>
           <label htmlFor={`${id}-price`}>Unit price</label>
           <div className={`${priceStyles.amountControl} ${styles.partEditPriceControl}`}>
             <VatPriceInput id={`${id}-price`} valueExVat={value.price} included={value.priceIncluded} vatRate={0.15} onValueChange={price=>onChange({...value,price})} placeholder="Optional" aria-label={`Unit price, ${value.priceIncluded ? "including" : "excluding"} VAT`} />
             <PricingVatToggle label="Unit price VAT basis" included={value.priceIncluded} onChange={priceIncluded=>onChange({...value,priceIncluded})}/>
           </div>
           <small>Leave blank for price on request.</small>
         </div>
       </div> : <div className={styles.partEditFields}>
         {!fields.length && <p className={styles.partEditDescription}>{isStock ? "Select + Add detail to include more information about this item." : "Select + Add detail to include more information about this part."}</p>}
         {fields.slice(start,start+fieldsPerSlide).map(f=><div key={f.id} className={styles.editDetail}>
           <label htmlFor={`${id}-detail-${f.id}`}>{f.label}{f.private && " (Private)"}</label>
           <div className={styles.partInputBar} onBlur={e=>{
             if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null);
           }} onKeyDown={e=>{
             if (e.key==="Escape" && menu===f.id) {
               e.preventDefault();
               setMenu(null);
               e.currentTarget.querySelector("button")?.focus();
             }
           }}>
             <input id={`${id}-detail-${f.id}`} aria-label={f.label} placeholder="Optional" maxLength={500}
               value={value.details[f.id] || ""} onFocus={()=>setMenu(null)}
               onChange={e=>onChange({...value,details:{...value.details,[f.id]:e.target.value}})}/>
             <button type="button" aria-label={`Options for ${f.label}`} aria-expanded={menu===f.id}
               onClick={()=>setMenu(menu===f.id ? null : f.id)}>•••</button>
             {menu===f.id && <button type="button" className={styles.removeDetail} aria-label={`Remove ${f.label} ${isStock ? "from this item" : "from this part"}`}
               onClick={()=>removeField(f.id)}>{isStock ? "Remove from this item" : "Remove from this part"}</button>}
           </div>
         </div>)}
       </div>}
     </div>
     {feedback}
     <footer className={`${styles.actions} ${styles.partEditFooter}`}>
       {page>0 && <div className={styles.detailFooterAction}>
         <AddPartField restorableFields={value.extraFields.filter(f=>removed.includes(f.id))} fields={fields} onAdd={addField}/>
       </div>}
       <button type="button" disabled={busy} onClick={page ? ()=>goTo(page-1) : onBack}>{page ? "Back" : backLabel}</button>
       {(page===0 || page===last) && <button key="save" className={page===last ? styles.primary : styles.editQuickSave} disabled={busy} type="submit">{busy ? "Saving…" : submitLabel}</button>}
       {page<last && <button key="next" type="button" className={styles.primary} disabled={busy} onClick={e=>{
         if(e.currentTarget.form?.reportValidity()) goTo(page+1);
       }}>Next</button>}
     </footer>
   </form>
 </dialog>,document.body);
}
