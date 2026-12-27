'use client';

import {useEffect, useState, type ReactNode} from 'react';
import DocumentFileLink from '../../components/DocumentFileLink';
import LedgerDetailsCard from '../../components/LedgerDetailsCard';
import ListPagination, {type ListPageSize} from '../../components/ListPagination';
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
  row?:Row; remove?:boolean;
  metric:(id:string)=>string;

  back:()=>void; close:()=>void; refresh:()=>void;
};
const names = {asset_issue:'Fuel issued',stock_in:'Fuel received',adjustment:'Stock adjustment',dip:'Physical reading',opening_balance:'Opening balance'};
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

const show=(name:string,value:ReactNode)=><div><dt>{name}</dt><dd>{value}</dd></div>;

export default function StorageMovements({tank,row,remove=false,back,close,refresh,metric}:Props) {
  const url = '/api/fuel/storage/' + encodeURIComponent(tank.id) + '/movements';
  const delivery=!row;
  const [stage,go] = useState<'form'|'review'>('form');
  const [draft,set] = useState(()=>draftFor(row,row ? metric(row.assetId) : 'none'));
  const [proof,attach] = useState<File>();
  const [busy,saving] = useState(false);
  const [message,error] = useState('');
  const [key] = useState(()=>crypto.randomUUID());
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy) close();};
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[busy,close]);
  const issue=row?.eventType==='asset_issue';
  const measured=row && ['adjustment','dip'].includes(row.eventType);

  const current=row?.current ?? tank.currentLitres;
  const volume=Number(draft.litres);
  const previous=measured ? row.storageLevelAfter ?? 0 : row?.litres ?? 0;
  const unchanged=row?.anchored || issue && ['already_reflected','not_sure'].includes(row.tankBalanceTreatment);
  const change=unchanged ? 0 : ((remove ? measured ? row.storageLevelBefore ?? 0 : 0 : volume)-previous)*(issue?-1:1);
  const after=Math.round((current+change)*1000)/1000;
  const invalid=after<0 || tank.capacityLitres!=null && after>tank.capacityLitres;
  const label=remove?'Delete movement':delivery?'Record delivery':'Edit movement';
  const summary=stage==='review'||remove;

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
    if (busy || invalid) return;
    if (!remove && stage==='form') {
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
      close();
    } catch(e) {error(e instanceof Error?e.message:'Check the tank history before retrying.');}
    finally {saving(false);}
  }
  function previousPage() {
    error('');
    if(stage==='review') go('form');
    else back();
  }
  return <RecordingWizard id="storage-movements" title={label} step={summary?'review':'details'}
    subtitle={tank.name+' · '+tank.fuelType+' · '+litres(current)+' available'} busy={busy}
    onClose={close} onSubmit={event=>{event.preventDefault();if (!remove) void submit();}}
    progress={delivery?<RecordingProgress index={summary?1:0} count={2}/>:null}
    actions={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={previousPage}>{remove?'Cancel':'Back'}</button>
        <button disabled={busy||invalid} type={remove?'button':'submit'} onClick={remove?()=>void submit():undefined}
          className={remove?view.danger:styles.primaryButton}>{busy?'Saving…':remove?'Delete movement':summary?delivery?'Save delivery':'Save changes':'Review'}</button>
    </>}>
    {message && <p role="alert" className={styles.fuelSlipValidationNotice}>{message}
    </p>}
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
  </RecordingWizard>;
}

type HistoryProps = Pick<Props,'metric'|'refresh'> & {
  tank:Props['tank'];
  fuelType:string;
  focusId:string;
  icons:{search:ReactNode;filter:ReactNode;manage:ReactNode;file:ReactNode;expand:ReactNode;activity:ReactNode};
  insights:(row:Row, correct:(id:string)=>void)=>ReactNode;
};

function quantity(item:Row) {
  if (item.eventType==='adjustment' && item.storageLevelBefore!=null && item.storageLevelAfter!=null)
    return Math.round((item.storageLevelAfter-item.storageLevelBefore)*1000)/1000;
  if (item.eventType==='dip' || item.eventType==='opening_balance') return item.storageLevelAfter ?? item.litres;
  return item.litres;
}

function reference(item:Row) {
  return item.evidenceReference || item.id.slice(0,8).toUpperCase();
}

function reading(item:Row) {
  if (item.assetUsageReading == null) return '';
  const value = item.assetUsageReading.toLocaleString('en-ZA');
  return item.assetUsageMetric === 'percentage' ? value+'%' : [value,item.assetUsageMetric === 'none' ? '' : item.assetUsageMetric].filter(Boolean).join(' ');
}

function entrySource(item:Row) {
  if (item.fuelSlipId || item.sourceType==='fuel_slip') return 'Fuel slip';
  if (item.sourceType==='owner_delivery' || item.sourceType==='desktop_late_entry') return 'Manual entry';
  return item.sourceLabel;
}

