'use client';
import type {ReactNode} from 'react';
import {financeCardMoney} from '../../lib/finance-summary';
import PricingVatToggle from '../PricingVatToggle';
import CardVatToggle from '../CardVatToggle';
import {formatAssetCardPrice} from '../../lib/pricing-vat';
import asset from '../../app/asset-register/page.module.css';
import leads from '../../app/leads/page.module.css';
import styles from './SharedCardValue.module.css';
export default function SharedCardValue({value,included,onToggle,onOpen,finance=false,register=false,label='Asset value',emptyValue,allowVat=false,recorded}:{recorded?:{amount:string;edit?:{label:string;onClick:(button:HTMLButtonElement)=>void}};register?:boolean;finance?:boolean;label?:string;emptyValue?:ReactNode;allowVat?:boolean;value:number|null;included:boolean;onToggle:()=>void;onOpen?:()=>void}) {
 const edit=recorded?.edit;
 return <div role={finance ? "group" : undefined} aria-label={finance ? label : undefined} className={`${asset.valueBlock} ${leads.leadValueBlock} ${styles.value} ${finance ? styles.financePrice : ''}`}>
  <div className={asset.assetValueVatDisplay}><div className={`${asset.assetValueVatText} ${finance ? styles.financeColumns : ''}`}>
   <div className={`${asset.assetValueVatAmountRow} ${finance ? styles.financeAmount : ''}`}>
    {edit ? <button type="button" className={styles.editAmount} aria-label={edit.label} onClick={event=>edit.onClick(event.currentTarget)}>
      <strong>{recorded?.amount}</strong>
    </button> : <strong role={onOpen?'button':undefined} tabIndex={onOpen?0:undefined} aria-label={onOpen?'Change current value':undefined} onClick={onOpen} onKeyDown={e=>{if(onOpen&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onOpen();}}}>{value==null ? recorded?.amount ?? emptyValue ?? 'Not saved' : finance ? financeCardMoney(value,'excl. VAT',included).value.replace(/\.\d$/, cents => cents+'0') : formatAssetCardPrice(value,included)}</strong>}
    {(value!=null || allowVat) && (register ? <CardVatToggle included={included} onToggle={onToggle}/> :
      <PricingVatToggle label="Include VAT in card value" included={included} onChange={onToggle}/>)}
   </div>
   {register && (value!=null || finance) && <span className={recorded ? styles.recordedCaption : undefined}>{finance && label}{value!=null && <>{finance && ' · '}{included ? 'Incl. VAT' : 'Excl. VAT'}</>}</span>}
   {finance && !register && <span>{label}</span>}
  </div></div>
 </div>;
}
