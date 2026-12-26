'use client';
import MaintenanceFeedback, {useMaintenanceFields} from './MaintenanceFeedback';

import DateInput from './DateInput';
import {useState,useEffect} from 'react';
import {createPortal} from './WebsitePortal';
import {maintenanceDate, restartTargets, elapsedTarget, validatePastWork, batchLimit, type CompletionBatch, type PastCompletion, type RestartInterval, reviewTarget, scheduleReview, type ScheduleReview} from '../lib/maintenance-units';
import CostDetailIcon from './CostDetailIcon';
import MaintenanceEntryChoice, {type ReviewChoice} from './MaintenanceEntryChoice';
import action from './MaintenanceDialog.module.css';
import styles from './MaintenanceScheduleFooter.module.css';

type Job = Parameters<typeof scheduleReview>[0] & {
  assetCategoryLabel?:string; assetKind?:string; id:string; maintenanceType:'service'|'checkup'; updatedAtIso:string;
};
type Props = {
  record: Job;
  assetId: string;
  assetTitle: string;
  onReading?: () => Promise<unknown>;
  resume?: boolean;
  onResumed?: () => void;
  onBatch?: (batch:CompletionBatch)=>Promise<void>;
  onComplete?: (details?:boolean) => void;
  onAdvance?: (plan: ScheduleReview & {updatedAtIso:string;restart:RestartInterval}) => Promise<void>;
};

function WarningIcon(){
  return <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10.3 3.9a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 4h.01"/>
  </svg>;
}

export function ReviewHistory({reviews,onHistory,work}:{reviews?:ScheduleReview[];onHistory?:()=>void;work:string}){
  if (!reviews?.length) return null;
  return <div className={styles.history}>
    <strong>Schedule changes</strong>
    {reviews.map((entry,index)=><p key={index}>{maintenanceDate(entry.reviewedOn)} · Moved from {reviewTarget(entry.fromDate,entry.fromUsage,entry.metric)} to {reviewTarget(entry.nextDate,entry.nextUsage,entry.metric)}. No work was marked complete.</p>)}
    {onHistory && <button type="button" onClick={onHistory}>Add previous {work}s</button>}
  </div>;
}

function intervalLabel(value:number, unit:string) {
  if(unit==='percentage')return value+'%';
  const label=value===1 ? unit.replace(/s$/,'') : unit;
  return value.toLocaleString('en-GB').replaceAll(',', ' ')+' '+label;
}

export function cardScheduleReview(record:Job, includeLast=false){
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  // Display elapsed intervals from the last actual reading. Only a fresh
  // reading can produce a plan for submission, also checked on the server.
  return scheduleReview({...record,readingWarning:undefined},today,includeLast);
}

