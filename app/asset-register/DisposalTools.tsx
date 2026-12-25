'use client';
import {useEffect,useRef,useState} from 'react';
import {emptyFilters,financialPeriod,matchesDisposal,type DisposalFilters,type DisposalRow,type LifetimeData} from '../../lib/disposal-report';
import {outcomeLabel} from '../../lib/disposal-summary';
import styles from './disposed.module.css';
import register from './page.module.css';

export function DisposalTools({mode,rows,filters,onApply,onClose,legacy,request}:{
  mode:'filter'|'download'; rows:DisposalRow[]; filters:DisposalFilters;
  onApply:(filters:DisposalFilters)=>void; onClose:()=>void; legacy?:()=>void;
  request:(url:string,init:RequestInit)=>Promise<Response>;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [draft,set]=useState(filters);
  const [month,setMonth]=useState(2);
  const [year,setYear]=useState('');
  const [asset,setAsset]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close();},[]);
  const visible=rows.filter(r=>matchesDisposal(r,draft));
  const selected=visible.filter(r=>!asset || r.eventId===asset);
  const unique=(get:(r:DisposalRow)=>string)=>Array.from(new Set(rows.map(get))).sort();
  function period(y:string,m:number) {
    setMonth(m);setYear(y);
    if(y) set({...draft,...financialPeriod(Number(y),m)});
    else set({...draft,from:'',to:''});
  }
  async function download(lifetime:boolean){
    setBusy(true);setError('');
    try {
      const details:LifetimeData[]=[];
      if(lifetime) for(let i=0;i<selected.length;i+=200) {
        const response=await request('/api/disposed-assets/lifetime',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(selected.slice(i,i+200).map(r=>r.eventId))});
        if(!response.ok) throw Error();
        details.push(...await response.json());
      }
      const {disposalWorkbook}=await import('../../lib/disposal-workbook');
      const bytes=await disposalWorkbook(selected,lifetime?details:undefined).xlsx.writeBuffer();
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      link.download=lifetime?'Lifetime-ownership.xlsx':'Disposed-assets.xlsx';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      onClose();
    } catch {setError('Could not prepare this download. Refresh the register and try again.');}
    finally {setBusy(false);}
  }
  return <dialog ref={ref} id="asset-register-filter-modal" aria-labelledby="disposal-tools-title"
    className={styles.tools} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <header><h2 id="disposal-tools-title">{mode==='filter'?'Filter disposed assets':'Download disposed assets'}</h2>
      <button type="button" data-modal-close="true" aria-label="Close" disabled={busy} onClick={onClose}>×</button></header>
    {mode==='filter'?<form onSubmit={e=>{e.preventDefault();onApply(draft);}}>
      <div className={styles.fields}>
        <label>Disposal method<select value={draft.method} onChange={e=>set({...draft,method:e.target.value})}>
          <option value="">All methods</option>{unique(r=>r.reason).map(v=><option key={v} value={v}>{outcomeLabel(v)}</option>)}</select></label>
        <label>Asset type<select value={draft.type} onChange={e=>set({...draft,type:e.target.value})}>
          <option value="">All types</option>{unique(r=>r.assetType).map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Financial year ending<select value={year} onChange={e=>period(e.target.value,month)}>
          <option value="">Custom or all dates</option>{unique(r=>String(Number(r.day.slice(0,4))+(Number(r.day.slice(5,7))>month?1:0))).reverse().map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Year-end month<select value={month} onChange={e=>period(year,Number(e.target.value))}>
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Date(2024,i,1).toLocaleString('en-GB',{month:'long'})}</option>)}</select></label>
        <label>From<input type="date" max={draft.to} value={draft.from} onChange={e=>{setYear('');set({...draft,from:e.target.value});}}/></label>
        <label>To<input type="date" min={draft.from} value={draft.to} onChange={e=>{setYear('');set({...draft,to:e.target.value});}}/></label>
        <label>Transfer status<select value={draft.status} onChange={e=>set({...draft,status:e.target.value})}>
          <option value="">All statuses</option>{['none','pending','claimed','cancelled'].map(v=><option key={v} value={v}>{outcomeLabel(v)}</option>)}</select></label>
        <div><label><input type="checkbox" checked={draft.amount} onChange={e=>set({...draft,amount:e.target.checked})}/> Missing amount</label>
        <label><input type="checkbox" checked={draft.documents} onChange={e=>set({...draft,documents:e.target.checked})}/> Missing documents</label></div>
      </div>
      <footer><button type="button" className={register.secondaryButton} onClick={()=>{set(emptyFilters);setYear('');}}>Reset</button>
        <button className={register.primaryButton}>Show results ({visible.length})</button></footer>
    </form>:<>
      <label>Include<select disabled={busy} value={asset} onChange={e=>setAsset(e.target.value)}>
        <option value="">All matching disposals ({visible.length})</option>
        {visible.map(r=><option key={r.eventId} value={r.eventId}>{r.title} · {r.serial} · {r.day}</option>)}</select></label>
      <p>Excel reports include transferred assets and use amounts excluding VAT.</p>
      <button disabled={busy || !selected.length} className={register.primaryButton} onClick={()=>download(false)}>Disposed asset register</button>
      <button disabled={busy || !selected.length} className={register.primaryButton} onClick={()=>download(true)}>Lifetime ownership report</button>
      {legacy && !asset && <button className={register.secondaryButton} disabled={busy} onClick={legacy}>Other reports for assets still held</button>}
      {busy && <p role="status">Preparing report…</p>}{error && <p role="alert">{error}</p>}
    </>}
  </dialog>;
}
