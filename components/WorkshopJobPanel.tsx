'use client';

import DateInput from './DateInput';
import {useState} from 'react';
import {usageToday} from '../lib/average-usage-math';
import type {WorkshopJob} from '../lib/workshop-job';
import styles from './WorkshopJobPanel.module.css';

export default function WorkshopJobPanel({job,id,access,refresh}:{
  job:WorkshopJob;id:string;access?:string;refresh:()=>Promise<unknown>;
}){
  const [busy,setBusy]=useState(false);
  const [date,setDate]=useState(job.date||'');
  const [problem,setProblem]=useState('');
  const [editing,setEditing]=useState<'date'|'problem'>();
  const [error,setError]=useState('');
  async function send(reply:string){
    setBusy(true);setError('');
    try{
      const response=await fetch(access?'/api/dealer/maintenance/'+encodeURIComponent(access):'/api/maintenance/'+encodeURIComponent(id),{
        method:access?'POST':'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'workshopReply',maintenanceId:id,version:job.version,reply,date,problem})
      });
      if(!response.ok || !(await response.json()).ok)throw Error();
      setEditing(undefined);
      if(await refresh()===false)throw Error();
    }catch{setError('Check your access and refresh to see the latest booking before trying again.');}
    finally{setBusy(false);}
  }
  const pending=job.problem&&!job.decision;
  const accepted=job.status==='Accepted'||job.status==='Booked';
  return <section className={styles.panel} aria-label="Workshop booking" onClick={event=>event.stopPropagation()}>
    <strong>{job.status==='Scheduled'?'Awaiting workshop response':job.status==='Declined'?'Workshop declined · Reassign this job':job.status}
      {job.date && ' for '+new Date(job.date).toLocaleDateString('en-GB',{timeZone:'UTC',dateStyle:'long'})}</strong>
    {job.problem&&<p>{job.problem} · <strong>{job.decision||'Awaiting owner approval'}</strong></p>}
    <div>
      {!access && pending && <>
        <button disabled={busy} onClick={()=>send('approve')}>Approve work</button>
        <button disabled={busy} data-decline onClick={()=>send('reject')}>Decline work</button>
      </>}
      {access && !editing && <>
        {!accepted && <button disabled={busy} onClick={()=>send('accept')}>Accept job</button>}
        {accepted && <button disabled={busy} onClick={()=>setEditing('date')}>{job.date?'Change booking':'Book a date'}</button>}
        {accepted && !job.problem && <button disabled={busy} onClick={()=>setEditing('problem')}>Request approval</button>}
        {job.status!=='Declined' && !pending && <button disabled={busy} data-decline onClick={()=>send('decline')}>Decline job</button>}
      </>}
      {editing==='date' && <>
        <DateInput autoSlashes aria-label="Agreed booking date" min={usageToday()} value={date} onValueChange={setDate}/>
        <button disabled={busy||!date||date<usageToday()} onClick={()=>send('book')}>Confirm booking</button>
      </>}
      {editing==='problem' && <>
        <textarea aria-label="Work requiring approval" placeholder="Describe the problem and proposed work" value={problem} maxLength={500} onChange={e=>setProblem(e.target.value)}/>
        <button disabled={busy||!problem.trim()} onClick={()=>send('problem')}>Ask owner</button>
      </>}
      {editing && <button disabled={busy} onClick={()=>setEditing(undefined)}>Cancel</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
  </section>;
}
