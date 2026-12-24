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
  const [reason,setReason]=useState('');
  const plan={metric,daily:Number(daily),days,until};
  const valid=validPlan(plan,metric)&&(!dealer||!!reason.trim());
  return <div className={styles.forecast}>
    <label>{metric} per working day
      <input type="number" min="0.0001" max={metric==='hours'?24:10000} step="any" value={daily} onChange={e=>setDaily(e.target.value)}/>
    </label>
    <div role="group" aria-label="Working days">{allDays.map(d=><button key={d} type="button" aria-pressed={days.includes(d)}
      onClick={()=>setDays(days.includes(d)?days.filter(v=>v!==d):allDays.filter(v=>days.includes(v)||v===d))}>{day[d]}</button>)}</div>
    <strong>{rounded(plan.daily*days.length)} {metric} per week · About {rounded(plan.daily*days.length*365/84)} per month</strong>
    <label>Last day of seasonal adjustment (optional)
      <input type="date" min={usageToday()} value={until} onChange={e=>setUntil(e.target.value)}/>
    </label>
    {dealer && <label>Why do you recommend this rate?<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {initial&&initial.daily*initial.days.length>0 && Math.abs(initial.daily*initial.days.length-plan.daily*days.length)>initial.daily*initial.days.length*.3&&<p>Weekly usage changes by more than 30%. Check your working days and daily amount.</p>}
    <div><button type="button" onClick={cancel} disabled={busy}>Back</button>
    <button type="button" disabled={!valid||busy} onClick={()=>save(plan,reason)}>{dealer?'Send suggestion':'Save adjustment'}</button></div>
  </div>;
}

export function OwnerForecast({metric,rate,settings,active,busy,save}:{metric:string;rate?:MeasuredUsage;settings?:{accepted?:{metric:string;daily:number};plan?:Plan;suggestions:Suggestion[]};active:boolean;busy:boolean;save:(plan:Plan|null,id?:string,dismiss?:boolean,accepted?:number)=>void}){
  const [edit,setEdit]=useState<{initial?:Plan;id?:string}>();
  const plan=validPlan(settings?.plan,metric)?settings.plan:undefined;
  const quality=rate&&confidence(rate);
  const accepted=settings?.accepted?.metric===metric?settings.accepted.daily:undefined;
  const changed=accepted && rate && Math.abs(rate.daily-accepted)>accepted*.3;
  const suggested=rate && quality!=='Low' && quality!=='Stale'?{metric,daily:rounded(rate.daily),days:allDays,until:''}:undefined;
  return <div className={styles.forecast}>
    {rate&&<p><strong>{quality==='Stale'?'Outdated readings':quality+' confidence'}</strong> · {rate.count} reading days · Last reading {rate.value} {metric} on {rate.date}</p>}
    {quality==='Low'&&<p>{rate?.unstable?'Usage varies considerably.':'Too little consistent usage history.'} Check your meter and expected weekly usage.</p>}
    {quality==='Stale'&&<p>Record a new reading to refresh your forecast.</p>}
    {!!changed&&<p>Usage has changed by more than 30% since you approved {rounded(accepted!)} {metric} per day. Review your forecast.</p>}
    {!active&&suggested&&(!accepted||changed)&&<p>Does about {rounded(suggested.daily*7)} {metric} a week match your current workload?</p>}
    <strong>Service and checkup forecasts</strong>
    {active?<p>Using your automatic meter settings. Turn off meter estimates to use a separate forecast.</p>:<>
      <p>{plan?describe(plan):'Automatic · Uses recent readings when confidence is medium or high.'} Forecasts leave your actual reading unchanged.</p>
      {edit?<Editor metric={metric} initial={edit.initial} busy={busy} cancel={()=>setEdit(undefined)}
        save={p=>save(p,edit.id)}/>:<div>
        {(plan||(suggested&&(!accepted||changed)))&&<button type="button" disabled={busy} onClick={()=>save(null,undefined,false,suggested?rate?.daily:undefined)}>{suggested?'Use calculated average':'Return to automatic forecasts'}</button>}
        <button type="button" disabled={busy} onClick={()=>setEdit({initial:plan??suggested})}>Adjust average</button>
      </div>}
    </>}
    {settings?.suggestions.filter(s=>s.metric===metric).map(s=><div className={styles.notice} key={s.id}>
      <strong>{s.name} suggested {describe(s)}</strong><p>{s.reason}</p>
      {!active&&!edit&&<button type="button" disabled={busy} onClick={()=>setEdit({initial:s,id:s.id})}>Review suggestion</button>}
      <button type="button" disabled={busy||!!edit} onClick={()=>save(null,s.id,true)}>Dismiss</button>
    </div>)}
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
