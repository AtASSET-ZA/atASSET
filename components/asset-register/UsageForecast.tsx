'use client';
import {useState} from 'react';
import {usageToday,type MeasuredUsage} from '../../lib/average-usage-math';
import {allDays,confidence,validPlan,type Plan,type Suggestion} from '../../lib/usage-forecast';
import styles from './AssetAverageUsage.module.css';

const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const describe=(p:Plan)=>p.daily+' '+p.metric+' per working day · '+p.days.map(d=>day[d]).join(', ')+(p.until?' through '+p.until:'');
const rounded=(n:number)=>Number(n.toFixed(4));

function Editor({metric,initial,dealer,save,cancel,busy}:{metric:string;initial?:Plan;dealer?:boolean;save:(plan:Plan,reason:string)=>void;cancel:()=>void;busy:boolean}){
  const [daily,setDaily]=useState(initial?String(initial.daily):'');
  const [days,setDays]=useState(initial?.days??allDays);
  const [until,setUntil]=useState(initial?.until??'');
  const [temporary,setTemporary]=useState(!!initial?.until);
  const [reason,setReason]=useState('');
  const plan={metric,daily:Number(daily),days,until};
  const valid=(!temporary||!!until)&&validPlan(plan,metric)&&(!dealer||!!reason.trim());
  return <div className={styles.forecast}>
    <label>{metric==='hours'?'Hours':'Kilometres'} per working day
      <input type="number" min="0.0001" max={metric==='hours'?24:10000} step="any" value={daily} onChange={e=>setDaily(e.target.value)}/>
    </label>
    <div role="group" aria-label="Working days">{allDays.map(d=><button key={d} type="button" disabled={busy} aria-pressed={days.includes(d)}
      onClick={()=>setDays(days.includes(d)?days.filter(v=>v!==d):allDays.filter(v=>days.includes(v)||v===d))}>{day[d]}</button>)}</div>
    <strong>{rounded(plan.daily*days.length)} {metric} per week · About {rounded(plan.daily*days.length*365/84)} per month</strong>
    <label className={styles.temporary}><input type="checkbox" checked={temporary} onChange={e=>{setTemporary(e.target.checked);if(!e.target.checked)setUntil('');}}/>Temporary adjustment</label>
    {temporary&&<label>Last day of adjustment
      <input type="date" min={usageToday()} value={until} onChange={e=>setUntil(e.target.value)}/>
    </label>}
    {dealer && <label>Why do you recommend this rate?<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {initial&&initial.daily*initial.days.length>0 && Math.abs(initial.daily*initial.days.length-plan.daily*days.length)>initial.daily*initial.days.length*.3&&<p>Weekly usage changes by more than 30%. Check your working days and daily amount.</p>}
    <div><button type="button" onClick={cancel} disabled={busy}>Back</button>
    <button type="button" disabled={!valid||busy} onClick={()=>save(plan,reason)}>{dealer?'Send suggestion':'Save'}</button></div>
  </div>;
}

type OwnerProps={
  metric:string;
  rate?:MeasuredUsage;
  settings?:{accepted?:{metric:string;daily:number};plan?:Plan;suggestions:Suggestion[]};
  meter?:Plan;
  busy:boolean;
  close:()=>void;
  record:()=>void;
  estimates:()=>void;
  save:(plan:Plan|null,id?:string,dismiss?:boolean,accepted?:number)=>void;
};

export function OwnerForecast({metric,rate,settings,meter,busy,close,record,estimates,save}:OwnerProps){
  const [edit,setEdit]=useState<{initial?:Plan;id?:string}>();
  const plan=meter??(validPlan(settings?.plan,metric)?settings.plan:undefined);
  const quality=rate&&confidence(rate);
  const automatic=rate && (quality==='High'||quality==='Medium') ? rate : undefined;
  const accepted=settings?.accepted?.metric===metric?settings.accepted.daily:undefined;
  const changed=accepted!=null && rate && Math.abs(rate.daily-accepted)>accepted*.3;
  const initial=automatic?{metric,daily:rounded(automatic.daily),days:allDays,until:''}:undefined;
  const unit=metric==='hours'?'hours':'km';
  const format=(n:number)=>n.toLocaleString('en-ZA',{maximumFractionDigits:n<1?4:2});
  if(edit) return <>
    <Editor metric={metric} initial={edit.initial} busy={busy} cancel={()=>setEdit(undefined)}
      save={p=>save(p,edit.id)}/>
    {plan && automatic && !edit.id && <button className={styles.secondary} type="button" disabled={busy}
      onClick={()=>save(null,undefined,false,automatic.daily)}>Use calculated average · {format(automatic.daily)} {unit} per day</button>}
  </>;

  const weekly=plan?plan.daily*plan.days.length:0;
  const values=plan?[plan.daily,weekly*365/84,weekly*365/7]:automatic?[automatic.daily,automatic.monthly,automatic.annual]:null;
  return <div className={styles.review}>
    {values ? <>
      <div className={styles.basis}>
        {plan?<span>{meter?'Meter estimate':'Your average'} · {plan.days.map(d=>day[d]).join(', ')}{plan.until?' through '+plan.until:''}</span>
          :automatic&&<>
            <span>Calculated from {automatic.count} readings over {automatic.days} days</span>
            <span className={styles.confidence} data-level={quality}>{quality==='High'?'✓ ':''}{quality} confidence</span>
          </>}
      </div>
      <div className={styles.tiles}>
        {values.map((value,i)=><div key={i}>
          <span>{[plan&&plan.days.length<7?'Per working day':'Per day','Per month','Per year'][i]}</span>
          <strong>{format(value)} {unit}</strong>
        </div>)}
      </div>
      {!plan&&changed&&<p role="status">Your average has changed by more than 30%. Check the figures before confirming.</p>}
    </>:<div className={styles.empty}>
      <h4>How would you like to get started?</h4>
      <p>{quality==='Stale'?'Add a recent meter reading to update your average.':rate?.unstable?'Your readings vary too much for a reliable average.':'We need more readings to calculate a reliable average.'}</p>
    </div>}
    {settings?.suggestions.filter(s=>s.metric===metric).map(s=><div className={styles.notice} key={s.id}>
      <strong>{s.name} suggested {describe(s)}</strong><p>{s.reason}</p>
      <div className={styles.reviewActions}>
        <button className={styles.secondary} type="button" disabled={busy} onClick={()=>save(null,s.id,true)}>Dismiss</button>
        <button className={styles.primary} type="button" disabled={busy} onClick={()=>meter?estimates():setEdit({initial:s,id:s.id})}>{meter?'Manage meter estimates':'Review suggestion'}</button>
      </div>
    </div>)}
    <div className={styles.reviewActions}>
      {values?<>
        <button className={styles.secondary} type="button" disabled={busy} onClick={()=>meter?estimates():setEdit({initial:plan??initial})}>Edit average</button>
        <button className={styles.primary} type="button" disabled={busy} onClick={()=>plan?close():save(null,undefined,false,automatic?.daily)}>{busy?'Saving…':'Confirm'}</button>
      </>:<>
        <button className={styles.secondary} type="button" disabled={busy} onClick={record}>Record meter reading</button>
        <button className={styles.primary} type="button" disabled={busy} onClick={()=>setEdit({})}>Enter expected usage</button>
      </>}
    </div>
  </div>;
}

export function DealerForecast({accessId,metric}:{accessId:string;metric:string}){
  const [opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [initial,setInitial]=useState<Plan>();
  async function request(plan?:Plan,reason?:string){
    setBusy(true);
    try{
      const response=await fetch('/api/dealer/maintenance/'+encodeURIComponent(accessId),{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:plan?'suggestForecast':'reviewForecast',plan,reason})});
      if(!response.ok) throw Error();
      const data=await response.json();
      if(plan){setMessage('Sent for owner review in Average usage settings.');setOpened(false);}
      else{
        setMessage(data.daily!=null?rounded(data.daily)+' '+metric+' per day · '+data.count+' reading days · Last reading '+data.date:'No measured average available.');
        setInitial(data.trusted?{metric,daily:rounded(data.daily),days:allDays,until:''}:undefined);
        setOpened(true);
      }
    }catch{setMessage('Could not complete this request. Check your access and try again.');}
    finally{setBusy(false);}
  }
  return <div className={styles.forecast}>
    {!opened&&<button type="button" disabled={busy} onClick={()=>void request()}>Review average usage</button>}
    <span role="status">{message}</span>
    {opened&&<Editor dealer metric={metric} busy={busy} initial={initial} save={request} cancel={()=>{setOpened(false);setMessage('');}}/>}
  </div>;
}
