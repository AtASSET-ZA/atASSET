'use client';
import StudioIcon from './StudioIcon';
import { amountIncludingVat } from '../lib/pricing-vat';
import PricingVatToggle from './PricingVatToggle';
import { useState } from 'react';
import GroupedCurrencyInput, { parseCurrencyInput } from './GroupedCurrencyInput';
import styles from './MarketplacePriceInput.module.css';

export default function MarketplacePriceInput({ compact, showVatToggle = true, cue, value, onChange, disabled = false, vatIncluded, noVat=false, onVatIncludedChange }: {
  compact?: boolean; showVatToggle?: boolean; cue?: string; value: string; onChange: (value: string) => void; disabled?: boolean; vatIncluded?: boolean; noVat?:boolean; onVatIncludedChange?: (included: boolean) => void;
}) {
  const [localIncluded, setLocalIncluded] = useState(false);
  const included = !noVat && (vatIncluded ?? localIncluded);
  const setIncluded = (next: boolean) => { setLocalIncluded(next); onVatIncludedChange?.(next); };
  const [entry, setEntry] = useState<{ canonical: string; text: string; included: boolean } | null>(null);
  const amount = parseCurrencyInput(value);
  const displayed = entry?.canonical === value && entry.included === included ? entry.text
    : amount === null ? '' : String(Math.round(amount * (included ? 1.15 : 1) * 100) / 100);
  return <div className={styles.field} data-compact={compact}>
    <strong>{compact && <StudioIcon name="price"/>}Asking price</strong>
    <div className={styles.priceRow} data-cue={cue}>
      <label className={styles.input} data-value-input-surface><span aria-hidden="true">R</span><GroupedCurrencyInput className={styles.amount} value={displayed} disabled={disabled} aria-label={noVat ? 'Asking price, no VAT' : `Asking price ${included ? 'including' : 'excluding'} VAT`} placeholder="0" onValueChange={text => {
        const parsed = parseCurrencyInput(text);
        const canonical = parsed === null ? '' : String(Math.round(parsed / (included ? 1.15 : 1) * 100) / 100);
        setEntry({ canonical, text, included }); onChange(canonical);
      }} /></label>
      {noVat ? <span>No VAT</span> : !showVatToggle ? <span>{included ? 'Incl. VAT' : 'Excl. VAT'}</span> : <PricingVatToggle label="Asking price VAT basis" included={included} disabled={disabled} onChange={next=>{setIncluded(next);setEntry(null);}}/>}
    </div>
    <p>{compact && !noVat && amount !== null ? `R ${amount.toLocaleString('en-ZA')} excl. VAT · R ${amountIncludingVat(amount).toLocaleString('en-ZA',{maximumFractionDigits:2})} incl. VAT` : noVat ? 'No VAT applies to this advert.' : included ? 'Includes 15% VAT. The excluding-VAT price is calculated automatically.' : 'Excludes VAT. Buyers can also view the price including 15% VAT.'}</p>
  </div>;
}
