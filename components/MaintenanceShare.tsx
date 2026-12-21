'use client';

import {useEffect, useRef, useState} from 'react';
import {toDataURL} from 'qrcode';
import QrCodePreview from './QrCodePreview';
import {PinIcon} from './ScopedPin';
import tone from './AssetChoiceTone.module.css';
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
  const type = job.maintenanceType === 'service' ? 'Service' : 'Checkup';
  return `${asset} • ${type} ${job.triggerType === 'date' ? 'on' : 'at'} ${due}`;
}

export default function MaintenanceShare({job, summary, back, cancel}:{
  job: Job; summary:string; back:()=>void; cancel:()=>void;
}) {
  const [url,setUrl] = useState('');
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const [qr,setQr] = useState(false);
  const [copied,setCopied] = useState(false);
  const [manual,setManual] = useState(false);
  const [downloadError,setDownloadError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();},[qr]);
  useEffect(()=>{
    if (!copied) return;
    const timer = window.setTimeout(()=>setCopied(false),2000);
    return ()=>clearTimeout(timer);
  },[copied]);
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

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setManual(false);
      setCopied(true);
    } catch { setManual(true); }
  }
  async function download() {
    try {
      const link = document.createElement('a');
      link.href = await toDataURL(url,{width:1024,margin:4,errorCorrectionLevel:'M'});
      link.download = 'atASSET-'+job.maintenanceType+'-QR.png';
      link.click();
      setDownloadError(false);
    } catch { setDownloadError(true); }
  }
  const message = `${summary}\nOpen this ${job.maintenanceType} in atASSET:\n${url}`;
  return <div className={styles.share}>
    <h3 ref={heading} tabIndex={-1}>{qr ? 'Scan to open this '+job.maintenanceType : 'How would you like to share this '+job.maintenanceType+'?'}</h3>
    {error ? <div role="alert">{error} <button className={styles.control} onClick={()=>setRetry(n=>n+1)} type="button">Try again</button></div>
      : !url ? <p role="status">Preparing link…</p>
      : qr ? <div className={styles.preview}>
        <QrCodePreview value={url} label={job.maintenanceType+' QR code'}/>
        <button className={styles.control} type="button" onClick={download}>Download QR</button>
        {downloadError && <p role="alert">Download failed. Please try again.</p>}
      </div> : <>
      <div className={styles.options}>
        <a className={tone.card} data-tone="green" target="_blank" rel="noopener noreferrer"
          href={'https://wa.me/?text='+encodeURIComponent(message)}>
          <span className={tone.icon}><WhatsAppIcon/></span>
          <strong>WhatsApp</strong><small>Send a message.</small>
        </a>
        <button className={tone.card} data-tone="blue" type="button" onClick={()=>{setQr(true);setManual(false);}}>
          <span className={tone.icon}><svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="2" strokeLinejoin="round">
            <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 13v4h3v4m4-1v2m-8-1h1m4-7h3v3M6 6.5h1m10 0h1m-12 11h1"/>
          </svg></span>
          <strong>QR code</strong><small>Scan or download.</small>
        </button>
        <button className={tone.card} data-tone="purple" type="button" onClick={copyLink}>
          <span className={tone.icon}><svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round">
            <path d="M10 13a5 5 0 0 0 7 .1l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.1l-4 4a5 5 0 0 0 7 7l2-2"/>
          </svg></span>
          <strong aria-live="polite">{copied?'Copied':'Copy link'}</strong><small>Share anywhere.</small>
        </button>
      </div>
      {manual && <label>Copy this link manually<input readOnly value={url} onFocus={e=>e.target.select()}/></label>}
    </>}
    <p className={styles.notice}><PinIcon/>Share the PIN separately.</p>
    <div className={styles.footer}>
      <button className={styles.control} type="button" onClick={qr?()=>setQr(false):back}>Back</button>
      <button className={styles.control} type="button" onClick={cancel}>Cancel</button>
    </div>
  </div>;
}
