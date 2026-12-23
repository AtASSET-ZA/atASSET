'use client';

import {useEffect, useState} from 'react';
import {toDataURL} from 'qrcode';
import QrCodePreview from './QrCodePreview';
import {PinIcon} from './ScopedPin';
import LeadActionDialog from './leads/LeadActionDialog';
import styles from './MaintenanceShare.module.css';

export function WhatsAppIcon({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <g fill="currentColor" stroke="none">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.009-.371-.011-.57-.011-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479s1.065 2.875 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.693.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.981.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.436-9.884 9.892-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.892 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.14 1.588 5.945L.057 24l6.3-1.654a11.882 11.882 0 0 0 5.69 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </g>
  </svg>;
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