export function StorageHistory({tank,fuelType,focusId,icons,metric,insights,refresh}:HistoryProps) {
  const [rows,setRows]=useState<Row[]>([]);
  const [attempt,retry]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [query,search]=useState('');
  const [filters,toggle]=useState(false);
  const [kind,setKind]=useState('');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [page,setPage]=useState(1);
  const [size,setSize]=useState<ListPageSize>(6);
  const [expanded,expand]=useState(focusId);
  const [manage,setManage]=useState('');
  const [edit,setEdit]=useState<{row:Row;remove?:boolean}>();
  const tankId=tank.id;

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);
    setError('');
    fetch('/api/fuel/storage/'+encodeURIComponent(tankId)+'/movements',{cache:'no-store',signal:controller.signal}).then(async response=>{
      const data=await response.json();
      if (!response.ok || !Array.isArray(data.rows)) throw Error(data.error || 'Cannot load fuel history.');
      if (!controller.signal.aborted) setRows(data.rows);
    }).catch(e=>{if (!controller.signal.aborted) setError(e.message);})
      .finally(()=>{if (!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[attempt,tankId,tank]);
  useEffect(()=>{setPage(1);setManage('');},[query,kind,tankId,from,to,size]);
  const term=query.trim().toLowerCase();
  const list=rows.filter(item=>item.storageId===tankId && (!kind || item.eventType===kind)
    && (!from || item.issueDate>=from) && (!to || item.issueDate<=to)
    && (!term || [names[item.eventType],item.storageName,item.assetTitle,item.assetSerialNumber,item.operatorName,
      reference(item),item.id,item.fuelSlipSupplierName,item.activityText,item.workAreaText,item.issueDate,
      formatFuelSlipDate(item.issueDate),item.issueDate.split('-').reverse().join('/'),item.note,item.litres]
      .join(' ').toLowerCase().includes(term)));
  const limit=size==='all'?Math.max(1,list.length):size;
  const pages=Math.max(1,Math.ceil(list.length/limit));
  const index=Math.min(page,pages)-1;
  useEffect(()=>{
    if (!focusId || !rows.length) return;
    const position=rows.findIndex(r=>r.id===focusId);
    if(position>=0) setPage(1+Math.floor(position/6));
  },[focusId,rows,tankId]);
  const filtered=kind || from || to;
  return <section className={styles.fuelSlipTrackingPage+" "+view.history} aria-label="Fuel history">
    <div className={styles.topActions}>
      <div className={styles.slipSearchRow}>
        <label className={styles.searchWrap}>{icons.search}
          <input type="search" aria-label="Search fuel history" className={styles.searchInput}
            placeholder="Search by asset, operator or reference..." value={query} onChange={e=>search(e.target.value)}/>
          {query && <button type="button" className={styles.clearSearchButton} aria-label="Clear search" onClick={()=>search('')}>×</button>}
        </label>
        <button type="button" className={styles.slipFilterButton} aria-expanded={filters} onClick={()=>toggle(!filters)}>
          {icons.filter}<span>Filter{filtered?' •':''}</span>
        </button>
      </div>
      {filters && <div className={view.fields}>
        <label>Movement<select value={kind} onChange={e=>setKind(e.target.value)}>
          <option value="">All movements</option>{Object.entries(names).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>From<DateInput aria-label="From" autoSlashes value={from} onValueChange={setFrom}/></label>
        <label>To<DateInput aria-label="To" autoSlashes value={to} onValueChange={setTo}/></label>
        <button type="button" className={styles.secondaryButton} onClick={()=>{setKind('');setFrom('');setTo('');}}>Clear filters</button>
      </div>}
    </div>
    <div className={styles.fuelSlipManagerPanel}>
      <div className={styles.fuelSlipManagerList}>
        {loading ? <p role="status">Loading movements…</p> : error ? <p role="alert">{error}
          <button type="button" className={styles.secondaryButton} onClick={()=>retry(n=>n+1)}>Try again</button></p>
        : !list.length ? <div className={styles.fuelSlipManagerEmptyState}>{rows.length?'No matching movements.':'No fuel movements yet.'}</div> :
        list.slice(index*limit,index*limit+limit).map(item=>{
          const title=item.eventType==='asset_issue'?item.assetTitle:item.eventType==='stock_in'
            ?item.fuelSlipSupplierName || item.operatorName:item.sourceLabel;
          const amount=quantity(item);
          const source=entrySource(item);
          const file=item.evidenceFileUrl || item.documentFileUrl;
          const details=[fuelType,item.eventType!=='stock_in' && item.operatorName,reading(item)].filter(Boolean).join(' · ');
          const caption=names[item.eventType];
          const open=expanded===item.id;
          const flip=()=>expand(open?'':item.id);
          return <LedgerDetailsCard key={item.id} expanded={open} onToggle={flip}
            className={styles.fuelSlipManagerRow+' '+styles.slipLedgerCard} data-expanded={open || undefined}>
            <div className={styles.slipLedgerHeader}>
              <div className={styles.slipLedgerIdentity}>
                <h3>{title || names[item.eventType]}</h3>
                <p className={styles.slipLedgerMeta}>Entry {reference(item)} · {formatFuelSlipDate(item.issueDate)}</p>
                <p className={styles.slipLedgerFuel}>{details}</p>
                <div className={styles.slipLedgerPills}>
                  {item.activityText && <span className={styles.slipLedgerAsset}>{icons.activity}<span>{item.activityText}</span></span>}
                  {source && source!==title && source!==caption && <span className={styles.fuelSlipManagerStatusBadge}>
                    {icons.file}<span>{source}</span>
                  </span>}
                </div>
              </div>
              <div className={styles.slipLedgerAside}>
                <div className={styles.slipLedgerAmount}>
                  <strong>{item.eventType==='adjustment' && amount>0?'+':''}{litres(amount)}</strong>
                  <span>{caption}</span>
                </div>
                <div className={styles.slipLedgerActions}>
                  {file ? <DocumentFileLink className={styles.secondaryButton+' '+styles.fuelSlipManagerOpenButton}
                    href={file} fuelDocument={!item.evidenceFileUrl} fuelSource={file} target="_blank" rel="noreferrer">
                    {icons.file}<span>Open file</span>
                  </DocumentFileLink> : <button type="button" disabled className={styles.secondaryButton+' '+styles.fuelSlipManagerOpenButton}>
                    {icons.file}<span>No file</span>
                  </button>}
                  <button type="button" className={styles.fuelSlipManagerExpandButton} aria-expanded={open} onClick={flip}>
                    {icons.expand}<span>{open?'Hide details':'View details'}</span>
                  </button>
                  {editable(item) && <button type="button" className={styles.secondaryButton+' '+styles.slipManageButton}
                    aria-expanded={manage===item.id} onClick={()=>setManage(manage===item.id?'':item.id)}>{icons.manage}<span>Manage</span></button>}
                </div>
              </div>
            </div>
            {manage===item.id && <div className={styles.slipLedgerActions}>
              <button type="button" className={styles.secondaryButton} onClick={()=>setEdit({row:item})}>Edit movement</button>
              <button type="button" className={view.danger} onClick={()=>setEdit({row:item,remove:true})}>Delete movement</button>
            </div>}
            {open && <div className={styles.fuelSlipManagerExpanded}>
            <dl className={styles.slipReviewGrid}>
              {item.operatorName && show(item.eventType==='stock_in'?'Supplier':'Operator',item.operatorName)}
              {item.activityText && show('Activity',item.activityText)}
              {item.workAreaText && show('Location',item.workAreaText)}
              {item.eventType==='asset_issue' && show('Reading',reading(item) || 'N/A')}
              {item.assetFuelPercentAfter!=null && show('Fuel levels',(item.assetFuelPercentBefore??'—')+'% → '+item.assetFuelPercentAfter+'%')}
              {item.storageLevelAfter!=null && show('Tank balance',litres(item.storageLevelBefore??0)+' → '+litres(item.storageLevelAfter))}
              {item.tankBalanceTreatment && show('Tank decision',({already_reflected:'Already deducted',not_sure:'Check balance',not_yet_reflected:'Deducted'})[item.tankBalanceTreatment])}
              {item.totalAmount!=null && show('Total','R'+item.totalAmount.toFixed(2))}
              {item.note && show('Notes',item.note)}
              {show('Reference',reference(item))}
              {(item.evidenceFileUrl || item.documentFileUrl) && show('Evidence',<a href={item.evidenceFileUrl || item.documentFileUrl} target="_blank" rel="noreferrer">View document</a>)}
            </dl>
              {item.assetId && item.eventType==='asset_issue' && insights(item,id=>{
                const target=rows.find(x=>x.id===id);
                if (target && editable(target)) setEdit({row:target});
                else window.location.assign('/fuel?'+new URLSearchParams({view:'storage',storageFill:id,fillAsset:item.assetId}));
              })}
            </div>}
          </LedgerDetailsCard>;
        })}
      </div>
      {!loading && !error && list.length>0 && <ListPagination label="Fuel history pagination" page={index+1} pageCount={pages}
        pageSize={size} onPageChange={setPage} onPageSizeChange={setSize}/>}
    </div>
    {edit && <StorageMovements {...edit} tank={tank} metric={metric} back={()=>setEdit(undefined)}
      close={()=>setEdit(undefined)} refresh={()=>{setManage('');retry(n=>n+1);refresh();}}/>}
  </section>;
}
