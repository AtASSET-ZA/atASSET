'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import type { AssetOption } from '../../app/my-invoices/my-invoices-client';
import LeadActionDialog from './LeadActionDialog';
import styles from './SharedAssetContributionDialog.module.css';
const OwnerCostWizard = dynamic(()=>import('../../app/my-invoices/my-invoices-client'),{ssr:false});
export default function SharedOwnerCostDialog({endpoint,assetTitle,onClose,onSaved,canUploadDocuments}:{canUploadDocuments?:boolean;endpoint:string;assetTitle:string;onClose:()=>void;onSaved?:()=>void}) {
  const router=useRouter();
  const [asset,setAsset]=useState<AssetOption|null>(null);
  const [invoiceOnly,setInvoiceOnly]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [requestId]=useState(()=>crypto.randomUUID());
  useEffect(()=>{const controller=new AbortController();fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'Could not open this asset.');if (!controller.signal.aborted) {setInvoiceOnly(data.invoiceOnly===true);setAsset(data.asset ?? null);}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[endpoint]);
  async function send(path:string,form:FormData) {
    form.set('requestId',requestId);
    const response=await fetch(path,{method:'POST',body:form});const data=await response.json();
    if(!response.ok)throw Error(data.code==='CAPTURE_DAILY_LIMIT'?data.code:data.error||'Could not save. Please try again.');
    return data;
  }
  function saved(text:string){setMessage(text);router.refresh();onSaved?.();}
  if(invoiceOnly && !message) return <LeadActionDialog title="Upload invoice" assetTitle={assetTitle} onClose={()=>{if(!busy)onClose();}}>
    <form className={styles.form} onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const form=new FormData(e.currentTarget);
      form.set('action','invoice');
      setBusy(true);setError('');
      try {await send(endpoint,form);saved('Invoice sent to the owner for review. No cost was added.');}
      catch(cause){setError(cause instanceof Error?cause.message:'Could not upload the invoice.');}
      finally{setBusy(false);}
    }}>
      <p>Send the invoice to the owner. This will not add a cost.</p>
      <label>Invoice number (optional)<input name="reference" maxLength={120} disabled={busy} placeholder="Helps the owner match the invoice"/></label>
      <label className={styles.upload}>Invoice file<input name="file" required type="file" disabled={busy} accept="application/pdf,image/jpeg,image/png,image/webp"/>
        <small>One PDF, JPG, PNG or WebP up to 12 MB</small></label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" disabled={busy}>{busy?'Uploading…':'Upload invoice'}</button></div>
    </form>
  </LeadActionDialog>;
  if(!asset||message)return <LeadActionDialog title={invoiceOnly?'Upload invoice':'Add asset cost'} assetTitle={assetTitle} onClose={onClose}><div className={styles.success}>{error?<p role="alert">{error}</p>:message?<><p role="status">{message}</p><button type="button" onClick={onClose}>Done</button></>:<p role="status">Loading cost options…</p>}</div></LeadActionDialog>;
  return <Suspense fallback={null}><OwnerCostWizard initialAssetId={asset.id} initialOpenAdd sharedFlow={{asset,canUploadDocuments,allowanceEndpoint:`${endpoint}/allowance`,onClose,onSaved:saved,
    save:async(draft,file)=>{const form=new FormData();form.set('draft',JSON.stringify(draft));if(file)form.set('file',file);await send(endpoint,form);},
    capture:async(file,note,category)=>{const form=new FormData();form.set('file',file);form.set('note',note);form.set('costCategory',category);return (await send(`${endpoint}/capture`,form)).request;},
  }}/></Suspense>;
}
