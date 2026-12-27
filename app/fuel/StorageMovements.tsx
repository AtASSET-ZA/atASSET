'use client';

import AtAssetSelect from '../../components/AdminSelect';
import {useEffect, useMemo, useState, type ComponentProps, type ReactNode} from 'react';
import FilterFlow, {FilterQuestion} from '../../components/FilterFlow';
import {useLeadDialog} from '../../components/leads/useLeadDialog';
import accountStyles from '../account/page.module.css';
import detailLayout from '../../components/CostDetailIcon.module.css';
import FuelManageMenu from './FuelManageMenu';
import {FuelSlipDetailIcon, StorageFieldIcon} from './recording-icons';
import DocumentFileLink from '../../components/DocumentFileLink';
import LedgerDetailsCard from '../../components/LedgerDetailsCard';
import ListPagination, {type ListPageSize} from '../../components/ListPagination';
import type {storageHistory} from '../../lib/fuel-ledger';
import {formatFuelSlipDate} from '../../lib/fuel-recording';
import DateInput from '../../components/DateInput';
import {RecordingWizard} from './recording-wizard';
import DeliveryWizard, {type Delivery} from './DeliveryWizard';
import styles from './page.module.css';
import view from './StorageMovements.module.css';

type Row = Awaited<ReturnType<typeof storageHistory>>[number];
type Props = {
  tank: {id:string; name:string; currentLitres:number; capacityLitres:number|null; fuelType:string};
  row?:Row; remove?:boolean; preview?:boolean;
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

export default function StorageMovements({tank,row,remove=false,preview=false,back,close,refresh,metric}:Props) {
  const url = '/api/fuel/storage/' + encodeURIComponent(tank.id) + '/movements';
  const delivery=!row;
  const [stage,go] = useState<'preview'|'form'|'review'>(preview ? 'preview' : 'form');
  const [draft,set] = useState(()=>draftFor(row,row ? metric(row.assetId) : 'none'));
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
  const summary=stage!=='form';
  const label=summary?'Review fuel movement':'Edit movement';

  function field(k:keyof typeof draft,label:string,type='text',required=false) {
    if (k==='date') return <label><span>{label}</span><DateInput aria-label={label} autoSlashes value={draft.date} max={today()}
      onValueChange={date=>{error('');set({...draft,date});}}/></label>;
    return <label><span>{label}</span><input type={type} value={draft[k]} required={required}
      autoFocus={k==='reading' && row?.assetUsageReading==null} max={type==='date'?today():k==='level'||k==='prior'?100:undefined}
      min={type==='number'? k==='litres'&&!measured?0.001:k==='total'?0.01:0 :undefined}
      step={type==='number'? k==='litres'?0.001:k==='level'||k==='prior'?1:0.01:undefined}
      onChange={e=>{error('');set({...draft,[k]:e.target.value});}}/></label>;
  }
  async function submit(deliveryData?:Delivery, proof?:File) {
    if (busy || (delivery ? !deliveryData : invalid)) return;
    if (!remove && stage==='preview') { go('form'); return; }
    if (!delivery && !remove && stage==='form') {
      if (!draft.date || draft.date>today()) return error('Choose today or an earlier date.');
      if (issue && Number(draft.level)<Number(draft.prior)) return error('Check the fuel levels before and after filling.');
      error('');go('review');return;
    }
    saving(true);error('');
    try {
      const data=new FormData();
      data.set('movement',JSON.stringify({...draft,...deliveryData,metric:draft.reading ? draft.metric : 'none',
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
  if (delivery) return <DeliveryWizard tank={tank} today={today()} busy={busy} message={message}
    back={back} close={close} save={submit}/>;
  if (remove) return <DeleteMovement row={row} invalid={invalid} busy={busy} close={close} confirm={()=>void submit()}
    message={message || (invalid ? 'Check litres against available stock and capacity.' : '')}
    balance={litres(current)+' → '+litres(after)} />;
  return <RecordingWizard id="storage-movements" title={label} step={summary?'review':'details'}
    subtitle={tank.name+' · '+tank.fuelType+' · '+litres(current)+' available'} busy={busy}
    onClose={close} onSubmit={event=>{event.preventDefault();void submit();}}
    progress={null}
    actions={<>
      <button type="button" className={styles.secondaryButton} disabled={busy} onClick={previousPage}>Back</button>
      <button disabled={busy||(invalid && stage!=="preview")} type="submit" className={styles.primaryButton}>
        {busy?'Saving…':stage==='preview'?'Edit details':summary?'Save changes':'Review'}
      </button>
    </>}>
    {message && <p role="alert" className={styles.fuelSlipValidationNotice}>{message}
    </p>}
      {summary ? <>
        <div className={styles.slipPurchase}>
          <div><strong>{names[row.eventType]}</strong><span>{formatFuelSlipDate(draft.date)}</span></div>
          <div><strong>{litres(volume)}</strong><span>{measured?'Measured level':tank.fuelType}</span></div>
          <strong>{draft.total?'R'+Number(draft.total).toFixed(2).replace('.',','):''}</strong>
          <button className={styles.slipEditSection} type="button" disabled={busy} onClick={()=>go('form')}>Edit</button>
        </div>
        <dl className={styles.slipReviewGrid}>
          {issue && show('Asset',row.assetTitle)}{issue && show('Reading',draft.reading?draft.reading+' '+draft.metric:'N/A')}
          {issue && show('Fuel levels',draft.prior+'% → '+draft.level+'%')}
          {issue && show('Operator',draft.operator)}{issue && show('Activity',draft.activity)}{issue && show('Location',draft.place)}
          {!issue && draft.supplier && show(measured?'Recorded by':'Supplier',draft.supplier)}
          {draft.total && volume>0 && show('Price per litre','R'+(Number(draft.total)/volume).toFixed(2))}
          {draft.note && show('Notes',draft.note)}
        </dl>
      </> : <div className={view.fields}>
        {field('date','Date','date',true)}{field('litres',measured?'Measured level (L)':'Litres','number',true)}
        {issue ? <>
          {field('operator','Operator','text',true)}{field('activity','Activity','text',true)}{field('place','Location','text',true)}
          {field('total','Fuel value for consumption (R) · optional','number')}
          {field('prior','Before (%)','number',true)}{field('level','After (%)','number',true)}
          {metric(row.assetId)==='both' && <label>Unit<AtAssetSelect value={draft.metric} onChange={e=>set({...draft,metric:e.target.value})}><option value="km">km</option><option value="hours">hours</option></AtAssetSelect></label>}
          {draft.metric!=='none' && field('reading','Reading ('+draft.metric+') · optional','number')}
        </> : !measured && <>{field('supplier','Supplier (optional)')}{field('total','Total cost (R) · optional','number')}</>}
        {field('note','Notes (optional)')}
      </div>}
      <p className={styles.pastHint} role="status">{invalid?'Check litres against available stock and capacity.':'Tank balance · '+litres(current)+' → '+litres(after)}
        {row?.anchored?' · A later stock measurement sets the balance.':unchanged?' · No deduction was recorded.':''}</p>
  </RecordingWizard>;
}

type HistoryProps = Pick<Props,'metric'|'refresh'> & {
  tank:Props['tank'];
  fuelType:string;
  focusId:string;
  assets: Array<{id:string; title:string; meta?:string; serialNumber?:string; selectedMethod?:string}>;
  months: Array<{value:string; label:string}>;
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

export function StorageHistory({tank,fuelType,focusId,icons,metric,insights,refresh,assets,months}:HistoryProps) {
  const [rows,setRows]=useState<Row[]>([]);
  const [attempt,retry]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [query,search]=useState('');
  const [filters,apply]=useState(allMovements);
  const [draft,stage]=useState<typeof allMovements>();
  const assetList=useMemo(()=>{
    const byId=new Map(assets.map(asset=>[asset.id,asset]));
    const used=new Map<string,HistoryProps['assets'][number]>();
    for (const row of rows) {
      if (!row.assetId || used.has(row.assetId)) continue;
      used.set(row.assetId,byId.get(row.assetId) ?? {
        id:row.assetId, title:row.assetTitle || row.assetSerialNumber || 'Linked asset',
        serialNumber:row.assetSerialNumber,
      });
    }
    return [...used.values()].sort((a,b)=>a.title.localeCompare(b.title));
  },[assets,rows]);
  const assetNames=useMemo(()=>new Map(assetList.map(asset=>[asset.id,asset.title])),[assetList]);
  const [page,setPage]=useState(1);
  const [size,setSize]=useState<ListPageSize>(6);
  const [expanded,expand]=useState(focusId);
  const [manage,setManage]=useState<Row>();
  const [edit,setEdit]=useState<{row:Row;remove?:boolean;preview?:boolean}>();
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
  useEffect(()=>{setPage(1);setManage(undefined);},[query,filters,tankId,size]);
  const term=query.trim().toLowerCase();
  const list=rows.filter(item=>item.storageId===tankId && matchesMovement(item,filters)
    && (!term || [names[item.eventType],item.storageName,item.assetTitle,assetNames.get(item.assetId),item.assetSerialNumber,item.operatorName,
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
  const chips: Array<[string,()=>void]>=[];
  if (term) chips.push(['Search: “'+query.trim()+'”',()=>search('')]);
  function chip(field:keyof typeof filters, label:string) {
    if (filters[field]!==allMovements[field]) chips.push([label,()=>apply({...filters,[field]:allMovements[field]})]);
  }
  chip('asset','Asset: '+(assetNames.get(filters.asset) || 'Selected asset'));
  chip('kind','Movement: '+movementOptions.find(o=>o.value===filters.kind)?.label);
  chip('year','Year: '+filters.year);
  chip('month','Month: '+months.find(o=>o.value===filters.month)?.label);
  chip('from','From: '+filters.from);
  chip('to','To: '+filters.to);
  return <section className={styles.fuelSlipTrackingPage+" "+view.history} aria-label="Fuel history">
    <div className={styles.topActions}>
      <div className={styles.slipSearchRow}>
        <label className={styles.searchWrap}>{icons.search}
          <input type="search" aria-label="Search fuel history" className={styles.searchInput}
            placeholder="Search by asset, operator or reference..." value={query} onChange={e=>search(e.target.value)}/>
          {query && <button type="button" className={styles.clearSearchButton} aria-label="Clear search" onClick={()=>search('')}>×</button>}
        </label>
        <button type="button" className={styles.slipFilterButton} aria-haspopup="dialog" onClick={()=>stage(filters)}>
          {icons.filter}<span>Filter</span>
        </button>
      </div>
    </div>
    {chips.length>0 && <section className={styles.fuelSlipManagerContextBar} aria-label="Current fuel history view">
      <div className={styles.fuelSlipManagerContextLead}>
        <span className={styles.fuelSlipManagerContextIcon} aria-hidden="true">{icons.filter}</span>
        <span className={styles.fuelSlipManagerContextCopy}>
          <strong>Refined view</strong>
          <small>{chips.length} active {chips.length===1?'search or filter':'searches and filters'}</small>
        </span>
      </div>
      <div className={styles.fuelSlipManagerContextChips} role="group" aria-label="Active fuel history search and filters">
        {chips.map(([label,clear])=><button type="button" key={label} title={label} onClick={clear} aria-label={'Remove '+label}>
          <span>{label}</span><strong aria-hidden="true">×</strong>
        </button>)}
      </div>
      <button type="button" onClick={()=>{apply(allMovements);search('');}}>Clear all</button>
    </section>}
    <div className={styles.fuelSlipManagerPanel}>
      <div className={styles.fuelSlipManagerList}>
        {loading ? <p role="status">Loading movements…</p> : error ? <p role="alert">{error}
          <button type="button" className={styles.secondaryButton} onClick={()=>retry(n=>n+1)}>Try again</button></p>
        : !list.length ? <div className={styles.fuelSlipManagerEmptyState}>{rows.length?'No matching movements.':'No fuel movements yet.'}</div> :
        list.slice(index*limit,index*limit+limit).map(item=>{
          const asset=item.assetTitle || assetNames.get(item.assetId) || item.assetSerialNumber;
          const title=item.eventType==='asset_issue'?asset:item.eventType==='stock_in'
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
                <p className={styles.slipLedgerFuel+' '+styles.slipPurchaseSummary}>{details}</p>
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
                  <button type="button" className={styles.fuelSlipManagerExpandButton} aria-expanded={open} aria-controls={'movement-'+item.id} onClick={flip}>
                    {icons.expand}<span>{open?'Hide details':'View details'}</span>
                  </button>
                  {editable(item) && <button type="button" className={styles.secondaryButton+' '+styles.slipManageButton}
                    aria-haspopup="dialog" onClick={()=>setManage(item)}>{icons.manage}<span>Manage</span></button>}
                </div>
              </div>
            </div>
            {open && <div className={styles.fuelSlipManagerExpanded} id={'movement-'+item.id}>
              <MovementDetails item={item} asset={asset} />
              {item.assetId && item.eventType==='asset_issue' && insights(item,id=>{
                const target=rows.find(x=>x.id===id);
                if (target && editable(target)) setEdit({row:target});
                else window.location.assign('/fuel?'+new URLSearchParams({view:'storage',storageFill:id,fillAsset:item.assetId}));
              })}
            </div>}
          </LedgerDetailsCard>;
        })}
      </div>
      {!loading && !error && list.length>0 && <ListPagination label="Fuel history pagination" itemCount={list.length} itemLabel="movement" page={index+1} pageCount={pages}
        pageSize={size} onPageChange={setPage} onPageSizeChange={next => { setSize(next); setPage(1); }}/>}
    </div>
    {draft && <HistoryFilters draft={draft} change={stage} assets={assetList} months={months}
      close={()=>stage(undefined)} apply={value=>{apply(value);setPage(1);stage(undefined);}} />}
    {manage && <MovementMenu row={manage} close={()=>setManage(undefined)}
      open={remove=>{setEdit({row:manage,remove,preview:!remove});setManage(undefined);}} />}
    {edit && <StorageMovements {...edit} tank={tank} metric={metric} back={()=>setEdit(undefined)}
      close={()=>setEdit(undefined)} refresh={()=>{setManage(undefined);retry(n=>n+1);refresh();}}/>}
  </section>;
}

const allMovements={asset:'all',kind:'all',year:'all',month:'all',from:'',to:''};
const movementOptions=[{value:'all',label:'All movements'},...Object.entries(names).map(([value,label])=>({value,label}))];

function matchesMovement(row:Row, filters:typeof allMovements) {
  const {asset,kind,year,month,from,to}=filters;
  return (asset==='all' || row.assetId===asset)
    && (kind==='all' || row.eventType===kind)
    && (year==='all' || row.issueDate.slice(0,4)===year)
    && (month==='all' || Number(row.issueDate.slice(5,7))===Number(month))
    && (!from || row.issueDate>=from) && (!to || row.issueDate<=to);
}

function HistoryFilters({draft,change,assets,months,close,apply}:Pick<HistoryProps,'assets'|'months'> & {
  draft:typeof allMovements;
  change:(value:typeof allMovements)=>void;
  close:()=>void;
  apply:(value:typeof allMovements)=>void;
}) {
  const [range,setRange]=useState(Boolean(draft.from || draft.to));
  const invalid=range && draft.from && draft.to && draft.from>draft.to;
  const update=(key:keyof typeof draft)=>(value:string)=>change({...draft,[key]:value});
  return <FilterFlow stepFeedback title="Filter fuel history" onClose={close} onExit={close}
    onClear={()=>apply(allMovements)} onApply={()=>{
      if (!invalid) apply(range ? {...draft,year:'all',month:'all'} : {...draft,from:'',to:''});
    }}>
    <FilterQuestion label="Which asset?" value={draft.asset} onChange={update('asset')}
      assetPicker={{title:'Choose asset for fuel history filters',assets}}
      options={[{value:'all',label:'All assets'},...assets.map(a=>({value:a.id,label:a.title}))]}/>
    <FilterQuestion label="Which movement?" presentation="cards" value={draft.kind}
      options={movementOptions} onChange={update('kind')}/>
    <FilterQuestion label="Which year?" presentation="year" value={draft.year}
      options={[{value:'all',label:'All years'}]} onChange={value=>{setRange(false);update('year')(value);}}/>
    <div>
      {!range && <FilterQuestion label="Which month?" presentation="month" year={draft.year}
        value={draft.month} options={months} onChange={update('month')}/>}
      {range && <div className={view.fields}>
        <label>From<DateInput aria-label="From" autoSlashes value={draft.from} onValueChange={update('from')}/></label>
        <label>To<DateInput aria-label="To" autoSlashes value={draft.to} onValueChange={update('to')}/></label>
        {invalid && <p role="alert">Choose an end date on or after the start date.</p>}
      </div>}
      <button type="button" className={styles.slipEditSection} onClick={()=>setRange(!range)}>
        {range?'Use year and month':'Use a custom date range'}
      </button>
    </div>
  </FilterFlow>;
}

function MovementMenu({row,close,open}:{row:Row;close:()=>void;open:(remove:boolean)=>void}) {
  const dialog=useLeadDialog(close);
  return <FuelManageMenu movement dialogRef={dialog}
    subtitle={[row.assetTitle || row.fuelSlipSupplierName || names[row.eventType],formatFuelSlipDate(row.issueDate)].join(' · ')}
    close={close} dismiss={close} edit={()=>open(false)} remove={()=>open(true)} />;
}

function MovementDetails({item,asset}:{item:Row;asset?:string}) {
  const issue=item.eventType==='asset_issue';
  const delivery=item.eventType==='stock_in';
  const field=(kind:ComponentProps<typeof FuelSlipDetailIcon>['kind']|'fuel'|'location',label:string,value:ReactNode)=>
    <span><small>{kind==='fuel' || kind==='location' ? <StorageFieldIcon kind={kind}/> : <FuelSlipDetailIcon kind={kind}/>}{label}</small>
      <strong>{value || 'Not recorded'}</strong></span>;
  const level=(value:number|null)=>value==null?'—':litres(value);
  const percent=(value:number|null)=>value==null?'—':value+'%';
  const fuelLevels=item.assetFuelPercentBefore==null && item.assetFuelPercentAfter==null ? ''
    : percent(item.assetFuelPercentBefore)+' → '+percent(item.assetFuelPercentAfter);
  const balance=item.storageLevelAfter==null ? '' : level(item.storageLevelBefore)+' → '+level(item.storageLevelAfter);
  const decision=item.tankBalanceTreatment && ({
    already_reflected:'Already deducted',not_sure:'Check balance',not_yet_reflected:'Deducted',
  })[item.tankBalanceTreatment];
  const readingLabel=item.assetUsageMetric==='km'?'Kilometres':item.assetUsageMetric==='hours'?'Hours':'Reading';
  const location=item.workAreaText || item.locationText;
  return <>
    <h4 className={styles.slipLedgerDetailsTitle}>Fuel movement details</h4>
    <div className={styles.fuelSlipManagerSecondaryGrid+' '+styles.fuelSlipDetailGrid+' '+detailLayout.detailsGrid}>
      <div className={detailLayout.detailGroup}>
        {issue ? <>
          {field('target','Asset',asset)}
          {field('gauge',readingLabel,reading(item))}
          {field('fuel','Fuel levels',fuelLevels)}
        </> : <>
          {field('pump','Movement',names[item.eventType])}
          {delivery && field('supplier','Supplier',item.fuelSlipSupplierName || item.operatorName)}
          {field('operator','Recorded by',delivery ? item.addedByName : item.operatorName || item.addedByName)}
        </>}
      </div>
      <div className={detailLayout.detailGroup}>
        {issue && field('operator','Operator',item.operatorName)}
        {(issue || item.activityText) && field('work','Activity',item.activityText)}
        {(issue || location) && field('location','Location',location)}
        {!issue && field('fuel','Tank balance',balance)}
        {!issue && decision && field('transaction','Tank decision',decision)}
        {item.totalAmount!=null && field('card','Total','R'+item.totalAmount.toFixed(2).replace('.',','))}
      </div>
      <div className={detailLayout.detailGroup}>
        {issue && field('transaction',decision && !balance ? 'Tank decision' : 'Tank balance',[balance,decision].filter(Boolean).join(' · '))}
        {field('reference','Reference',reference(item))}
        {field('updated','Recorded',item.entryAddedAtIso && new Date(item.entryAddedAtIso).toLocaleString('en-ZA',{dateStyle:'medium',timeStyle:'short'}))}
        {item.note && field('receipt','Notes',item.note)}
      </div>
    </div>
  </>;
}

function DeleteMovement({row,invalid,busy,close,confirm,message,balance}:{
  row:Row; invalid:boolean; busy:boolean; close:()=>void; confirm:()=>void; message:string; balance:string;
}) {
  const dialog=useLeadDialog(close,busy);
  return <div className={[styles.modalOverlay,styles.confirmDeleteOverlay,styles.fuelSlipDeleteOverlay,styles.accountFuelBackdrop].join(' ')} data-website-overlay>
    <section className={[styles.deleteConfirmModal,styles.accountFuelModal,accountStyles.modalTheme].join(' ')}
      ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby="movement-delete-title" aria-describedby="movement-delete-copy">
      <button type="button" disabled={busy} onClick={close} aria-label="Close delete movement confirmation" data-modal-close="true"
        className={[styles.deleteConfirmCloseButton,styles.accountFuelClose,accountStyles.modalCloseButton,accountStyles.passwordModalCloseButton].join(' ')}>
        <span aria-hidden="true">×</span>
      </button>
      <div className={styles.deleteConfirmContent}>
        <h3 id="movement-delete-title">Delete this fuel movement?</h3>
        <p id="movement-delete-copy">This permanently deletes the movement and any supporting document. This cannot be undone.</p>
        <div className={styles.deleteConfirmAsset}>
          <span>{row.storageName} · {reference(row)}</span>
          <strong>{names[row.eventType]} · {formatFuelSlipDate(row.issueDate)} · {litres(quantity(row))}</strong>
          <small>Tank balance · {balance}{row.anchored?' · A later measurement sets the balance.':''}</small>
        </div>
        {message && <p role="alert">{message}</p>}
        <div className={styles.deleteConfirmActions}>
          <button type="button" className={styles.secondaryButton} onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className={styles.primaryButton+' '+styles.deleteConfirmButton} onClick={confirm} disabled={busy || invalid}>
            <span>{busy?'Deleting…':'Yes, delete movement'}</span>
          </button>
        </div>
      </div>
    </section>
  </div>;
}
