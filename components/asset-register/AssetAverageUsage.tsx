'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {type MeasuredUsage,suggestedDailyUsage,usageToday,validUsageDate,validWorkingDays} from '../../lib/average-usage-math';
import {OwnerForecast} from './UsageForecast';
import type {Plan,Suggestion} from '../../lib/usage-forecast';
import DateInput from '../DateInput';
import AssetDetailIcon from './AssetDetailIcon';
import account from '../../app/account/page.module.css';
import styles from './AssetAverageUsage.module.css';
import advancedStyles from './AdvancedSettings.module.css';
type Usage={forecast?:{accepted?:{metric:string;daily:number};plan?:Plan;suggestions:Suggestion[]};measured?:MeasuredUsage;mode:string;enabled:boolean;metric:string;reading:number|null;estimated:boolean;baselineValue:number|null;baselineAt:string|null;dailyUsage:number|null;workingDays:number[];yearModel:number|null;events?:{id:string;action:string;reading:number;metric:string;created_at:string}[]};
const number=(n:number|null)=>n==null?'Not recorded':n.toLocaleString('en-ZA',{maximumFractionDigits:4});
const labels=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export default function AssetAverageUsage({assetId}:{assetId:string}) {
  const id=useId(),[usage,setUsage]=useState<Usage|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[success,setSuccess]=useState('');
  const [reading,setReading]=useState(''),[date,setDate]=useState(usageToday()),[daily,setDaily]=useState(''),[days,setDays]=useState([1,2,3,4,5]),[serviceDate,setServiceDate]=useState('');
  const [editing,setEditing]=useState(false),[correction,setCorrection]=useState(false),[setup,setSetup]=useState(false);
  const [screen,setScreen]=useState<'reading'|'usage'|'calculator'|'review'>('reading');
  const screenHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{screenHeading.current?.focus({preventScroll:true});},[screen,editing,setup]);
  const endpoint=`/api/asset-register/${encodeURIComponent(assetId)}/average-usage`;
  function fill(data:Usage){setUsage(data);setReading('');setDate(usageToday());setDaily(String(data.dailyUsage??''));setDays(data.workingDays);setServiceDate(data.yearModel&&data.yearModel<new Date().getFullYear()?`${data.yearModel}-01-01`:'');}
  useEffect(()=>{const controller=new AbortController();fetch(endpoint,{cache:'no-store',signal:controller.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);fill(d);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[endpoint]);
  async function save(action:'enable'|'pause'|'confirm'|'forecast'|'dismissForecast',plan?:Plan|null,id?:string,accepted?:number) {
    if(busy)return;setBusy(true);setError('');setSuccess('');
    try {const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,plan,id,accepted,reading:reading.trim()===''?null:Number(reading),readingDate:date,dailyUsage:daily.trim()===''?null:Number(daily),workingDays:days})});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Could not save average usage.');fill(data);setSetup(false);setEditing(false);setCorrection(false);setScreen('reading');setSuccess(action==='forecast'?'Maintenance forecast saved.':action==='dismissForecast'?'Suggestion dismissed.':action==='pause'?'Average usage turned off.':action==='confirm'?'Actual reading saved.':'Average usage enabled.');window.dispatchEvent(new CustomEvent('aim4price:asset-register-updated',{detail:{assetId}}));
    } catch(e){setError(e instanceof Error?e.message:'Could not save.');}finally{setBusy(false);}
  }
  if(!usage)return <p role={error?'alert':'status'}>{error||'Loading average usage…'}</p>;
  if(!['hours','km'].includes(usage.metric))return null;
  const active=usage.mode==='average'&&usage.enabled,configured=usage.mode==='average';
  const validMeter=reading.trim()!==''&&Number.isFinite(Number(reading))&&Number(reading)>=0&&Number(reading)<1e12;
  const validReading=validMeter&&validUsageDate(date);
  const limit=usage.metric==='hours'?24:10000;
  const valid=validReading&&daily.trim()!==''&&Number(daily)>0&&Number(daily)<=limit&&validWorkingDays(days);
  const suggestion=validReading&&validUsageDate(serviceDate,date)?suggestedDailyUsage(Number(reading),serviceDate,date,days):null;
  const unit=usage.metric==='km'?'kilometres':'hours';
  const workingDays=[1,2,3,4,5,6,0].filter(day=>days.includes(day));
  const overview=active&&!editing;
  function begin(correctOnly:boolean){setCorrection(correctOnly);setScreen('reading');setReading('');setError('');setSuccess('');setEditing(true);}
  function navigate(next:typeof screen){setError('');setScreen(next);}
  const usable = suggestion !== null && suggestion > 0 && suggestion <= limit;
  const weekly = number(Number(daily) * days.length);
  const daySummary = workingDays.join() === '1,2,3,4,5' ? 'Mon – Fri'
    : workingDays.map(d=>labels[d].slice(0,3)).join(', ');
  const reminder = <p className={styles.reminder}><AssetDetailIcon kind="info"/>Fuel, maintenance and manual readings replace estimates.</p>;
  const toggle = <button type="button" role="switch" aria-label="Average usage" aria-checked={active}
    className={styles.toggle} disabled={busy} onClick={()=>{
      if (active) void save('pause');
      else {setSetup(true); navigate('reading'); setSuccess('');}
    }}>
    <span className={styles.toggleTrack} aria-hidden="true"><span/></span>
    {busy?'Saving…':active?'On':'Off'}
  </button>;
  const title = screen==='reading' ? (correction?'Correct reading':'Enter a meter reading')
    : screen==='usage' ? 'Daily usage and working days'
    : screen==='calculator' ? 'Estimate from asset age' : 'Review settings';
  function back() {
    if (screen==='reading') {
      setEditing(false);
      setSetup(false);
      setCorrection(false);
      setError('');
    } else navigate(screen==='usage'?'reading':'usage');
  }
  return <section className={styles.panel} aria-label="Average usage settings">
    {!editing&&!setup && <div className={styles.measured}>
      <h4>Average usage over the last 90 days</h4>
      {usage.measured ? <>
        <div className={styles.summary}>
          {(['daily','monthly','annual'] as const).map(period=><div key={period}>
            <span>{{daily:'Per day',monthly:'Per month',annual:'Per year'}[period]}</span>
            <strong>{usage.measured![period].toLocaleString('en-ZA',{maximumFractionDigits:2})} {usage.metric}</strong>
          </div>)}
        </div>
        <p>Based on readings {usage.measured.days} {usage.measured.days===1?'day':'days'} apart. Monthly and yearly figures are estimates.</p>
      </> : <p>Record two meter readings on different days within 90 days to see your average.</p>}
      <OwnerForecast key={assetId+success+JSON.stringify(usage.forecast)} metric={usage.metric} active={active} busy={busy} settings={usage.forecast} rate={usage.measured}
        save={(plan,id,dismiss,accepted)=>void save(dismiss?'dismissForecast':'forecast',plan,id,accepted)}/>
    </div>}
    {!active&&!setup?<div className={styles.introduction}>
      <div className={styles.switchPanel}>
        <h4>Estimate usage automatically</h4>
        {toggle}
        <p>Use a daily average to estimate {unit} between meter readings.</p>
      </div>
      {reminder}
    </div>:overview?<>
      <div className={styles.heading}><h4>Usage estimates</h4>{toggle}</div>
      <div className={styles.summary}><div><span>{usage.estimated?'Estimated now':'Actual reading'}</span><strong>{number(usage.reading)} {usage.metric}</strong></div>{usage.baselineAt&&<div><span>Last actual reading</span><strong>{number(usage.baselineValue)} {usage.metric}</strong><small>{new Date(usage.baselineAt).toLocaleDateString('en-ZA',{timeZone:'Africa/Johannesburg'})}</small></div>}</div>
      <p><strong>Daily average:</strong> {number(usage.dailyUsage)} {usage.metric} per working day · {workingDays.map(d=>labels[d].slice(0,3)).join(', ')}.</p>
      <p>Each real meter reading replaces the estimate and becomes the new starting point.</p>
      <div className={styles.actions}><button onClick={()=>begin(true)} disabled={busy}>Correct meter reading</button><button onClick={()=>begin(false)} disabled={busy}>Change average usage</button></div>
    </>:<form className={`${styles.form} ${advancedStyles.pulseGroup}`} onSubmit={event=>{
      event.preventDefault();
      if (screen==='reading' && validReading) {
        if (correction) void save('confirm');
        else navigate('usage');
      } else if (screen==='usage' && valid) navigate('review');
      else if (screen==='calculator' && usable) {
        setDaily(String(suggestion));
        navigate('usage');
      } else if (screen==='review' && valid) void save('enable');
    }}>
      <div className={screen==='usage'?styles.srOnly:styles.intro}>
        <h5 ref={screenHeading} tabIndex={-1} className={styles.screenTitle}>{title}</h5>
        {screen==='reading' && <p>{usage.estimated?'Current estimate':'Last saved reading'}: <strong>
          {number(usage.reading)} {usage.reading!==null && usage.metric}
        </strong></p>}
      </div>
      {screen==='reading'&&<>
        <div className={styles.fields}>
          <label htmlFor={`${id}-reading`}>Meter reading ({usage.metric})
            <input id={`${id}-reading`} type="number" min="0" max="999999999999" step="0.01" inputMode="decimal"
              data-pulse={!validMeter} required value={reading} onChange={e=>setReading(e.target.value)}
              placeholder={usage.metric==='hours'?'For example, 2815':'For example, 90000'} disabled={busy}/>
          </label>
          <div className={styles.field}>
            <label htmlFor={`${id}-date`}>Date recorded</label>
            <DateInput id={`${id}-date`} aria-label="Date recorded" min="1900-01-01" max={usageToday()}
              data-pulse={validMeter} required value={date} onValueChange={setDate} disabled={busy}/>
          </div>
        </div>
        {configured&&!active&&<button className={styles.suggest} type="button" disabled={busy||!validReading}
          onClick={()=>void save('confirm')}>Save reading · stay off</button>}
      </>}
      {screen==='usage'&&<>
        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor={`${id}-daily`}>{unit==='hours'?'Hours':'Kilometres'} per working day</label>
            <input id={`${id}-daily`} type="number" min="0.0001" max={limit} step="0.0001" inputMode="decimal"
              data-pulse="true" required value={daily} onChange={e=>setDaily(e.target.value)}
              placeholder={usage.metric==='hours'?'For example, 8':'For example, 100'} disabled={busy}/>
            <button className={styles.suggest} type="button" disabled={busy||!days.length}
              onClick={()=>navigate('calculator')}>Estimate from asset age</button>
          </div>
          <div className={styles.field}>
            <span>Estimated weekly usage</span>
            <output className={styles.result} aria-live="polite">
              <strong>{valid?`${weekly} ${usage.metric}`:'—'}</strong>
              <span>· {days.length} working {days.length===1?'day':'days'}</span>
            </output>
          </div>
        </div>
        <fieldset disabled={busy}>
          <legend>Working days</legend>
          <div className={styles.days}>{[1,2,3,4,5,6,0].map(day=>
            <label key={day} title={labels[day]}>
              <input type="checkbox" aria-label={labels[day]} checked={days.includes(day)}
                onChange={e=>setDays(e.target.checked?[...days,day].sort():days.filter(d=>d!==day))}/>
              {labels[day].slice(0,3)}
            </label>
          )}</div>
          {!days.length&&<small>Choose at least one day.</small>}
        </fieldset>
      </>}
      {screen==='calculator'&&<>
        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor={`${id}-service`}>Date first put to work</label>
            <DateInput id={`${id}-service`} aria-label="Date first put to work" min="1900-01-01" max={date}
              required data-pulse="true" value={serviceDate} onValueChange={setServiceDate} disabled={busy}/>
            {serviceDate===`${usage.yearModel}-01-01` && <small>Based on model year. Adjust if needed.</small>}
          </div>
          <div className={styles.field}>
            <span>Suggested daily average</span>
            <output className={styles.result} aria-live="polite">
              {usable ? <><strong>{number(suggestion)} {usage.metric}</strong> per working day</>
                : suggestion!==null&&suggestion>limit?'Average too high. Check the date.'
                : Number(reading)===0?'A positive meter reading is needed.':'Choose an earlier date.'}
            </output>
            <details className={styles.help}>
              <summary>How is this calculated?</summary>
              <p>We divide the meter reading by the number of selected working days from the start date up to, but excluding, the reading date.</p>
            </details>
          </div>
        </div>
        <p className={styles.reminder}><AssetDetailIcon kind="info"/>Use this estimate only if the meter started at zero and usage is still similar.</p>
      </>}
      {screen==='review'&&<>
        <dl className={styles.review}>
          <div><dt>Starting meter reading</dt><dd>{number(Number(reading))} {usage.metric} <time dateTime={date}>· {new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</time></dd></div>
          <div><dt>Daily average</dt><dd>{number(Number(daily))} {usage.metric}</dd></div>
          <div><dt>Working days</dt><dd>{daySummary}</dd></div>
          <div><dt>Estimated weekly usage</dt><dd>{weekly} {usage.metric}</dd></div>
        </dl>
        {reminder}
        {usage.mode==='tracking'&&usage.enabled&&<p className={styles.notice}>This replaces GPS-based usage estimates. Location tracking stays on.</p>}
      </>}
      <div className={styles.actions}>
        <small role="status">{busy?'Saving…':'Not saved yet'}</small>
        <button className={account.ghostButton} type="button" disabled={busy} onClick={back}>Back</button>
        <button className={account.primaryButton} type="submit"
          disabled={busy||(screen==='reading'?!validReading:screen==='calculator'?!usable:!valid)}>
          {screen==='reading'?correction?'Save actual reading':'Next':screen==='usage'?'Review settings'
            :screen==='calculator'?'Use this average':active?'Save changes':'Save and turn on'}
        </button>
      </div>
    </form>}
    {success&&<p role="status">{success}</p>}{error&&<p className={styles.error} role="alert">{error}</p>}
    {overview&&!!usage.events?.length&&<details><summary>Reading history</summary><ol className={styles.history}>{usage.events.map(event=><li key={event.id}><strong>{event.action}</strong><span>{number(Number(event.reading))} {event.metric} · {new Date(event.created_at).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg'})}</span></li>)}</ol></details>}
  </section>;
}
