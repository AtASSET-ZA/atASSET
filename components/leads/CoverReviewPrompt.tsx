'use client';

import {useEffect,useState} from 'react';
import {VAT_RATE} from '../../lib/pricing-vat';
import {insuranceMoney,type CoverComparison} from '../../lib/shared-insurance-card';
import type {FactEditor} from '../../lib/shared-fact-editor';
import {createPortal} from '../WebsitePortal';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import VatSwitch,{type AssetVatBasis} from '../asset-register/AssetVatPicker';
import {DocumentIcon} from '../asset-register/ShareRecipientIcons';
import {useLeadDialog} from './useLeadDialog';
import chrome from '../AccountDialog.module.css';
import overlay from '../DealerAssetCorrectionEditor.module.css';
import styles from './CoverReviewPrompt.module.css';

type Review = {
  comparison:CoverComparison;
  title:string;
  insurer:string;
  policy:string;
  valuationBasis:string;
  photo?:string;
  documentsEndpoint?:string;
};

export default function CoverReviewPrompt({label,editor,onEdit,...review}:Review & {
  label:string;
  editor?:FactEditor;
  onEdit:(editor:FactEditor,trigger:HTMLButtonElement)=>void;
}) {
  const [trigger,setTrigger]=useState<HTMLButtonElement|null>(null);
  return <>
    <button type="button" aria-haspopup="dialog" onClick={event=>{
      event.currentTarget.focus({preventScroll:true});
      setTrigger(event.currentTarget);
    }}>{label} ›</button>
    {trigger && createPortal(<CoverReviewDialog {...review} onClose={()=>setTrigger(null)}
      onEdit={editor ? ()=>{setTrigger(null);onEdit(editor,trigger);} : undefined}/>,document.body)}
  </>;
}

type Schedule = {id:string;title:string;documentType?:string;downloadable?:boolean};

// The asset can have other insurance files, or list documents the recipient cannot open.
function usePolicySchedules(endpoint?:string) {
  const [result,setResult]=useState<{endpoint:string;files:Schedule[]}>();
  useEffect(()=>{
    if(!endpoint) return;
    const controller=new AbortController();
    fetch(endpoint,{cache:'no-store',signal:controller.signal})
      .then(response=>response.ok ? response.json() : null)
      .then(data=>{
        if(controller.signal.aborted || !Array.isArray(data?.documents)) return;
        const files=data.documents.filter((file:Schedule)=>file.documentType==='insurance-schedule' && file.downloadable===true && file.id);
        setResult({endpoint,files});
      })
      .catch(()=>{}); // A file lookup failure must not block the comparison.
    return ()=>controller.abort();
  },[endpoint]);
  return result && result.endpoint===endpoint ? result.files : [];
}

export function CoverReviewDialog({comparison,title,photo,insurer,policy,valuationBasis,documentsEndpoint,onClose,onEdit}:Review & {
  onClose:()=>void;
  onEdit?:()=>void;
}) {
  const ref=useLeadDialog(onClose);
  const [basis,setBasis]=useState<AssetVatBasis>('Excluding VAT');
  const [failedPhoto,setFailedPhoto]=useState<string>();
  const schedules=usePolicySchedules(documentsEndpoint);
  const included=!comparison.noVat && basis==='Including VAT';
  // Keep cents through the subtraction and preserve an original VAT-inclusive entry.
  function cents(net:number,gross:number|null=null) {
    if(included && gross!==null) return Math.round(gross*100);
    const netCents=Math.round(net*100);
    return included ? netCents+Math.round(netCents*VAT_RATE) : netCents;
  }
  const insured=cents(comparison.insuredExVat,comparison.insuredInclVat);
  const replacement=cents(comparison.replacementExVat);
  const gap=replacement-insured;
  const maximum=Math.max(insured,replacement);
  const metric=(label:string,icon:string,value:number)=><div className={styles.metric}>
    <span><AssetDetailIcon kind={icon}/>{label}</span>
    <strong>{insuranceMoney(value/100)}</strong>
    <div className={styles.bar} aria-hidden="true"><i data-cover-bar style={{width:(100*value/maximum)+'%'}}/></div>
  </div>;
  const fact=(label:string,icon:string,value:string)=><div>
    <dt><AssetDetailIcon kind={icon}/>{label}</dt><dd>{value || 'Not recorded'}</dd>
  </div>;
  return <div className={overlay.overlay+' '+styles.reviewHost} data-website-overlay data-page-scroll-lock role="presentation"
    onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section ref={ref} className={chrome.surface+' '+styles.dialog} role="dialog" aria-modal="true"
      tabIndex={-1} data-cover-review aria-label="Cover review">
      <header className={styles.header}>
        <div><h2>Cover review</h2><p>{title}</p></div>
        {comparison.noVat ? <strong>No VAT</strong> :
          <VatSwitch label="Include VAT in cover review" value={basis} onChange={setBasis}/>}
        <button className={chrome.close} data-modal-close="true" type="button" aria-label="Close cover review" onClick={onClose}>×</button>
      </header>
      <div className={styles.body}>
        <div className={styles.values}>
          {photo && failedPhoto!==photo
            ? <img src={photo} className={styles.photo} alt={title} onError={()=>setFailedPhoto(photo)}/>
            : <div className={styles.placeholder}><AssetDetailIcon kind="cube"/>No photo available</div>}
          <div className={styles.amounts}>
            {metric('Sum insured','finance',insured)}
            {metric('Replacement value','replacement',replacement)}
          </div>
        </div>
        <dl className={styles.facts}>
          {fact('Insurer','insurance',insurer)}
          {fact('Policy number','registration',policy)}
          {fact('Valuation basis','calculator',valuationBasis)}
        </dl>
        <div className={styles.notice} aria-live="polite">
          <AssetDetailIcon kind={gap ? 'alert' : 'info'}/>
          {gap ? <span>The sum insured is <b>{insuranceMoney(Math.abs(gap)/100)} {gap>0 ? 'below' : 'above'}</b> the replacement value.</span>
            : <span>The sum insured matches the replacement value.</span>}
        </div>
      </div>
      {(schedules.length>0 || onEdit) && <footer className={styles.footer}>
        {schedules.map(file=><a key={file.id} href={documentsEndpoint+'?id='+encodeURIComponent(file.id)} download
          className={styles.schedule} title={file.title}><DocumentIcon/>View policy schedule{schedules.length>1 && ' · '+file.title}</a>)}
        {onEdit && <button className={styles.edit} type="button" onClick={onEdit}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 5 4 4M3.5 20.5 8 20 21 7a1.8 1.8 0 0 0 0-2.5L19.5 3A1.8 1.8 0 0 0 17 3L4 16z"/>
          </svg>Edit sum insured
        </button>}
      </footer>}
    </section>
  </div>;
}
