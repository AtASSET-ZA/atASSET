'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ExternalShareFileSource } from '../../lib/external-file-share';
import ShareDisclosureDialog from './ShareDisclosureDialog';
import dialog from './ShareDisclosureDialog.module.css';
import styles from './AssetExternalShare.module.css';

export type DocumentLoader = (signal: AbortSignal) => Promise<ExternalShareFileSource[]>;

export default function ExternalDocumentPicker({load, selected, onApply, onClose}: {
  load: DocumentLoader;
  selected: ExternalShareFileSource[];
  onApply: (files: ExternalShareFileSource[]) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const loader = useRef(load);
  const [attempt, setAttempt] = useState(0);
  const [choices, setChoices] = useState<ExternalShareFileSource[]>([]);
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

  const matches = choices.filter(file =>
    [file.label, file.fileName, file.description].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const selection = choices.filter(file => checked.has(file.id));
  return <ShareDisclosureDialog title="Add documents" titleId={titleId} closeLabel="Close document selection" onClose={onClose}>
    <p className={dialog.description}>Choose stored documents linked to the assets you’re sharing.</p>
    {status === 'loading' && <p role="status">Loading documents…</p>}
    {status === 'error' && <p role="alert">Could not load documents. <button type="button" className={dialog.continue} onClick={() => setAttempt(value => value + 1)}>Retry</button></p>}
    {status === 'ready' && <>
      {choices.length > 0 && <input className={styles.documentSearch} type="search" aria-label="Search stored documents"
        placeholder="Search by document or asset" value={query} onChange={event => setQuery(event.target.value)}/>}
      <div className={styles.documentList}>
        {!matches.length && <p role="status">{choices.length ? 'No documents match your search.' : 'No documents saved for these assets.'}</p>}
        {matches.map(file => <label key={file.id}>
          <input type="checkbox" checked={checked.has(file.id)} onChange={() => setChecked(previous => {
            const next = new Set(previous);
            if (next.has(file.id)) next.delete(file.id);
            else next.add(file.id);
            return next;
          })}/>
          <span><strong>{file.label}</strong><small>{file.fileName !== file.label ? file.fileName + ' · ' : ''}{file.description}</small></span>
        </label>)}
      </div>
      <div className={dialog.actions}>
        <button type="button" className={dialog.continue} disabled={!selection.length && !selected.length}
          onClick={() => onApply(selection)}>Apply selection ({selection.length})</button>
      </div>
    </>}
  </ShareDisclosureDialog>;
}
