'use client';
import {useEffect,useState} from 'react';
import CostDetailIcon from './CostDetailIcon';
import styles from '../app/maintenance/page.module.css';

type Status={recipient:string;last?:string;failed?:boolean;pending?:boolean;next:string};
export default function MaintenanceEmailStatus({id,workshop=false}:{id:string;workshop?:boolean}){
  const [info,setInfo]=useState<Status|null>();
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try{
        const res=await fetch('/api/maintenance-reminders/'+encodeURIComponent(id)+'?delivery=1',
          {cache:'no-store',signal:controller.signal});
        if(workshop && res.status===403){
          if(!controller.signal.aborted)setInfo({recipient:'Access restricted',next:'Ask the asset owner to confirm email reminders.'});
          return;
        }
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!controller.signal.aborted)setInfo(data.recipient?data:null);
      }catch{if(!controller.signal.aborted)setInfo(null);}
    }
    void load();
    const timer=setInterval(()=>{if(!document.hidden)void load()},60000);
    return ()=>{controller.abort();clearInterval(timer)};
  },[id,workshop]);
  const off=info?.recipient==='Off';
  const paused=info?.next==='Paused or disabled';
  const stamp=info?.last ? new Date(info.last) : null;
  return <div className={styles.emailReminder}>
    <dt><CostDetailIcon kind="mail"/>Email reminders</dt>
    <dd>
      {!info ? <span role="status">{info===null?'Email status unavailable.':'Checking email status…'}</span>
        : off ? <><strong>Off</strong> · No email scheduled</>
        : <>
          {info.failed!==undefined && <><strong>{paused?'Paused':'On'}</strong> · </>}
          {info.recipient}
          {stamp && <span className={styles.emailLine}>Last sent <time dateTime={info.last}
            title={stamp.toLocaleTimeString('en-GB',{timeZone:'Africa/Johannesburg'})+' SAST'}>
            {stamp.toLocaleDateString('en-GB',{dateStyle:'long',timeZone:'Africa/Johannesburg'})}</time></span>}
          {info.pending && <span className={styles.emailLine} role="status">Waiting to send</span>}
          {info.failed && <strong className={styles.emailLine} role="alert">Latest send failed</strong>}
          {!paused && !(info.pending && info.next==='Due now') &&
            <span className={styles.emailLine}>{info.failed!==undefined && !info.pending && !info.failed && 'Next '}<strong>{info.next}</strong></span>}
        </>}
    </dd>
  </div>;
}
