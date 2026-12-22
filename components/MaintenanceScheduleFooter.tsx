'use client';

import {useState} from 'react';
import {createPortal} from 'react-dom';
import {maintenanceDate, nextCalendarDate, reviewTarget, scheduleReview, type ScheduleReview} from '../lib/maintenance-units';
import CostDetailIcon from './CostDetailIcon';
import LeadActionDialog from './leads/LeadActionDialog';
import action from './MaintenanceDialog.module.css';
import tone from './AssetChoiceTone.module.css';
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

export function cardScheduleReview(record:Job){
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
  // Display elapsed intervals from the last actual reading. Only a fresh
  // reading can produce a plan for submission, also checked on the server.
  return scheduleReview({...record,readingWarning:undefined},today);
}

export default function MaintenanceScheduleFooter({record,assetId,assetTitle,onReading,onComplete,onAdvance}:Props){
  const [step,setStep]=useState<'review'|'confirm'|null>(null);
  const [value,setValue]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if(record.status!=='upcoming')return null;
  const warning=record.readingWarning;
  const plan=cardScheduleReview(record);
  if(!plan)return null;
  const preview=step && {...plan,updatedAtIso:record.updatedAtIso};
  const work=record.maintenanceType;
  const unit=record.usageMetric==='km'?'km':'machine hours';
  const close=()=>{if(!busy){setStep(null);setValue('');setError('');}};
  async function save(change:()=>Promise<unknown>,finish=true){
    if(busy)return;
    setBusy(true);setError('');
    try {await change();if(finish)close();}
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
  return <div className={styles.banner} data-kind="intervals" onClick={e=>e.stopPropagation()}>
    <WarningIcon/>
    <div className={styles.copy}>
      <strong>{plan.count} scheduled {work}s have passed</strong>
      <span>{onAdvance ? `You can update the schedule now and add past ${work} records later.` : 'Check the maintenance history with the owner.'}</span>
    </div>
    {onAdvance && <div className={styles.actions}>
      <button type="button" className={styles.review} onClick={()=>setStep('review')}>Review schedule</button>
    </div>}
    {preview && onAdvance && createPortal(<LeadActionDialog className={styles.reviewDialog}
      title={step==='review' ? (onComplete ? question : 'Update the schedule?') : warning ? 'Confirm current usage' : 'Move the schedule forward?'}
      assetTitle={assetTitle} busy={busy} onClose={close} footer={<>
        <button type="button" className={`${action.cancelAction} ${step==='review'?styles.cancel:''}`} disabled={busy} onClick={()=>{if(step==='confirm'){setStep('review');setError('');}else close();}}>{step==='confirm'?'Back':'Cancel'}</button>
        {step==='confirm' && !warning && advanceAllowed && <button type="button" className={action.primaryAction} disabled={busy}
          onClick={()=>void save(()=>onAdvance(preview))}>{busy?'Saving…':'Confirm new target'}</button>}
      </>}>
      <div className={styles.body}>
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
            <strong>{preview.count} scheduled {work}s have passed.</strong>
          </div>
          <div className={styles.choices}>
            {onComplete && <button type="button" className={`${styles.choice} ${tone.card}`} data-tone="green"
              onClick={()=>{close();onComplete();}}>
              <span className={`${styles.choiceIcon} ${tone.icon}`} aria-hidden="true"><CostDetailIcon kind="clipboardCheck"/></span>
              <span>Yes, record the {work}</span>
              <small>{warning ? `Enter the reading at the time of the ${work}.` : validTarget(completedUsage,preview.metric) ? nextDue(completedDate,completedUsage) : 'Review the meter limit before scheduling more work.'}</small>
            </button>}
            {advanceAllowed && <button type="button" className={`${styles.choice} ${tone.card}`} data-tone="blue"
              onClick={()=>setStep('confirm')}>
              <span className={`${styles.choiceIcon} ${tone.icon}`} aria-hidden="true"><CostDetailIcon kind="calendarPlus"/></span>
              <span>{onComplete?'No, update the schedule only':'Update the schedule only'}</span>
              <small>{warning ? onReading ? 'Confirm current usage to see the next target.' : 'Ask the owner to confirm current usage first.' : nextDue(preview.nextDate,preview.nextUsage)}
                <span>No {work} will be recorded.</span>
              </small>
            </button>}
          </div>
          {!advanceAllowed && <p role="alert">The next target exceeds the meter limit. Edit the schedule instead.</p>}
        </> : warning ? onReading ? (
          <form className={styles.form} onSubmit={e=>{
            e.preventDefault();
            if(!value.trim())return;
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
              <input autoFocus type="number" inputMode="decimal" step="0.01" min={record.currentUsage??0} required
                value={value} onChange={e=>setValue(e.target.value)} disabled={busy}/>
            </label>
            <button type="submit" disabled={busy}>{busy?'Saving…':'Confirm reading'}</button>
          </form>
        ) : <p>Ask the owner to confirm current usage before moving the schedule forward.</p> : !advanceAllowed ?
          <p role="alert">The next target exceeds the meter limit. Edit the schedule instead.</p> : <>
          <p>{nextDue(preview.nextDate,preview.nextUsage)} No {work} will be recorded.</p>
          <p>Only move forward if the asset can wait until then.</p>
        </>}
        {error && <p role="alert">{error}</p>}
      </div>
    </LeadActionDialog>,document.body)}
  </div>;
}
