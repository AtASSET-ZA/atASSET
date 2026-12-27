'use client';
import AtAssetSelect from '../AdminSelect';
import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';
import buttons from '../../app/asset-register/page.module.css';
import SavedDocumentPreviewButton from '../documents/SavedDocumentPreviewButton';
import dynamic from 'next/dynamic';
import {ACCOUNT_DOCUMENT_TYPES} from '../../lib/account-document-taxonomy';
import CategoryIcon from '../../app/my-invoices/RecurringFieldIcon';
import cards from '../../app/my-invoices/cost-categories.module.css';
import styles from './ShareDocumentPicker.module.css';

export type UploadAsset={id:string;title:string};
const Upload=dynamic(()=>import('../../app/documents/documents-client').then(m=>m.AssetDocumentUploadFlow),{ssr:false});
export function ShareDocumentUpload({asset,close}:{asset:UploadAsset;close:()=>void}) {
  return <Upload assetId={asset.id} assetTitle={asset.title} onClose={close}
    onUploaded={(_,result)=>{if(result.complete)close();}}/>;
}

const groups:Record<string,string>={'claim-attachment':'Claim attachments',licence:'Licensing',insurance:'Insurance',finance:'Finance',ownership:'Ownership'};
const icons:Record<string,string>={licence:'licence',insurance:'insurance',finance:'finance',ownership:'rental',
  'tax-accounting':'amount',contract:'lease',warranty:'extended_warranty','service-record':'service_plan'};
function topicFor(doc:DocumentOption) {
  const type=ACCOUNT_DOCUMENT_TYPES.find(t=>t.value===doc.documentType);
  const category=type?.category || doc.category || 'other';
  return {label:groups[category] || type?.label || 'Other',icon:icons[type?.value || ''] || icons[category] || 'other'};
}

export type LicenceDocumentSelectionProps = {
  standalone?:boolean;
  includeClaims?:boolean;
  legacyClaims?:()=>void;
  onAdd?:(asset:UploadAsset)=>void;
  audience?:'Dealer'|'Financier'|'Accountant'|'Insurer'|'Licence renewal partner';
  assetIds:string[];
  selected:string[];
  onChange:Dispatch<SetStateAction<string[]>>;
  onFileEdit?:()=>void;
};

