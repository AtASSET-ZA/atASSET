'use client';

import {useState} from 'react';
import {createPortal} from 'react-dom';
import {maintenanceDate, nextCalendarDate, reviewTarget, scheduleReview, type ScheduleReview} from '../lib/maintenance-units';
import LeadActionDialog from './leads/LeadActionDialog';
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
  onComplete?: () => void;
  onAdvance?: (plan: ScheduleReview & {updatedAtIso:string}) => Promise<void>;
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

function validTarget(value:number|null,metric:string|null){
  return value==null || (value<1e12 && (metric!=='percentage' || value<=100));
}

function ChoiceIcon({complete=false}:{complete?:boolean}){
  return <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {complete ? <path d="M14 6l4-4a6 6 0 0 0-7 8L3 18a2.12 2.12 0 0 0 3 3l8-8a6 6 0 0 0 8-7l-4 4z"/>
      : <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18M8 15h.1m4 0h.1m4 0h.1"/></>}
  </svg>;
}

export default function MaintenanceScheduleFooter({record,assetId,assetTitle,onReading,onComplete,onAdvance}:Props){
  const [step,setStep]=useState<'reading'|'review'|'confirm'|null>(null);
  const [value,setValue]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState<(ScheduleReview & {updatedAtIso:string})|null>(null);
  if(record.status!=='upcoming')return null;
  const warning=record.readingWarning;
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  const plan=scheduleReview(record,today);
  if(!warning && !plan)return null;
  const work=record.maintenanceType;
  const unit=record.usageMetric==='km'?'km':'machine hours';
  const explanation=warning==='Last reading date unknown.' ? "We don't know when your last reading was taken."
    : warning==='No confirmed meter reading.' ? 'There is no confirmed meter reading for this asset.' : warning;
  const close=()=>{if(!busy){setStep(null);setValue('');setError('');setPreview(null);}};
  async function save(change:()=>Promise<unknown>){
    if(busy)return;
    setBusy(true);setError('');
    try {await change();close();}
    catch(cause){setError(cause instanceof Error ? cause.message : 'Could not save. Please try again.');}
    finally{setBusy(false);}
  }
  const advanceAllowed=preview && validTarget(preview.nextUsage,preview.metric);
  const completedUsage=preview?.reading==null ? null : Math.round((preview.reading+Number(record.recurringIntervalValue))*100)/100;
  const completedDate=preview && nextCalendarDate(record,preview.reviewedOn);
  const asset=/\btractor\b/i.test([record.assetKind,record.assetCategoryLabel,assetTitle].join(' ')) ? 'tractor' : 'asset';
  const question=work==='service' ? `Has this ${asset} just been serviced?` : `Has this ${asset} just had a checkup?`;
  function nextDue(date:string|null,usage:number|null){
    const target=reviewTarget(date,usage,record.usageMetric).replace('machine hour','hour');
    return <>Next {work} {usage==null?'on':'at'} <strong>{target}</strong>{date && usage!=null?', whichever comes first':''}.</>;
  }
  return <div className={styles.banner} data-kind={warning?'reading':'intervals'} onClick={e=>e.stopPropagation()}>
    <WarningIcon/>
    <div className={styles.copy}>
      <strong>{warning ? onReading?'Please confirm your current usage':'Meter reading needs confirmation' : `${plan?.count} scheduled ${work}s have passed`}</strong>
      <span>{warning ? explanation : onAdvance ? `You can update the schedule now and add past ${work} records later.` : 'Check the maintenance history with the owner.'}</span>
    </div>
    <div className={styles.actions}>
      {warning ? onReading ? <button type="button" disabled={step==='reading'} onClick={()=>setStep('reading')}>Update usage →</button> : <span>Ask the owner to confirm usage.</span> : <>
        {plan && onAdvance && <button type="button" className={styles.review} onClick={()=>{setPreview({...plan,updatedAtIso:record.updatedAtIso});setStep('review');}}>Review schedule</button>}
      </>}
    </div>
    {step==='reading' && onReading && <form className={styles.form} onSubmit={e=>{
      e.preventDefault();
      if(!value.trim())return;
      void save(async()=>{
        const result=await fetch('/api/maintenance/'+encodeURIComponent(record.id)+'/reading',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({assetId,metric:record.usageMetric,reading:Number(value)})
        });
        if(!result.ok)throw Error((await result.json()).error);
        await onReading();
      });
    }}>
      <label>Actual {unit} today
        <input autoFocus type="number" inputMode="decimal" step="0.01" min={record.currentUsage??0} required
          value={value} onChange={e=>setValue(e.target.value)} disabled={busy}/>
      </label>
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
      <button type="submit" className={action.primaryAction} disabled={busy}>{busy?'Saving…':'Confirm reading'}</button>
      {error && <span role="alert">{error}</span>}
    </form>}
    {preview && onAdvance && createPortal(<LeadActionDialog title={step==='confirm'?'Move the schedule forward?':`Review ${work} schedule`}
      assetTitle={assetTitle} busy={busy} onClose={close} footer={<>
        <button type="button" className={action.cancelAction} disabled={busy} onClick={()=>{if(step==='confirm'){setStep('review');setError('');}else close();}}>{step==='confirm'?'Back':'Cancel'}</button>
        {step==='confirm' && advanceAllowed && <button type="button" className={action.primaryAction} disabled={busy}
          onClick={()=>void save(()=>onAdvance(preview))}>{busy?'Saving…':'Confirm new target'}</button>}
      </>}>
      <div className={styles.body}>
        {step==='review' ? <>
          <div className={styles.targets}>
            <div>{preview.reading==null?'Today':'Current reading'}
              <strong>{preview.reading==null ? maintenanceDate(preview.reviewedOn) : reviewTarget(null,preview.reading,preview.metric).replace('machine hour','hour')}</strong>
            </div>
            <div>{work==='service'?'Service':'Checkup'} interval
              <strong>Every {intervalLabel(Number(record.recurringIntervalValue),record.recurringIntervalUnit || '')}
                {record.calendarLimit?.months ? ' or '+intervalLabel(record.calendarLimit.months,'months') : ''}</strong>
            </div>
          </div>
          <div className={styles.notice}>
            <WarningIcon/>
            <div><strong>{preview.count} scheduled {work}s have passed.</strong>
              {onComplete && <p>You can add previous {work} records later.</p>}
            </div>
          </div>
          <h3>{onComplete ? question : 'Update the schedule?'}</h3>
          {onComplete && <button type="button" className={styles.complete} onClick={()=>{close();onComplete();}}>
            <ChoiceIcon complete/>
            <span>Yes, record the {work}
              <small>{validTarget(completedUsage,preview.metric) ? nextDue(completedDate,completedUsage) : 'Review the meter limit before scheduling more work.'}</small>
            </span>
          </button>}
          {advanceAllowed ? <button type="button" className={styles.advance} onClick={()=>setStep('confirm')}>
            <ChoiceIcon/>
            <span>{onComplete?'No, update the schedule only':'Update the schedule only'}
              <small>{nextDue(preview.nextDate,preview.nextUsage)} No {work} will be recorded.</small>
            </span>
          </button> : <p role="alert">The next target exceeds the meter limit. Edit the schedule instead.</p>}
        </> : <>
          <p>{nextDue(preview.nextDate,preview.nextUsage)} No {work} will be recorded.</p>
          <p>Only move forward if the asset can wait until then.</p>
        </>}
        {error && <p role="alert">{error}</p>}
      </div>
    </LeadActionDialog>,document.body)}
  </div>;
}
