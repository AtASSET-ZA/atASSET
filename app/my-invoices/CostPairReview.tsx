'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { InvoiceRecord } from './my-invoices-client';
import ui from './cost-pairs.module.css';
import ledger from './page.module.css';

export type Pair = { costs: [InvoiceRecord, InvoiceRecord]; number: number; count: number; outside?: string[] };

export function AttentionIcon() {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10.2 4a2.1 2.1 0 0 1 3.6 0l8 14A2 2 0 0 1 20 21H4a2 2 0 0 1-1.8-3zM12 9v4m0 3v.2"/>
  </svg>;
}

export function ReviewBanner({ stats, reviewing, total, toggle }: {
  stats: {issues:number;duplicates:number;undated:number;pairs:number};
  reviewing:boolean; total:string; toggle:()=>void;
}) {
  const {issues,duplicates,undated,pairs} = stats;
  const breakdown = [
    reviewing ? pairs && pairs + (pairs === 1 ? ' possible duplicate pair' : ' possible duplicate pairs')
      : duplicates && duplicates + (duplicates === 1 ? ' possible duplicate' : ' possible duplicates'),
    undated && undated + (undated === 1 ? ' missing date' : ' missing dates'),
    reviewing && total + ' incl. VAT',
  ].filter(Boolean).join(' · ');
  return <aside className={ui.banner}>
    <AttentionIcon/>
    <div role="status"><strong className={ledger.invoiceTitle}>{reviewing ? 'Reviewing ' + issues + (issues === 1 ? ' cost' : ' costs')
      : issues + (issues === 1 ? ' cost needs' : ' costs need') + ' your attention'}</strong>
      {' '}<span>{breakdown}</span></div>
    <button type="button" onClick={toggle}>{reviewing ? 'Back to costs' : 'Review costs'}</button>
  </aside>;
}

const normalise = (s:string) => (s || '').trim().toLowerCase().replace(/\s+/g,' ');

