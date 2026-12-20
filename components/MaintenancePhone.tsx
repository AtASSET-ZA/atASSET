'use client';
import ShareModalCloseButton from "./asset-register/ShareModalCloseButton";
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import styles from './MaintenancePhone.module.css';

const endpoint='/api/maintenance-phone';
const scope='/maintenance-alerts/';
type Settings={viewer:string;publicKey:string;allowed:boolean;enabled:boolean};
function installed(){
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & {standalone?:boolean}).standalone);
}
async function ready(){
  const registration=await navigator.serviceWorker.register('/maintenance-phone.js',{scope,updateViaCache:'none'});
  if(!registration.active){
    const worker=registration.installing||registration.waiting;
    if(!worker)throw Error();
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(reject,10000);
      function check(){
        if(worker?.state==='activated'){clearTimeout(timer);worker.removeEventListener('statechange',check);resolve();}
      }
      worker.addEventListener('statechange',check); check();
    });
  }
  return registration;
}

export default function MaintenancePhone({prompt=false}:{prompt?:boolean}){
  const [settings,setSettings]=useState<Settings>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [hidden,setHidden]=useState(false);
  useEffect(()=>{
    if(!installed()||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return;
    let mounted=true;
    async function check(){
      const response=await fetch(endpoint,{cache:'no-store'});
      if(!response.ok)return;
      const data:Settings=await response.json();
      const registration=await navigator.serviceWorker.getRegistration(scope);
      const active=Boolean(data.enabled && Notification.permission==='granted' && await registration?.pushManager.getSubscription());
      if(prompt && (active || !data.allowed || Notification.permission==='denied' || localStorage.getItem('phone-asked:'+data.viewer)))return;
      if(mounted)setSettings({...data,enabled:active});
    }
    void check().catch(()=>{if(!prompt)setError('Could not check phone notifications.');});
    return ()=>{mounted=false;};
  },[prompt]);
  if(!settings||hidden)return error?<span role="alert">{error}</span>:null;
  const {enabled,allowed,viewer,publicKey}=settings;
  function dismiss(){
    try{localStorage.setItem('phone-asked:'+viewer,'1');}catch{}
    setHidden(true);
  }
  async function change(){
    if(busy)return;
    setBusy(true);setError('');
    try{
      if(!enabled && await Notification.requestPermission()!=='granted'){
        setError('Allow notifications in your phone settings, then try again.');return;
      }
      const registration=await ready();
      const old=await registration.pushManager.getSubscription();
      if(!enabled)await old?.unsubscribe();
      const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
      const subscription=enabled?null:await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({viewer,action:enabled?'disable':'enable',subscription})});
      if(!response.ok){await subscription?.unsubscribe();throw Error();}
      if(enabled)await old?.unsubscribe();
      try{localStorage.setItem('phone-asked:'+viewer,'1');}catch{}
      setSettings(current=>current&&({...current,enabled:!enabled}));
      if(prompt)dismiss();
    }catch{setError('Could not update this phone. Check permissions and try again.');}
    finally{setBusy(false);}
  }
  const actions=<>
    {error && <p role="alert">{error}</p>}
    <div className={styles.actions}>
      {prompt && <button type="button" disabled={busy} onClick={dismiss}>Not now</button>}
      <button type="button" disabled={busy||(!allowed&&!enabled)} onClick={()=>void change()}>
        {busy?'Saving…':enabled?'Turn off on this phone':'Enable on this phone'}
      </button>
    </div>
  </>;
  if(!prompt)return <div className={styles.settings}><strong>Maintenance alerts on this phone</strong>
    {!allowed && <p>Enable maintenance alerts for the account first.</p>}{actions}</div>;
  return createPortal(<dialog ref={node=>{if(node&&!node.open)node.showModal();}} aria-labelledby="maintenance-alert-title"
    className={styles.prompt} onCancel={dismiss}>
    <div className={styles.heading}><h2 id="maintenance-alert-title">Enable maintenance alerts?</h2>
      <ShareModalCloseButton aria-label="Close maintenance alerts" disabled={busy} onClick={dismiss} />
    </div>
    <p>Get a notification on this phone when someone assigns work to you or your service is due.</p>
    {actions}
  </dialog>,document.body);
}
