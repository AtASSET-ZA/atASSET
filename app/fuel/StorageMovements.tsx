'use client';

import {useEffect, useState, type ReactNode} from 'react';
import type {storageHistory} from '../../lib/fuel-ledger';
import {formatFuelSlipDate} from '../../lib/fuel-recording';
import DateInput from '../../components/DateInput';
import {RecordingWizard} from './recording-wizard';
import {RecordingProgress} from './recording-fields';
import styles from './page.module.css';
import view from './StorageMovements.module.css';

type Row = Awaited<ReturnType<typeof storageHistory>>[number];
type Props = {
  tank: {id:string; name:string; currentLitres:number; capacityLitres:number|null; fuelType:string};
  delivery:boolean; focusId:string;
  metric:(id:string)=>string;
  insights:(row:Row, correct:(id:string)=>void)=>ReactNode;
  back:()=>void; close:()=>void; refresh:()=>void;
};
const names = {asset_issue:'Fuel issued',stock_in:'Delivery',adjustment:'Stock adjustment',dip:'Physical reading',opening_balance:'Opening balance'};
const litres = (value:number) => value.toLocaleString('en-ZA',{maximumFractionDigits:3}) + ' L';
const today = () => new Date(Date.now()+7200000).toISOString().slice(0,10);
const editable = (row:Row) => row.eventType !== 'opening_balance' && !row.fuelSlipId && row.sourceType !== 'fuel_slip';

function draftFor(row?:Row, metric='none') {
  const measured = row && ['dip','adjustment'].includes(row.eventType);
  return {date:row?.issueDate || today(),litres:String((measured ? row.storageLevelAfter : row?.litres) ?? ''),
    supplier:row?.operatorName || '', total:String(row?.totalAmount ?? ''), note:row?.note || '',
    operator:row?.operatorName || '',place:row?.workAreaText || '',activity:row?.activityText || '',
    level:String(row?.assetFuelPercentAfter ?? ''),prior:String(row?.assetFuelPercentBefore ?? ''),
    metric:row?.assetUsageMetric && row.assetUsageMetric !== 'none' ? row.assetUsageMetric : metric === 'both' ? 'km' : metric,
    reading:String(row?.assetUsageReading ?? '')};
}

