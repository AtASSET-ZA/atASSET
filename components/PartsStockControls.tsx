'use client';

import { useState } from 'react';
import type { StockChoices, StockFilters } from '../lib/parts-network-search';
import AtAssetSelect from './AdminSelect';
import styles from '../app/dealer/parts/parts.module.css';

export const defaultStockFilters: StockFilters = {
  brand: '', condition: '', availability: '', sort: '', direction: 'asc',
};

export function useStockControls(resetPage?: () => void) {
  const [filters, setFilters] = useState(defaultStockFilters);
  const [open, setOpen] = useState(false);
  const active = [filters.brand, filters.condition, filters.availability].filter(Boolean);
  function update(changes: Partial<StockFilters>) {
    resetPage?.();
    setFilters(previous => ({...previous, ...changes}));
  }
  const button = (
    <button type="button" className={styles.filterToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 7h5m4 0h9M3 17h11m4 0h3"/><circle cx="10" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>
      </svg>
      Filters{active.length ? ` (${active.length})` : ''}
    </button>
  );
  return { filters, open, active, update, button, clear: () => update(defaultStockFilters) };
}

type Controls = ReturnType<typeof useStockControls>;
type Sort = StockFilters['sort'];
const labels = {
  part: 'Part number', description: 'Description', brand: 'Brand', quantity: 'Quantity',
  price: 'Unit price', dealer: 'Dealer or supplier', updated: 'Last updated', list: 'Stocklist',
};

export function StockFilterPanel({ controls, choices, own = false, multi = false, lookup = false }: {
  controls: Controls; choices?: Partial<StockChoices>; own?: boolean; multi?: boolean; lookup?: boolean;
}) {
  const { filters, open, update, clear } = controls;
  if (!open) return null;
  function select(field: 'brand' | 'condition', name: string, values: string[] = []) {
    const options = [...new Set([...values, filters[field]].filter(Boolean))];
    return <AtAssetSelect compact aria-label={name} value={filters[field]}
      onChange={event => update({[field]:event.target.value})}>
      <option value="">All {name.toLowerCase()}s</option>
      {options.map(value => <option value={value} key={value}>{value}</option>)}
    </AtAssetSelect>;
  }
  return <div className={styles.stockFilters} role="group" aria-label="Filter and sort parts">
    {select('brand', 'Brand', choices?.brands)}
    {select('condition', 'Condition', choices?.conditions)}
    {(own || lookup) && <AtAssetSelect compact aria-label="Availability" value={filters.availability}
      onChange={event => update({availability:event.target.value as StockFilters['availability']})}>
      <option value="">All availability</option>
      <option value="in">In stock</option>
      <option value="out">Out of stock</option>
    </AtAssetSelect>}
    <AtAssetSelect compact aria-label="Sort parts" value={filters.sort ? filters.sort + '-' + filters.direction : ''}
      onChange={event => {
        const [sort, direction] = event.target.value.split('-');
        update({sort:sort as Sort, direction:direction === 'desc' ? 'desc' : 'asc'});
      }}>
      <option value="">Best match</option>
      {Object.entries(labels).filter(([key]) => key === 'list' ? lookup : key === 'dealer' ? multi || lookup : key !== 'updated' || multi)
        .flatMap(([key, label]) => ['asc','desc'].map(direction =>
          <option key={key+direction} value={key+'-'+direction}>{label} {direction === 'desc' ? '↓' : '↑'}</option>))}
    </AtAssetSelect>
    <button type="button" onClick={clear}>Reset</button>
  </div>;
}

export function StockHeadings({ controls, vat, showBrand = true, multi = false, lookup = false }: {
  controls: Controls; vat: boolean; showBrand?: boolean; multi?: boolean; lookup?: boolean;
}) {
  const { filters, update } = controls;
  function heading(key: keyof typeof labels, className: string) {
    const selected = filters.sort === key;
    const direction = selected ? filters.direction : '';
    return <th className={className} scope="col" aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'}>
      <button type="button" className={styles.stockSort} title={'Sort by ' + labels[key].toLowerCase()}
        onClick={() => update(direction === 'desc' ? {sort:'',direction:'asc'} : {sort:key,direction:selected ? 'desc' : 'asc'})}>
        <span>{labels[key]}{key === 'price' && <span className={styles.priceBasis}> {vat ? 'Incl. VAT' : 'Excl. VAT'}</span>}</span>
        <svg aria-hidden="true" width="14" height="18" viewBox="0 0 14 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {direction !== 'desc' && <path d="M3 7l4-4 4 4"/>}
          {direction !== 'asc' && <path d="M3 11l4 4 4-4"/>}
        </svg>
      </button>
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
