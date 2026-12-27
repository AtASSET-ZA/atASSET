'use client';

import AtAssetSelect from '../AdminSelect';
import ui from '../AssetPaperworkFields.module.css';

export type AssetVatBasis = 'Excluding VAT' | 'Including VAT';

export function shortVatBasis(basis: string) {
  if (basis === 'Including VAT') return 'Incl. VAT';
  if (basis === 'Excluding VAT') return 'Excl. VAT';
  if (basis === 'No VAT') return 'No VAT';
  if (basis === 'Unknown') return 'VAT to confirm';
  return 'Choose VAT';
}

export function TermsSwitch({label,checked,caption,onChange,disabled,description,large}:{
  label:string; checked:boolean; caption:string; description?:string; large?:boolean; onChange:(checked:boolean)=>void; disabled?:boolean;
}) {
  return <button type="button" role="switch" className={ui.termsSwitch} data-size={large ? 'large' : undefined} aria-label={label}
    title={description} aria-description={description} aria-keyshortcuts={description ? 'ArrowDown Shift+F10' : undefined}
    aria-checked={checked} disabled={disabled} onKeyDown={event=>{if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();}}
    onClick={event=>{event.stopPropagation(); onChange(!checked);}}>
    <span aria-hidden="true" className={ui.switchTrack}/>{caption}
  </button>;
}

export function VatSwitch({label,value,onChange,disabled,large}:{
  label:string; value:AssetVatBasis; large?:boolean; onChange:(basis:AssetVatBasis)=>void; disabled?:boolean;
}) {
  return <TermsSwitch label={label} checked={value==='Including VAT'} caption={shortVatBasis(value)}
    large={large} disabled={disabled} onChange={included=>onChange(included ? 'Including VAT' : 'Excluding VAT')}/>;
}

// A document can explicitly record a special basis or leave the basis unset.
export function RecordedVatBasis({label,value,onChange,disabled,allowSpecial=true}: {
  label:string; value:string; onChange:(basis:string)=>void; disabled?:boolean; allowSpecial?:boolean;
}) {
  const binary = value === 'Including VAT' || value === 'Excluding VAT';
  return <div className={ui.recordedVatBasis}>
    {binary && <VatSwitch label={label} value={value} onChange={onChange} disabled={disabled}/>}
    {(!binary || allowSpecial) && <AtAssetSelect aria-label={label+' options'} disabled={disabled}
      value={binary ? 'more' : value} onChange={event=>onChange(event.target.value)}>
      {binary && <option value="more" disabled>More…</option>}
      <option value="">Choose VAT</option>
      <option>Excluding VAT</option>
      <option>Including VAT</option>
      {allowSpecial && <option>No VAT</option>}
      {allowSpecial && <option>Unknown</option>}
    </AtAssetSelect>}
  </div>;
}

export default VatSwitch;