export default function StorageMovements({tank,delivery,focusId,back,close,refresh,metric,insights}:Props) {
  const url = '/api/fuel/storage/' + encodeURIComponent(tank.id) + '/movements';
  const [rows,setRows] = useState<Row[]>([]);
  const [loading,setLoading] = useState(!delivery);
  const [attempt,retry] = useState(0);
  const [query,search] = useState('');
  const [page,setPage] = useState(0);
  const [expanded,expand] = useState(focusId);
  const [row,select] = useState<Row>();
  const [stage,go] = useState<'history'|'form'|'review'|'delete'>(delivery?'form':'history');
  const [draft,set] = useState(()=>draftFor());
  const [proof,attach] = useState<File>();
  const [busy,saving] = useState(false);
  const [message,error] = useState('');
  const [key] = useState(()=>crypto.randomUUID());
  useEffect(()=>{
    if (delivery) return;
    const controller = new AbortController();
    setLoading(true);
    fetch(url,{cache:'no-store',signal:controller.signal}).then(async response=>{
      const data = await response.json();
      if (!response.ok || !data.rows) throw Error(data.error || 'Cannot load fuel history.');
      if (!controller.signal.aborted) {
        setRows(data.rows);
        if (!attempt && focusId) setPage(Math.max(0,Math.floor(data.rows.findIndex((item:Row)=>item.id===focusId)/5)));
      }
    }).catch(e=>{if (!controller.signal.aborted) error(e.message);})
      .finally(()=>{if (!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[url,delivery,attempt,focusId]);
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy) close();};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[busy,close]);
  function start(item:Row,remove=false) {
    select(item); set(draftFor(item,metric(item.assetId))); error(''); go(remove?'delete':'form');
  }
  const list=rows.filter(item=>[names[item.eventType],item.assetTitle,item.assetSerialNumber,item.operatorName,
    item.activityText,item.workAreaText,item.issueDate,formatFuelSlipDate(item.issueDate),item.issueDate.split('-').reverse().join('/'),item.note,item.litres]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const pages=Math.max(1,Math.ceil(list.length/5));
  const index=Math.min(page,pages-1);
  const issue=row?.eventType==='asset_issue';
  const measured=row && ['adjustment','dip'].includes(row.eventType);
  const remove=stage==='delete';
  const current=row?.current ?? tank.currentLitres;
  const volume=Number(draft.litres);
  const previous=measured ? row.storageLevelAfter ?? 0 : row?.litres ?? 0;
  const unchanged=row?.anchored || issue && ['already_reflected','not_sure'].includes(row.tankBalanceTreatment);
  const change=unchanged ? 0 : ((remove ? measured ? row.storageLevelBefore ?? 0 : 0 : volume)-previous)*(issue?-1:1);
  const after=Math.round((current+change)*1000)/1000;
  const invalid=after<0 || tank.capacityLitres!=null && after>tank.capacityLitres;
  const label=remove?'Delete movement':delivery?'Record delivery':stage==='history'?'Fuel history':'Edit movement';
  const summary=stage==='review'||remove;
  const show=(name:string,value:ReactNode)=><div><dt>{name}</dt><dd>{value}</dd></div>;
  function field(k:keyof typeof draft,label:string,type='text',required=false) {
    if (k==='date') return <label><span>{label}</span><DateInput aria-label={label} autoSlashes value={draft.date} max={today()}
      onValueChange={date=>{error('');set({...draft,date});}}/></label>;
    return <label><span>{label}</span><input type={type} value={draft[k]} required={required}
      autoFocus={k==='reading' && row?.assetUsageReading==null} max={type==='date'?today():k==='level'||k==='prior'?100:undefined}
      min={type==='number'? k==='litres'&&!measured?0.001:k==='total'?0.01:0 :undefined}
      step={type==='number'? k==='litres'?0.001:k==='level'||k==='prior'?1:0.01:undefined}
      onChange={e=>{error('');set({...draft,[k]:e.target.value});}}/></label>;
  }
  async function submit() {
    if (busy || stage==='history' || invalid) return;
    if (stage==='form') {
      if (!draft.date || draft.date>today()) return error('Choose today or an earlier date.');
      if (issue && Number(draft.level)<Number(draft.prior)) return error('Check the fuel levels before and after filling.');
      error('');go('review');return;
    }
    saving(true);error('');
    try {
      const data=new FormData();
      data.set('movement',JSON.stringify({...draft,metric:draft.reading ? draft.metric : 'none',
        action:remove?'delete':delivery?'delivery':'edit',id:row?.id,revision:row?.revision,tankRevision:row?.tankRevision,key,current}));
      if (proof) data.set('proof',proof);
      const response=await fetch(url,{method:'POST',body:data});
      const result=await response.json();
      if(!response.ok || !result.ok) throw Error(result.error || 'Could not save movement.');
      refresh();
      if (delivery) { close();return; }
      expand(remove?'':row?.id || '');select(undefined);go('history');retry(x=>x+1);
    } catch(e) {error(e instanceof Error?e.message:'Check the tank history before retrying.');}
    finally {saving(false);}
  }
  function previousPage() {
    error('');
    if(stage==='review') go('form');
    else if(delivery || stage==='history') back();
    else {go('history');select(undefined);retry(x=>x+1);}
  }
  return <RecordingWizard id="storage-movements" title={label} step={summary?'review':'details'}
    subtitle={tank.name+' · '+tank.fuelType+' · '+litres(current)+' available'} busy={busy}
    onClose={close} onSubmit={event=>{event.preventDefault();if (!remove) void submit();}}
    progress={delivery?<RecordingProgress index={summary?1:0} count={2}/>:null}
    actions={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={previousPage}>{remove?'Cancel':'Back'}</button>
      {stage==='history' ? <button type="button" className={styles.primaryButton} onClick={close}>Done</button> :
        <button disabled={busy||invalid} type={remove?'button':'submit'} onClick={remove?()=>void submit():undefined}
          className={remove?view.danger:styles.primaryButton}>{busy?'Saving…':remove?'Delete movement':summary?delivery?'Save delivery':'Save changes':'Review'}</button>}
    </>}>
    {message && <p role="alert" className={styles.fuelSlipValidationNotice}>{message}
      {stage==='history' && <button type="button" onClick={()=>{error('');retry(x=>x+1);}}>Try again</button>}</p>}
    {stage==='history' ? <div className={view.history}>
      <input type="search" aria-label="Search fuel history" placeholder="Search by asset, supplier, operator, activity or date"
        value={query} onChange={e=>{search(e.target.value);setPage(0);}}/>
      {loading ? <p>Loading movements…</p> : !list.length ? <p>No matching movements.</p> :
      list.slice(index*5,index*5+5).map(item=>{
        const title=item.assetTitle || item.operatorName || item.sourceLabel;
        return <article key={item.id}>
          <div className={view.row}>
            <div><strong>{names[item.eventType]} · {litres(item.litres)}</strong>
              <span>{formatFuelSlipDate(item.issueDate)} · {title}</span></div>
            <button type="button" aria-expanded={expanded===item.id} onClick={()=>expand(expanded===item.id?'':item.id)}>{expanded===item.id?'Hide details':'View details'}</button>
            {editable(item) && <><button type="button" onClick={()=>start(item)}>Edit</button>
              <button type="button" onClick={()=>start(item,true)}>Delete</button></>}
          </div>
          {expanded===item.id && <>
            <dl className={styles.slipReviewGrid}>
              {item.operatorName && show(item.eventType==='stock_in'?'Supplier':'Operator',item.operatorName)}
              {item.activityText && show('Activity',item.activityText)}
              {item.workAreaText && show('Location',item.workAreaText)}
              {item.eventType==='asset_issue' && show('Reading',item.assetUsageReading==null?'N/A':item.assetUsageReading+' '+item.assetUsageMetric)}
              {item.assetFuelPercentAfter!=null && show('Fuel levels',(item.assetFuelPercentBefore??'—')+'% → '+item.assetFuelPercentAfter+'%')}
              {item.storageLevelAfter!=null && show('Tank balance',litres(item.storageLevelBefore??0)+' → '+litres(item.storageLevelAfter))}
              {item.tankBalanceTreatment && show('Tank decision',({already_reflected:'Already deducted',not_sure:'Check balance',not_yet_reflected:'Deducted'})[item.tankBalanceTreatment])}
              {item.totalAmount!=null && show('Total','R'+item.totalAmount.toFixed(2))}
              {item.note && show('Notes',item.note)}
              {item.evidenceFileUrl && show('Evidence',<a href={item.evidenceFileUrl} target="_blank" rel="noreferrer">View document</a>)}
            </dl>
            {item.assetId && item.eventType==='asset_issue' && insights(item,id=>{
              const target=rows.find(x=>x.id===id);
              if (target && editable(target)) start(target);
              else window.location.assign('/fuel?'+new URLSearchParams({view:'storage',storageFill:id,fillAsset:item.assetId}));
            })}
          </>}
        </article>;
      })}
      {pages>1 && <div className={view.row}><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>Previous</button>
        <span>{index+1} of {pages}</span><button type="button" disabled={index+1>=pages} onClick={()=>setPage(index+1)}>Next</button></div>}
    </div> : <>
      {summary ? <>
        {remove && <p role="alert">Delete this record and its supporting document? This cannot be undone.</p>}
        <dl className={styles.slipReviewGrid}>
          {show('Movement',row?names[row.eventType]:'Delivery')}{show('Date',formatFuelSlipDate(draft.date))}
          {show(measured?'Measured level':'Quantity',litres(volume))}
          {issue && show('Asset',row.assetTitle)}{issue && show('Reading',draft.reading?draft.reading+' '+draft.metric:'N/A')}
          {issue && show('Fuel levels',draft.prior+'% → '+draft.level+'%')}
          {issue && show('Operator',draft.operator)}{issue && show('Activity',draft.activity)}{issue && show('Location',draft.place)}
          {!issue && draft.supplier && show(measured?'Recorded by':'Supplier',draft.supplier)}
          {draft.total && show('Total','R'+Number(draft.total).toFixed(2))}
          {draft.total && volume>0 && show('Price per litre','R'+(Number(draft.total)/volume).toFixed(2))}
          {draft.note && show('Notes',draft.note)}{proof && show('Document',proof.name)}
        </dl>
      </> : <div className={view.fields}>
        {field('date','Date','date',true)}{field('litres',measured?'Measured level (L)':'Litres','number',true)}
        {issue ? <>
          {field('operator','Operator','text',true)}{field('activity','Activity','text',true)}{field('place','Location','text',true)}
          {field('total','Fuel value for consumption (R) · optional','number')}
          {field('prior','Before (%)','number',true)}{field('level','After (%)','number',true)}
          {metric(row.assetId)==='both' && <label>Unit<select value={draft.metric} onChange={e=>set({...draft,metric:e.target.value})}><option value="km">km</option><option value="hours">hours</option></select></label>}
          {draft.metric!=='none' && field('reading','Reading ('+draft.metric+') · optional','number')}
        </> : !measured && <>{field('supplier','Supplier (optional)')}{field('total','Total cost (R) · optional','number')}</>}
        {field('note','Notes (optional)')}
        {delivery && <label>Photo or PDF (optional)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>attach(e.target.files?.[0])}/>{proof?.name}</label>}
      </div>}
      <p className={styles.pastHint} role="status">{invalid?'Check litres against available stock and capacity.':'Tank balance · '+litres(current)+' → '+litres(after)}
        {row?.anchored?' · A later stock measurement sets the balance.':unchanged?' · No deduction was recorded.':''}</p>
    </>}
  </RecordingWizard>;
}
