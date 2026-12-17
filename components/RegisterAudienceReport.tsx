'use client';
import { audienceDisplayLabel, dealerOrSupplier } from '../lib/asset-partner-labels';
import { useEffect, useId, useState, type ReactNode } from 'react';
import LeadActionDialog from './leads/LeadActionDialog';
import InsideShareDialog from './asset-register/InsideShareDialog';
import AssetDetailIcon from './asset-register/AssetDetailIcon';
import AssetOptionIcon from './asset-register/AssetOptionIcon';
import { renderQuoteOptionIcon } from './asset-register/ShareRecipientIcons';
import type {RegisterAsset} from '../app/asset-register/asset-register-client';
import PartnerSummary, {type SummaryDestination,type SummaryView} from './PartnerSummary';
import {partnerSummary} from '../lib/partner-summary';
import statusStyles from './StatusSummary.module.css';
import {statusSummary} from '../lib/status-summary';

import DateInput from './DateInput';
import AccountantYearEnd, { type ReportRegister, type SaveYearEnd } from './asset-register/AccountantYearEnd';
import type { Audience } from '../lib/register-paperwork';
import type { AudienceReport,ReportRow } from '../lib/register-audience-report';
import styles from '../app/asset-register/page.module.css';

const reportAudiences = [
  { id: 'Owner', tone: 'owner', description: 'All relevant asset details', icon: <AssetOptionIcon value="home" /> },
  { id: 'Dealer', tone: 'replacement_quote', description: dealerOrSupplier.description, icon: renderQuoteOptionIcon('replacement_quote') },
  { id: 'Financier', tone: 'finance', description: 'Agreements and balances', icon: renderQuoteOptionIcon('finance') },
  { id: 'Accountant', tone: 'finance', description: 'Net book values and depreciation', icon: <AssetDetailIcon kind="calculator" /> },
  { id: 'Insurer', tone: 'insurance', description: 'Cover and insured values', icon: renderQuoteOptionIcon('insurance') },
  { id: 'Licence renewal partner', tone: 'license_renewal', description: 'Registration and expiry dates', icon: renderQuoteOptionIcon('license_renewal') },
] as const satisfies ReadonlyArray<{ id: Audience; tone: string; description: string; icon: ReactNode }>;

const categories = [
  ['Assets','Asset types and values',0],
  ['Insurance','Cover and insured amounts',4],
  ['Finance','Finance status and balances',2],
  ['Accounting','Depreciation and book values',3],
  ['Licensing','Licence status',5],
  ['Asset information','Location, files and usage',1],
] as const;

