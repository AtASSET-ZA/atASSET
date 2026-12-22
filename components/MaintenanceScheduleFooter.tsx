'use client';

import {useState} from 'react';
import {createPortal} from 'react-dom';
import {maintenanceDate, reviewTarget, scheduleReview, type ScheduleReview} from '../lib/maintenance-units';
import LeadActionDialog from './leads/LeadActionDialog';
import action from './MaintenanceDialog.module.css';
import styles from './MaintenanceScheduleFooter.module.css';

type Job = Parameters<typeof scheduleReview>[0] & {
  id:string; maintenanceType:'service'|'checkup'; updatedAtIso:string;
};
type Props = {
  record: Job;
  assetId: string;
  assetTitle: string;
  onReading?: () => Promise<unknown>;
  onHistory?: () => void;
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

export default function MaintenanceScheduleFooter({record,assetId,assetTitle,onReading,onHistory,onComplete,onAdvance}:Props){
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
  const advanceAllowed=preview && (preview.nextUsage==null || preview.nextUsage < 1e12 && (preview.metric!=='percentage'||preview.nextUsage<=100));
  return <div className={styles.banner} data-kind={warning?'reading':'intervals'} onClick={e=>e.stopPropagation()}>
    <WarningIcon/>
    <div className={styles.copy}>
      <strong>{warning ? onReading?'Please confirm your current usage':'Meter reading needs confirmation' : `${plan?.count} ${work} intervals have passed`}</strong>
      <span>{warning ? explanation : onAdvance ? 'You can update the schedule now and add past records later.' : 'Check the maintenance history with the owner.'}</span>
    </div>
    <div className={styles.actions}>
      {warning ? onReading ? <button type="button" disabled={step==='reading'} onClick={()=>setStep('reading')}>Update usage →</button> : <span>Ask the owner to confirm usage.</span> : <>
        {onHistory && <button type="button" onClick={onHistory}>Add previous {work}s</button>}
        {plan && onAdvance && <button type="button" className={styles.review} onClick={()=>{setPreview({...plan,updatedAtIso:record.updatedAtIso});setStep('review');}}>Review schedule →</button>}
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
        {advanceAllowed && <button type="button" className={action.primaryAction} disabled={busy}
          onClick={()=>step==='confirm'?void save(()=>onAdvance(preview)):setStep('confirm')}>
          {busy?'Saving…':step==='confirm'?'Confirm new target':'Move schedule forward'}</button>}
      </>}>
      <div className={styles.body}>
        <div className={styles.targets}>
          <div>Scheduled for<strong>{reviewTarget(preview.fromDate,preview.fromUsage,preview.metric)}</strong></div>
          {preview.reading!=null && <div>Confirmed reading<strong>{reviewTarget(null,preview.reading,preview.metric)}</strong></div>}
          {advanceAllowed && <div>Next target<strong>{reviewTarget(preview.nextDate,preview.nextUsage,preview.metric)}</strong></div>}
        </div>
        <p>{preview.count} {work} intervals have passed. The interval stays the same. This change is logged without marking work complete.</p>
        {preview.nextDate && preview.nextUsage!=null && <p>The first limit reached will trigger the next {work}.</p>}
        {!advanceAllowed && <p role="alert">The next target exceeds the meter limit. Edit the schedule instead.</p>}
        {step==='review' && <>
          {onComplete && <button type="button" onClick={()=>{close();onComplete();}}>Complete {work} now <span>Record the work and calculate the next target.</span></button>}
          {onHistory && <button type="button" onClick={()=>{close();onHistory();}}>Add previous {work}s <span>Save past work without changing this schedule.</span></button>}
        </>}
        {step==='confirm' && <p>Only move forward if the asset can wait until the next target. You can add past work later.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </LeadActionDialog>,document.body)}
  </div>;
}
