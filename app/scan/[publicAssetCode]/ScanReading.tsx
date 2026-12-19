'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useScanDialog } from './useScanDialog';
import actions from '../../../components/MaintenanceDialog.module.css';
import panel from './ScanFiles.module.css';
import styles from './ScanReading.module.css';

type Props = {
  title: string;
  kilometres: boolean;
  saved: number | null;
  value: string;
  busy: boolean;
  error: string;
  onChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
};

const groupDigits = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export default function ScanReading({ title, kilometres, saved, value, busy, error, onChange, onClose, onSave }: Props) {
  const dialog = useScanDialog(onClose, busy);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const display = groupDigits(value);
  const unit = kilometres ? 'km' : 'hours';
  const difference = saved === null || !value ? null : Number(value) - saved;
  const lower = difference !== null && difference < 0;
  const warning = invalid ? 'Enter a whole number.' : lower ? 'Reading cannot be lower than the last saved reading.' : error;
  const disabled = busy || !value || invalid || lower;

  // Keep the cursor next to the same digit when a thousands separator moves.
  useLayoutEffect(() => {
    if (caret.current === null || !input.current) return;
    input.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [display]);

  function edit(field: HTMLInputElement) {
    const digits = field.value.replace(/\s/g, '');
    if (!/^\d*$/.test(digits) || !Number.isSafeInteger(Number(digits))) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    const before = field.value.slice(0, field.selectionStart ?? field.value.length).replace(/\s/g, '').length;
    if (digits !== value) {
      let pos = 0;
      const next = groupDigits(digits);
      for (let i = 0; i < before; i++) {
        if (next[pos] === ' ') pos++;
        pos++;
      }
      caret.current = pos;
    }
    onChange(digits);
  }

  function skipSeparator(key: string) {
    const field = input.current;
    if (!field || field.selectionStart === null || field.selectionStart !== field.selectionEnd) return;
    const pos = field.selectionStart;
    if (key === 'Backspace' && display[pos - 1] === ' ') field.setSelectionRange(pos - 1, pos - 1);
    if (key === 'Delete' && display[pos] === ' ') field.setSelectionRange(pos + 1, pos + 1);
  }

  return <div data-website-overlay data-scan-reading data-dialog-initial-focus className={panel.overlay}
    role="dialog" aria-modal="true" aria-labelledby="reading-title" tabIndex={-1} ref={node => { dialog.current = node; }}>
    <section className={panel.card + ' ' + styles.reading}>
      <header data-modal-close-row>
        <div><h2 id="reading-title">{kilometres ? 'Update kilometres' : 'Update hours'}</h2><p>{title}</p></div>
        <button type="button" data-modal-close="true" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button>
      </header>
      <div className={styles.body} aria-busy={busy}>
        <label htmlFor="meter-value">{kilometres ? 'Odometer reading' : 'Hour meter reading'}</label>
        <label htmlFor="meter-value" className={styles.field} data-invalid={lower || invalid || undefined}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 19a10 10 0 1 1 16 0M12 3v3M5 6l2 2m12-2-2 2M2 13h3m14 0h3m-9-1 4-4"/>
            <circle cx="12" cy="14" r="2"/>
          </svg>
          <input id="meter-value" ref={input} type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off"
            value={display} placeholder="Enter reading" disabled={busy} aria-describedby="meter-summary meter-warning"
            aria-invalid={invalid || lower} onFocus={event => event.currentTarget.select()}
            onChange={event => edit(event.currentTarget)} onKeyDown={event => {
              skipSeparator(event.key);
              if (event.key === 'Enter' && !disabled) { event.preventDefault(); onSave(); }
            }} />
          <span aria-hidden="true">{unit}</span>
        </label>
        <div className={styles.summary} id="meter-summary" aria-live="polite">
          <span>{saved === null ? 'No previous reading' : 'Last saved: ' + groupDigits(String(saved)) + ' ' + unit}</span>
          {!invalid && difference !== null && <strong data-lower={lower || undefined}>
            {difference > 0 ? '+' : ''}{groupDigits(String(difference))} {kilometres ? 'km' : Math.abs(difference) === 1 ? 'hour' : 'hours'}
          </strong>}
        </div>
        <div id="meter-warning" role="alert" className={styles.warning}>{warning}</div>
      </div>
      <footer>
        <button type="button" data-local-step-style="" className={actions.cancelAction} disabled={busy} onClick={onClose}>Cancel</button>
        <button type="button" data-local-step-style="" className={actions.primaryAction} disabled={disabled} onClick={onSave}>{busy ? 'Saving…' : 'Save reading'}</button>
      </footer>
    </section>
  </div>;
}
