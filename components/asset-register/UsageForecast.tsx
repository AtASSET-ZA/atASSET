'use client';
import {useState} from 'react';
import {usageToday,type MeasuredUsage} from '../../lib/average-usage-math';
import {type Season,activeSeason,nextDay,seasonError,allDays,confidence,validPlan,type Plan,type Suggestion} from '../../lib/usage-forecast';
import styles from './AssetAverageUsage.module.css';

const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const describe=(p:Plan)=>p.metric==='percentage'?percent(p.daily*365)+' per year':p.daily+' '+p.metric+' per working day · '+p.days.map(d=>day[d]).join(', ')+(p.until?' through '+p.until:'');
const rounded=(n:number)=>Number(n.toFixed(4));

const percent=(value:number)=>(value>0 && value<.005?'<0.01':String(Number(value.toFixed(2))))+'%';
function lifeLeft(used:number|null|undefined,annual:number){
  if(used==null || !annual)return '—';
  const months=Math.round((100-used)*12/annual);
  if(used>=100)return '0 mo';
  if(!months)return '< 1 mo';
  const years=Math.floor(months/12);
  return [years?years+(years===1?' yr':' yrs'):'',months%12?months%12+' mo':''].filter(Boolean).join(' ');
}

type EditorProps={used?:number|null;metric:string;initial?:Plan;dealer?:boolean;save:(plan:Plan,reason:string)=>void;cancel:()=>void;busy:boolean};
function PercentageEditor({used,initial,busy,save,cancel}:EditorProps){
  const [edited,setEdited]=useState<string>();
  const remaining=used==null?null:100-used;
  if(used==null || remaining==null || remaining<=0){
    return <div className={styles.usageEditor}>
      <p role="status">{remaining==null?'Enter the percentage used in the Asset Register first.':'This asset has reached 100% of its useful life. Check the recorded percentage before estimating more years.'}</p>
      <div className={styles.reviewActions}><button className={styles.secondary} type="button" disabled={busy} onClick={cancel}>Back</button></div>
    </div>;
  }
  // A rounded display value must never change a previously saved rate.
  const original=initial?remaining/(initial.daily*365):undefined;
  const years=edited===undefined?original:Number(edited);
  const text=edited??(original==null?'':String(Number(original.toPrecision(6))));
  const daily=edited===undefined && initial?initial.daily:years && years>0?remaining/years/365:0;
  const plan={metric:'percentage',daily,days:allDays,until:''};
  const valid=validPlan(plan,plan.metric);
  return <div className={styles.usageEditor}>
    <div className={styles.wear}>
      <div>Useful life used<strong>{percent(used)}</strong></div>
      <div>Useful life remaining<strong>{percent(remaining)}</strong></div>
    </div>
    <label className={styles.editorField}>How many more years do you expect to use this asset?
      <span className={styles.rateField}>
        <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"/>
        </svg>
        <input type="number" inputMode="decimal" step="any" min={remaining/100} value={text} disabled={busy}
          aria-invalid={!!text&&!valid} onChange={e=>setEdited(e.target.value)}/>
        <span aria-hidden="true">{years===1?'year':'years'}</span>
      </span>
    </label>
    {!!text&&!valid&&<p role="alert">Enter at least {Number((remaining/100).toPrecision(8))} years to keep annual usage within 100%.</p>}
    <div className={styles.life} aria-live="polite">
      <div>Annual usage<strong>{valid?percent(daily*365)+' per year':'—'}</strong></div>
      <div>Estimated life remaining<strong>{valid&&years?Number(years.toPrecision(6))+(years===1?' year':' years'):'—'}</strong></div>
    </div>
    <div className={styles.reviewActions}>
      <button className={styles.secondary} type="button" disabled={busy} onClick={cancel}>Cancel</button>
      <button className={styles.primary} type="button" disabled={busy||!valid} onClick={()=>save(plan,'')}>Apply</button>
    </div>
  </div>;
}
function Editor(props:EditorProps){
  return props.metric==='percentage'?<PercentageEditor {...props}/>:<MeterEditor {...props}/>;
}
function MeterEditor({metric,initial,dealer,save,cancel,busy}:EditorProps){
  const [daily,setDaily]=useState(initial?String(initial.daily):'');
  const [days,setDays]=useState(initial?.days??[1,2,3,4,5]);
  const [reason,setReason]=useState('');
  const plan={metric,daily:Number(daily),days,until:''};
  const valid=validPlan(plan,metric)&&(!dealer||!!reason.trim());
  const hours=metric==='hours';
  const unit=hours?'hours':'km';
  const limit=hours?24:10000;
  const weekly=plan.daily*days.length;
  const showTotals=validPlan({...plan,until:''},metric);
  const amount=(value:number)=>value.toLocaleString('en-ZA',{maximumFractionDigits:value<1?4:2});
  const monthly=weekly*365/84;
  return <div className={styles.usageEditor}>
    <label className={styles.editorField}>
      {hours?'Hours':'Kilometres'} per working day
      <span className={styles.rateField}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          {hours?<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>:<path d="M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6"/>}
        </svg>
        <input type="number" inputMode="decimal" min="0.0001" max={limit} step="any" disabled={busy}
          aria-label={hours?'Hours per working day':'Kilometres per working day'} value={daily} onChange={e=>setDaily(e.target.value)}/>
        <span aria-hidden="true">{unit}</span>
      </span>
    </label>
    {daily!=='' && (plan.daily<0.0001 || plan.daily>limit) &&
      <p role="alert">Enter more than zero and up to {amount(limit)} {unit}.</p>}
    <div className={styles.editorField}>
      Working days
      <div className={styles.weekdays} role="group" aria-label="Working days">
        {allDays.map(d=><button key={d} type="button" disabled={busy} aria-pressed={days.includes(d)}
          onClick={()=>setDays(days.includes(d)?days.filter(v=>v!==d):allDays.filter(v=>days.includes(v)||v===d))}>{day[d]}</button>)}
      </div>
    </div>
    <div aria-live="polite" className={styles.totals}>
      {showTotals ? <>
        <span><strong>{amount(weekly)}</strong> {unit} per week</span>
        <span>About <strong>{amount(monthly>=10?Math.round(monthly):monthly)}</strong> {unit} per month</span>
      </> : <span>{days.length?'Enter daily usage to see your weekly and monthly totals.':'Select at least one working day.'}</span>}
    </div>
    {dealer && <label className={styles.editorField}>Why do you recommend this rate?<input disabled={busy} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {showTotals&&initial&&Math.abs(initial.daily*initial.days.length-weekly)>initial.daily*initial.days.length*.3&&<p>Weekly usage changes by more than 30%. Check your working days and daily amount.</p>}
    <div className={styles.editorActions}>
      <button type="button" onClick={cancel} disabled={busy}>Back</button>
      <button type="button" disabled={!valid||busy} onClick={()=>save(plan,reason)}>{dealer?'Send suggestion':'Continue'}</button>
    </div>
  </div>;
}

const dateLabel=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function SeasonalUsage({normal,busy,cancel,save,automatic}:{
  normal:Plan;busy:boolean;cancel:()=>void;save:(seasons:Season[])=>void;automatic:boolean;
}){
  const seasons=normal.seasons??[];
  const [index,setIndex]=useState<number|null>(seasons.length?null:0);
  const [remove,setRemove]=useState<number>();
  const [draft,setDraft]=useState<Season>({name:'',start:'',end:'',repeat:false,daily:0,days:normal.days});
  const [amount,setAmount]=useState('');
  const unit=normal.metric==='hours'?'hours':'km';
  const weekly=(item:Season|Plan)=>Number((item.daily*item.days.length).toFixed(4)).toLocaleString('en-ZA')+' '+unit+' per week';
  if(index===null)return <div className={styles.usageEditor}>
    {seasons.map((s,i)=><div key={i} className={styles.seasonRow}>
      <div><strong>{s.name}</strong><div>{dateLabel(s.start)} – {dateLabel(s.end)}{s.repeat?' · Every year':''} · {weekly(s)}</div></div>
      {remove===i?<>
        <button className={styles.secondary} disabled={busy} type="button" onClick={()=>setRemove(undefined)}>Cancel</button>
        <button className={styles.primary} disabled={busy} type="button" onClick={()=>save(seasons.filter((_,j)=>j!==i))}>Confirm removal</button>
      </>:<>
        <button className={styles.editRate} type="button" disabled={busy} onClick={()=>{setDraft(s);setAmount(String(s.daily));setIndex(i);setRemove(undefined);}}>Edit</button>
        <button className={styles.editRate} type="button" disabled={busy} onClick={()=>setRemove(i)}>Remove</button>
      </>}
    </div>)}
    <div className={styles.reviewActions}>
      <button className={styles.secondary} disabled={busy} type="button" onClick={cancel}>Back</button>
      <button className={styles.primary} disabled={busy||seasons.length>=32} type="button" onClick={()=>{
        setDraft({name:'',start:'',end:'',repeat:false,daily:0,days:normal.days});setAmount('');setIndex(seasons.length);setRemove(undefined);
      }}>Add season</button>
    </div>
  </div>;
  const next=seasons.slice();
  next[index]=draft;
  const error=seasonError(next,normal.metric);
  const after=!error?nextDay(draft.end):'';
  const following=after&&activeSeason(next,after);
  return <div className={styles.usageEditor}>
    <div className={styles.seasonFields}>
      <label className={styles.editorField}>Season name
        <input type="text" disabled={busy} maxLength={60} placeholder="Harvest" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>
      </label>
      <label className={styles.editorField}>{unit==='hours'?'Hours':'Kilometres'} per working day
        <span className={styles.rateField}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {unit==='hours'?<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>:<path d="M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6"/>}
          </svg>
          <input type="number" inputMode="decimal" step="any" min=".0001" max={unit==='hours'?24:10000} disabled={busy} value={amount}
            onChange={e=>{setAmount(e.target.value);setDraft({...draft,daily:Number(e.target.value)});}}/>
          <span aria-hidden="true">{unit}</span>
        </span>
      </label>
      <label className={styles.editorField}>Start date
        <input type="date" disabled={busy} value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})}/>
      </label>
      <label className={styles.editorField}>End date
        <input type="date" disabled={busy} min={draft.start} value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/>
      </label>
    </div>
    <div className={styles.editorField}>Working days
      <div className={styles.weekdays} role="group" aria-label="Working days">
        {allDays.map(d=><button key={d} type="button" disabled={busy} aria-pressed={draft.days.includes(d)}
          onClick={()=>setDraft({...draft,days:allDays.filter(v=>v===d?!draft.days.includes(v):draft.days.includes(v))})}>{day[d]}</button>)}
      </div>
    </div>
    <div className={styles.life} aria-live="polite">
      <div>Normal usage<strong>{weekly(normal)}</strong></div>
      <div>{draft.name.trim()||'Seasonal usage'}<strong>{draft.daily>0&&draft.days.length?weekly(draft):'—'}</strong></div>
    </div>
    {automatic&&<p>Your current average will be saved as normal usage outside the season.</p>}
    <label className={styles.season}><span>↻ &nbsp; Repeat every year</span>
      <input type="checkbox" role="switch" checked={draft.repeat} disabled={busy} onChange={e=>setDraft({...draft,repeat:e.target.checked})}/>
    </label>
    <div className={styles.reviewActions}>
      {after?<p className={styles.priority}>ⓘ {following?following.name+' starts':'Normal usage resumes'} on {dateLabel(after)}.</p>:
        draft.start&&draft.end&&amount?<p className={styles.priority} role="alert">{error}</p>:null}
      <button type="button" className={styles.secondary} disabled={busy} onClick={()=>seasons.length?setIndex(null):cancel()}>Cancel</button>
      <button type="button" className={styles.primary} disabled={busy||!!error} onClick={()=>save(next)}>{busy?'Saving…':'Save season'}</button>
    </div>
  </div>;
}

