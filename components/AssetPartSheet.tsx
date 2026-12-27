'use client';
import {useId, useMemo, useRef, useState} from 'react';
import {maxAssetParts, type PartsData} from '../lib/asset-parts';
import {blank, inspect, keys, labels, placeCells, populated, readFileRows, type Key, type Row} from '../lib/asset-part-sheet';
import {readPartsCsv} from '../lib/parts-network-csv';
import {useLeadDialog} from './leads/useLeadDialog';
import EntrySheetTools, {type SheetTool} from './EntrySheetTools';
import {RowActionsIcon} from './SheetColumnHeader';
import shell from './MaintenanceChecklistBrowser.module.css';
import dialog from './MaintenanceDialog.module.css';
import register from '../app/asset-register/page.module.css';
import frame from './asset-register/AssetSheetDialog.module.css';
import bulk from '../app/my-invoices/bulk.module.css';
import ShareModalCloseButton from './asset-register/ShareModalCloseButton';
import methods from '../app/dealer/parts/parts.module.css';
import css from './AssetPartSheet.module.css';

type Sheet = {rows:Row[];hidden:Key[]};
type Props = {data:PartsData;endpoint:string;assetTitle:string;onBack:()=>void;onClose:()=>void;onSaved:(message:string)=>void};
const count=(n:number)=>n+(n===1?' part':' parts');

