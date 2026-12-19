'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { calculateWebsiteScale } from '../../../lib/website-canvas';
import { useLeadDialog } from '../../../components/leads/useLeadDialog';
import actions from '../../../components/MaintenanceDialog.module.css';
import styles from './ScanFiles.module.css';

type Props = {
  title: string;
  photos: boolean;
  documents: boolean;
  onClose: () => void;
  onSave: (files: File[], requestId: string) => Promise<void>;
};

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const local = URL.createObjectURL(file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [file]);
  const pdf = file.type === 'application/pdf';
  return <a href={url || undefined} target="_blank" rel="noopener noreferrer" aria-label={'Preview ' + file.name}>
    {pdf ? <span className={styles.pdf}>PDF</span> : <span className={styles.thumb} style={{ backgroundImage: url ? 'url(' + url + ')' : undefined }} />}
    <span className={styles.name}>{file.name}</span>
  </a>;
}

export default function ScanFiles({ title, photos, documents, onClose, onSave }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const browse = useRef<HTMLInputElement>(null);
  const warning = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) warning.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  const camera = useRef<HTMLInputElement>(null);
  const dialog = useLeadDialog(onClose, busy);
  const request = useRef('');
  const accept = [photos && 'image/jpeg,image/png,image/webp', documents && 'application/pdf'].filter(Boolean).join(',');
  const formats = photos && documents ? 'Photos or PDFs' : photos ? 'Photos' : 'PDFs';

  // This portal is outside the zoomable canvas. Fit landscape to the same
  // design width on rotation, independent of the user's page zoom.
  useLayoutEffect(() => {
    function fit() {
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      if (!dialog.current) return;
      const landscape = width > height;
      dialog.current.style.setProperty('zoom', String(landscape ? Math.min(1, calculateWebsiteScale(width)) : 1));
      dialog.current.style.paddingInline = landscape ? '' : '.75rem';
    }
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [dialog]);

  function change(next: File[]) {
    if (busy) return;
    if (next.length > 12 || next.reduce((total, file) => total + file.size, 0) > 25 * 1024 * 1024) {
      setError('Choose up to 12 files, 25 MB total.');
      return;
    }
    if (next.some(file => !file.size || !file.type || !accept.split(',').includes(file.type))) {
      setError('Select non-empty files. ' + formats + ' only.');
      return;
    }
    request.current = '';
    setError('');
    setFiles(next);
  }

  function pick(input: HTMLInputElement) {
    if (input.files?.length) change([...files, ...Array.from(input.files)]);
    input.value = '';
  }

  async function save() {
    if (!files.length || busy) return;
    setBusy(true);
    setError('');
    try {
      request.current ||= crypto.randomUUID();
      await onSave(files, request.current);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save files. Please retry.');
      setBusy(false);
    }
  }

  return <div data-website-overlay className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="scan-files-title"
    ref={node => { dialog.current = node; }} tabIndex={-1}>
    <section className={styles.card}>
      <header data-modal-close-row>
        <div><h2 id="scan-files-title">{photos && documents ? 'Photos & documents' : photos ? 'Add photos' : 'Upload documents'}</h2>
          <p>{title}</p></div>
        <button type="button" data-modal-close="true" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button>
      </header>
      <div className={styles.body} aria-busy={busy}>
        <div className={styles.zone} onDragOver={e => e.preventDefault()} onDrop={e => {
          e.preventDefault();
          if (e.dataTransfer.files.length) change([...files, ...Array.from(e.dataTransfer.files)]);
        }}>
          <span className={styles.icon}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-6 6 6-6 6 6M3 15v5h18v-5"/></svg></span>
          <div><strong>Upload files</strong><small>{formats}</small></div>
          <input hidden ref={browse} type="file" multiple accept={accept} onChange={e => pick(e.currentTarget)} />
          <button type="button" disabled={busy} onClick={() => browse.current?.click()}>Browse files</button>
          {photos && <>
            <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e => pick(e.currentTarget)} />
            <button type="button" disabled={busy} onClick={() => camera.current?.click()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h5l2-3h6l2 3h5v15H2Z"/><circle cx="12" cy="13" r="4"/></svg>Take photo
            </button>
          </>}
        </div>
        {error && <p ref={warning} className={styles.error} role="alert">{error}</p>}
        <p role="status">{files.length ? 'Selected files (' + files.length + ')' : 'Up to 12 files, 25 MB total'}</p>
        {files.length > 0 && <ul>{files.map((file, i) => <li key={file.name + ':' + file.lastModified + ':' + i}>
          <Preview file={file} />
          <button type="button" aria-label={'Remove ' + file.name} disabled={busy} onClick={() => change(files.filter((_, n) => n !== i))}>×</button>
        </li>)}</ul>}
      </div>
      <footer>
        <button type="button" data-local-step-style="" className={actions.cancelAction} disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" data-local-step-style="" className={actions.primaryAction} disabled={!files.length || busy} onClick={save}>{busy ? 'Saving…' : 'Save files'}</button>
      </footer>
    </section>
  </div>;
}