export default function MaintenanceScheduleFooter({record,assetId,assetTitle,onReading,onComplete,onAdvance,onBatch,resume,onResumed}:Props){
  const validation=useMaintenanceFields();
  const [step,setStep]=useState<'review'|'confirm'|'method'|'batch'|null>(null);
  const [value,setValue]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [interval,setIntervalValue]=useState('');
  const [months,setMonths]=useState('');
  const [entries,setEntries]=useState<PastCompletion[]>([]);
  const [confirmGaps,setConfirmGaps]=useState(false);
  const [last,setLast]=useState(false);
  useEffect(()=>{
    if(resume){
      setLast(true);
      setStep('review');
      onResumed?.();
    }
  },[resume,onResumed]);
  if(record.status!=='upcoming')return null;
  const warning=record.readingWarning;
  const plan=cardScheduleReview(record,last || resume);
  if(!plan)return null;
  const preview=step && {...plan,updatedAtIso:record.updatedAtIso};
  const work=record.maintenanceType;
  const unit=record.usageMetric==='percentage'?'%':record.usageMetric==='km'?'km':'machine hours';
  const countText=plan.count===1 ? '1 scheduled '+work+' is due.' : plan.count+' scheduled '+work+'s have passed';
  const doneLabel=work==='service'?'It was serviced':'Checkup completed';
  const restartLabel=work==='service'?'It wasn’t serviced':'Checkup wasn’t done';
  const close=()=>{if(!busy){setStep(null);setEntries([]);setConfirmGaps(false);setValue('');setError('');}};
  async function save(change:()=>Promise<unknown>,finish=true){
    if(busy)return;
    setBusy(true);setError('');
    try {await change();if(finish)close();}
    catch(cause){setError(cause instanceof Error ? cause.message : 'Could not save. Please try again.');}
    finally{setBusy(false);}
  }
  const restart={value:Number(interval),...(record.calendarLimit ? {months:Number(months)} : {})};
  const next=restartTargets(record,plan,restart);
  const batch={updatedAtIso:record.updatedAtIso,reviewedOn:plan.reviewedOn,reading:plan.reading,entries,confirmGaps};
  const gaps=entries.length ? entries[entries.length-1].index+1-entries.length : 0;
  function changeEntry(index:number, entry?:PastCompletion){
    setEntries(previous=>[...previous.filter(item=>item.index!==index),...(entry?[entry]:[])].sort((a,b)=>a.index-b.index));
    setConfirmGaps(false);
    setError('');
  }
  function saveBatch(){
    const problem=validatePastWork(record,plan!,batch);
    if(problem){setError(problem);return;}
    if(onBatch)void save(()=>onBatch(batch));
  }
  const asset=/\btractor\b/i.test([record.assetKind,record.assetCategoryLabel,assetTitle].join(' ')) ? 'tractor' : 'asset';
  const question=work==='service' ? `Has this ${asset} been serviced?` : `Has this ${asset} had a checkup?`;
  const nextReading = reviewTarget(null,next?.nextUsage??null,plan.metric).replace('machine hour','hour');
  const nextDate = maintenanceDate(next?.nextDate);
  const workName = work==='service' ? 'Service' : 'Checkup';
  function calculation(current:string, result:string, period:string, calendar:boolean) {
    const combinedDate = calendar && !!record.calendarLimit;
    const amount = combinedDate ? months : interval;
    const suffix = period==='percentage' ? '%' : Number(amount)===1 ? period.replace(/s$/,'') : period;
    return <div className={styles.calculation} data-calendar={calendar || undefined}>
      <div>
        <span>{calendar?'Today':'Current reading'}</span>
        <strong>{current}</strong>
      </div>
      <b aria-hidden="true">+</b>
      <label>
        <span>{combinedDate?'Calendar interval':workName+' interval'}</span>
        <span data-maintenance-box className={styles.period}>
          <input type="number" required min={calendar?1:0.01} step={calendar?1:0.01}
            max={combinedDate?1200:calendar?36500:period==='percentage'?100-(plan?.reading??0):undefined} disabled={busy} value={amount}
            onChange={e=>{setError('');(combinedDate?setMonths:setIntervalValue)(e.target.value);}}/>
          {suffix}
        </span>
      </label>
      <b aria-hidden="true">=</b>
      <div>
        <span>{combinedDate?'Or due on':'Next '+work+' due'}</span>
        <output aria-live="polite">{result || '—'}</output>
      </div>
    </div>;
  }
  const choices:ReviewChoice[]=[];
  if(preview && step==='review'){
    if(onComplete)choices.push({
      tone:'red',icon:<CostDetailIcon kind="clipboardCheck"/>,label:doneLabel,
      onClick:()=>{if(onBatch && !warning)setStep('method');else {close();onComplete(true);}},
      description:<span className={styles.outcome}>Add completed {work}s <br/>to the maintenance history.</span>,
    });
    choices.push({
      tone:'blue',icon:<CostDetailIcon kind="calendarPlus"/>,
      label:onComplete?restartLabel:'Restart schedule',
      onClick:()=>{
        setIntervalValue(String(record.recurringIntervalValue));
        setMonths(String(record.calendarLimit?.months ?? ''));
        setStep('confirm');
      },
      description:<span className={styles.outcome}>Restart from {plan.reading==null?'today':'the current reading'}.<br/>No {work} will be recorded.</span>,
    });
  }
  if(step==='method' && onComplete){
    choices.push({tone:'blue',icon:<CostDetailIcon kind="clipboardCheck"/>,label:'Quick completion',
      description:<span className={styles.outcome}>Select completed intervals <br/>and confirm their dates.</span>,onClick:()=>setStep('batch')},
      {tone:'green',icon:<CostDetailIcon kind="document"/>,label:'Record '+work+' details',
       description:<span className={styles.outcome}>Add one record with work and notes.</span>,onClick:()=>{close();onComplete(true);}});
  }
  return <div className={styles.banner} data-kind="intervals" onClick={e=>e.stopPropagation()}>
    <WarningIcon/>
    <div className={styles.copy}>
      <strong>{countText}</strong>
      <span>{onAdvance ? `You can update the schedule now and add past ${work} records later.` : 'Check the maintenance history with the owner.'}</span>
    </div>
    {onAdvance && <div className={styles.actions}>
      <button type="button" className={styles.review} onClick={()=>setStep('review')}>Review schedule</button>
    </div>}
    {preview && onAdvance && createPortal(<MaintenanceEntryChoice key={step} step="review" choices={choices}
      title={step==='review' ? (onComplete ? question : 'Update the schedule?') : step==='method' || step==='batch' ? 'Add completed '+work+'s' : warning ? 'Confirm current usage' : 'Restart '+work+' schedule'}
      assetTitle={assetTitle} busy={busy} onClose={close} footer={step!=='review'?<>
        <button type="button" className={action.cancelAction} disabled={busy}
          onClick={()=>{setStep(step==='batch'?'method':'review');setError('');}}>Back</button>
        {step==='batch' ? <button type="button" className={action.primaryAction} disabled={busy || !entries.length || (!!gaps && !confirmGaps)} onClick={e=>{if(validation.validate(e.currentTarget.closest('section')))saveBatch();}}>{busy?'Saving…':'Save selected ('+entries.length+')'}</button> : step==='confirm' && !warning && <button type="button" className={action.primaryAction} disabled={busy}
          onClick={e=>{
            if(!validation.validate(e.currentTarget.closest('section')))return;
            if(!next){setError('Enter a valid interval within the schedule limit.');return;}
            void save(()=>onAdvance({...preview,restart}));
          }}>{busy?'Saving…':'Restart schedule'}</button>}
      </>:undefined}>
      <div className={styles.body} data-summary={choices.length>0 || undefined}>
        {step==='review' ? <>
          <div className={styles.targets}>
            <strong>
              <CostDetailIcon kind={preview.reading==null?'calendar':'usage'} />
              {preview.reading==null ? 'Today · '+maintenanceDate(preview.reviewedOn) :
                (warning?'Last recorded · ':'')+reviewTarget(null,preview.reading,preview.metric).replace('machine hour','hour')}
            </strong>
            <span>{work==='service'?'Service':'Checkup'} every {intervalLabel(Number(record.recurringIntervalValue),record.recurringIntervalUnit || '')}
              {record.calendarLimit?.months ? ' or '+intervalLabel(record.calendarLimit.months,'months') : ''}</span>
          </div>
          <div className={styles.notice}>
            <WarningIcon/>
            <strong>{countText}</strong>
          </div>
          <p>You can add past {work} records later.</p>
        </> : step==='method' ? <p>First due {reviewTarget(plan.fromDate,plan.fromUsage,plan.metric)} · {plan.count} {plan.count===1?'interval':'intervals'} to review</p>
        : step==='batch' ? <>
          {work==='checkup' && <p>Quick completion skips individual check results. Choose Record checkup details to log problems.</p>}
          <p>Select only work you know was completed. Confirm each date{plan.metric?' and meter reading':''} before saving.</p>
          {plan.count>batchLimit && <p>Showing the first {batchLimit} intervals. You can continue after saving.</p>}
          <div className={styles.intervals}>
            {Array.from({length:Math.min(plan.count,batchLimit)},(_,index)=>{
              const target=elapsedTarget(record,plan,index);
              const selected=entries.find(e=>e.index===index);
              const label=reviewTarget(target.date,target.usage,plan.metric);
              return <div key={index} className={styles.intervalRow}>
                <label><input type="checkbox" disabled={busy} checked={!!selected}
                  onChange={e=>changeEntry(index,e.target.checked?{index,date:'',reading:target.usage}:undefined)}/>{label}</label>
                {selected && <>
                  <DateInput autoSlashes aria-label={'Completion date for '+label} max={plan.reviewedOn} value={selected.date} disabled={busy}
                    onValueChange={date=>changeEntry(index,{...selected,date})} required/>
                  {plan.metric && target.usage==null && <label>Actual {unit}<input type="number" required step=".01" min="0" max={plan.reading ?? (plan.metric === 'percentage' ? 100 : undefined)}
                    disabled={busy} value={selected.reading??''} onChange={e=>changeEntry(index,{...selected,reading:e.target.value===''?null:Number(e.target.value)})}/></label>}
                </>}
              </div>;
            })}
          </div>
          {gaps>0 && <label className={styles.gaps}><input type="checkbox" disabled={busy} checked={confirmGaps} onChange={e=>setConfirmGaps(e.target.checked)}/>
            Skip {gaps} earlier unselected {gaps===1?'interval':'intervals'} without marking work complete.</label>}
        </> : warning ? onReading ? (
          <form noValidate className={styles.form} onSubmit={e=>{
            e.preventDefault();
            if(!validation.validate(e.currentTarget) || !value.trim())return;
            void save(async()=>{
              const result=await fetch('/api/maintenance/'+encodeURIComponent(record.id)+'/reading',{
                method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({assetId,metric:record.usageMetric,reading:Number(value)})
              });
              if(!result.ok)throw Error((await result.json()).error);
              await onReading();
            },false);
          }}>
            <p>Enter the current reading to calculate the next {work}. This updates the asset’s usage.</p>
            <label>Actual {unit} today
              <input autoFocus type="number" inputMode="decimal" step="0.01" min={record.currentUsage??0} max={record.usageMetric === 'percentage' ? 100 : undefined} required
                value={value} onChange={e=>setValue(e.target.value)} disabled={busy}/>
            </label>
            <button type="submit" disabled={busy}>{busy?'Saving…':'Confirm reading'}</button>
          </form>
        ) : <p>Ask the owner to confirm current usage before moving the schedule forward.</p> : <>
          <div className={styles.restart}>
            {plan.reading!=null && calculation(
              reviewTarget(null,plan.reading,plan.metric).replace('machine hour','hour'),
              nextReading,
              plan.metric??unit,false)}
            {(plan.reading==null || record.calendarLimit) && calculation(
              maintenanceDate(plan.reviewedOn),nextDate,
              record.calendarLimit?'months':record.recurringIntervalUnit??'',true)}
          </div>
          <div className={styles.skipNotice}>
            <WarningIcon/>
            <div>
              <strong>{plan.count} {work} {plan.count===1?'interval':'intervals'} will be skipped</strong>
              <p>{plan.count===1?'It’ll':'They’ll'} stay in your history. No {work} will be marked as complete.</p>
            </div>
          </div>
          {next && <p className={styles.caution}>Only restart if the asset can wait until{' '}
            {nextReading && <span>{nextReading}</span>}
            {nextReading && nextDate && ' or '}
            {nextDate && <span>{nextDate}</span>}
            {nextReading && nextDate && ', whichever comes first'}.
          </p>}
        </>}
        {validation.feedback ?? (error && <MaintenanceFeedback>{error}</MaintenanceFeedback>)}
      </div>
    </MaintenanceEntryChoice>,document.body)}
  </div>;
}
