'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { fetchExternalShareFile, type ExternalShareFileSource } from '../../lib/external-file-share';
import { getAccountDocumentType, ACCOUNT_DOCUMENT_CATEGORY_LABELS, type AccountDocumentCategory } from '../../lib/account-document-taxonomy';
import { FilePreviewDialog } from '../documents/PendingDocumentPreviewButton';
import CategoryIcon from '../../app/my-invoices/RecurringFieldIcon';
import cards from '../../app/my-invoices/cost-categories.module.css';
import ShareDisclosureDialog from './ShareDisclosureDialog';
import dialog from './ShareDisclosureDialog.module.css';
import styles from './ShareDocumentPicker.module.css';
import ui from './AssetExternalShare.module.css';

export type ShareDocument = ExternalShareFileSource & {
  assetIds: string[];
  documentType: string | null;
  category: AccountDocumentCategory;
  uploadedAt: string;
};
export type DocumentLoader = (signal: AbortSignal) => Promise<ShareDocument[]>;

type Step = 'source' | 'assets' | 'types' | 'files';
const headings = {source:'Filter documents', assets:'Choose an asset', types:'Choose a document type', files:'Select documents'};
const groups: Record<string,string> = {licence:'Licensing', insurance:'Insurance', finance:'Finance', ownership:'Ownership'};
const icons: Record<string,string> = {licence:'licence',insurance:'insurance',finance:'finance',ownership:'rental',
  'tax-accounting':'amount',contract:'lease',warranty:'extended_warranty',business:'storage','service-record':'service_plan'};
const shortNames: Record<string,string> = {
  'insurance-schedule':'Policy schedule', 'insurance-claim':'Insurance claim', 'service-record':'Service record',
  'contract-agreement':'Contract','company-registration':'Company registration','accounting-record':'Accounting record','other':'Other',
};

function topic(file: ShareDocument) {
  const type = getAccountDocumentType(file.documentType);
  const category = type && type.value !== 'other' ? type.category : file.category;
  const group = file.assetIds.length && groups[category];
  const label = group || (type && type.value !== 'other' ? shortNames[type.value] || type.label : ACCOUNT_DOCUMENT_CATEGORY_LABELS[category]) || 'Other';
  return {label, icon:icons[type?.value || ''] || icons[category] || 'other'};
}

function uploaded(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : 'Uploaded ' + date.toLocaleDateString('en-GB', {day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});
}

