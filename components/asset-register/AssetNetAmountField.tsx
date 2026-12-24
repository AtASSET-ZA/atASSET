'use client';

import {useId, useState, type ReactNode} from 'react';
import {pricingInputExVat, pricingVatAmount} from '../../lib/pricing-vat';
import {purchaseExVat, purchaseInclVat} from '../../lib/accounting-paperwork';
import GroupedCurrencyInput from '../GroupedCurrencyInput';
import {VatSwitch, type AssetVatBasis} from './AssetVatPicker';
import layout from '../../app/asset-register/asset-update-refinements.module.css';

import ui from '../AssetPaperworkFields.module.css';

type CurrencyProps = {
  value:string; onChange:(net:string)=>void; basis:AssetVatBasis; wholeRand?:boolean;
  id?:string; required?:boolean; autoFocus?:boolean; disabled?:boolean; placeholder?:string; 'aria-label'?:string;
  recordedGross?:string; onGrossEntry?:(gross:string)=>void;
};

export function NetCurrencyInput({value,onChange,basis,wholeRand=false,recordedGross,onGrossEntry,...input}:CurrencyProps) {
  const [entry,setEntry] = useState<{net:string; basis:AssetVatBasis; text:string}>();
  const net = value.replace(/\s/g,'');
  const included = basis === 'Including VAT';
  const formatted = included && net ? (wholeRand ? String(pricingVatAmount(Number(net),true)) : purchaseInclVat(net,recordedGross)) : net;
  return <GroupedCurrencyInput {...input} value={entry?.net===net && entry.basis===basis ? entry.text : formatted} maxLength={22}
    onValueChange={text=>{
      const number = text.replace(/\.$/,'');
      const next = wholeRand && number
        ? String(Math.round(pricingInputExVat(Number(number),included)))
        : included ? purchaseExVat(number) : number;
      setEntry({net:next,basis,text});
      onGrossEntry?.(included ? number : '');
      onChange(next);
    }}/>;
}

// Only editing the input changes the stored net amount.
export default function AssetNetAmountField({label,optionalBadge,value,onChange,className,disabled,required,autoFocus,inlineVat=false,initialInclusive=false,placeholder,wholeRand=false,basis:controlledBasis,onBasisChange,onGrossEntry}: {
  label: string; optionalBadge?: ReactNode; value: string; onChange: (net: string) => void; className: string; disabled?: boolean; required?:boolean; autoFocus?:boolean; wholeRand?: boolean; explainBasis?: boolean; inlineVat?:boolean;initialInclusive?:boolean; placeholder?:string;
  basis?:AssetVatBasis; onBasisChange?:(basis:AssetVatBasis)=>void; onGrossEntry?:(gross:string)=>void;
}) {
  const id = useId();
  const [localBasis,setLocalBasis] = useState<AssetVatBasis>(initialInclusive ? 'Including VAT' : 'Excluding VAT');
  const basis=controlledBasis ?? localBasis;
  return <div className={`${className} ${layout.vatValueField}`}>
    <label htmlFor={id}>{label}{optionalBadge}</label>
    <div className={inlineVat ? ui.loanRow : layout.vatValueRow}>
      <div className={inlineVat ? ui.loanAmount : layout.currencyControl}><span aria-hidden="true">R</span>
        <NetCurrencyInput id={id} required={required} autoFocus={autoFocus} value={value} basis={basis} wholeRand={wholeRand} disabled={disabled}
          placeholder={placeholder ?? (required ? 'Enter amount' : 'Optional')} onChange={onChange} onGrossEntry={onGrossEntry}/>
      </div>
      <VatSwitch label={label+' VAT'} value={basis} disabled={disabled} onChange={onBasisChange ?? setLocalBasis}/>
    </div>
  </div>;
}
