'use client';

import { createPortal } from 'react-dom';
import ShareModalCloseButton from './asset-register/ShareModalCloseButton';
import { ListTypeContext } from './ListTypeContext';
import { useContext, useEffect, useRef, useState } from 'react';
import type { StockChoices, StockFilters } from '../lib/parts-network-search';
import AtAssetSelect from './AdminSelect';
import styles from '../app/dealer/parts/parts.module.css';

export const defaultStockFilters: StockFilters = {
  minPrice:'', maxPrice:'', priceMode:'', priceBasis:'excl', detailFilters:'',
  brand: '', condition: '', availability: '', sort: '', direction: 'asc',
};

export function useStockControls(resetPage?: () => void) {
  const [filters, setFilters] = useState(defaultStockFilters);
  const [open, setOpen] = useState(false);
  const details: Record<string,string> = JSON.parse(filters.detailFilters || '{}');
  const active = [filters.brand, filters.condition, filters.availability, filters.priceMode, ...Object.values(details)].filter(Boolean);
  function changeVat(included:boolean) {
    if (filters.priceMode==='range') update({priceBasis:included?'incl':'excl'});
  }
  function update(changes: Partial<StockFilters>) {
    resetPage?.();
    setFilters(previous => ({...previous, ...changes}));
  }
  const button = (
    <button type="button" className={styles.filterToggle} data-active={active.length>0} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 7h5m4 0h9M3 17h11m4 0h3"/><circle cx="10" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>
      </svg>
      Filters{active.length ? ` (${active.length})` : ''}
    </button>
  );
  return { filters, open, active, update, button, changeVat, close: () => setOpen(false), clear: () => update(defaultStockFilters) };
}

type Controls = ReturnType<typeof useStockControls>;
type Sort = StockFilters['sort'];
function useColumnLabels() {
  const type = useContext(ListTypeContext);
  return {
  part: type === 'stock' ? 'Stock code' : type === 'mixed' ? 'Number / code' : 'Part number', description: 'Description', brand: 'Brand', quantity: 'Quantity',
  price: 'Unit price', dealer: 'Dealer or supplier', updated: 'Last updated', list: 'List',
  };
}

function priceLabel({priceMode,minPrice,maxPrice}:StockFilters) {
  if (priceMode==='request') return 'Price on request';
  if (minPrice && maxPrice) return `R ${minPrice} – R ${maxPrice}`;
  if (minPrice) return `From R ${minPrice}`;
  if (maxPrice) return `Up to R ${maxPrice}`;
  return 'Price';
}

export function stockFilterSummary(filters:StockFilters) {
  return [filters.brand,filters.condition,filters.availability==='in'?'In stock':filters.availability==='out'?'Out of stock':'',
    filters.priceMode && priceLabel(filters),
    ...Object.entries(JSON.parse(filters.detailFilters || '{}')).map(([label,value])=>`${label}: ${value}`)].filter(Boolean).join(' · ');
}

type PanelProps = {
  controls: Controls; choices?: Partial<StockChoices>; vat:boolean; own?: boolean; multi?: boolean; lookup?: boolean;
};

export function StockFilterPanel(props: PanelProps) {
  return props.controls.open ? createPortal(<StockFilterDialog {...props}/>, document.body) : null;
}

