'use client';

import { disposalDayLabel } from '../../lib/disposal-rules';
import {useEffect, useState} from 'react';
import dynamic from 'next/dynamic';
import LeadActionDialog from '../../components/leads/LeadActionDialog';
import {costCategory} from '../../lib/cost-categories';
import {disposalDate, disposalMoney, type DisposalSummary} from '../../lib/disposal-summary';
import {disposalPerformance, lifetimeTotals, type LifetimeData} from '../../lib/disposal-report';
import {disposalSaveBody} from '../../lib/staged-asset-document';
import styles from './disposed.module.css';

const Upload = dynamic(()=>import('../documents/documents-client').then(m=>m.AssetDocumentUploadFlow),{ssr:false});
export type Review = {serial?:string|null; mode:'cost'|'documents'; assetId:string; title:string; disposal:DisposalSummary};
type Evidence = {id:string;title:string;fileName:string;disposalEventId?:string};

function rand(amount?:number|string|null) {
  return amount == null || String(amount).trim()==='' || !Number.isFinite(Number(amount))
    ? 'Not recorded' : disposalMoney(Number(amount),false);
}
function line(label:string, value:string, main=false) {
  return <div key={label} data-total={main || undefined}><dt>{label}</dt><dd>{value}</dd></div>;
}
function Ownership({data,disposal}:{data:LifetimeData;disposal:DisposalSummary}) {
  const totals=lifetimeTotals(disposal,data);
  const comparison=disposalPerformance(disposal,data);
  const sign = comparison && comparison.difference < 0 ? '−' : comparison && comparison.difference > 0 ? '+' : '';
  const facts=data.facts;
  const meter=facts?.meter;
  const unit=data.unit==='km'?'km':'hour';
  const costs=Object.entries(data.costs);
  return <>
    <p>Amounts exclude VAT. Dated expenses run from acquisition through disposal.</p>
    <dl className={styles.figures}>
      {line('Purchase price',rand(data.purchase))}
      {costs.map(([category,amount])=>line(costCategory(category)?.label || category,rand(amount)))}
      {line('Recorded expenses',rand(totals.ledger))}
      {line('Less disposal proceeds',rand(disposal.amount))}
      {line('Total ownership cost',totals.net==null?'Incomplete':rand(totals.net),true)}
      {totals.usage!=null && line(unit==='km'?'Kilometres travelled':'Hours worked',String(Number(totals.usage.toFixed(2))))}
      {totals.rate!=null && line('Cost per '+unit,rand(totals.rate),true)}
    </dl>
    {!data.acquired && <p>Acquisition date unavailable. All earlier dated costs are included.</p>}
    {!costs.length && <p>No expenses were recorded for this period.</p>}
    {data.undated>0 && <p>{data.undated} undated expenses excluded. Add dates to calculate a complete total.</p>}
    {totals.usage==null && <p>Cost per hour or kilometre needs two comparable, confirmed readings.</p>}
    {disposal.groupName && <p>Figures are for this asset only. Check shared group proceeds before adding totals.</p>}
    {comparison && <section>
      <h3 className={styles.performanceTitle}>Disposal performance</h3>
      <dl className={styles.figures}>
        {line('Last atASSET value',rand(comparison.value))}
        {line('Selling price',rand(comparison.price))}
        {line('Difference',sign + rand(Math.abs(comparison.difference)),true)}
        {line('Percentage difference',sign + Number(Math.abs(comparison.percent).toFixed(2)) + '%')}
      </dl>
    </section>}
    {facts && <details className={styles.history}>
      <summary>Saved at disposal</summary>
      {!facts.recordedFor && <p>Only the information saved with this older record is available.</p>}
      {facts.recordedFor && facts.recordedFor!==disposal.day && <p>Originally recorded for {disposalDayLabel(facts.recordedFor)}. The disposal date has since changed.</p>}
      <dl className={styles.figures}>
        {line('Asset value',rand(facts.value))}
        {line('Replacement value',rand(facts.replacement))}
        {line('Usage',meter?.value==null?'Not recorded':meter.value+' '+(meter.metric==='percentage'?'%':meter.metric)+(meter.estimated?' (estimated)':''))}
        {line('Condition',facts.condition || 'Not recorded')}
        {line('Insurance',facts.insurer || (facts.insured==null?'Not recorded':facts.insured?'Insured':'Uninsured'))}
        {facts.insured!==false && line('Insured value',rand(facts.insuredValue))}
        {line('Outstanding finance',facts.financed===false?'Not financed':rand(facts.outstanding))}
        {facts.balanceDate && line('Balance date',disposalDayLabel(facts.balanceDate))}
        {facts.maintenance!=null && line('Completed maintenance records',String(facts.maintenance))}
        {facts.expenses!=null && line('Expense records',String(facts.expenses))}
        {facts.photos!=null && line('Photos',String(facts.photos))}
        {line('Asset documents at disposal',facts.documents==null ? 'Not recorded' : String(facts.documents))}
        {line('Disposal documents',String(facts.disposalDocuments ?? disposal.documentCount ?? 0))}
      </dl>
    </details>}
  </>;
}

