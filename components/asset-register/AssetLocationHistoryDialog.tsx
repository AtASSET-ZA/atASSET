'use client';
import DateInput from '../DateInput';
import DeleteAllHistoryDialog,{HistoryDeleteIcon} from './DeleteAllHistoryDialog';
import AssetMovementHistory from './AssetMovementHistory';
import {useEffect,useMemo,useState,useRef} from 'react';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';
import AssetLocationHistoryMap from './AssetLocationHistoryMap';
import ReportDownloadFlow from '../ReportDownloadFlow';
import {createPortal} from '../WebsitePortal';
import {downloadAssetMapReport} from '../../lib/asset-map-download';
import styles from './AssetLocationHistoryDialog.module.css';
type Entry={id:string;latitude:number;longitude:number;note:string;actor:string;accuracy:number|null;recordedAt:string;capturedAt:string|null;source:string};
const date=(value:string)=>new Date(value).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'});
export default function AssetLocationHistoryDialog({assetId,title,onClose,initialTab,onSetUpTracking,savedPinsOnly=false,historical=false}:{historical?:boolean;onSetUpTracking?:()=>void;savedPinsOnly?:boolean;assetId:string;title:string;onClose:()=>void;initialTab?:'observations'|'movement'}){
 const [site,setSite]=useState('');
 const [snapshotAt,setSnapshotAt]=useState(''),[deleteAllSnapshot,setDeleteAllSnapshot]=useState<string|null>(null);
 const [deleteEntry,setDeleteEntry]=useState<Entry|null>(null),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState('');
 async function confirmDelete(){
  if(!deleteEntry||deleting)return;
  setDeleting(true);setDeleteError('');
  try{
   const response=await fetch(`/api/asset-register/${encodeURIComponent(assetId)}/locations?${new URLSearchParams({entryId:deleteEntry.id})}`,{method:'DELETE'});
   const result=await response.json();if(!response.ok)throw Error(result.error||'Could not delete this entry.');
   setDeleteEntry(null);setSelectedRecord(null);setRetry(value=>value+1);
   window.dispatchEvent(new CustomEvent('aim4price:asset-register-updated'));
  }catch(e){setDeleteError(e instanceof Error?e.message:'Please try again.');}finally{setDeleting(false);}
 }
 const records=useRef(new Map<string,HTMLLIElement>());
 const [selectedRecord,setSelectedRecord]=useState<string|null>(null);
 const [showInfo,setShowInfo]=useState(false);
 const [nearby,setNearby]=useState<Set<number>|null>(null);
 const [focusPin,setFocusPin]=useState<{index:number}|null>(null);
 function selectRecord(index:number,fromMap=false){
  const item=items[index];
  if(!item)return;
  setSelectedRecord(item.id);
  setFocusPin({index});
  if(fromMap)requestAnimationFrame(()=>{
   const node=records.current.get(item.id);
   node?.querySelector('button')?.focus({preventScroll:true});
   node?.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  });
 }
 const [exportEntry,setExportEntry]=useState<Entry|null>(null);
 const [tab,setTab]=useState<'observations'|'movement'>(savedPinsOnly?'observations':initialTab||'observations');
 const [tabChosen,setTabChosen]=useState(Boolean(initialTab));
 useEffect(()=>{if(tabChosen||savedPinsOnly)return;const c=new AbortController();fetch(`/api/asset-register/${encodeURIComponent(assetId)}/tracking`,{signal:c.signal}).then(r=>r.ok?r.json():null).then(d=>{if(!c.signal.aborted&&d?.device)setTab('movement');}).catch(()=>{});return()=>c.abort();},[assetId,tabChosen,savedPinsOnly]);
 const [from,setFrom]=useState(''),[to,setTo]=useState(''),[items,setItems]=useState<Entry[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(''),[truncated,setTruncated]=useState(false),[retry,setRetry]=useState(0),[exportOpen,setExportOpen]=useState(false);
 const points=useMemo(()=>items.map(item=>({latitude:item.latitude,longitude:item.longitude,label:`${date(item.recordedAt)} · ${item.source}${item.note?' · '+item.note:''}`})),[items]);
 useEffect(()=>{const controller=new AbortController();setBusy(true);setError('');setItems([]);setSnapshotAt('');setFocusPin(null);setNearby(null);setSelectedRecord(null);setTruncated(false);
  setSite('');
  async function load() {
    const entries:Entry[]=[];
    let before='';
    do {
      const params=new URLSearchParams({from,to,...(historical?{historical:'1'}:{}),...(before?{before}:{})});
      const response=await fetch(`/api/asset-register/${encodeURIComponent(assetId)}/locations?${params}`,{signal:controller.signal});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Could not load location history.');
      if(controller.signal.aborted)return;
      if(!before){setSnapshotAt(data.snapshotAt);setSite(data.site||'');}
      entries.push(...data.items);
      setTruncated(!historical && data.truncated);
      before=historical && data.truncated ? data.items.at(-1)?.id : '';
    } while(before);
    setItems(entries);
  }
  void load().catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return ()=>controller.abort();
 },[assetId,from,to,retry,historical]);
 const historyTabs=savedPinsOnly?null:<div className={styles.historyTypeField}><div className={styles.historySwitch} role="group" aria-label="History type"><button type="button" aria-pressed={tab==='observations'} onClick={()=>{setTabChosen(true);setTab('observations');}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>Saved locations</button><button type="button" aria-pressed={tab==='movement'} onClick={()=>{setTabChosen(true);setTab('movement');}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h8a4 4 0 0 1 0 8H9a4 4 0 0 0 0 8h8"/></svg>Tracking</button></div></div>;
 if(deleteAllSnapshot)return <DeleteAllHistoryDialog title={title} kind="locations" endpoint={`/api/asset-register/${encodeURIComponent(assetId)}/locations`} snapshotAt={deleteAllSnapshot} onClose={()=>setDeleteAllSnapshot(null)} onDeleted={()=>{setDeleteAllSnapshot(null);setSelectedRecord(null);setItems([]);setRetry(n=>n+1);}}/>;
 if(deleteEntry)return <AssetAccessSettingsDialog locationLayout title="Delete location entry?" assetTitle={title} onClose={()=>{if(!deleting)setDeleteEntry(null);}}>
  <div className={styles.deleteConfirm}>
   <span className={styles.deleteIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/></svg></span>
   <strong>Are you sure you want to delete this entry?</strong>
   <div className={styles.deleteRecord}><strong>{date(deleteEntry.recordedAt)}</strong><span>{deleteEntry.note&&!/^GPS\s/i.test(deleteEntry.note)?deleteEntry.note:'Saved position'} · {deleteEntry.latitude.toFixed(5)}, {deleteEntry.longitude.toFixed(5)}</span></div>
   <p>It will be removed from location history and its reports.<br/>If this is the current saved position, the map returns to the previous saved location. If none remain, the saved pin is cleared. Other activity is kept.</p>
   {deleteError&&<p role="alert" className={styles.deleteError}>{deleteError}</p>}
   <div className={styles.confirmActions}><button type="button" disabled={deleting} onClick={()=>setDeleteEntry(null)}>Cancel</button><button type="button" className={styles.deleteButton} disabled={deleting} onClick={()=>void confirmDelete()}>{deleting?'Deleting…':'Delete entry'}</button></div>
  </div>
 </AssetAccessSettingsDialog>;
 if(exportOpen)return createPortal(<ReportDownloadFlow title={exportEntry?"Download location record":"Download location history"} allLabel={title} assets={[{id:assetId,title,meta:exportEntry?`Location record · ${date(exportEntry.recordedAt)}`:`Location history · ${from||'All dates'} to ${to||'today'} · South African time`}]} lockedAssetId={assetId} skipTimeline instantDownload onClose={()=>setExportOpen(false)} onDownload={selection=>downloadAssetMapReport(`/api/asset-register/${encodeURIComponent(assetId)}/locations?${new URLSearchParams({from,to,format:selection.format,...(exportEntry?{entryId:exportEntry.id}:{})})}`,selection.format)}/>,document.body);
 return <AssetAccessSettingsDialog title="Location history" assetTitle={title} onClose={onClose} footer={tab==='observations'?<div className={styles.downloadBar}><span className={styles.timezone}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>South African time</span><button type="button" disabled={busy||!!error||!items.length||truncated} onClick={()=>{setExportEntry(null);setExportOpen(true);}} aria-haspopup="dialog"><DownloadIcon/>Download history</button></div>:undefined}>
  <div className={styles.content} data-location-history={tab}>
   {tab==='movement'?<AssetMovementHistory historical={historical} assetId={assetId} title={title} onSetUpTracking={onSetUpTracking} historyTabs={historyTabs}/>:<>
   <div className={styles.savedToolbar}>
    {historyTabs}
    <div className={styles.filters}>
     <label>From<DateInput value={from} max={to||undefined} onValueChange={setFrom}/></label>
     <label>To<DateInput value={to} min={from||undefined} onValueChange={setTo}/></label>
    </div>
    <button className={styles.reload} type="button" disabled={busy} aria-label="Refresh saved locations" title="Refresh saved locations" onClick={()=>setRetry(n=>n+1)}>
     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1"/></svg>
    </button>
   </div>
   {historical && site && <p><strong>Usual location</strong> · {site}</p>}
   {busy?<p role="status">Loading location history…</p>:error?<div role="alert">{error} <button type="button" onClick={()=>setRetry(n=>n+1)}>Try again</button></div>:!items.length?
    <div className={styles.empty}><strong>No location records in this period.</strong><p>{historical?'No saved locations match these dates.':'Choose different dates or save a location using Update location.'}</p></div>:
    <div className={styles.split}>
     <AssetLocationHistoryMap points={points} focusPin={focusPin} onGroup={indices=>setNearby(indices?new Set(indices):null)} onSelectPoint={index=>selectRecord(index,true)}/>
     <section className={styles.savedPane} aria-label="Saved locations">
      <div className={styles.paneTitle}>
       <h4>{nearby?'Nearby records':'Saved locations'}</h4><span className={styles.dayCount}>{nearby?.size??items.length}{!nearby&&truncated?'+':''}</span>
       {nearby&&<button type="button" className={styles.showAll} onClick={()=>setNearby(null)}>Show all</button>}
       <button type="button" aria-label="About saved locations" aria-expanded={showInfo} onClick={()=>setShowInfo(value=>!value)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></svg>
       </button>
       {!historical && <details className={styles.more}>
        <summary aria-label="More location actions">•••</summary>
        <div className={styles.historyActions}><button type="button" className={styles.deleteAllAction} disabled={!snapshotAt} aria-haspopup="dialog" aria-label="Delete all saved locations" onClick={()=>setDeleteAllSnapshot(snapshotAt)}><HistoryDeleteIcon/>Delete all</button></div>
       </details>}
      </div>
      <div className={styles.scroll}>
       {showInfo&&<p className={styles.help}>Select a grouped pin to see nearby records. Select a record to centre its pin. Manual pins and device readings cannot confirm the asset’s presence. Older records may lack a name or source.</p>}
       {truncated&&<p role="status">Showing the latest 2 000 records. Narrow the dates for a complete report.</p>}
       <ol className={styles.list}>{items.map((item,index)=>{
        if(nearby&&!nearby.has(index))return null;
        const selected=selectedRecord===null?index===0:selectedRecord===item.id;
        return <li key={item.id} ref={node=>{if(node)records.current.set(item.id,node);else records.current.delete(item.id);}} data-selected={selected} aria-label={`Location record ${index+1}`}>
         <div className={styles.row}>
          <button type="button" className={styles.selectRecord} aria-pressed={selected} onClick={()=>selectRecord(index)} aria-label={`Show location ${index+1} on map, ${date(item.recordedAt)}`}>
           <span className={styles.recordNumber}>{index+1}</span>{date(item.recordedAt)}
          </button>
          {item.source&&<span className={styles.badge}>{item.source}</span>}
         </div>
         <div className={styles.recordBody}>
          <div>
           {item.note&&!/^GPS\s/i.test(item.note)&&<p>{item.note}</p>}
           <a href={`https://www.google.com/maps?q=${item.latitude},${item.longitude}`} target="_blank" rel="noreferrer">{item.latitude.toFixed(6)}, {item.longitude.toFixed(6)}</a>
           {item.actor&&<small>Recorded by {item.actor}</small>}
          </div>
          <div className={styles.recordActions}>
           <button type="button" aria-haspopup="dialog" title="Download record" aria-label={`Download location record ${index+1}`} onClick={()=>{setExportEntry(item);setExportOpen(true);}}><DownloadIcon/></button>
           {!historical && <button type="button" className={styles.deleteAction} aria-haspopup="dialog" title="Delete record" aria-label={`Delete location record ${index+1}`} onClick={()=>{setDeleteError('');setDeleteEntry(item);}}><HistoryDeleteIcon/></button>}
          </div>
         </div>
        </li>;
       })}</ol>
      </div>
     </section>
    </div>}
  </>}
  </div>
 </AssetAccessSettingsDialog>;
}


function DownloadIcon(){
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/></svg>;
}
