'use client';

import { useContext } from 'react';
import { ListTypeContext } from './ListTypeContext';
import styles from '../app/dealer/parts/parts.module.css';

export function EmptyStockList({ isStock, onAdd }: { isStock: boolean; onAdd?: () => void }) {
  const noun = isStock ? 'stock' : 'parts';
  return <div className={styles.emptyStock}>
    <svg className={styles.openBox} viewBox="0 0 160 160" aria-hidden="true">
      <circle cx="80" cy="80" r="80" fill="currentColor" opacity=".07"/>
      <g stroke="currentColor" strokeWidth="4" strokeLinejoin="round" fill="none">
        <path d="M38 70v50l42 14 42-14V70" />
        <path d="M80 84v50l42-14V70Z" fill="#57cd97" fillOpacity=".45"/>
        <path d="M38 70 21 54l41-14 18 17 18-17 41 14-17 16-42-13Z"/>
        <path d="m38 70 42 14-12 21-42-14Zm84 0L80 84l12 21 42-14Z" fill="var(--app-surface-soft,#edf8f2)"/>
      </g>
    </svg>
    <h2>No {noun} {onAdd ? 'added yet' : 'available'}</h2>
    {onAdd && <>
      <p>Add {isStock ? 'items' : 'parts'} manually or import a spreadsheet.</p>
      <button type="button" className={styles.primary} onClick={onAdd}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18" stroke="currentColor" strokeWidth="2"/></svg>
        Add {noun}
      </button>
    </>}
  </div>;
}

export function StockHeadings({ showBrand = true, multi = false, lookup = false }: {
  showBrand?: boolean; multi?: boolean; lookup?: boolean;
}) {
  const type = useContext(ListTypeContext);
  return <>
    <th className={styles.partNumberColumn} scope="col">
      {type === 'stock' ? 'Stock code' : type === 'mixed' ? 'Number / code' : 'Part number'}
    </th>
    <th className={styles.descriptionColumn} scope="col">Description</th>
    {showBrand && <th className={styles.brandColumn} scope="col">Brand</th>}
    <th className={styles.numeric + ' ' + styles.quantityColumn} scope="col">Quantity</th>
    <th className={styles.numeric + ' ' + styles.priceColumn} scope="col">Unit price</th>
    {(multi || lookup) && <th className={styles.dealerColumn} scope="col">Dealer or supplier</th>}
    {multi && <th className={styles.updatedColumn} scope="col">Last updated</th>}
  </>;
}