type OwnerProps={
  onSeason?:(open:boolean)=>void;
  used?:number|null;
  metric:string;
  rate?:MeasuredUsage;
  settings?:{maintenance?:boolean;accepted?:{metric:string;daily:number};plan?:Plan;suggestions:Suggestion[]};
  meter?:Plan;
  register?:boolean;
  busy:boolean;
  back:()=>void;
  save:(input:Record<string,unknown>)=>void;
};

function UsageSwitch({title,description,value,toggle,busy,path}:{
  title:string;description:string;value:boolean;toggle:()=>void;busy:boolean;path:string;
}){
  return <button type="button" className={styles.choice} role="switch" aria-label={title}
    aria-checked={value} disabled={busy} onClick={toggle}>
    <span className={styles.choiceIcon} aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>
    </span>
    <span><strong>{title}</strong><span>{description}</span></span>
    <span className={styles.slider} aria-hidden="true"/><strong>{value?'On':'Off'}</strong>
  </button>;
}

export function OwnerForecast({onSeason,used,metric,rate,settings,meter,busy,register=false,back,save}:OwnerProps){
  const [seasonOpen,setSeasonOpen]=useState(false);
  function showSeason(open:boolean){setSeasonOpen(open);onSeason?.(open);}
  const [update,setUpdate]=useState(register);
  const [maintenance,setMaintenance]=useState(settings?.maintenance??true);
  const [plan,setPlan]=useState<Plan|undefined>(meter??(validPlan(settings?.plan,metric)?settings.plan:undefined));
  const [edit,setEdit]=useState<{initial?:Plan;id?:string}>();
  const [acceptedId,setAcceptedId]=useState<string>();
  const percentage=metric==='percentage';
  const quality=rate&&confidence(rate);
  const automatic=rate && (!percentage || rate.value===used) && (quality==='High'||quality==='Medium') ? rate : undefined;
  const accepted=settings?.accepted?.metric===metric?settings.accepted.daily:undefined;
  const changed=accepted!=null && rate && Math.abs(rate.daily-accepted)>accepted*.3;
  const initial=automatic?{metric,daily:percentage?automatic.daily:rounded(automatic.daily),days:allDays,until:''}:undefined;
  const unit=metric==='hours'?'hours':'km';
  const format=(n:number)=>n.toLocaleString('en-ZA',{maximumFractionDigits:n<1?4:2});
  const suggestions=settings?.suggestions.filter(s=>s.metric===metric && s.id!==acceptedId).map(s=>
    <div className={styles.notice} key={s.id}>
      <strong>{s.name} suggested {describe(s)}</strong><p>{s.reason}</p>
      <div className={styles.reviewActions}>
        <button className={styles.secondary} type="button" disabled={busy} onClick={()=>save({action:'dismissForecast',id:s.id})}>Dismiss</button>
        <button className={styles.primary} type="button" disabled={busy} onClick={()=>setEdit({initial:s,id:s.id})}>Review suggestion</button>
      </div>
    </div>);
  if(edit || (!plan&&!automatic))return <>
    {!edit&&<>
      {!percentage&&<p>{quality==='Stale'?'Your readings are out of date.':rate?.unstable?'Your readings vary too much for a reliable average.':"We don't have enough readings yet."} Enter your expected usage below.</p>}
      {suggestions}
    </>}
    <Editor used={used} key={edit?.id??'manual'} metric={metric} initial={edit?.initial} busy={busy}
      cancel={edit?()=>setEdit(undefined):back}
      save={p=>{setPlan(plan?.seasons?.length?{...p,seasons:plan.seasons}:p);setAcceptedId(edit?.id??acceptedId);setEdit(undefined);}}/>
    {plan && !plan.seasons?.length && automatic && !edit?.id && <button className={styles.secondary} type="button" disabled={busy}
      onClick={()=>{setPlan(undefined);setEdit(undefined);setAcceptedId(undefined);}}>Use calculated average · {percentage?percent(automatic.daily*365)+' per year':format(automatic.daily)+' '+unit+' per day'}</button>}
  </>;

  const daily=plan?.daily??automatic!.daily;
  const seasons=plan?.seasons??[];
  const active=activeSeason(seasons);
  const persist=(value:Plan|null)=>save({action:'usageChoices',metric,expectedWear:percentage?used:undefined,
    register:update,maintenance,plan:value,accepted:value?undefined:automatic?.daily,id:acceptedId});
  if(seasonOpen){
    const normal=plan??{metric,daily,days:allDays,until:''};
    return <SeasonalUsage normal={normal} automatic={!plan} busy={busy} cancel={()=>showSeason(false)}
      save={next=>persist({...normal,until:'',seasons:next})}/>;
  }
  const weekly=daily*(plan?.days.length??7);
  const monthly=weekly*365/84;
  const schedule=plan?.days.join(',')==='1,2,3,4,5'?'Monday to Friday':
    plan?.days.length===7?'Every day':plan?.days.map(d=>day[d]).join(', ');
  return <div className={styles.averageReview}>
    <div className={styles.tiles}>
      {percentage?<>
        <div><span>Useful life used</span><strong>{used==null?'—':percent(used)}</strong></div>
        <div><span>Per year</span><strong>{percent(daily*365)}</strong></div>
        <div><span>Est. life remaining</span><strong>{lifeLeft(used,daily*365)}</strong></div>
      </>:<>
      <div><span>{plan?'Per working day':'Per day'}</span><strong>{format(daily)} {unit}</strong></div>
      <div><span>Per week</span><strong>{format(weekly)} {unit}</strong></div>
      <div><span>Per month</span><strong>≈ {format(monthly>=10?Math.round(monthly):monthly)} {unit}</strong></div>
      </>}
    </div>
    <div className={styles.basis}>
      {percentage?<span>{used==null?'No percentage recorded':percent(100-used)+' remaining'}{!plan&&' · '+automatic?.count+' readings'}</span>:plan?<span>{schedule}{plan.until?' through '+plan.until:''}</span>
        :<span>{quality} confidence · {automatic?.count} readings over {automatic?.days} days</span>}
      <div className={styles.rateButtons}>
      {!percentage&&!plan?.until&&<button className={styles.editRate} type="button" disabled={busy} onClick={()=>showSeason(true)}>
        Seasonal usage{seasons.length?' ('+seasons.length+')':''}
      </button>}
      <button type="button" className={styles.editRate} disabled={busy} onClick={()=>setEdit({initial:plan??initial})}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg>
        Edit average
      </button>
      </div>
    </div>
    {active&&<p role="status">{active.name} is active · {format(active.daily*active.days.length)} {unit} per week. Normal usage is shown above.</p>}
    {!plan&&changed&&<p role="status">Your average has changed by over 30%. Check the figures before saving.</p>}
    {suggestions}
    <div className={styles.switches}>
      <UsageSwitch title="Keep Asset Register updated" path="M5 2h14v20H5zM9 7h6M9 12h6M9 17h6"
        description={percentage?'Estimate usage between readings.':'Estimate '+(metric==='km'?'kilometres':'hours')+' between actual meter readings.'}
        value={update} toggle={()=>setUpdate(!update)} busy={busy}/>
      <UsageSwitch title="Use for Maintenance" path="M21 5l-5 5-3-3 5-5a7 7 0 0 0-9 9L2 18a3 3 0 0 0 4 4l7-7a7 7 0 0 0 8-10z"
        description="Estimate service and checkup dates for planning only."
        value={maintenance} toggle={()=>setMaintenance(!maintenance)} busy={busy}/>
    </div>
    <div className={styles.reviewActions}>
    <p className={styles.priority}><span aria-hidden="true">ⓘ</span> Actual readings always take priority.</p>
      <button className={styles.secondary} type="button" disabled={busy} onClick={back}>Back</button>
      <button className={styles.primary} type="button" disabled={busy}
        onClick={()=>persist(plan??null)}>{busy?'Saving…':'Save'}</button>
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
