'use client';
import AtAssetSelect from './AdminSelect';
import MaintenanceFeedback from './MaintenanceFeedback';

import { useRef, useState } from 'react';
import { sameAssetPart, type AssetPart } from '../lib/asset-parts';
import type { MaintenanceWorkPart } from '../lib/maintenance-catalogue';
import dialogStyles from './MaintenanceDialog.module.css';
import ItemActionButton from './ItemActionButton';
import styles from './DesktopServiceModal.module.css';

export type ServiceWorkDetail = { label: string; parts: MaintenanceWorkPart[] };

export default function ServiceWorkItem({ children, itemKey, value, description, selected, busy, loadingParts, saveReference, referenceParts, partsError, reloadParts, editor, setEditor, onToggle, onChange, onRemove }: {
  children?: React.ReactNode;
  itemKey: string; value: ServiceWorkDetail; description?: string; selected: boolean; busy: boolean;
  loadingParts: boolean;
  saveReference?: (key: string, part: MaintenanceWorkPart) => Promise<void>;
  referenceParts: AssetPart[]; partsError: string; reloadParts: () => void;
  editor: string | null; setEditor: (value: string | null) => void;
  onToggle: () => void; onChange: (value: ServiceWorkDetail) => void; onRemove?: () => void;
}) {
  const [name, setName] = useState('');
  const [part, setPart] = useState<MaintenanceWorkPart>({ name: '', partNumber: '', brand: '' });
  const [error, setError] = useState('');
  const editing = editor === `${itemKey}:edit`, adding = editor === `${itemKey}:parts`;
  const validText = (text: string) => !!text.trim() && !/[\r\n\u0000-\u001f]/.test(text);
  const [saveToList, setSaveToList] = useState(true);
  const nameInput = useRef<HTMLInputElement>(null);
  const hasDraft = !!(part.name.trim() || part.partNumber.trim() || part.brand.trim());

  async function addPart(saved?: AssetPart, close = false) {
    if (busy || loadingParts) return;
    if (!saved && !hasDraft && close) { setEditor(null); return; }
    const source = saved ?? part;
    const next = { name: source.name.trim(), partNumber: source.partNumber.trim(), brand: source.brand.trim() };
    if (!validText(next.name) || !validText(next.partNumber)) { setError('Enter a part name and number.'); return; }
    if (value.parts.length >= 20) { setError('Add up to 20 parts per work item.'); return; }
    if (value.parts.some(p => sameAssetPart(p, next))) { setError('This part is already added.'); return; }
    if (!saved && saveToList && saveReference) {
      try { await saveReference(itemKey, next); }
      catch (err) { setError(err instanceof Error ? err.message : 'Could not save the part. Try again.'); return; }
    }
    onChange({ ...value, parts: [...value.parts, next] });
    setError('');
    if (!saved) {
      setPart({ name: '', partNumber: '', brand: '' });
      setSaveToList(true);
      if (close) setEditor(null);
      else requestAnimationFrame(() => nameInput.current?.focus());
    }
  }
  return <div className={styles.workRow} data-selected={selected}
    ref={node => { if (node) node.inert = !!editor && !editing && !adding; }}>
    <div className={styles.workRowMain} ref={node => { if (node) node.inert = editing || adding; }}>
      <button type="button" className={selected ? styles.checkOptionSelected : styles.checkOption} onClick={onToggle} data-work-option="" aria-pressed={selected} disabled={busy}>
        <span className={styles.checkbox} aria-hidden="true">{selected ? <svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="m5 12 4 4L19 7" /></svg> : null}</span>
        <span><strong>{value.label}</strong>{description ? <small>{description}</small> : null}
          {!adding && value.parts.map((p, index) => <small key={index}>{p.name} · {p.partNumber}{p.brand ? ` · ${p.brand}` : ''}</small>)}
        </span>
      </button>
      <div className={styles.workActions}>
        <ItemActionButton action="edit" name={value.label} disabled={busy} onClick={() => { setName(value.label); setError(''); setEditor(editing ? null : `${itemKey}:edit`); }} />
        <button type="button" className={styles.partsAction} aria-label={`Add parts to ${value.label}`} data-tooltip="Parts Used" aria-expanded={adding} disabled={busy} onClick={() => { setError(''); setEditor(adding ? null : `${itemKey}:parts`); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5" /></svg>
          Parts
        </button>
        {onRemove ? <ItemActionButton action="delete" name={value.label} disabled={busy} onClick={onRemove} /> : null}
      </div>
    </div>
    {!editor && selected && children}
    {editing ? <div data-keyboard-flow className={styles.workEditor} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setEditor(null); } }}>
      <label className={styles.field}><span>Work item</span><input autoFocus aria-label="Work item name" maxLength={160} value={name} onChange={event => setName(event.target.value)} /></label>
      <small>For this record</small>
      <div className={styles.editorActions}><button type="button" className={dialogStyles.cancelAction} onClick={() => setEditor(null)}>Cancel</button><button type="button" data-keyboard-action className={dialogStyles.primaryAction} disabled={busy || !validText(name)} onClick={() => { onChange({ ...value, label: name.trim() }); setEditor(null); }}>Save</button></div>
    </div> : null}
    {adding ? <div data-keyboard-flow className={styles.workEditor} onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); if (!busy) setEditor(null); }
    }}>
      <div className={styles.partsHeading}>
        <strong>Parts used</strong>
        {referenceParts.length > 0 && <AtAssetSelect aria-label="Choose saved part" value="" disabled={busy} onChange={event => {
          const saved = referenceParts.find(p => p.id === event.target.value);
          if (saved) void addPart(saved);
        }}>
          <option value="">Choose saved part</option>
          {referenceParts.map(p => <option key={p.id} value={p.id}>{p.name} · {p.partNumber}{p.brand ? ` · ${p.brand}` : ''}</option>)}
        </AtAssetSelect>}
      </div>
      {partsError && <p role="alert">{partsError} <button type="button" onClick={reloadParts}>Retry</button></p>}
      {value.parts.length > 0 && <ul className={styles.attachedParts}>{value.parts.map((p, index) => (
        <li key={index}>
          <span><strong>{p.name}</strong> · {p.partNumber}{p.brand ? ` · ${p.brand}` : ''}</span>
          <ItemActionButton action="delete" name={`${p.name} from this work`} disabled={busy}
            onClick={() => { setError(''); onChange({ ...value, parts: value.parts.filter((_, i) => i !== index) }); }} />
        </li>
      ))}</ul>}
      <div className={styles.partEntry}>
        <label className={styles.field}><span>Part name</span><input ref={nameInput} disabled={busy} aria-label="Part name" placeholder="e.g. Oil filter" maxLength={160} value={part.name} onChange={event => {setError('');setPart({ ...part, name: event.target.value });}} /></label>
        <label className={styles.field}><span>Part number</span><input disabled={busy} aria-label="Part number" placeholder="e.g. RE504836" maxLength={120} value={part.partNumber} onChange={event => {setError('');setPart({ ...part, partNumber: event.target.value });}} /></label>
        <label className={styles.field}><span>Brand (optional)</span><input disabled={busy} aria-label="Part brand" placeholder="e.g. John Deere" maxLength={120} value={part.brand} onChange={event => setPart({ ...part, brand: event.target.value })} /></label>
      </div>
      {loadingParts && <small role="status">Loading parts…</small>}
      {saveReference && <label className={styles.savePart}>
        <input type="checkbox" checked={saveToList} disabled={busy} onChange={event => setSaveToList(event.target.checked)} />
        Save to this asset’s parts list
      </label>}
      {error && <MaintenanceFeedback selector={!validText(part.name) ? '[aria-label="Part name"]' : !validText(part.partNumber) ? '[aria-label="Part number"]' : undefined}>{error}</MaintenanceFeedback>}
      <div className={styles.editorActions}>
        <button type="button" className={dialogStyles.cancelAction} disabled={busy || loadingParts || !part.name.trim() || !part.partNumber.trim()} onClick={() => void addPart()}>+ Add another</button>
        <button type="button" data-keyboard-action className={dialogStyles.primaryAction} disabled={busy || loadingParts} onClick={() => void addPart(undefined, true)}>Done</button>
      </div>
    </div> : null}
  </div>;
}

