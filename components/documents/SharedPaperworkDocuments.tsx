'use client';

import dynamic from 'next/dynamic';
import {useEffect, useState} from 'react';
import type {PaperworkSection} from '../../lib/register-paperwork';
import {getAccountDocumentTypeLabel} from '../../lib/account-document-taxonomy';
import {paperworkDocumentMatches, paperworkDocumentTypes} from '../../lib/paperwork-document-types';
import PaperworkDocumentPicker from './PaperworkDocumentPicker';

const DocumentUpload = dynamic(()=>import('../../app/documents/documents-client').then(module=>module.AssetDocumentUploadFlow));
type SharedFile = {downloadable?:boolean; id:string; title:string; fileName?:string; documentType?:string|null; category?:string};

export default function SharedPaperworkDocuments({section, assetId, assetTitle, endpoint, canView, canUpload=true, specialist=false, onDocumentCount, onUploaded}: {
  section:PaperworkSection; assetId:string; assetTitle:string; endpoint:string; canView:boolean; canUpload?:boolean; allowDownload?:boolean; specialist?:boolean;
  onDocumentCount?:(count:number)=>void; onUploaded?:()=>void;
}) {
  const [selected,setSelected] = useState<File[]>();
  const [documents,setDocuments] = useState<SharedFile[]>();
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState('');
  useEffect(()=>{
    if (!canView) return;
    const controller = new AbortController();
    async function load() {
      try {
        setError('');
        const response = await fetch(endpoint,{cache:'no-store',signal:controller.signal});
        if (!response.ok) throw Error('Could not load the saved documents.');
        const data = await response.json();
        if (!controller.signal.aborted) {
          const matching:SharedFile[] = data.documents.filter((doc:SharedFile)=>paperworkDocumentMatches(section,doc));
          setDocuments(matching);
          onDocumentCount?.(matching.length);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load documents.');
      }
    }
    void load();
    return ()=>controller.abort();
  },[endpoint,canView,revision,section,onDocumentCount]);
  const files = canView && documents ? documents.map(doc=>({
    downloadHref:section==='accounting' && doc.downloadable ? endpoint+'?id='+encodeURIComponent(doc.id) : undefined,
    id:doc.id, name:doc.title || doc.fileName || 'Document', fileName:doc.fileName, detail:getAccountDocumentTypeLabel(doc.documentType) || undefined,
  })) : [];
  return <>
    <PaperworkDocumentPicker label={`Add ${section==='license'?'licence':section} documents`} documents={files} saved={files.length} onFiles={canUpload ? setSelected : undefined}/>
    {!canUpload && !error && !files.length && <p role="status">{documents ? 'No '+(section==='license' ? 'licence' : section)+' documents shared for this asset.' : 'Loading documents…'}</p>}
    {error && <p role="alert">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Retry</button></p>}
    {canUpload && selected && <DocumentUpload showNavigationArrows={false} initialFiles={selected} assetId={assetId} assetTitle={assetTitle} endpoint={endpoint}
      allowedTypes={paperworkDocumentTypes(section,specialist)}
      onClose={()=>setSelected(undefined)} onUploaded={(_,outcome)=>{setRevision(n=>n+1);onUploaded?.();if(outcome.complete)setSelected(undefined);}}/>}
  </>;
}
