'use client';

import {useState} from 'react';
import styles from '../app/maintenance/page.module.css';

type MeterJob = {
  id:string; usageMetric?:string|null; currentUsage?:number|null;
  readingWarning?:string; status?:string;
};

export default function MaintenanceReadingWarning({record,assetId,onSaved}:{
  record:MeterJob;assetId:string;onSaved?:()=>Promise<unknown>;
}){
  const [open,setOpen]=useState(false);
  const [value,setValue]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if(!record.readingWarning || record.status!=='upcoming')return null;
  const unit=record.usageMetric==='km'?'km':'machine hours';
  return <div className={styles.readingWarning} onClick={e=>e.stopPropagation()}>
    <strong>{record.readingWarning}</strong>
    {!open && (onSaved ? <button type="button" onClick={()=>setOpen(true)}>Update usage</button> : <span>Confirm the meter reading with the owner.</span>)}
    {open && onSaved && <form onSubmit={async e=>{
      e.preventDefault();
      if(busy || !value.trim())return;
      setBusy(true);setError('');
      try{
        const result=await fetch('/api/maintenance/'+encodeURIComponent(record.id)+'/reading',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({assetId,metric:record.usageMetric,reading:Number(value)})
        });
        if(!result.ok)throw Error((await result.json()).error);
        setOpen(false);setValue('');
        await onSaved();
      }catch(cause){setError(cause instanceof Error ? cause.message : 'Could not save the reading.');}
      finally{setBusy(false);}
    }}>
      <label>Actual {unit} today
        <input type="number" inputMode="decimal" step="0.01" min={record.currentUsage??0} required
          value={value} onChange={e=>setValue(e.target.value)} disabled={busy}/>
      </label>
      <button type="button" disabled={busy} onClick={()=>{setOpen(false);setValue('');setError('');}}>Cancel</button>
      <button type="submit" disabled={busy}>{busy?'Saving…':'Confirm reading'}</button>
      {error && <span role="alert">{error}</span>}
    </form>}
  </div>;
}