export default function CostPairReview({pair, money, date, category, file, edit, resolve, close}: {
  pair: Pair;
  money:(value:number)=>string;
  date:(value:string)=>string;
  category:(cost:InvoiceRecord)=>string;
  file:(cost:InvoiceRecord, label:string)=>ReactNode;
  edit:(cost:InvoiceRecord)=>void;
  resolve:(remove?: InvoiceRecord)=>Promise<void>;
  close:()=>void;
}) {
  const [step,setStep] = useState<'compare'|'remove'|'edit'>('compare');
  const [selected,setSelected] = useState<InvoiceRecord>();
  const [acknowledged,setAcknowledged] = useState(false);
  const outside = (cost:InvoiceRecord) => pair.outside?.includes(cost.id);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{ heading.current?.focus(); },[step]);
  const {costs} = pair;
  const [left,right] = costs;
  const removing = step === 'remove';
  const needsConfirmation = removing && selected && outside(selected);
  const name = (cost:InvoiceRecord) => cost.supplierName || 'Unknown supplier';
  const reference = (cost:InvoiceRecord) => cost.invoiceNumber || 'No invoice number';
  const when = (cost:InvoiceRecord) => cost.invoiceDate ? date(cost.invoiceDate) : 'Missing date';
  const sameSupplier = !!normalise(left.supplierName) && normalise(left.supplierName) === normalise(right.supplierName);
  const sameRef = !!normalise(left.invoiceNumber) && normalise(left.invoiceNumber) === normalise(right.invoiceNumber);
  const sameAsset = !!left.assetId && left.assetId === right.assetId;
  const sameDate = !!left.invoiceDate && left.invoiceDate === right.invoiceDate;
  const reason = sameAsset && sameDate
    ? 'Same asset, date and amount.' + (sameSupplier && sameRef ? ' The supplier and invoice number also match.'
      : !sameSupplier && !sameRef && left.supplierName && right.supplierName && left.invoiceNumber && right.invoiceNumber
        ? ' The suppliers and invoice numbers differ.' : '')
    : 'Same supplier, invoice number and amount.';
  const rows: [string,(c:InvoiceRecord)=>string,boolean][] = [
    ['Supplier', name, sameSupplier], ['Invoice',reference,sameRef],
    ['Asset',c=>c.assetTitle || 'Saved asset',sameAsset], ['Date',when,sameDate],
    ['Category',category,category(left) === category(right)], ['Amount incl. VAT',c=>money(c.totalIncVat),left.totalIncVat === right.totalIncVat],
  ];
  const invoice = (cost:InvoiceRecord) => cost.invoiceNumber
    ? (cost.totalIncVat < 0 ? 'Credit note ' : 'Invoice ') + cost.invoiceNumber : 'No invoice number';
  const selectedNumber = selected === left ? 1 : 2;
  const captured = costs.map(c => new Date(c.createdAtIso));
  const showSeconds = Math.floor(+captured[0]/60000) === Math.floor(+captured[1]/60000);
  function move(next:typeof step) {
    setError('');
    setSelected(undefined);
    setAcknowledged(false);
    setStep(next);
  }
  async function submit(remove?: InvoiceRecord) {
    if (busy || (removing && !remove) || (remove && outside(remove) && !acknowledged)) return;
    setBusy(true);
    setError('');
    try { await resolve(remove); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not complete the review.'); setBusy(false); }
  }
  return <div data-website-overlay className={ui.overlay}>
    <section className={ui.modal} role="dialog" aria-modal="true" aria-labelledby="cost-pair-title"
      onKeyDown={event=>{
        if (event.key === 'Escape' && !busy) {event.stopPropagation(); close();}
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,a[href],input:enabled'));
        const first=controls[0], last=controls[controls.length-1];
        if (busy || !first) {event.preventDefault();return;}
        if (event.shiftKey && (event.target === first || event.target === heading.current)) {event.preventDefault();last.focus();}
        else if (!event.shiftKey && event.target === last) {event.preventDefault();first.focus();}
      }}>
      <header>
        <div><h2 id="cost-pair-title" ref={heading} tabIndex={-1}>{step==='compare' ? 'Review possible duplicate' : removing ? 'Which cost would you like to remove?' : 'Which cost would you like to edit?'}</h2>
          <span>Pair {pair.number} of {pair.count}</span></div>
        <button type="button" data-modal-close="true" disabled={busy} aria-label="Close review" onClick={close}>×</button>
      </header>
      <div className={ui.body}>
        {step === 'compare' ? <>
          <div className={ui.reason}><AttentionIcon/>{reason}</div>
          <div className={ui.tableWrap}>
            <table>
              <thead><tr><td/>{costs.map((cost,index)=><th key={cost.id} scope="col">Cost {index+1}{outside(cost) && " · Outside filters"}</th>)}</tr></thead>
              <tbody>
                {rows.map(([label,value,match])=><tr key={label} className={match ? ui.match : undefined}>
                  <th scope="row">{label}</th>
                  {costs.map(cost=><td key={cost.id}>{value(cost)}{match && <span aria-label="Matches"> ✓</span>}</td>)}
                </tr>)}
                {costs.some(c=>c.document?.uploadUrl) && <tr><th scope="row">Document</th>{costs.map(c=><td key={c.id}>{file(c,'Open file') || 'No file'}</td>)}</tr>}
              </tbody>
            </table>
          </div>
        </> : <>
          <div className={ui.summary}>
            <div>
              <strong>{sameSupplier ? name(left) : sameAsset ? left.assetTitle : 'Matching amount'}</strong>
              {sameRef && <span>{invoice(left)}</span>}
            </div>
            <div><strong>{money(left.totalIncVat)}</strong><span>incl. VAT</span></div>
          </div>
          <div className={ui.choices}>
            {costs.map((cost,index)=>{
              const chosen = selected === cost;
              const stamp = captured[index];
              return <div key={cost.id} className={chosen ? removing ? ui.discard : ui.chosen : undefined}>
                <label>
                  <input type="radio" name="cost-choice" aria-label={'Cost ' + (index+1) + ' · ' + name(cost) + ' · ' + reference(cost)} checked={chosen} disabled={busy} onChange={()=>{setSelected(cost);setAcknowledged(false);}}/>
                  <strong>Cost {index+1}</strong>
                  {removing && selected && <b className={chosen ? ui.danger : ui.keep}>{chosen ? 'Remove' : '✓ Keep'}</b>}
                  {!removing && chosen && <b className={ui.keep}>✓ Selected</b>}
                </label>
                {file(cost,'View invoice')}
                <div>
                  {outside(cost) && <strong>Outside filters · Excluded from total</strong>}
                  {!sameSupplier && <strong>{name(cost)}</strong>}
                  {!sameRef && <span>{invoice(cost)}</span>}
                  {!sameAsset && <span>{cost.assetTitle || 'Saved asset'}</span>}
                  {!sameDate && <span>{when(cost)}</span>}
                  {category(left)!==category(right) && <span>{category(cost)}</span>}
                  {Number.isFinite(+stamp) ? <time dateTime={cost.createdAtIso}>
                    Captured {date(cost.createdAtIso)} at <b>{stamp.toLocaleTimeString('en-GB',{
                      hour:'2-digit',minute:'2-digit',second:showSeconds?'2-digit':undefined,
                    })}</b>
                  </time> : <span>Capture time unavailable</span>}
                </div>
              </div>;
            })}
          </div>
        </>}
        {needsConfirmation && <label className={ui.confirmOutside}>
          <input type="checkbox" checked={acknowledged} disabled={busy} onChange={event=>setAcknowledged(event.target.checked)}/>
          I want to remove Cost {selectedNumber} even though it falls outside my filters.
        </label>}
        {error && <p role="alert">{error}</p>}
      </div>
      <footer className={step!=='compare' ? ui.actions : undefined}>
        {step==='compare' ? <>
          <button type="button" className={ui.remove} disabled={busy} onClick={()=>move('remove')}>Remove duplicate</button>
          <button type="button" disabled={busy} onClick={()=>move('edit')}>Edit cost</button>
          <button type="button" className={ui.primary} disabled={busy} onClick={()=>void submit()}>{busy?'Saving…':'Keep both'}</button>
        </> : <>
          {removing && selected && <div className={ui.warning} role="status">
            <AttentionIcon/>Cost {selectedNumber}{selected.document?.uploadUrl ? ' and its invoice' : ''} will be permanently deleted.
          </div>}
          <button type="button" disabled={busy} onClick={()=>move('compare')}>Back</button>
          <button type="button" className={removing?ui.remove:ui.primary} disabled={!selected || busy || (needsConfirmation && !acknowledged)}
            onClick={()=>{if(selected) {if(removing) void submit(selected); else edit(selected);}}}>
            {removing ? busy ? 'Removing…' : selected ? 'Remove Cost ' + selectedNumber : 'Confirm removal' : 'Edit selected cost'}
          </button>
        </>}
      </footer>
    </section>
  </div>;
}
