'use client';
import {useEffect,useState,type Dispatch,type SetStateAction} from 'react';
import styles from '../DealerMaintenanceAccessSettings.module.css';

export type LicenceDocumentSelectionProps = {
  audience?:'Financier'|'Accountant'|'Insurer'|'Licence renewal partner';
  assetIds:string[];
  selected:string[];
  onChange:Dispatch<SetStateAction<string[]>>;
  onFileEdit?:()=>void;
};

type DocumentOption = {id:string;title:string;assetId:string;assetTitle:string};
export default function LicenceDocumentSelection({assetIds,selected,onChange,onFileEdit,audience='Licence renewal partner'}:LicenceDocumentSelectionProps) {
  const [options,setOptions]=useState<DocumentOption[]>();
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const kind=audience==='Insurer' ? 'insurance' : audience==='Accountant' ? 'accounting' : audience==='Financier' ? 'finance' : 'licence';
  const requestBody=JSON.stringify({assetIds,audience});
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
        const {documents}:{documents:DocumentOption[]}=await response.json();
        if (controller.signal.aborted) return;
        setOptions(documents);
        const available=new Set(documents.map(doc=>doc.id));
        onChange(current=>current.every(id=>available.has(id)) ? current : current.filter(id=>available.has(id)));
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return ()=>controller.abort();
  },[requestBody,attempt,onChange]);

  const documents=new Map<string,{title:string;assets:string[]}>();
  for (const doc of options ?? []) {
    const item=documents.get(doc.id);
    if (item) item.assets.push(doc.assetTitle);
    else documents.set(doc.id,{title:doc.title,assets:[doc.assetTitle]});
  }
  return <details className={styles.licenceDocuments}>
    <summary>Choose {kind} documents to share <span>{selected.length} selected</span></summary>
    {error ? <p role="alert">Could not load {kind} documents. <button type="button" onClick={()=>setAttempt(value=>value+1)}>Try again</button></p>
      : !options ? <p role="status">Loading {kind} documents…</p>
      : !documents.size ? <p>No {kind} documents attached to the selected assets.</p>
      : <fieldset className={styles.licenceDocumentList}><legend>Documents the recipient can open</legend>
        {Array.from(documents,([id,doc])=><label key={id} className={selected.includes(id) ? styles.permission+' '+styles.permissionEnabled : styles.permission}>
          <input type="checkbox" checked={selected.includes(id)} onChange={event=>{
            const checked=event.target.checked;
            onFileEdit?.();
            onChange(current=>checked ? [...current,id] : current.filter(value=>value!==id));
          }}/>
          <span><strong>{doc.title}</strong>{assetIds.length>1 && <small>{doc.assets.join(' · ')}</small>}</span>
        </label>)}
      </fieldset>}
  </details>;
}