function StockFilterDialog({controls, choices, vat, own, multi, lookup}: PanelProps) {
  const labels = useColumnLabels();
  const noun = useContext(ListTypeContext) === "parts" ? "parts" : "items";
  const dialog = useRef<HTMLDialogElement>(null);
  const [filters, setDraft] = useState(controls.filters);
  const [error,setError] = useState('');
  const details: Record<string,string> = JSON.parse(filters.detailFilters || '{}');
  const request = filters.priceMode === 'request';

  useEffect(() => {
    const node = dialog.current;
    const opener = document.activeElement;
    node?.showModal();
    return () => {
      node?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    };
  }, []);

  function update(changes: Partial<StockFilters>) {
    setDraft(previous => ({...previous, ...changes}));
    setError('');
  }
  function apply() {
    const [minPrice,maxPrice] = request ? ['',''] : [filters.minPrice,filters.maxPrice].map(v=>v.trim().replace(',','.'));
    if ([minPrice,maxPrice].some(v=>v && !/^\d{1,15}(?:\.\d{1,2})?$/.test(v))) {
      setError('Enter a positive amount or zero, with up to two decimal places.');
      return;
    }
    if (minPrice && maxPrice && Number(minPrice)>Number(maxPrice)) {
      setError('Minimum price cannot exceed maximum price.');
      return;
    }
    controls.update({...filters, minPrice, maxPrice, priceMode:request?'request':minPrice||maxPrice?'range':'', priceBasis:vat?'incl':'excl'});
    controls.close();
  }

  const extra = new Map(choices?.detailChoices?.map(f=>[f.label,f.values]));
  for (const label of Object.keys(details)) if (!extra.has(label)) extra.set(label,[]);
  function select(name:string,values:string[]|undefined,value:string,change:(value:string)=>void) {
    const options = [...new Set([...(values || []),value].filter(Boolean))];
    if (!value && options.length<2) return null;
    return <div key={name}>{name}<AtAssetSelect compact aria-label={name} value={value}
      onChange={event=>change(event.target.value)}>
      <option value="">Any</option>
      {options.map(option=><option value={option} key={option}>{option}</option>)}
    </AtAssetSelect></div>;
  }
  return <dialog ref={dialog} aria-label={`Filter and sort ${noun}`}
    className={`${styles.modal} ${styles.sheetToolDialog} ${styles.stockFilters}`}
    onCancel={event => {event.preventDefault(); controls.close();}}>
    <header className={styles.sheetToolHeader}>
      <h2>Filter and sort {noun}</h2>
      <ShareModalCloseButton onClick={controls.close}/>
    </header>
    <form onSubmit={event => {event.preventDefault(); apply();}}>
      <div className={styles.sheetToolBody}>
        <div className={styles.filterGrid}>
          {select('Brand',choices?.brands,filters.brand,brand=>update({brand}))}
          {select('Condition',choices?.conditions,filters.condition,condition=>update({condition}))}
          {(own || lookup) && <div>Availability
            <AtAssetSelect compact aria-label="Availability" value={filters.availability}
              onChange={event => update({availability:event.target.value as StockFilters['availability']})}>
              <option value="">All stock</option>
              <option value="in">In stock</option>
              <option value="out">Out of stock</option>
            </AtAssetSelect>
          </div>}
          <div>Sort by
            <AtAssetSelect compact aria-label={`Sort ${noun}`} value={filters.sort ? filters.sort + '-' + filters.direction : ''}
              onChange={event => {
                const [sort, direction] = event.target.value.split('-');
                update({sort:sort as Sort, direction:direction === 'desc' ? 'desc' : 'asc'});
              }}>
              <option value="">Best match</option>
              {Object.entries(labels).filter(([key]) => key === 'list' ? lookup : key === 'dealer' ? multi || lookup : key !== 'updated' || multi)
                .flatMap(([key, label]) => ['asc','desc'].map(direction => {
                  const asc=direction==='asc';
                  const order=key==='quantity'||key==='price' ? (asc?'lowest first':'highest first') :
                    key==='updated' ? (asc?'oldest first':'newest first') : (asc?'A–Z':'Z–A');
                  return <option key={key+direction} value={key+'-'+direction}>{label} · {order}</option>;
                }))}
            </AtAssetSelect>
          </div>
        </div>
        <section className={styles.filterPrice}>
          <strong>Unit price ({vat?'incl.':'excl.'} VAT)</strong>
          <div className={styles.filterGrid}>
            <label>Minimum (R)<input inputMode="decimal" disabled={request} placeholder="Any"
              value={request?'':filters.minPrice} onChange={event=>update({minPrice:event.target.value})}/></label>
            <label>Maximum (R)<input inputMode="decimal" disabled={request} placeholder="Any"
              value={request?'':filters.maxPrice} onChange={event=>update({maxPrice:event.target.value})}/></label>
          </div>
          {error && <span role="alert" className={styles.error}>{error}</span>}
          <label><input type="checkbox" checked={request}
            onChange={event=>update({priceMode:event.target.checked?'request':''})}/>Price on request</label>
        </section>
        {extra.size>0 && <div className={styles.filterGrid}>
          {[...extra].map(([label,values])=>select(label,values,Object.hasOwn(details,label)?details[label]:'',value=>{
            const next={...details,[label]:value};
            if (!value) delete next[label];
            update({detailFilters:Object.keys(next).length?JSON.stringify(next):''});
          }))}
        </div>}
      </div>
      <footer className={styles.sheetToolFooter}>
        <button type="button" onClick={()=>update(defaultStockFilters)}>Clear filters</button>
        <button type="button" onClick={controls.close}>Cancel</button>
        <button type="submit" className={styles.primary}>Apply filters</button>
      </footer>
    </form>
  </dialog>;
}

export function StockHeadings({ controls, showBrand = true, multi = false, lookup = false }: {
  controls: Controls; showBrand?: boolean; multi?: boolean; lookup?: boolean;
}) {
  const labels = useColumnLabels();
  const { filters } = controls;
  function heading(key: keyof typeof labels, className: string) {
    const sorted = filters.sort === key;
    return <th className={className} scope="col"
      aria-sort={sorted ? (filters.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
      {labels[key]}
    </th>;
  }
  return <>
    {heading('part', styles.partNumberColumn)}
    {heading('description', styles.descriptionColumn)}
    {showBrand && heading('brand', styles.brandColumn)}
    {heading('quantity', styles.numeric + ' ' + styles.quantityColumn)}
    {heading('price', styles.numeric + ' ' + styles.priceColumn)}
    {(multi || lookup) && heading('dealer', styles.dealerColumn)}
    {multi && heading('updated', styles.updatedColumn)}
  </>;
}
