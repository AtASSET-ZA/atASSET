'use client';

import { useState } from 'react';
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
  const [panel,setPanel] = useState<'price'|'details'|null>(null);
  function changeVat(included:boolean) {
    if (filters.priceMode==='range') update({priceBasis:included?'incl':'excl'});
  }
  function update(changes: Partial<StockFilters>) {
    resetPage?.();
    setFilters(previous => ({...previous, ...changes}));
  }
  const button = (
    <button type="button" className={styles.filterToggle} data-active={active.length>0} aria-expanded={open} onClick={() => {setPanel(null);setOpen(!open);}}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 7h5m4 0h9M3 17h11m4 0h3"/><circle cx="10" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>
      </svg>
      Filters{active.length ? ` (${active.length})` : ''}
    </button>
  );
  return { filters, open, active, update, button, details, panel, setPanel, changeVat, clear: () => {setPanel(null);update(defaultStockFilters);} };
}

type Controls = ReturnType<typeof useStockControls>;
type Sort = StockFilters['sort'];
const labels = {
  part: 'Part number', description: 'Description', brand: 'Brand', quantity: 'Quantity',
  price: 'Unit price', dealer: 'Dealer or supplier', updated: 'Last updated', list: 'Stocklist',
};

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

function PriceRange({controls,vat}:{controls:Controls;vat:boolean}) {
  const {filters,update,setPanel}=controls;
  const [low,setLow]=useState(filters.minPrice);
  const [high,setHigh]=useState(filters.maxPrice);
  const [error,setError]=useState('');
  function apply(request=false) {
    const [minPrice,maxPrice]=request ? ['',''] : [low,high].map(v=>v.trim().replace(',','.'));
    if ([minPrice,maxPrice].some(v=>v && !/^\d{1,15}(?:\.\d{1,2})?$/.test(v))) {
      setError('Enter a positive amount or zero, with up to two decimal places.');
      return;
    }
    if (minPrice && maxPrice && Number(minPrice)>Number(maxPrice)) {
      setError('Minimum price cannot exceed maximum price.');
      return;
    }
    update({priceMode:request?'request':minPrice||maxPrice?'range':'',minPrice,maxPrice,priceBasis:vat?'incl':'excl'});
    setPanel(null);
  }
  return <form className={styles.priceRange} onSubmit={e=>{e.preventDefault();apply();}}>
    <strong>Unit price ({vat?'incl.':'excl.'} VAT)</strong>
    <label>Minimum (R)<input inputMode="decimal" placeholder="Any" value={low} onChange={e=>setLow(e.target.value)}/></label>
    <label>Maximum (R)<input inputMode="decimal" placeholder="Any" value={high} onChange={e=>setHigh(e.target.value)}/></label>
    <button type="submit" className={styles.primary}>Apply</button>
    <button type="button" onClick={()=>apply(true)}>Price on request</button>
    {filters.priceMode && <button type="button" onClick={()=>{update({priceMode:'',minPrice:'',maxPrice:''});setPanel(null);}}>Clear price</button>}
    {error && <span role="alert" className={styles.error}>{error}</span>}
  </form>;
}

export function StockFilterPanel({ controls, choices, vat, own = false, multi = false, lookup = false }: {
  controls: Controls; choices?: Partial<StockChoices>; vat:boolean; own?: boolean; multi?: boolean; lookup?: boolean;
}) {
  const { filters, open, update, clear, details, panel, setPanel } = controls;
  if (!open) return null;
  const extra = new Map(choices?.detailChoices?.map(f=>[f.label,f.values]));
  for (const label of Object.keys(details)) if (!extra.has(label)) extra.set(label,[]);
  function select(name:string,values:string[]|undefined,value:string,change:(value:string)=>void) {
    const options = [...new Set([...(values || []),value].filter(Boolean))];
    if (!value && options.length<2) return null;
    return <AtAssetSelect key={name} compact aria-label={name} value={value} className={value?styles.selectedFilter:''}
      onChange={event=>change(event.target.value)}>
      <option value="">{name}</option>
      {options.map(option=><option value={option} key={option}>{option}</option>)}
    </AtAssetSelect>;
  }
  const chevron=<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;
  return <div className={styles.stockFilters} role="group" aria-label="Filter and sort parts" onKeyDown={e=>{if(e.key==='Escape') setPanel(null);}}>
    {select('Brand',choices?.brands,filters.brand,brand=>update({brand}))}
    {select('Condition',choices?.conditions,filters.condition,condition=>update({condition}))}
    {(own || lookup) && <AtAssetSelect compact aria-label="Availability" value={filters.availability}
      className={filters.availability?styles.selectedFilter:''}
      onChange={event => update({availability:event.target.value as StockFilters['availability']})}>
      <option value="">Availability</option>
      <option value="in">In stock</option>
      <option value="out">Out of stock</option>
    </AtAssetSelect>}
    <button type="button" className={styles.filterChoice} aria-label="Price" title={priceLabel(filters)} aria-expanded={panel==='price'}
      data-active={!!filters.priceMode} onClick={()=>setPanel(panel==='price'?null:'price')}>
      <span>{priceLabel(filters)}</span>{chevron}
    </button>
    {extra.size>0 && <button type="button" className={styles.filterChoice} aria-expanded={panel==='details'}
      data-active={!!filters.detailFilters} onClick={()=>setPanel(panel==='details'?null:'details')}>
      More{filters.detailFilters && ` (${Object.keys(details).length})`}{chevron}
    </button>}
    <AtAssetSelect compact aria-label="Sort parts" className={filters.sort?styles.sortedParts:''} value={filters.sort ? filters.sort + '-' + filters.direction : ''}
      onChange={event => {
        const [sort, direction] = event.target.value.split('-');
        update({sort:sort as Sort, direction:direction === 'desc' ? 'desc' : 'asc'});
      }}>
      <option value="">Sort by</option>
      {Object.entries(labels).filter(([key]) => key === 'list' ? lookup : key === 'dealer' ? multi || lookup : key !== 'updated' || multi)
        .flatMap(([key, label]) => ['asc','desc'].map(direction => {
          const asc=direction==='asc';
          const order=key==='quantity'||key==='price' ? (asc?'lowest first':'highest first') :
            key==='updated' ? (asc?'oldest first':'newest first') : (asc?'A–Z':'Z–A');
          return <option key={key+direction} value={key+'-'+direction}>{label} · {order}</option>;
        }))}
    </AtAssetSelect>
    {(controls.active.length>0 || filters.sort) && <button type="button" onClick={clear}>Clear filters</button>}
    {panel==='price' && <PriceRange controls={controls} vat={vat}/>}
    {panel==='details' && extra.size>0 && <div className={styles.extraFilters}>
      {[...extra].map(([label,values])=><div key={label}><strong>{label}</strong>
        {select(label,values,Object.hasOwn(details,label)?details[label]:'',value=>{
          const next={...details,[label]:value};
          if (!value) delete next[label];
          update({detailFilters:Object.keys(next).length?JSON.stringify(next):''});
        })}
      </div>)}
    </div>}
  </div>;
}

export function StockHeadings({ controls, showBrand = true, multi = false, lookup = false }: {
  controls: Controls; showBrand?: boolean; multi?: boolean; lookup?: boolean;
}) {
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