export default function DisposalReview({review,onClose,onSaved}:{review:Review;onClose:()=>void;onSaved:()=>void}) {
  const {mode,assetId,title,disposal}=review;
  const [upload,setUpload]=useState(false);
  const [data,setData]=useState<LifetimeData>();
  const [files,setFiles]=useState<Evidence[]>();
  const [error,setError]=useState('');
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    setError('');
    async function load(){
      const request={signal:abort.signal,cache:'no-store' as const};
      if(mode==='cost'){
        const response=await fetch('/api/disposed-assets/lifetime',{...request,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify([disposal.eventId])});
        if(!response.ok) throw Error();
        const [row]=await response.json();
        if(row?.eventId!==disposal.eventId) throw Error();
        setData(row);
      }else{
        const response=await fetch('/api/documents?scope=disposed&assetId='+encodeURIComponent(assetId),request);
        if(!response.ok) throw Error();
        const result=await response.json();
        setFiles(result.documents.filter((doc:Evidence)=>doc.disposalEventId===disposal.eventId || doc.id===disposal.documentId));
      }
    }
    load().catch(()=>{if(!abort.signal.aborted)setError('Could not load this record. Please try again.');});
    return ()=>abort.abort();
  },[mode,assetId,disposal,attempt]);

  const [exporting,setExporting]=useState(false);
  const [downloadError,setDownloadError]=useState('');
  async function downloadLifetime() {
    if (!data || exporting) return;
    setExporting(true);
    setDownloadError('');
    try {
      const {disposalWorkbook} = await import('../../lib/disposal-workbook');
      const book = disposalWorkbook([{...disposal,title,serial:review.serial || '',assetType:disposal.snapshotType || '',
        counted:disposal.groupDetails?.counted !== false}],[data]);
      const bytes = await book.xlsx.writeBuffer();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      link.download = 'Lifetime cost - '+title+'.xlsx';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch {
      setDownloadError('Unable to download the report. Please try again.');
    } finally {setExporting(false);}
  }
  if(upload) return <Upload assetId={assetId} assetTitle={title} disposalReason={disposal.reason}
    onClose={()=>setUpload(false)} onStage={async documents=>{
      const response=await fetch('/api/disposed-assets/'+disposal.eventId,{method:'POST',
        ...disposalSaveBody({action:'attach',version:disposal.version,reason:disposal.reason},documents)});
      const result=await response.json();
      if(!response.ok || !result.ok) throw Error(result.error || 'Could not attach the documents.');
      onSaved();
    }}/>;
  return <LeadActionDialog title={mode==='cost'?'Lifetime cost':'Disposal documents'} assetTitle={title}
    assetSubtitle={disposalDate(disposal)} onClose={onClose}>
    <div className={styles.form}>
      {error ? <><p role="alert">{error}</p><button type="button" onClick={()=>retry(n=>n+1)}>Try again</button></>
        : mode==='cost' ? data ? <>
          <Ownership data={data} disposal={disposal}/>
          {downloadError && <p role="alert">{downloadError}</p>}
          <button className={styles.primary} type="button" disabled={exporting} onClick={downloadLifetime}>{exporting?'Preparing report…':'Download Excel'}</button>
        </> : <p role="status">Loading lifetime cost…</p>
        : !files ? <p role="status">Loading documents…</p> : <>
          {!files.length && <p>No documents attached to this disposal.</p>}
          {files.map(file=><a key={file.id} href={'/api/documents/'+encodeURIComponent(file.id)+'/download'} target="_blank" rel="noopener noreferrer">{file.title || file.fileName}</a>)}
          <button type="button" className={styles.primary} onClick={()=>setUpload(true)}>Add documents</button>
        </>}
    </div>
  </LeadActionDialog>;
}