export function AudiencePicker({ mode, onSelect, onClose, onInformation }: {
  onInformation:()=>void;
  mode: 'summary' | 'download';
  onSelect: (audience: Audience) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return <InsideShareDialog titleId={titleId} columns={3}
    title={mode === 'summary' ? 'What would you like to summarise?' : 'Who is this document for?'}
    subtitle={mode==='summary'?'Choose a category.':'Choose whose view to include.'}
    closeLabel="Close audience selection" onClose={onClose}
    options={mode==='summary' ? categories.map(([title,description,index])=>{
      const option=reportAudiences[index];
      return {...option,id:title,title,description,onSelect:index===1?onInformation:()=>onSelect(option.id)};
    }) : reportAudiences.map(option => ({ ...option, title: audienceDisplayLabel(option.id), onSelect: () => onSelect(option.id) }))} />;
}

export type SummaryState=SummaryView & {date:string};
type Preview = Pick<AudienceReport,'summary'> & {rows?:ReportRow[];targets?:Array<SummaryDestination|null>};
type ReportProps={
  onBack?:()=>void;
  ids:string[];
  audience:Audience;
  mode:'summary'|'download';
  onClose:()=>void;
  token?:string;
  canDownload?:boolean;
  registerIds?:string[];
  filterDisposals?:(assets:RegisterAsset[])=>string[];
  yearEndRegisters?:ReportRegister[];
  onSaveYearEnd?:SaveYearEnd;
  sources?:Array<{token:string;ids:string[]}>;
  totalAssets?:number;
  scopePicker?:ReactNode;
  onJump?:(item:{assetId:string;field?:string;row?:ReportRow})=>void;
  initialState?:SummaryState;
  onStateChange?:(state:SummaryState)=>void;
};
function today() {
  return new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
}

export default function RegisterAudienceReport({ids,audience,mode,onClose,onBack,token,canDownload=true,registerIds,
  filterDisposals,yearEndRegisters,onSaveYearEnd,sources,totalAssets,scopePicker,onJump,initialState,onStateChange}:ReportProps) {
  const [date,setDate] = useState(()=>initialState?.date ?? today());
  const [preview,setPreview] = useState<{key:string;data:Preview}|null>(null);
  const [activeSection,setActiveSection]=useState('Overview');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [disposed,setDisposed]=useState<{key:string;ids:string[]}|null>(null);
  const [editingYearEnd,setEditingYearEnd] = useState(false);
  const periodsKey=audience==='Accountant' ? JSON.stringify((yearEndRegisters ?? []).map(r=>[r.id,r.financialYearEnd])) : '';
  const shareToken=token || sources?.[0]?.token;
  const archiveBody=audience==='Accountant' && !shareToken && registerIds ? JSON.stringify({ids:[],audience,date,registerIds,disposals:true}) : '';
  const archiveKey=archiveBody ? archiveBody+'|'+periodsKey : '';
  const archiveReady=!archiveKey || disposed?.key===archiveKey;
  useEffect(()=>{
    if(!archiveKey || !date || !filterDisposals)return;
    const c=new AbortController();
    fetch('/api/asset-register/audience-report',{method:'POST',headers:{'Content-Type':'application/json'},body:archiveBody,signal:c.signal})
      .then(async r=>{if(!r.ok)throw Error('Could not load disposals for this period.');return r.json();})
      .then(d=>{if(!c.signal.aborted)setDisposed({key:archiveKey,ids:filterDisposals(d.assets)});})
      .catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return ()=>c.abort();
  },[archiveBody,archiveKey,date,filterDisposals,attempt]);
  const scopedIds=[...new Set([...ids,...(archiveKey && disposed?.key===archiveKey ? disposed.ids : [])])];
  const payload = JSON.stringify({ids:scopedIds,audience,date,sources});
  const endpoint = shareToken ? '/api/asset-share-links/'+shareToken+'/audience-report' : '/api/asset-register/audience-report';
  const empty=Boolean(shareToken && scopedIds.length===0);
  // Do not show an earlier selection or offer its download during a filter, link or date change.
  const key=JSON.stringify([endpoint,payload,periodsKey,attempt]);
  const report=preview?.key===key && archiveReady ? preview.data : null;
  const presentation = mode === 'summary' ? partnerSummary(audience,report?.summary ?? []) : null;
  const targets=report?.targets && onJump ? new Map<ReportRow,SummaryDestination>() : undefined;
  // Rows are grouped and sorted in the UI. Identify a destination by the original
  // object, never by the asset title, which may be shared by several machines.
  if (targets && report) report.summary.forEach((row,index)=>{
    const target=report.targets?.[index];
    if (target) targets.set(row,target);
  });
  useEffect(()=>{
    const controller = new AbortController();
    setPreview(null); setError('');
    if (mode==='summary' && date && archiveReady && !empty) fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:payload,signal:controller.signal})
      .then(async r=>{
        if (r.status===403 || r.status===404) throw Error('These details are no longer available. Reopen the shared assets.');
        if(!r.ok) throw Error('Could not open this summary.');
        return r.json();
      })
      .then(data=>{if(!controller.signal.aborted)setPreview({key,data});})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[key,payload,endpoint,mode,date,archiveReady,empty]);
  const sections = [...new Set(report?.summary.map(row => String(row.Section)) ?? [])];
  const visibleSection = sections.includes(activeSection) ? activeSection : sections[0];
  async function download(format:'xlsx'|'pdf') {
    if (busy || editingYearEnd || !canDownload || !archiveReady || !date || empty || (mode==='summary' && !report)) return;
    setError('');setBusy(true);
    try {
      const r = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(payload),format,statusOnly:mode==='summary',summary:mode==='summary',expectedSummary:mode==='summary'?report?.summary:undefined})});
      if (r.status === 409) throw Error('The register has changed. Refresh the summary and download again.');
      if (!r.ok) throw Error('Could not download this report.');
      const url=URL.createObjectURL(await r.blob());
      const a=document.createElement('a'); a.href=url; a.download=presentation ? 'atASSET-'+presentation.title.replaceAll(' ','-')+'-'+date+'.'+format : 'atASSET-'+audienceDisplayLabel(audience).replaceAll(' ','-')+'-'+mode+'.'+format; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e){setError((e as Error).message);} finally {setBusy(false);}
  }
  const count=typeof totalAssets==='number' && scopedIds.length!==totalAssets
    ? scopedIds.length+' of '+totalAssets+' '+(totalAssets===1 ? 'asset' : 'assets')
    : scopedIds.length+' '+(scopedIds.length===1 ? 'asset' : 'assets');
  const additional=archiveKey ? scopedIds.length-new Set(ids).size : 0;
  const subtitle=mode==='summary' && additional>0
    ? count+' including '+additional+(additional===1?' additional disposal':' additional disposals') : count;
  return <LeadActionDialog title={presentation ? presentation.title : audienceDisplayLabel(audience)+(mode==='summary'?' summary':' register download')}
    className={presentation ? statusStyles.frame : undefined}
    assetTitle={subtitle} onClose={onClose} busy={busy}
    footer={<>{mode==='summary' && onBack && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={onBack}>Categories</button>}{canDownload && <><button type="button" disabled={busy || editingYearEnd || !archiveReady || empty || !date || (mode==='summary' && !report)} className={styles.primaryButton} onClick={()=>download('pdf')}>{busy && mode==='summary' ? 'Preparing PDF…' : mode==='summary'?'Download PDF':'PDF report'}</button>
      {mode==='download' && <button type="button" className={styles.secondaryButton} disabled={busy || editingYearEnd || !archiveReady || empty || !date} onClick={()=>download('xlsx')}>Excel workbook</button>}</>}</>}>
    {scopePicker}
    {mode==='download' && audience==='Accountant' && <label>Reporting date<DateInput value={date} onValueChange={setDate} disabled={busy}/></label>}
    {mode==='download' && audience==='Accountant' && !shareToken && onSaveYearEnd && yearEndRegisters && <AccountantYearEnd
      registers={yearEndRegisters} date={date} onSave={onSaveYearEnd} onEditingChange={setEditingYearEnd} disabled={busy}/>}
    {error && <p role="alert">{error} <button type="button" onClick={()=>setAttempt(attempt+1)}>Retry</button></p>}
    {mode==='summary' && report && audience==='Owner' && <nav className={styles.summarySectionTabs} aria-label="Register summary sections">
      {sections.map(label=><button type="button" key={label} aria-pressed={visibleSection===label}
        className={styles.summarySectionTab+' '+(visibleSection===label?styles.summarySectionTabActive:'')} onClick={()=>setActiveSection(label)}>{label}</button>)}
    </nav>}
    {mode==='summary' && (empty ? <p role="status">No shared assets match this selection.</p> :
      !date ? <p role="status">Choose a reporting date to see the summary.</p> :
      report ? presentation ? <PartnerSummary key={audience} {...statusSummary(audience,report.summary)} targets={targets} busy={busy}
        initialView={date===initialState?.date ? initialState : undefined}
        onJump={onJump && ((destination,view)=>{
          onStateChange?.({...view,date});
          onJump({assetId:destination.assetId,field:date===today() ? destination.field : undefined,
            ...(!shareToken && {row:report.rows?.[scopedIds.indexOf(destination.assetId)]})});
        })}/> : <table className={styles.summaryDataTable}><thead><tr><th>Metric</th><th>Result</th></tr></thead>
      <tbody>{report.summary.filter(row=>audience!=='Owner' || row.Section===visibleSection).map((row,index)=><tr key={index}><th>{row.Metric}</th><td>{row.Count}</td></tr>)}</tbody></table> : !error && <p role="status">Loading summary…</p>)}
  </LeadActionDialog>;
}
