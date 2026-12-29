'use client';

import { useEffect, useState } from 'react';
import type { StockChoices } from '../lib/parts-network-search';
import ListPagination from './ListPagination';
import PricingVatToggle from './PricingVatToggle';
import PartsDescription from './PartsDescription';
import PartsTableRegion from './PartsTableRegion';
import { StockFilterPanel, StockHeadings, useStockControls } from './PartsStockControls';
import styles from '../app/dealer/parts/parts.module.css';

type Match = {
  network_id: string; own_stock: boolean; list_name: string; business_name: string; town: string;
  part_number: string; description: string; brand: string; quantity: number;
  public_fields: {id: string; label: string; value: string}[];
  price: string | null; vat_included: boolean;
};
type Matches = StockChoices & { rows: Match[]; total: number };
const money = new Intl.NumberFormat('en-ZA', {style:'currency',currency:'ZAR'});
const pageSize = 20;

export default function StocklistSearch({ search, api, openList, listCount, refresh }: {
  search: string;
  api: (body: undefined, query: string, signal: AbortSignal) => Promise<Matches>;
  openList: (id: string, part: string, vat: boolean, own: boolean) => void;
  listCount: number;
  refresh: number;
}) {
  const [vat, setVat] = useState(false);
  const [data, setData] = useState<Matches>();
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const controls = useStockControls(() => setPage(0));
  const { filters } = controls;
  useEffect(() => setPage(0), [search]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      const query = new URLSearchParams({...filters,view:'lookup',search,page:String(page)});
      void api(undefined, '?' + query, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        const last = Math.max(0, Math.ceil(result.total / pageSize) - 1);
        if (page > last) setPage(last);
        else setData(result);
      }).catch(reason => {
        if (!controller.signal.aborted) {
          setData(undefined);
          setError(reason instanceof Error ? reason.message : 'Could not search stocklists. Please try again.');
        }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [search, api, page, filters, refresh]);

  if (error) return <p role="alert" className={styles.error}>{error}</p>;
  if (!loading && !data?.total && !controls.active.length && !controls.open) {
    return listCount ? null : <div className={styles.empty} role="status">
      <h2>No matching parts or stocklists</h2><p>Try another part number, description, brand or list name.</p>
    </div>;
  }
  return <section className={styles.detailPage + ' ' + styles.lookup} aria-label="Parts across stocklists">
    <div className={styles.partsPanel}>
      <div className={styles.lookupHeader}>
        <strong role="status">{loading ? 'Searching stocklists…' :
          `${data?.total.toLocaleString('en-ZA') ?? 0} matching ${data?.total === 1 ? 'part' : 'parts'}`}</strong>
        {listCount > 0 && <a href="#matching-stocklists">View {listCount} matching {listCount === 1 ? 'stocklist' : 'stocklists'}</a>}
        <PricingVatToggle label="Display prices with or without VAT" included={vat} onChange={included=>{setVat(included);controls.changeVat(included);}}/>
        {controls.button}
      </div>
      <StockFilterPanel vat={vat} controls={controls} choices={data} lookup/>
      {!loading && data && (data.total ? <PartsTableRegion>
        <table className={styles.stockTable + ' ' + styles.lookupTable}>
          <thead><tr>
            <StockHeadings controls={controls} lookup/>
            <th scope="col" className={styles.contactColumn} aria-label="Open stocklist"/>
          </tr></thead>
          <tbody>{data.rows.map((row, index) => (
            <tr key={row.network_id + '/' + row.part_number + '/' + index}>
              <td data-label="Part number" className={styles.partIdentity}><strong>{row.part_number}</strong></td>
              <td data-label="Description" className={styles.partDescription}><PartsDescription description={row.description} details={row.public_fields ?? []}/></td>
              <td data-label="Brand" className={styles.partBrand}>{row.brand || '—'}</td>
              <td data-label="Quantity" className={styles.partQuantity}>{row.quantity}</td>
              <td data-label={vat ? 'Unit price incl. VAT' : 'Unit price excl. VAT'} className={styles.numeric}>
                {row.price === null ? <span className={styles.priceOnRequest}>Price on request</span> :
                  <span className={styles.partPrice}>{money.format(Number(row.price) * (vat === row.vat_included ? 1 : vat ? 1.15 : 1/1.15))}</span>}
              </td>
              <td data-label="Dealer or supplier" className={styles.supplier}>
                <strong>{row.business_name || row.list_name}</strong>
                <small>{[row.business_name && row.list_name,row.town].filter(Boolean).join(' · ')}</small>
              </td>
              <td className={styles.partAction}><button type="button" className={styles.partContactButton}
                aria-label={`Open ${row.part_number} in ${row.list_name}`}
                onClick={() => openList(row.network_id,row.part_number,vat,row.own_stock)}>Open</button></td>
            </tr>
          ))}</tbody>
        </table>
      </PartsTableRegion> : <div className={styles.tableEmpty}>
        <strong>No matching parts</strong>{!controls.open && controls.active.length>0 && <button type="button" onClick={controls.clear}>Clear filters</button>}
      </div>)}
    </div>
    {data && data.total > pageSize && <ListPagination label="Matching parts pagination" itemCount={data.total} itemLabel="part"
      page={page+1} pageCount={Math.ceil(data.total/pageSize)} pageSize={pageSize} disabled={loading} onPageChange={n=>setPage(n-1)}/>}
  </section>;
}
