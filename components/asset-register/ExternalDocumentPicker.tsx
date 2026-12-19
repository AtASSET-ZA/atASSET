'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { fetchExternalShareFile, type ExternalShareFileSource } from '../../lib/external-file-share';
import { getAccountDocumentType, ACCOUNT_DOCUMENT_CATEGORY_LABELS, type AccountDocumentCategory } from '../../lib/account-document-taxonomy';
import { createPortal } from '../WebsitePortal';
import ShareModalCloseButton from './ShareModalCloseButton';
import SavedAssetPicker, { SavedAssetSelectionRow } from '../SavedAssetPicker';
import AssetPickerDetail from '../AssetPickerDetail';
import AssetSerialNumber from '../AssetSerialNumber';
import { assetDisplayFacts, assetDetailLine } from '../../lib/asset-display-details';
import type { ExternalAssetShareItem } from '../../lib/asset-external-share';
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
const headings = {source:'Filter documents', assets:'Choose assets', types:'Choose a document type', files:'Select documents'};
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
  assets: ExternalAssetShareItem[];
  load: DocumentLoader;
  selected: ExternalShareFileSource[];
  onApply: (files: ExternalShareFileSource[]) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(register ? 'source' : 'types');
  const [general, setGeneral] = useState(false);
  const [assetIds, setAssetIds] = useState<string[]>([]);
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
  const eligible = assets.flatMap(asset => asset.assetId && counts.has(asset.assetId)
    ? [{...asset, assetId:asset.assetId, detail:assetDetailLine(assetDisplayFacts(asset))}] : []);
  const visible = eligible.filter(asset =>
    [asset.title, asset.serialNumber, asset.registrationNumber, asset.assetType, asset.detail].join(' ').toLowerCase().includes(term));
  const selectedAssets = eligible.filter(asset => assetIds.includes(asset.assetId));
  const shownIds = new Set(visible.map(asset => asset.assetId));
  const allShown = visible.length > 0 && visible.every(asset => assetIds.includes(asset.assetId));
  // One entry per file, even when several selected assets share it.
  const scoped = general ? choices.filter(file => !file.assetIds.length)
    : register ? related.filter(file => file.assetIds.some(id => assetIds.includes(id))) : related;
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
  const fileCount = (n:number) => n + (n === 1 ? ' file' : ' files');
  if (step === 'assets') {
    return createPortal(<dialog className={ui.assetChooser} aria-labelledby={titleId}
      ref={node => { if (node && !node.open) node.showModal(); }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) back(); }}
      onCancel={event => { event.preventDefault(); back(); }}>
      <SavedAssetPicker titleId={titleId} title={headings.assets} className={ui.assetChoicePanel}
        description={title} searchLabel="Search assets" search={query} onSearch={setQuery}
        closeControl={<ShareModalCloseButton aria-label="Close asset chooser" onClick={onClose} />}
        onCancel={back} cancelLabel="Back"
        toolbarActions={<button type="button" disabled={!visible.length} aria-pressed={allShown}
          onClick={() => setAssetIds(current => allShown
            ? current.filter(id => !shownIds.has(id))
            : [...new Set([...current, ...shownIds])])}>
          {allShown ? 'Unselect shown' : 'Select all shown'} ({visible.length})
        </button>}
        selectionActions={<span role="status">{selectedAssets.length} selected</span>}
        confirmAction={<button type="button" data-asset-choice-action="primary"
          disabled={!selectedAssets.length} onClick={() => go('types')}>Continue</button>}>
        {visible.map(asset => <SavedAssetSelectionRow key={asset.assetId} included={false}
          selected={assetIds.includes(asset.assetId)}
          onToggle={() => setAssetIds(current => current.includes(asset.assetId)
            ? current.filter(id => id !== asset.assetId) : [...current, asset.assetId])}>
          <strong>{asset.title}</strong>
          {asset.detail && <small data-asset-choice-meta="true">{asset.detail}</small>}
          <AssetPickerDetail>{[asset.assetType, fileCount(counts.get(asset.assetId) || 0)].filter(Boolean).join(' · ')}</AssetPickerDetail>
          <AssetSerialNumber value={asset.serialNumber}/>
        </SavedAssetSelectionRow>)}
        {!visible.length && <p role="status">{term ? 'No matching assets.' : 'No documents linked to these assets.'}</p>}
      </SavedAssetPicker>
    </dialog>, document.body);
  }

  const subtitle = step === 'source' || !register ? title : general ? 'General documents'
    : selectedAssets.length === 1 ? selectedAssets[0].title : selectedAssets.length + ' assets';
  const placeholder = step === 'types' ? 'Search types or files' : 'Search files';

  return <ShareDisclosureDialog title={headings[step]} titleId={titleId} className={ui.documentDialog}
    subheader={<p className={ui.documentSubject}>{subtitle}</p>} closeLabel="Close document selection" onClose={onClose}>
    {status === 'loading' && <p role="status">Loading documents…</p>}
    {status === 'error' && <p role="alert">Could not load documents. <button type="button" className={dialog.continue} onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {status === 'ready' && <>
      <div className={ui.documentBody} key={step}>
        {step === 'source' ? <div className={ui.documentSources}>
          <button type="button" className={cards.card} data-category="other" onClick={() => {setGeneral(false);go('assets');}}>
            <span className={cards.icon}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 15l6-6M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2"/></svg></span>
            <span className={cards.copy}><strong>Related to an asset</strong><small>{fileCount(related.length)}</small></span>
          </button>
          <button type="button" className={cards.card} data-category="description" onClick={() => {setGeneral(true);go('types');}}>
            <span className={cards.icon}><CategoryIcon kind="description"/></span>
            <span className={cards.copy}><strong>General document</strong><small>{fileCount(choices.length-related.length)}</small></span>
          </button>
        </div> : <>
          <input ref={search} className={styles.search} type="search" aria-label={placeholder} placeholder={placeholder}
            value={query} onChange={event => setQuery(event.target.value)}/>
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
