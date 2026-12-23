'use client';
import { useVisibleRows } from './useVisibleRows';
import { matchMaintenanceType } from '../lib/maintenance-type-search';
import AssetChooseIcon from './AssetChooseIcon';
import AssetPickerDetail from './AssetPickerDetail';

import { useEffect, useRef, useState } from 'react';
import dialogStyles from './MaintenanceDialog.module.css';
import pickerStyles from './AssetPicker.module.css';
import AssetSerialNumber from './AssetSerialNumber';
import { useAssetChecklistItems } from '../lib/use-asset-checklist-items';
import { validateAssetChecklistItem } from '../lib/asset-checklist';
import { useMaintenanceChecklist } from '../lib/use-maintenance-checklist';
import { checklistOptions, type MaintenanceIdentity } from '../lib/maintenance-catalogue';
import tone from './AssetChoiceTone.module.css';
import styles from './MaintenanceChecklistBrowser.module.css';
import ItemActionButton from './ItemActionButton';

const categories = {
  checked: { title: 'Checkup', tone: 'green', description: 'Inspect the asset’s condition.', icon: 'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3 M9 3h6v4H9z M8 14l3 3 5-6' },
  serviced: { title: 'Service', tone: 'blue', description: 'Carry out routine servicing.', icon: 'M21 5.5 17 9l-2-2 3.5-4A6 6 0 0 0 11 10L3 18a2.12 2.12 0 0 0 3 3l8-8a6 6 0 0 0 7-7.5Z' },
  repaired: { title: 'Repairs', tone: 'amber', description: 'Fix faults or damage.', icon: 'm3 3 4 1 2 3-2 2-3-2z M8 8l4 4 M14 14l2-2 6 6-4 4-6-6z M10 14l-7 7 M13 9a5 5 0 0 1 6-6l-3 3 2 2 3-3a5 5 0 0 1-6 6' },
} as const;
type ChecklistMode = keyof typeof categories;
const modes = Object.keys(categories) as ChecklistMode[];

type ChecklistAsset = { id: string; title: string; serialNumber?: string; meta?: string; headerMeta?: string; selectedMethod?: string; maintenanceIdentity?: MaintenanceIdentity };

