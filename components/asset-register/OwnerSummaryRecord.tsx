'use client';

import {useEffect, useRef} from 'react';
import type {ReportRow} from '../../lib/register-audience-report';
import {paperworkDate, reportDay} from '../../lib/paperwork-date';
import {paperworkFields} from '../../lib/register-paperwork';
import {bookFieldLabel} from '../../lib/accounting-paperwork';
import {financeDisplayValue} from '../../lib/finance-summary';
import LeadActionDialog from '../leads/LeadActionDialog';
import {pulseRegisterField} from './RegisterFieldPulse';
import styles from '../../app/asset-register/page.module.css';
import ui from './OwnerSummaryRecord.module.css';

export type OwnerSummaryItem = {assetId:string;field?:string;row?:ReportRow};
export type SummaryRecord = OwnerSummaryItem & {date?:string};

const moneyFields=new Set(Object.values(paperworkFields).flat(2)
  .filter(field=>field.type==='money').map(field=>field.label));
const currency=new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'});
function display(label:string,value:string | number) {
  if (reportDay(value)!==null) return paperworkDate(value);
  if (moneyFields.has(label) && Number.isFinite(Number(value))) return currency.format(Number(value));
  return financeDisplayValue(label,value);
}

// A past report, or an asset that has since left the active register, should
// show the information used for that report instead of editing today's record.
export default function OwnerSummaryRecord({entry,onClose,issues,maintenanceHref,onResolve}:{
  entry:SummaryRecord;
  onClose:()=>void;
  issues?:{id:string;note:string}[];
  maintenanceHref?:string;
  onResolve:(issue:{id:string;note:string})=>void;
}) {
  const {field,row,date}=entry;
  const maintenance=field==='Maintenance due';
  const problems=field==='Unresolved problems';
  const title=maintenance || problems ? field : date ? 'Asset at reporting date' : 'Asset details';
  const focus=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const target=focus.current;
    if (!target) return;
    target.scrollIntoView({block:'nearest'});
    pulseRegisterField(target);
  },[]);
  const highlight=maintenance ? 'Maintenance records' : problems ? 'Problem records' : field;
  const records=Object.entries(row ?? {}).filter(([label,value])=>{
    if (label==='Asset' || value==='Not available' || value==='—' || value==='') return false;
    if (maintenance || problems) return label===highlight || label==='Serial / VIN';
    return true;
  });
  return <LeadActionDialog title={title} assetTitle={[row?.Asset,date && paperworkDate(date)].filter(Boolean).join(' · ')}
    onClose={onClose} footer={<button type="button" className={styles.secondaryButton} onClick={onClose}>Back to summary</button>}>
    {problems && issues?.length ? issues.map((issue,i)=><div key={issue.id} className={ui.issue} ref={i===0 ? focus : undefined}>
      <p>{issue.note}</p>
      <button type="button" className={styles.secondaryButton} onClick={()=>onResolve(issue)}>Mark as resolved</button>
    </div>) : records.length ? <dl className={ui.entries}>{records.map(([label,value])=>
      <div key={label} ref={label===highlight ? focus : undefined}>
        <dt>{bookFieldLabel(label)}</dt><dd>{display(label,value)}</dd>
      </div>)}</dl> : <p>No further details are available for this record.</p>}
    {maintenance && maintenanceHref && <a href={maintenanceHref} target="_blank" rel="noopener noreferrer"
      className={styles.secondaryButton}>Open maintenance in a new tab</a>}
  </LeadActionDialog>;
}