export default function AssetPartSheet({data,endpoint,assetTitle,onBack,onClose,onSaved}:Props){
  const id=useId();
  const [sheet,setSheet]=useState<Sheet>(()=>({rows:[blank()],hidden:[]}));
  const {rows,hidden}=sheet;
  const [past,setPast]=useState<Sheet[]>([]);
  const [future,setFuture]=useState<Sheet[]>([]);
  const [selected,select]=useState<string[]>([]);
  const [tool,setTool]=useState<SheetTool|null>(null);
  const [choosing,setChoosing]=useState(true);
  const [review,setReview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [discard,setDiscard]=useState<'exit'|'back'|null>(null);
  const fileInput=useRef<HTMLInputElement>(null);
  const grid=useRef<HTMLDivElement>(null);
  const {valid,messages,invalid,duplicates}=useMemo(()=>inspect(rows,data.parts),[rows,data.parts]);
  const total=valid.length+messages.size;
  const visible=keys.filter(k=>review || !hidden.includes(k));
  function leave(exit=false){
    if(busy || tool!==null)return;
    if(discard)return setDiscard(null);
    if(review && !exit){setReview(false);setError('');return;}
    if(total)setDiscard(exit?'exit':'back');
    else if(exit)onClose();else if(choosing)onBack();else backToMethods();
  }
  function backToMethods(){
    setSheet({rows:[blank()],hidden:[]});
    setPast([]);setFuture([]);select([]);setReview(false);
    setError('');setDiscard(null);setChoosing(true);
  }
  async function downloadTemplate(){
    setBusy(true);setError('');
    try {
      const {Workbook}=await import('exceljs');
      const book=new Workbook();
      const tab=book.addWorksheet('Parts',{views:[{state:'frozen',ySplit:1}]});
      tab.columns=keys.map(key=>({key,header:labels[key],width:25}));
      tab.getColumn('partNumber').numFmt='@';
      tab.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
      tab.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF145541'}};
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      link.download='Asset-parts.xlsx';
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }catch(e){fail(e);}finally{setBusy(false);}
  }
  const ref=useLeadDialog(()=>leave(),busy);
  function change(next:Row[],hide=hidden){
    setPast([...past.slice(-49),sheet]);setFuture([]);
    setSheet({rows:next.length?next:[blank()],hidden:hide});
    select(selected.filter(key=>next.some(row=>row.requestId===key)));
    setTool(null);setError('');
  }
  function move(undo:boolean){
    const stack=undo?past:future;
    if(!stack.length)return;
    setSheet(stack[stack.length-1]);
    setPast(undo?past.slice(0,-1):[...past,sheet]);
    setFuture(undo?[...future,sheet]:future.slice(0,-1));
    select([]);setError('');
  }
  function focus(index:number){
    setTool(null);
    requestAnimationFrame(()=>grid.current?.querySelector<HTMLInputElement>('[data-index="'+index+'"] input[type=text]')?.focus());
  }
  function fail(e:unknown){setError(e instanceof Error ? e.message : 'Could not read these parts.');}
  async function importFile(file?:File){
    if(!file || review || busy || discard || tool!==null)return;
    setBusy(true);setError('');
    try{
      const cells=await readFileRows(file);
      const existing=rows.filter(populated);
      change(placeCells(existing,cells,keys,existing.length),[]);
      setChoosing(false);focus(existing.length);
    }catch(e){fail(e);}finally{setBusy(false);}
  }
  async function save(){
    if(busy || !review || !valid.length || invalid)return;
    setBusy(true);setError('');
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'bulkAdd',rows:valid})});
      const result=await response.json();
      if(!response.ok || !result.ok)throw Error(result.error || 'Could not save parts. Please try again.');
      const skipped = duplicates + (result.skipped ?? 0);
      const message = skipped ? ` ${skipped} ${skipped === 1 ? 'duplicate' : 'duplicates'} skipped.` : '';
      onSaved(typeof result.saved === 'number'
        ? count(result.saved) + ' saved.' + message
        : 'Parts processed. Existing parts were skipped.');
    }catch(e){fail(e);setBusy(false);}
  }
  const blocked=busy || !!invalid || !valid.length || data.parts.length+valid.length>maxAssetParts;
  return <div className={choosing ? [register.modalOverlay,register.assetEntryOverlay,frame.overlay,bulk.overlay].join(' ') : shell.overlay} data-website-overlay onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)leave();}}
    onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(e.dataTransfer.files.length===1)void importFile(e.dataTransfer.files[0]);else setError('Drop one file at a time.');}}>
    {choosing && <div className={register.modalBackdrop} data-website-overlay onClick={()=>leave()}/>}
    <section ref={ref} data-dialog-initial-focus={choosing || undefined}
      className={choosing ? [methods.modal,methods.entryModal,frame.dialog,bulk.bulk].join(' ') : [shell.dialog,dialog.dialog,css.sheet].join(' ')} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
      {choosing ? <>
        <div className={methods.closeWrap}>
          <ShareModalCloseButton aria-label="Close parts sheet" disabled={busy} onClick={()=>leave(true)}/>
        </div>
        <header className={methods.dialogHeader}><h2 id={id}>Bulk entry</h2><p>{assetTitle}</p></header>
      </> : <header className={shell.header}>
        <div><h2 id={id}>{discard?'Discard unsaved parts?':review?'Review parts':'Add asset parts'}</h2><p>{assetTitle}</p></div>
        <button className={dialog.close} aria-label="Close parts sheet" data-modal-close="true" disabled={busy} onClick={()=>leave(true)}>×</button>
      </header>}
      <input ref={fileInput} type="file" accept=".xlsx,.csv" hidden aria-label="Choose spreadsheet" onChange={e=>{void importFile(e.target.files?.[0]);e.target.value='';}}/>
      {choosing ? <>
        <div className={frame.choiceScroll}>
          <fieldset className={frame.body} disabled={busy}>
            <div className={[methods.shareChoices,methods.entryMethods,methods.partsIntent,frame.pair].join(' ')}>
              <button type="button" aria-label="Add in a sheet" data-tone="green" disabled={busy} onClick={()=>{setChoosing(false);setError('');focus(0);}}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 3h18v18H3z M3 9h18M3 15h18M9 3v18"/></svg>
                <span><strong>Add in a sheet</strong><small>Type or paste multiple parts</small></span>
              </button>
              <button type="button" aria-label="Import file" data-tone="amber" disabled={busy} onClick={()=>fileInput.current?.click()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7"/></svg>
                <span><strong>Import file</strong><small>Upload CSV or Excel</small></span>
              </button>
            </div>
          </fieldset>
          {busy && <p role="status">Preparing spreadsheet…</p>}
          {error && <p role="alert" className={shell.error}>{error}</p>}
        </div>
        <footer className={methods.entryFooter}>
          <button type="button" disabled={busy} onClick={onBack}>Back</button>
          <button type="button" disabled={busy} className={frame.template} onClick={()=>void downloadTemplate()}>Download Excel template</button>
        </footer>
      </> : discard?<footer className={shell.footer}><button onClick={()=>setDiscard(null)}>Keep editing</button>
        <button className={shell.danger} onClick={discard==='exit'?onClose:backToMethods}>Discard</button></footer>:<>
      <div className={dialog.body+' '+css.body}>
        {!review && <p className={css.guide}>Drop an Excel (.xlsx) or CSV file, or paste rows below. Include Part name and Part number. Brand, Category and Notes are optional.</p>}
        <div className={css.tools}>
          <span aria-live="polite">{selected.length && !review ? selected.length+' selected · ':''}{count(review?valid.length:total)}{review ? ' to save' : ' entered'}
            {duplicates>0 && ' · '+duplicates+' skipped'}{invalid>0 && ' · '+invalid+' to fix'}</span>
          {!review && <>
            <button disabled={busy} title="Drop a CSV or Excel file here, or browse" onClick={()=>fileInput.current?.click()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-6 6 6-6 6 6M3 15v6h18v-6"/></svg>Import file</button>
            <button disabled={busy||rows.length>=maxAssetParts} onClick={()=>{change([...rows,blank()]);focus(rows.length);}}>+ Add row</button>
            <button disabled={busy} onClick={()=>setTool('columns')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 3h20v18H2zM9 3v18M15 3v18"/></svg>Columns</button>
            <button disabled={busy||!selected.length} onClick={()=>setTool('bulk')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l5-1L22 6l-4-4L4 16zM14 6l4 4"/></svg>Bulk edit</button>
            <button disabled={busy||!past.length} onClick={()=>move(true)}>Undo</button>
            <button disabled={busy||!future.length} onClick={()=>move(false)}>Redo</button>
          </>}
        </div>
        {error && <p role="alert">{error}</p>}
        {data.parts.length+valid.length>maxAssetParts && <p role="alert">This asset can accept {maxAssetParts-data.parts.length} more parts.</p>}
        {review && !data.canView && <p>Existing parts will be skipped when saving.</p>}
        <datalist id={id+'-categories'}>{data.suggestions.map(item=><option key={item.id} value={item.label}/>)}</datalist>
        <div ref={grid} className={css.scroll}>
          <table aria-label="Asset parts sheet"><thead><tr>
            <th>{review?'Row':<input aria-label="Select all rows" type="checkbox" checked={selected.length===rows.length}
              ref={node=>{if(node)node.indeterminate=selected.length>0 && selected.length<rows.length;}}
              onChange={e=>select(e.target.checked?rows.map(r=>r.requestId):[])}/>}</th>
            {visible.map(k=><th key={k}>{labels[k]}{(k==='category'||k==='brand'||k==='notes')&&<small>Optional</small>}</th>)}
          </tr></thead>
          <tbody>{rows.map((row,i)=>review && !populated(row)?null:
            <tr key={row.requestId} data-index={i} data-warning={messages.has(i)||undefined} data-selected={selected.includes(row.requestId)||undefined}>
              <td><div>{!review&&<input aria-label={'Select row '+(i+1)} type="checkbox" checked={selected.includes(row.requestId)}
                onChange={e=>select(e.target.checked?[...selected,row.requestId]:selected.filter(key=>key!==row.requestId))}/>}
                {i+1}{!review&&<button disabled={busy} aria-label={'Actions for row '+(i+1)} onClick={()=>setTool(i)}><RowActionsIcon/></button>}</div></td>
              {visible.map((k,j)=><td key={k}>
                {review?row[k].trim() || '—':<input type="text" disabled={busy} aria-label={labels[k]+' row '+(i+1)}
                  placeholder={k==='name' && !i?'Type or paste parts':''} value={row[k]} list={k==='category'?id+'-categories':undefined}
                  onChange={e=>change(rows.map((r,index)=>index===i?{...r,[k]:e.target.value}:r))}
                  onPaste={e=>{
                    const text=e.clipboardData.getData('text/plain');
                    if(!/[\t\r\n]/.test(text))return;
                    e.preventDefault();
                    try{change(placeCells(rows,readPartsCsv(text,{delimiter:text.includes('\t')?'\t':undefined}),visible.slice(j),i),[]);}
                    catch(err){fail(err);}
                  }}/>}
                {k==='name' && messages.has(i) && <small>{messages.get(i)}</small>}
              </td>)}
            </tr>)}</tbody></table>
        </div>
      </div>
      <footer className={shell.footer}>
        <button disabled={busy} onClick={()=>leave()}>Back</button>
        <button data-primary-action disabled={blocked} onClick={()=>{
          if(review)void save();else{setReview(true);setError('');grid.current?.scrollTo(0,0);}
        }}>{busy?(review?'Saving…':'Reading…'):review?'Save '+count(valid.length):'Review parts'}</button>
      </footer>
      {tool!==null && <EntrySheetTools<Key> closeWithXOnly key={tool} tool={tool} columns={keys} hidden={hidden} labels={labels} options={{}}
        limit={maxAssetParts} rowCount={rows.length} count={selected.length} scope="the selected" locked={['name','partNumber']} defaultKey="brand"
        onClose={()=>setTool(null)} onVisibility={next=>change(rows,next)} onFocus={focus}
        onRemove={i=>change(rows.filter((_,index)=>index!==i))}
        onDuplicate={i=>{const next=rows.slice();next.splice(i+1,0,{...rows[i],requestId:crypto.randomUUID()});change(next);focus(i+1);}}
        onApply={(key,value)=>change(rows.map(row=>selected.includes(row.requestId)?{...row,[key]:value}:row))}/>}
      </>}
    </section>
  </div>;
}
