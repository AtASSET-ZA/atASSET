'use client';
import {useEffect,useState} from 'react';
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
  if(!info)return <p role="status">{info===null?'Email status unavailable.':'Checking email status…'}</p>;
  return <dl className={styles.ledgerDetailGroup} aria-label="Email reminders">
    <div><dt>Reminder recipient</dt><dd style={{overflowWrap:'anywhere'}}>{info.recipient}</dd></div>
    {info.failed!==undefined&&<div><dt>{info.pending?'Reminder status':'Last reminder sent'}</dt><dd>{info.pending?'Waiting to send':info.last?new Date(info.last).toLocaleString('en-GB',
      {dateStyle:'long',timeStyle:'short',timeZone:'Africa/Johannesburg'})+' SAST':'No send recorded for this schedule'}
      {info.failed&&<strong role="alert"> · Latest send failed</strong>}</dd></div>}
    <div><dt>Next reminder</dt><dd>{info.next}</dd></div>
  </dl>;
}