export default function MaintenanceChecklistBrowser({ assets, initialAssetId, onClose, onStartWork, endpoint, pdfEndpoint, canEdit = true, canRemove = canEdit, canRecord = true, canSchedule = true }: {
  endpoint?: string;
  pdfEndpoint?: string;
  canEdit?: boolean;
  canRemove?: boolean;
  canRecord?: boolean;
  canSchedule?: boolean;
  assets: ChecklistAsset[];
  initialAssetId: string;
  onClose: () => void;
  onStartWork: (assetId: string, timing: 'done' | 'upcoming') => void;
}) {
  const [assetId, setAssetId] = useState(initialAssetId);
  const [choosingAsset, setChoosingAsset] = useState(!assets.some((item) => item.id === initialAssetId));
  const [search, setSearch] = useState('');
  const matchesType = matchMaintenanceType(search);
  const filteredAssets = assets.filter((item) => matchesType(item.maintenanceIdentity) || `${item.title} ${item.serialNumber ?? ''} ${item.meta ?? ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<ChecklistMode | null>(null);
  const asset = assets.find((item) => item.id === assetId) ?? null;
  const baseChecklist = useMaintenanceChecklist(asset);
  const saved = useAssetChecklistItems(asset?.id, endpoint);
  const checklist = { ...baseChecklist, customItems: saved.items };
  const [editing, setEditing] = useState(false);
  const rowLimit = useVisibleRows(!editing && (mode === 'checked' || mode === 'serviced') ? 5 : 0);
  const [target, setTarget] = useState<{ id: string; label: string; description: string; revision?: number } | null>(null);
  const [deleting, setDeleting] = useState(false);
  function openEditor(item: typeof target, remove = false) {
    setTarget(item); setDeleting(remove); setLabel(item?.label || ''); setDescription(item?.description || ''); setEditing(true); setError(''); setNotice('');
  }
  function cancelEditor() { setEditing(false); setTarget(null); setDeleting(false); setError(''); dialogRef.current?.focus(); }
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const options = !mode ? [] : checklistOptions(checklist, mode).filter(item => mode !== 'repaired' || item.id.startsWith('asset_custom_'));
  const selectedKeys = modes.flatMap(section => checklistOptions(checklist, section).filter(item => (section !== 'repaired' || item.id.startsWith('asset_custom_')) && selected.has(`${section}:${item.id}`)).map(item => `${section}:${item.id}`));
  function toggleItem(key: string) {
    setSelected(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  }
  async function saveItem(event: React.FormEvent) {
    event.preventDefault();
    if (!asset || busy || !mode) return;
    setError(''); setNotice('');
    try {
      const input = validateAssetChecklistItem({ mode, label, description });
      setBusy('save');
      const response = await fetch(endpoint || `/api/maintenance/checklist?assetId=${encodeURIComponent(asset.id)}`, { method: target ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(target ? { ...input, action: deleting ? 'delete' : 'edit', optionId: target.id, revision: target.revision ?? 0 } : input) });
      const data = await response.json();
      if (!response.ok) { if (response.status === 409 || response.status === 404) saved.reload(); throw new Error(data.error); }
      saved.setItems(target ? data.items : [...saved.items, data.item]);
      if (target && deleting) setSelected(current => { const next = new Set(current); next.delete(`${mode}:${target.id}`); return next; });
      setLabel(''); setDescription(''); setEditing(false);
      dialogRef.current?.focus();
      setNotice(deleting ? 'Item deleted.' : target ? 'Item updated.' : 'Item saved.');
      setTarget(null); setDeleting(false);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save the item.'); }
    finally { setBusy(''); }
  }
  async function downloadPdf() {
    if (!asset || busy || !selectedKeys.length) return;
    setBusy('pdf'); setError('');
    try {
      const params = new URLSearchParams({ assetId: asset.id });
      selectedKeys.forEach(key => params.append('item', key));
      const response = await fetch(pdfEndpoint ? `${pdfEndpoint}&${params}` : `/api/maintenance/checklist/pdf?${params}`, { cache: 'no-store' });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error); }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = url; link.download = 'maintenance-checklist.pdf';
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not download the PDF.'); }
    finally { setBusy(''); }
  }
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => { document.body.style.overflow = overflow; if (trigger?.isConnected) trigger.focus(); };
  }, []);
  useEffect(() => { dialogRef.current?.focus(); }, [choosingAsset, mode]);

  return <div className={`${styles.overlay} ${choosingAsset ? pickerStyles.overlay : ''}`} data-website-overlay onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { if (editing) cancelEditor(); else onClose(); } }}>
    <section className={`${styles.dialog} ${choosingAsset ? pickerStyles.modal : dialogStyles.dialog}`} data-asset-choice-surface={choosingAsset ? 'true' : undefined} data-asset-choice-modal={choosingAsset ? 'true' : undefined} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="maintenance-checklists-title" onKeyDown={(event) => {
      if (event.key === 'Escape') { event.stopPropagation(); if (!busy) { if (editing) cancelEditor(); else onClose(); } }
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]') ?? []).filter((element) => element.getClientRects().length > 0);
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
      <header className={styles.header} data-asset-choice-header={choosingAsset ? 'true' : undefined}><div><h2 id="maintenance-checklists-title">{choosingAsset ? 'Maintenance checklists' : mode ? categories[mode].title : 'Choose a checklist'}</h2>
        <p>{choosingAsset ? 'Choose an asset to download its maintenance checklist.' : asset?.title}</p></div><button type="button" className={dialogStyles.close} disabled={!!busy} onClick={() => editing ? cancelEditor() : onClose()} aria-label="Close maintenance checklists" data-modal-close="true">×</button></header>
      {choosingAsset ? <>
        <div data-asset-choice-toolbar="true">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search assets..." aria-label="Search assets or serial numbers" />
          <button type="button" className={pickerStyles.secondary} onClick={() => setSearch('')}>Clear</button>
        </div>
        <div data-asset-choice-list="true">
          {filteredAssets.length ? filteredAssets.map((item) => <button type="button" key={item.id} data-asset-choice-row="true" onClick={() => { setAssetId(item.id); setSelected(new Set()); setChoosingAsset(false); }}>
            <span data-asset-choice-copy="true"><strong>{item.title}</strong>
              {item.meta ? <small data-asset-choice-meta="true">{item.meta}</small> : null}
              {item.selectedMethod ? <AssetPickerDetail>{item.selectedMethod === 'manual' ? 'Manual' : 'atASSET'}</AssetPickerDetail> : null}
              <AssetSerialNumber value={item.serialNumber} />
            </span>
            <span data-asset-choice-value="true"><AssetChooseIcon /></span>
          </button>) : <div className={pickerStyles.empty}>No matching assets found.</div>}
        </div>
        <footer className={styles.footer} data-asset-choice-footer="true">
          {asset ? <button type="button" onClick={() => setChoosingAsset(false)}>Back</button> : null}
          <button type="button" onClick={onClose}>Cancel</button>
        </footer>
      </> : <>
      <div key={mode ?? 'categories'} className={`${styles.body} ${dialogStyles.body}`}>
        {!mode ? <div className={styles.categories}>
          {modes.map(key => (
            <button key={key} type="button" className={tone.card} data-tone={categories[key].tone} data-category={key} aria-label={categories[key].title} onClick={() => setMode(key)}>
              <span className={`${styles.categoryIcon} ${tone.icon}`}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d={categories[key].icon} />
                </svg>
              </span>
              <strong>{categories[key].title}</strong>
              <small>{categories[key].description}</small>
            </button>
          ))}
        </div> : asset ? <>
          <div hidden={editing} className={styles.sectionHeading}><span className={styles.hint} role="status">{selectedKeys.length} selected{selectedKeys.some(key => !key.startsWith(`${mode}:`)) ? ' across checklists' : ''}</span><div className={styles.toolbar}><button className={styles.addButton} type="button" disabled={!!busy || saved.loading || !!saved.error || editing || !options.length} onClick={() => setSelected(current => { const next = new Set(current); const all = options.every(item => current.has(`${mode}:${item.id}`)); options.forEach(item => all ? next.delete(`${mode}:${item.id}`) : next.add(`${mode}:${item.id}`)); return next; })}>{options.length > 0 && options.every(item => selected.has(`${mode}:${item.id}`)) ? 'Deselect all' : 'Select all'}</button>{canEdit && <button className={styles.addButton} type="button" disabled={!!busy || saved.loading || !!saved.error || editing} data-tooltip="Add a custom checklist task" onClick={() => openEditor(null)}>+ Add item</button>}</div></div>
          {saved.loading ? <p role="status">Loading your saved items…</p> : null}
          {saved.error ? <div role="alert" className={styles.error}>{saved.error} <button type="button" onClick={saved.reload}>Try again</button></div> : null}
          {error ? <p role="alert" className={styles.error}>{error}</p> : null}
          {notice ? <p role="status" className={styles.notice}>{notice}</p> : null}
          {editing ? <form id="checklist-item-editor" className={styles.editor} onSubmit={saveItem}>
            <h3>{deleting ? 'Delete item' : target ? 'Edit item' : 'Add item'}</h3>
            {deleting ? <><p>Delete <strong>{target?.label}</strong>?</p><p className={styles.hint}>Removed from this asset’s checklist. Recorded work stays unchanged.</p></> : <>
            <label htmlFor="checklist-item-name">Task<input autoFocus id="checklist-item-name" value={label} maxLength={160} required placeholder="e.g. Inspect belt" disabled={!!busy} onChange={event => setLabel(event.target.value)} /></label>
            <label htmlFor="checklist-item-instructions"><span>Instructions (optional)</span><textarea id="checklist-item-instructions" value={description} maxLength={500} rows={2} placeholder="Details" disabled={!!busy} onChange={event => setDescription(event.target.value)} /></label>
            </>}
          </form> : null}
          <ul ref={rowLimit} hidden={editing} className={styles.items}>{options.map(item => <li key={item.id} data-selected={selected.has(`${mode}:${item.id}`)}><label className={styles.itemLabel}><input type="checkbox" checked={selected.has(`${mode}:${item.id}`)} disabled={!!busy || editing} onChange={() => toggleItem(`${mode}:${item.id}`)} /><span className={styles.itemCopy}><strong>{item.label}</strong>{item.description ? <span className={styles.itemDescription}>{item.description}</span> : null}</span></label>{canRemove ? <div className={styles.rowActions}><ItemActionButton action="edit" name={item.label} disabled={!!busy || editing} onClick={() => openEditor(item)} /><ItemActionButton action="delete" name={item.label} disabled={!!busy || editing} onClick={() => openEditor(item, true)} /></div> : null}</li>)}</ul>
          {!editing && !options.length && !saved.loading ? <p className={styles.empty}>No items yet.{canEdit ? ' Add a task.' : ''}</p> : null}
        </> : null}
      </div>
      <footer className={styles.footer}>
        {!mode ? <button type="button" onClick={onClose}>Cancel</button> : editing ? <><button type="button" disabled={!!busy} onClick={cancelEditor}>Cancel</button><button type="submit" form="checklist-item-editor" data-primary-action className={deleting ? styles.danger : styles.primary} disabled={!!busy}>{busy ? 'Saving…' : deleting ? 'Delete' : target ? 'Save changes' : 'Save item'}</button></> : <>
          <button className={styles.back} type="button" disabled={!!busy} onClick={() => {
            setMode(null);
            setNotice('');
            setError('');
          }}>Back</button>
          {canSchedule && <button type="button" disabled={!asset || !!busy || editing} data-tooltip="Schedule upcoming maintenance" onClick={() => asset && onStartWork(asset.id, 'upcoming')}>Schedule</button>}{canRecord && <button type="button" disabled={!asset || !!busy || editing} data-tooltip="Record completed maintenance" onClick={() => asset && onStartWork(asset.id, 'done')}>Record work</button>}<button className={styles.primary} data-primary-action type="button" disabled={!asset || !!busy || editing || saved.loading || !!saved.error || !selectedKeys.length} data-tooltip="Download selected tasks as a PDF checklist" onClick={downloadPdf}>{busy === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}</button></>}</footer>
      </>}
    </section>
  </div>;
}
