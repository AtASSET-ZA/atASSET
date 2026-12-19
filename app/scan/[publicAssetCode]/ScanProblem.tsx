'use client';

import { useEffect, useRef, useState } from 'react';
import { useScanDialog } from './useScanDialog';
import actions from '../../../components/MaintenanceDialog.module.css';
import panel from './ScanFiles.module.css';
import styles from './ScanProblem.module.css';

type Props = {
  title: string;
  note: string;
  busy: boolean;
  error: string;
  allowPhotos: boolean;
  onChange: (text: string) => void;
  onClose: () => void;
  onSubmit: (files: File[], requestId: string) => Promise<void>;
};

function Photo({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return <span role="img" aria-label={file.name} style={{ backgroundImage: url ? 'url(' + url + ')' : undefined }} />;
}

export default function ScanProblem({ title, note, busy, error, allowPhotos, onChange, onClose, onSubmit }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [warning, setWarning] = useState('');
  const [sending, setSending] = useState(false);
  const disabled = busy || sending;
  const dialog = useScanDialog(onClose, disabled);
  const picker = useRef<HTMLInputElement>(null);
  const request = useRef('');
  const alert = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (warning || error) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [warning, error]);

  function changeFiles(next: File[]) {
    if (next.length > 12 || next.reduce((sum, file) => sum + file.size, 0) > 25 * 1024 * 1024) {
      setWarning('Choose up to 12 photos, 25 MB total.');
      return;
    }
    if (next.some(file => !file.size || !file.type.startsWith('image/'))) {
      setWarning('Choose a photo to attach.');
      return;
    }
    request.current = '';
    setWarning('');
    setFiles(next);
  }

  async function submit() {
    if (disabled || !note.trim()) return;
    setSending(true);
    setWarning('');
    try {
      if (files.length) request.current ||= crypto.randomUUID();
      await onSubmit(files, request.current);
    } catch (err) {
      setWarning(err instanceof Error && !(err instanceof TypeError) ? err.message : 'Check your connection and submit the report again.');
    } finally {
      setSending(false);
    }
  }

  return <div data-scan-problem data-website-overlay data-dialog-initial-focus className={panel.overlay}
    role="dialog" aria-modal="true" aria-labelledby="problem-title" tabIndex={-1} ref={node => { dialog.current = node; }}>
    <section className={panel.card + ' ' + styles.report}>
      <header data-modal-close-row>
        <div><h2 id="problem-title">Report a problem</h2><p>{title}</p></div>
        <button type="button" data-modal-close="true" aria-label="Close dialog" disabled={disabled} onClick={onClose}>×</button>
      </header>
      <div className={styles.content} aria-busy={disabled}>
        <label htmlFor="problem-note">Describe the problem</label>
        <textarea id="problem-note" required maxLength={1600} rows={3} value={note}
          placeholder="e.g. Oil leaking from the rear hydraulic hose" disabled={disabled}
          onChange={event => {
            request.current = '';
            setWarning('');
            onChange(event.currentTarget.value);
          }} />
        <div ref={alert} className={styles.warning} role="alert">{warning || error}</div>
        {files.length > 0 && <ul aria-label="Attached photos">
          {files.map((file, index) => <li key={file.name + ':' + file.lastModified + ':' + index}>
            <Photo file={file} />
            <button type="button" disabled={disabled} aria-label={'Remove photo ' + (index + 1)}
              onClick={() => changeFiles(files.filter((_, i) => i !== index))}>×</button>
          </li>)}
        </ul>}
      </div>
      <footer className={styles.controls}>
        {allowPhotos && <>
          <input hidden type="file" accept="image/*" multiple ref={picker} onChange={event => {
            const input = event.currentTarget;
            if (input.files?.length) changeFiles([...files, ...Array.from(input.files)]);
            input.value = '';
          }} />
          <button type="button" data-local-step-style="" className={styles.add} disabled={disabled || files.length >= 12}
            onClick={() => picker.current?.click()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h4l2-3h6l2 3h4q1 0 1 1v12q0 1-1 1H3q-1 0-1-1V7q0-1 1-1Z"/><circle cx="12" cy="13" r="4"/>
            </svg>Add photo
          </button>
        </>}
        <button type="button" data-local-step-style="" className={actions.cancelAction} disabled={disabled} onClick={onClose}>Cancel</button>
        <button type="button" data-local-step-style="" className={actions.primaryAction}
          disabled={disabled || !note.trim()} onClick={submit}>{disabled ? 'Submitting…' : 'Submit report'}</button>
      </footer>
    </section>
  </div>;
}
