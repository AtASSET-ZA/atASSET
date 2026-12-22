'use client';

import {useEffect, useState} from 'react';
import {toDataURL} from 'qrcode';
import QrCodePreview from './QrCodePreview';
import {PinIcon} from './ScopedPin';
import LeadActionDialog from './leads/LeadActionDialog';
import styles from './MaintenanceShare.module.css';

export function WhatsAppIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.25a8.55 8.55 0 0 0-7.26 13.05l-1.06 3.9 4.04-1.02A8.55 8.55 0 1 0 12 3.25Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M8.55 7.65c.22-.48.45-.5.68-.5h.6c.2 0 .43.05.57.38l.78 1.82c.1.27.08.5-.08.72l-.42.53c-.1.12-.13.28-.05.43.48.9 1.35 1.78 2.34 2.34.15.08.3.05.43-.05l.53-.42c.22-.17.45-.2.72-.08l1.82.78c.33.13.38.37.38.57v.6c0 .23-.02.47-.5.68-.5.22-1.14.34-1.9.24-2.28-.32-5.83-3.86-6.15-6.15-.1-.76.02-1.4.25-1.9Z" fill="currentColor" /></svg>;
}

export function ShareIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="1.8" fill="none">
    <circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/>
    <path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/>
  </svg>;
}

type Job = {id:string; maintenanceType:'service'|'checkup'; triggerType:string};

export function shareSummary(asset:string, job:Job, due:string) {
  return `${asset} • Due ${job.triggerType === 'date' ? 'on' : 'at'} ${due}`;
}

export default function MaintenanceShare({job,summary,cancel}:{
  job:Job; summary:string; cancel:()=>void;
}) {
  const [url,setUrl] = useState('');
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    setError('');
    setUrl('');
    async function prepare() {
      const response = await fetch('/api/access-pins?kind=job&id='+encodeURIComponent(job.id), {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'share'}), signal:controller.signal, cache:'no-store',
      });
      const {path} = await response.json();
      if (!response.ok || typeof path !== 'string' || !/^\/maintenance-reminder\/job-[a-f0-9-]{36}$/.test(path))
        throw Error('Unavailable');
      if (!controller.signal.aborted) setUrl(new URL(path,window.location.origin).href);
    }
    void prepare().catch(()=>{
      if (!controller.signal.aborted) setError('Couldn’t prepare this link. Check that the schedule is still available.');
    });
    return ()=>controller.abort();
  },[job.id,retry]);

  return <ShareDialog work={job.maintenanceType} summary={summary} url={url} onClose={cancel}
    error={error} retry={()=>setRetry(n=>n+1)}/>;
}

export function ShareDialog({work,summary,url,onClose,error,retry}:{
  work:'service'|'checkup'|'maintenance'; summary:string; url:string; onClose:()=>void;
  error?:string; retry?:()=>void;
}) {
  const [copied,setCopied]=useState(0);
  const [manual,setManual]=useState(false);
  const [downloadError,setDownloadError]=useState(false);
  useEffect(()=>{
    if(!copied)return;
    const timer=window.setTimeout(()=>setCopied(0),3000);
    return ()=>window.clearTimeout(timer);
  },[copied]);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setManual(false);
      setCopied(Date.now());
    } catch { setCopied(0); setManual(true); }
  }
  async function download() {
    try {
      const link = document.createElement('a');
      link.href = await toDataURL(url,{width:1024,margin:4,errorCorrectionLevel:'M'});
      link.download = 'atASSET-'+work+'-QR.png';
      link.click();
      setDownloadError(false);
    } catch { setDownloadError(true); }
  }
  const message = [summary,`Open this ${work} in atASSET:`,url].filter(Boolean).join('\n');
  return <LeadActionDialog className={styles.dialog} title={'Share '+work} assetTitle={summary}
    onClose={onClose} closeLabel="Close sharing">
    {error ? <div role="alert">{error} {retry&&<button className={styles.retry} onClick={retry} type="button">Try again</button>}</div>
      : !url ? <p role="status">Preparing link…</p> : <>
      <div className={styles.layout}>
        <figure className={styles.preview}>
          <div><QrCodePreview value={url} label={work+' QR code'}/></div>
          <figcaption>Scan to open this {work}</figcaption>
        </figure>
        <div className={styles.actions}>
          <a className={styles.whatsapp} target="_blank" rel="noopener noreferrer"
            href={'https://wa.me/?text='+encodeURIComponent(message)}>
            <WhatsAppIcon/>Share via WhatsApp
          </a>
          <button className={styles.download} type="button" onClick={download}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/></svg>
            Download QR code
          </button>
          <button className={styles.copy} type="button" onClick={copyLink}>
            <svg aria-hidden="true" viewBox="0 0 24 24">{copied
              ? <path d="m4 12 5 5L20 6"/>
              : <><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>}</svg>
            <span aria-live="polite">{copied?'Link copied':'Copy link'}</span>
          </button>
          {manual && <label>Copy this link manually<input readOnly value={url} onFocus={e=>e.target.select()}/></label>}
          {downloadError && <p role="alert">Download failed. Please try again.</p>}
        </div>
      </div>
      <p className={styles.notice}><PinIcon/>Share the PIN separately. It’s not included in the QR code or link.</p>
    </>}
  </LeadActionDialog>;
}