export default function ExternalDocumentPicker({load, selected, onApply, onClose, register, assets, title}: {
  register: boolean;
  title: string;
  assets: {assetId?:string; title:string; serialNumber:string}[];
  load: DocumentLoader;
  selected: ExternalShareFileSource[];
  onApply: (files: ExternalShareFileSource[]) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(register ? 'source' : 'types');
  const [general, setGeneral] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [typeLabel, setTypeLabel] = useState('');
  const [preview, setPreview] = useState<File>();
  const [opening, setOpening] = useState('');
  const [previewError, setPreviewError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const loader = useRef(load);
  const [attempt, setAttempt] = useState(0);
  const [choices, setChoices] = useState<ShareDocument[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState(() => new Set(selected.map(file => file.id)));

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    setStatus('loading');
    void loader.current(signal).then(files => {
      if (signal.aborted) return;
      setChoices(files);
      setStatus('ready');
    }).catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [attempt]);


  function go(next: Step) {
    setQuery('');
    setPreviewError('');
    setStep(next);
  }
  function back() {
    if (step === 'files') go('types');
    else if (step === 'types' && register) go(general ? 'source' : 'assets');
    else if (step === 'assets') go('source');
    else onClose();
  }
  useEffect(() => {
    if (status === 'ready') search.current?.focus({preventScroll:true});
  }, [step,status]);

  const term = query.trim().toLowerCase();
  const counts = new Map<string,number>();
  const related = choices.filter(file => file.assetIds.length > 0);
  for (const file of related) for (const id of file.assetIds) counts.set(id,(counts.get(id) || 0)+1);
  const assetOptions = assets.filter(asset => asset.assetId && counts.has(asset.assetId) &&
    [asset.title,asset.serialNumber].join(' ').toLowerCase().includes(term));
  const scoped = general ? choices.filter(file => !file.assetIds.length)
    : assetId ? related.filter(file => file.assetIds.includes(assetId)) : related;
  const topics = new Map<string,{icon:string;count:number}>();
  const matches = scoped.filter(file => {
    const {label,icon} = topic(file);
    if (step === 'files' && typeLabel && label !== typeLabel) return false;
    if (![label,file.label,file.fileName,file.description,file.documentType].join(' ').toLowerCase().includes(term)) return false;
    topics.set(label,{icon,count:(topics.get(label)?.count || 0)+1});
    return true;
  });
  const selection = choices.filter(file => checked.has(file.id));
  const allChecked = matches.length > 0 && matches.every(file => checked.has(file.id));
  function toggle(files: ShareDocument[], remove: boolean) {
    setChecked(previous => {
      const next = new Set(previous);
      for (const file of files) {
        if (remove) next.delete(file.id);
        else next.add(file.id);
      }
      return next;
    });
  }
  async function showPreview(file: ShareDocument) {
    setOpening(file.id);
    setPreviewError('');
    try { setPreview(await fetchExternalShareFile(file)); }
    catch { setPreviewError('Could not preview ' + file.fileName + '. Please try again.'); }
    finally { setOpening(''); }
  }
  const subtitle = step === 'source' || step === 'assets' ? title : general ? 'General documents'
    : assets.find(asset => asset.assetId === assetId)?.title ?? title;
  const fileCount = (n:number) => n + (n === 1 ? ' file' : ' files');
  const placeholder = step === 'assets' ? 'Search assets or serial numbers' : step === 'types' ? 'Search types or files' : 'Search files';

  return <ShareDisclosureDialog title={headings[step]} titleId={titleId} className={ui.documentDialog}
    subheader={<p className={ui.documentSubject}>{subtitle}</p>} closeLabel="Close document selection" onClose={onClose}>
    {status === 'loading' && <p role="status">Loading documents…</p>}
    {status === 'error' && <p role="alert">Could not load documents. <button type="button" className={dialog.continue} onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {status === 'ready' && <>
      <div className={ui.documentBody} key={step}>
        {step === 'source' ? <div className={ui.documentSources}>
          <button type="button" className={cards.card} data-category="other" onClick={() => {setGeneral(false);setAssetId('');go('assets');}}>
            <span className={cards.icon}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 15l6-6M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2"/></svg></span>
            <span className={cards.copy}><strong>Related to an asset</strong><small>{fileCount(related.length)}</small></span>
          </button>
          <button type="button" className={cards.card} data-category="description" onClick={() => {setGeneral(true);setAssetId('');go('types');}}>
            <span className={cards.icon}><CategoryIcon kind="description"/></span>
            <span className={cards.copy}><strong>General document</strong><small>{fileCount(choices.length-related.length)}</small></span>
          </button>
        </div> : <>
          <input ref={search} className={styles.search} type="search" aria-label={placeholder} placeholder={placeholder}
            value={query} onChange={event => setQuery(event.target.value)}/>
          {step === 'assets' && <>
            <div className={styles.actions}><button type="button" disabled={!related.length} onClick={() => {setAssetId('');go('types');}}>All included assets</button></div>
            <div className={ui.documentGrid}>
              {assetOptions.map(asset => <button className={cards.card} key={asset.assetId} type="button" data-category="other"
                onClick={() => {setAssetId(asset.assetId!);go('types');}}>
                <span className={cards.icon}><CategoryIcon kind="other"/></span>
                <span className={cards.copy}><strong>{asset.title}</strong><small>{[asset.serialNumber,fileCount(counts.get(asset.assetId!) || 0)].filter(Boolean).join(' · ')}</small></span>
              </button>)}
            </div>
            {!assetOptions.length && <p role="status">{term ? 'No matching assets.' : 'No documents linked to these assets.'}</p>}
          </>}
          {step === 'types' && <>
            <div className={ui.documentGrid}>
              {[...topics].map(([name,{icon,count}]) => <button key={name} type="button" className={cards.card} data-category={icon}
                onClick={() => {setTypeLabel(name);go('files');}}>
                <span className={cards.icon}><CategoryIcon kind={icon}/></span>
                <span className={cards.copy}><strong>{name}</strong><small>{fileCount(count)}</small></span>
              </button>)}
            </div>
            {!topics.size && <p role="status">{term ? 'No matching documents.' : 'No stored documents in this selection.'}</p>}
            {scoped.length > 0 && <div className={styles.actions}><button type="button" onClick={() => {setTypeLabel('');go('files');}}>All types</button></div>}
          </>}
          {step === 'files' && <>
            <div className={styles.actions}>
              <strong>{typeLabel || 'All types'} · {fileCount(matches.length)}</strong>
              {!!matches.length && <button type="button" onClick={() => toggle(matches,allChecked)}>{allChecked ? 'Clear selection' : 'Select all'}</button>}
            </div>
            {previewError && <p role="alert">{previewError}</p>}
            {!matches.length && <p role="status">No matching documents.</p>}
            <div>{matches.map(file => <div className={styles.file} key={file.id}>
              <label><input type="checkbox" checked={checked.has(file.id)} onChange={() => toggle([file],checked.has(file.id))}/>
                <span>{file.label}<small>{[file.label !== file.fileName && file.fileName,file.description,uploaded(file.uploadedAt)].filter(Boolean).join(' · ')}</small></span>
              </label>
              <button type="button" className={styles.preview} disabled={!!opening} aria-label={'Preview '+file.fileName}
                onClick={() => void showPreview(file)}>{opening === file.id ? 'Opening…' : 'Preview'}</button>
            </div>)}</div>
          </>}
        </>}
      </div>
      <footer className={ui.documentFooter}>
        <strong aria-live="polite">{selection.length} selected</strong>
        <button type="button" className={ui.documentBack} onClick={back}>Back</button>
        <button type="button" className={dialog.continue} onClick={() => onApply(selection)}>Continue</button>
      </footer>
      {preview && <FilePreviewDialog file={preview} onClose={() => setPreview(undefined)}/>}
    </>}
  </ShareDisclosureDialog>;
}