type DocumentOption = {preview?:string;fileName?:string;uploadedBy?:string;category?:string;documentType?:string;id:string;title:string;assetId:string;assetTitle:string};
export default function LicenceDocumentSelection({standalone,includeClaims,legacyClaims,assetIds,selected,onChange,onFileEdit,onAdd,audience='Licence renewal partner'}:LicenceDocumentSelectionProps) {
  const [options,setOptions]=useState<DocumentOption[]>();
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [assets,setAssets]=useState<UploadAsset[]>([]);
  const [topic,setTopic]=useState('');
  const [query,setQuery]=useState('');
  const [target,setTarget]=useState('');
  const requestBody=JSON.stringify({assetIds,audience,includeClaims});
  useEffect(()=>{
    const controller=new AbortController();
    setOptions(undefined);
    setError(false);
    async function load() {
      try {
        const response=await fetch('/api/asset-share-links/licence-documents',{
          method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
          body:requestBody,signal:controller.signal,
        });
        if (!response.ok) throw Error();
        const {documents,assets=[]}:{documents:DocumentOption[];assets?:UploadAsset[]}=await response.json();
        if (controller.signal.aborted) return;
        setOptions(documents);
        setAssets(assets);

      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return ()=>controller.abort();
  },[requestBody,attempt,onChange]);

  const documents=new Map<string,DocumentOption & {assets:string[];label:string;icon:string}>();
  for (const doc of options ?? []) {
    const item=documents.get(doc.id);
    if (item) item.assets.push(doc.assetTitle);
    else documents.set(doc.id,{...doc,assets:[doc.assetTitle],...topicFor(doc)});
  }
  const topics=new Map<string,{icon:string;count:number}>();
  const all=[...documents];
  for (const [,file] of all) topics.set(file.label,{icon:file.icon,count:(topics.get(file.label)?.count ?? 0)+1});
  const term=query.trim().toLowerCase();
  const matches=all.filter(([id,file])=>term ? [file.label,file.title,...file.assets].join(' ').toLowerCase().includes(term)
    : topic==='all' || (topic==='selected' ? selected.includes(id) : file.label===topic));
  const missing=options ? selected.filter(id=>!documents.has(id)) : [];
  const matched=new Set(matches.map(([id])=>id));
  const allChecked=matches.every(([id])=>selected.includes(id));
  const search=useRef<HTMLInputElement>(null);
  const changeTopic=(next:string)=>{
    setTopic(next);
    setQuery('');
    search.current?.scrollIntoView({block:'nearest'});
  };
  const asset=assets.length===1 ? assets[0] : assets.find(a=>a.id===target);
  const content=<>
    {legacyClaims && <p className={styles.notice}>This older link includes all recorded claim attachments.
      <button type="button" onClick={legacyClaims}>Choose individual attachments</button></p>}
    {missing.length>0 && <p role="alert" className={styles.notice}>
      {missing.length} previously selected {missing.length===1?'file is':'files are'} unavailable. Replacements stay private until selected.
      <button type="button" onClick={()=>{onFileEdit?.();onChange(selected.filter(id=>documents.has(id)));}}>Remove unavailable files</button>
    </p>}
    {error ? <p role="alert">Could not load documents. <button type="button" onClick={()=>setAttempt(value=>value+1)}>Try again</button></p>
      : !options ? <p role="status">Loading documents…</p> : <div className={styles.body}>
        {documents.size>0 ? <>
          {!term && !topic && <strong>Choose a document type</strong>}
          <input ref={search} className={styles.search} type="search" placeholder="Search types or files" aria-label="Search types or files"
            value={query} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}} onChange={e=>setQuery(e.target.value)}/>
          {!term && !topic ? <div className={styles.topics}>
            {[...topics].map(([name,{icon,count}])=><button key={name} type="button" className={cards.card}
              data-category={icon} onClick={()=>changeTopic(name)}>
              <span className={cards.icon}><CategoryIcon kind={icon}/></span>
              <span className={cards.copy}><strong>{name}</strong><small>{count} {count===1?'file':'files'}</small></span>
            </button>)}
          </div> : <>
            <div className={styles.actions}>
              <button type="button" onClick={()=>changeTopic('')}>Back to topics</button>
              {matches.length>1 && topic!=='selected' && <button type="button" onClick={()=>{
                onFileEdit?.();
                onChange(current=>allChecked ? current.filter(id=>!matched.has(id)) : [...new Set([...current,...matched])]);
              }}>{allChecked?'Clear':'Select'} {term?'results':'all'} ({matches.length})</button>}
              <strong>{term ? 'Search results' : topic==='all' ? 'All types' : topic==='selected' ? 'Selected files' : topic}</strong>
            </div>
            {!matches.length && <p>{term ? 'No matches. Try another file name or document type.' : 'No files selected. Return to topics to choose files.'}</p>}
          </>}
          <div hidden={!term && !topic}>
            {matches.map(([id,file])=><div className={styles.file} key={id}><label>
              <input type="checkbox" checked={selected.includes(id)} onChange={event=>{
                const checked=event.target.checked;
                onFileEdit?.();
                onChange(current=>checked ? [...current,id] : current.filter(value=>value!==id));
              }}/>
              <span>{file.title}<small>{file.assets.join(' · ')}</small>
                {file.uploadedBy && <small>Uploaded by {file.uploadedBy}</small>}</span>
              </label>
              {file.preview && <SavedDocumentPreviewButton href={file.preview} name={file.fileName || file.title} className={styles.preview}/>}
            </div>)}
          </div>
        </> : <p>No documents are linked to the selected assets.</p>}
        <div className={styles.actions}>
          {onAdd && assets.length>1 && <AtAssetSelect aria-label="Asset for new documents" value={target} onChange={e=>setTarget(e.target.value)}>
            <option value="">Choose asset</option>
            {assets.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
          </AtAssetSelect>}
          {onAdd && assets.length>0 && <button type="button" disabled={!asset} onClick={()=>asset && onAdd(asset)}>+ Add documents</button>}
          {selected.length>0 && <button type="button" onClick={()=>changeTopic('selected')}>Selected ({selected.length})</button>}
          {documents.size>0 && <button type="button" onClick={()=>changeTopic('all')}>All types</button>}
        </div>
      </div>}
  </>;
  return standalone ? content : <details className={styles.picker}>
    <summary>Select documents the recipient can view · {selected.length} selected</summary>
    {content}
  </details>;
}


export function ShareDocumentStep({subject,onBack,onContinue,onClose,...picker}:LicenceDocumentSelectionProps & {
  subject:string; onBack:()=>void; onContinue:()=>void; onClose:()=>void;
}) {
  const [upload,setUpload]=useState<UploadAsset>();
  if(upload) return <ShareDocumentUpload asset={upload} close={()=>setUpload(undefined)}/>;
  return <AssetAccessSettingsDialog title="Select documents" assetTitle={subject} guideLayout onClose={onClose}
    focusSelector="[data-share-documents]" footer={
      <div data-access-actions className={`${buttons.formActions} ${buttons.exportActions} ${buttons.quoteTrackingSettingsActions}`}>
        <span className={styles.count} aria-live="polite">{picker.selected.length} selected</span>
        <button type="button" className={buttons.secondaryButton} onClick={onBack}>Back</button>
        <button type="button" className={buttons.primaryButton} onClick={onContinue}>Continue</button>
      </div>}>
    <div data-share-documents tabIndex={-1}>
      <p className={styles.hint}>Select files to share or continue without documents.</p>
      <LicenceDocumentSelection {...picker} standalone onAdd={setUpload}/>
    </div>
  </AssetAccessSettingsDialog>;
}
