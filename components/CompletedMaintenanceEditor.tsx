'use client';

import {useState} from 'react';
import {completionEdit, type CompletionEdit} from '../lib/maintenance-correction';
import LeadActionDialog from './leads/LeadActionDialog';
import DateInput from './DateInput';
import {useMaintenanceExit} from './useMaintenanceExit';
import styles from '../app/maintenance/page.module.css';
import buttons from './MaintenanceDialog.module.css';

type RecordDetails = Parameters<typeof completionEdit>[0] & {assetTitle:string};

export default function CompletedMaintenanceEditor({record, kind, onClose, save}:{
  record:RecordDetails; kind:string; onClose:()=>void; save:(edit:CompletionEdit)=>Promise<void>;
}) {
  const [original] = useState(() => completionEdit(record));
  const [draft,setDraft] = useState(original);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const exit = useMaintenanceExit();
  const changed = Object.keys(original).some(key => original[key as keyof CompletionEdit] !== draft[key as keyof CompletionEdit]);
  const close = () => { if (!busy) exit.request(changed,onClose); };
  const change = (key:keyof CompletionEdit,value:string) => {
    setDraft(current => ({...current,[key]:value}));
    setError('');
  };
  const field = (key:keyof CompletionEdit, label:string) => <label>{label}
    <input type="text" value={draft[key]} maxLength={key==='note'?1000:180} disabled={busy || (key==='usage' && record.capturedViaScan)}
      inputMode={key==='usage'?'decimal':undefined} onChange={event=>change(key,event.target.value)} />
  </label>;
  async function submit() {
    if (busy || !changed) return;
    setBusy(true);
    try { await save(draft); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save changes.'); setBusy(false); }
  }
  return <>
    <LeadActionDialog title={'Edit completed '+kind} assetTitle={record.assetTitle} onClose={close} busy={busy}
      footer={<>
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className={buttons.primaryAction} disabled={!changed || busy} onClick={submit}>{busy?'Saving…':'Save changes'}</button>
      </>}>
      <div className={styles.correctionFields}>
        <label>Completion date<DateInput autoSlashes value={draft.date} max={new Date().toLocaleDateString('sv-SE',{timeZone:'Africa/Johannesburg'})}
          disabled={busy || record.capturedViaScan} onValueChange={date=>change('date',date)} /></label>
        {field('usage','Completion reading ('+(record.assetUsageMetric==='percentage'?'%':record.assetUsageMetric)+')')}
        {field('workshop','Workshop')}{field('technician','Technician')}
        {field('summary','Work summary')}{field('note','Owner note')}
      </div>
      <p>Changes apply to this record only. The asset reading and next schedule stay the same.</p>
      {error && <p role="alert">{error}</p>}
    </LeadActionDialog>
    {exit.confirmation}
  </>;
}
