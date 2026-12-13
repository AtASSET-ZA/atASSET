'use client';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { useLeadDialog } from './leads/useLeadDialog';
import maintenanceStyles from './MaintenanceDialog.module.css';
import checklistStyles from './MaintenanceChecklistBrowser.module.css';
import type { AssetPart, PartSuggestion, PartsData } from '../lib/asset-parts';
import styles from './AssetPartsModal.module.css';
import ItemActionButton from './ItemActionButton';

type Draft = { requestId: string; itemKey: string; name: string; partNumber: string; brand: string; notes: string };
const newDraft = (itemKey: string, name: string): Draft => ({ requestId: crypto.randomUUID(), itemKey, name, partNumber: '', brand: '', notes: '' });

export default function AssetPartsModal({ endpoint, assetTitle, assetSubtitle, onClose, initialAdd = false }: {
  endpoint: string; assetTitle: string; assetSubtitle?: string; onClose: () => void; initialAdd?: boolean;
}) {
  const [data, setData] = useState<PartsData | null>(null);
  const [adding, setAdding] = useState(initialAdd);
  const [step, setStep] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (adding) stepHeading.current?.focus(); }, [step, adding]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const [busy, setBusy] = useState(false);
  const [management, setManagement] = useState<{ part?: AssetPart; item?: PartSuggestion; deleting: boolean } | null>(null);
  const [editFields, setEditFields] = useState({ name: '', partNumber: '', brand: '', notes: '' });
  function openManagement(target: { part?: AssetPart; item?: PartSuggestion }, deleting = false) {
    setActionsFor(null);
    setManagement({ ...target, deleting });
    setEditFields({ name: target.part?.name || target.item?.label || '', partNumber: target.part?.partNumber || '', brand: target.part?.brand || '', notes: target.part?.notes || '' });
    setError(''); setNotice('');
  }
  async function saveManagement(event: React.FormEvent) {
    event.preventDefault(); if (!management || busy) return;
    setBusy(true); setError('');
    try {
      const { part, item, deleting } = management;
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: item ? (deleting ? 'deleteChoice' : 'renameChoice') : (deleting ? 'delete' : 'edit'), itemKey: item?.id, partId: part?.id, revision: part?.revision ?? 0, ...editFields }) });
      const result = await response.json(); if (!response.ok) { if (response.status === 409 || response.status === 404) await load(); throw new Error(result.error || 'Could not update the part.'); }
      if (item && draft?.itemKey === item.id) {
        if (deleting) setDraft(null);
        else if (draft.name === item.label) setDraft({ ...draft, name: editFields.name.trim() });
      }
      if (part && deleting) setSelected(current => { const next = new Set(current); next.delete(part.id); return next; });
      setManagement(null); setNotice(deleting ? (item ? 'Part choice removed.' : 'Part deleted.') : 'Part updated.');
      await load();
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not update the part.'); }
    finally { setBusy(false); }
  }
  const [search, setSearch] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const id = useId();
  const [query, setQuery] = useState('');
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const renaming = management?.item && !management.deleting;
  const subtitle = assetSubtitle?.replace(/^Year(?: Model)?:[^·•]*[·•]\s*/i, '');
  const dialogRef = useLeadDialog(() => {
    if (actionsFor) setActionsFor(null);
    else if (management) { setManagement(null); setError(''); }
    else onClose();
  }, busy);
  useEffect(() => { const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = previous; }; }, []);
  async function load(signal?: AbortSignal) {
    const response = await fetch(endpoint, { cache: 'no-store', signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load parts.');
    setData(result); if (!result.canView && result.canAdd) setAdding(true);
  }
  useEffect(() => { const controller = new AbortController(); load(controller.signal).catch(error => { if (!controller.signal.aborted) setError(error.message); }); return () => controller.abort(); }, [endpoint]);
  function choosePart(itemKey: string, name: string) {
    // Back and re-opening the same choice preserves the unsaved details.
    if (draft?.itemKey !== itemKey) setDraft(newDraft(itemKey, name));
    setActionsFor(null);
    setNotice('');
    setError('');
    setStep(1);
  }
  function update(key: 'name' | 'partNumber' | 'brand' | 'notes', value: string) {
    setDraft(current => current && { ...current, [key]: value });
  }
  async function save(another = false) {
    if (busy || !draft) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the part.');
      setNotice('Part saved.');
      setDraft(null);
      setQuery('');
      setSearch('');
      setAdding(another || !data?.canView);
      setStep(0);
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the part.');
    } finally { setBusy(false); }
  }
  const parts = (data?.parts || []).filter(part => `${part.name} ${part.partNumber} ${part.brand} ${part.itemLabel}`.toLowerCase().includes(search.trim().toLowerCase()));
  function startAdding() {
    setActionsFor(null);
    setQuery('');
    setAdding(true);
    setStep(0);
    setError('');
    setNotice('');
  }
  function toggleSelection(rows: AssetPart[], checked: boolean) {
    setSelected(current => {
      const next = new Set(current);
      for (const row of rows) {
        if (checked) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  }
  const selectedParts = (data?.parts || []).filter(part => selected.has(part.id));
  const allPartsSelected = parts.length > 0 && parts.every(part => selected.has(part.id));
  const suggestions = (data?.suggestions ?? []).filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase()));
  async function downloadPdf() {
    if (busy || !selectedParts.length) return;
    setBusy(true); setError('');
    try {
      const url = new URL(endpoint, window.location.origin);
      url.searchParams.set('format', 'pdf');
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ partIds: selectedParts.map(part => part.id) }), cache: 'no-store' });
      if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Could not download the PDF.'); }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = objectUrl; link.download = 'asset-parts.pdf';
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not download the PDF.'); }
    finally { setBusy(false); }
  }
  function cancel() {
    setActionsFor(null); setDraft(null); setError(''); setNotice(''); setStep(0);
    if (data?.canView) setAdding(false);
    else onClose();
  }
  const footer = data && <footer className={checklistStyles.footer}>
    {management ? <><button type="button" disabled={busy} onClick={() => { setManagement(null); setError(''); }}>Cancel</button><button type="submit" form={`${id}-manage`} className={management.deleting ? checklistStyles.danger : undefined} data-primary-action disabled={busy}>{busy ? 'Saving…' : management.deleting ? 'Delete' : 'Save changes'}</button></> : adding && data.canAdd ? <>
      <button type="button" className={styles.back} disabled={busy} onClick={() => { setError(''); if (step) setStep(step - 1); else cancel(); }}>Back</button>
      <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
      {step === 2 && <button type="button" disabled={busy} onClick={() => void save(true)}>Save &amp; add another</button>}
      {step > 0 && <button type="submit" form={`${id}-form`} data-primary-action disabled={busy || !draft}>{busy ? 'Saving…' : step === 2 ? 'Save part' : 'Next'}</button>}
    </> : <>
      <button type="button" className={styles.back} disabled={busy} onClick={onClose}>Back</button>
      {data.canView && data.parts.length > 0 && <button type="button" className={styles.download} disabled={busy || !selectedParts.length} onClick={downloadPdf}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
        {busy ? 'Preparing PDF…' : 'Download PDF'}
        {selectedParts.length > 0 && <span>({selectedParts.length})</span>}
      </button>}
    </>}
  </footer>;
  return <div className={`${checklistStyles.overlay} ${styles.overlay}`} data-website-overlay onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} className={`${checklistStyles.dialog} ${maintenanceStyles.dialog} ${styles.modal}`} data-rename={!!renaming} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={data && (management || !adding || step > 0) ? `${id}-context` : undefined}>
      <header className={checklistStyles.header}><div><h2 id={`${id}-title`}>{renaming ? 'Rename part' : assetTitle}</h2>{renaming ? <p id={`${id}-context`}>{assetTitle}</p> : subtitle && <p>{subtitle}</p>}</div><button type="button" className={maintenanceStyles.close} onClick={onClose} disabled={busy} aria-label="Back to maintenance" data-modal-close="true">×</button></header>
      <div className={`${maintenanceStyles.body} ${styles.body}`}>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        {management ? <form id={`${id}-manage`} className={`${checklistStyles.editor} ${styles.management}`} onSubmit={saveManagement}>
          {!renaming && <h3 id={`${id}-context`}>{management.deleting ? 'Delete part' : 'Edit part'}</h3>}
          {management.deleting ? <><p>Delete <strong>{editFields.name}</strong>?</p><p className={styles.hint}>{management.item ? 'Removed from this asset’s choices. Saved parts stay unchanged.' : 'This cannot be undone.'}</p></> : <>
            <label>Part name<input autoFocus required maxLength={160} disabled={busy} value={editFields.name} onChange={event => setEditFields(current => ({ ...current, name: event.target.value }))}/></label>
            {management.part && <><label>Part number<input required maxLength={120} disabled={busy} value={editFields.partNumber} onChange={event => setEditFields(current => ({ ...current, partNumber: event.target.value }))}/></label>
            <label>Brand (optional)<input placeholder="e.g. John Deere" maxLength={120} disabled={busy} value={editFields.brand} onChange={event => setEditFields(current => ({ ...current, brand: event.target.value }))}/></label>
            <label className={styles.full}>Notes (optional)<textarea placeholder="Add any fitting or replacement notes" maxLength={2000} rows={2} disabled={busy} value={editFields.notes} onChange={event => setEditFields(current => ({ ...current, notes: event.target.value }))}/></label></>}
          </>}
        </form> : !data ? <p>{error ? 'Close and reopen Parts to try again.' : 'Loading parts…'}</p> : adding && data.canAdd ? <form id={`${id}-form`} onSubmit={event => { event.preventDefault(); if (!step || !draft) return;
          if (!draft.name.trim() || !draft.partNumber.trim()) { setError('Enter a name and part number.'); return; }
          if (step === 1) { setError(''); setStep(2); } else void save();
        }}>
          <div className={styles.toolbar}>
            {step > 0 ? <h3 id={`${id}-context`} ref={stepHeading} tabIndex={-1} className={styles.stepTitle}>{step === 1 ? 'Part details' : 'Review part'}</h3> : <>
              <label className={styles.filter}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
                <input type="search" aria-label="Search parts" placeholder="Search parts" value={query} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} onChange={event => setQuery(event.target.value)} />
              </label>
              <button type="button" className={checklistStyles.addButton} onClick={() => choosePart('other', '')}>+ Add part</button>
            </>}
          </div>
          <fieldset disabled={busy} className={styles.fields}>
            {step === 0 && <>
              {!suggestions.length && query && <p className={styles.full}>No matching parts.</p>}
              {suggestions.map(item => {
                const expanded = actionsFor === item.id;
                return <div key={item.id} className={styles.choiceRow}>
                  <button type="button" className={styles.choice} onClick={() => choosePart(item.id, item.label)}>{item.label}</button>
                  {data.canManageChoices && <div className={styles.rowActions} onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setActionsFor(null);
                  }}>
                    <button type="button" className={styles.more} aria-label={`Actions for ${item.label}`} aria-expanded={expanded} onClick={() => setActionsFor(expanded ? null : item.id)}>⋮</button>
                    {expanded && <>
                      <ItemActionButton action="edit" name={item.label} onClick={() => openManagement({ item })} />
                      <ItemActionButton action="delete" name={item.label} onClick={() => openManagement({ item }, true)} />
                    </>}
                  </div>}
                </div>;
              })}
            </>}
            {step === 1 && draft && <div className={styles.full}>
              <div className={styles.detailFields}><label>Part name<input required maxLength={160} value={draft.name} onChange={event => update('name', event.target.value)}/></label>
              <label>Part number<input required maxLength={120} value={draft.partNumber} onChange={event => update('partNumber', event.target.value)} placeholder="e.g. RE504836"/></label>
              <label>Brand (optional)<input placeholder="e.g. John Deere" maxLength={120} value={draft.brand} onChange={event => update('brand', event.target.value)}/></label>
              <label className={styles.full}>Notes (optional)<textarea placeholder="Add any fitting or replacement notes" maxLength={2000} rows={2} value={draft.notes} onChange={event => update('notes', event.target.value)}/></label></div>
            </div>}
            {step === 2 && draft && <>
              <article className={`${styles.review} ${styles.full}`}>
                  <div>Part name<strong>{draft.name}</strong></div>
                  <div>Part number<strong>{draft.partNumber}</strong></div>
                  <div>Brand<strong>{draft.brand || '—'}</strong></div>
                  <div className={styles.rowActions}><ItemActionButton action="edit" name={draft.name} onClick={() => setStep(1)} /><ItemActionButton action="delete" name={draft.name} onClick={() => { setDraft(null); setError(''); setStep(0); }} /></div>
                  {draft.notes && <p className={styles.full}>{draft.notes}</p>}
              </article>
              <p className={`${styles.info} ${styles.full}`}>Check fitment against the model and serial number or VIN.<br/>Saving this part won’t record costs or completed work.</p>
            </>}
          </fieldset>
        </form> : data.canView && (data.parts.length === 0 ? (
          <div className={styles.first}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M12 2 22 7.5v10L12 23 2 17.5v-10ZM2 7.5 12 13l10-5.5M12 13v10M7 10.25v3.5M7 10.25 17 4.75"/>
            </svg>
            <h3 id={`${id}-context`}>No parts added yet</h3>
            {data.canAdd && <>
              <p>Save part numbers and brands here for future services.</p>
              <button type="button" className={maintenanceStyles.primaryAction} disabled={busy} onClick={startAdding}>+ Add your first part</button>
            </>}
          </div>
        ) : <>
          <div className={styles.toolbar}>
            <h3 id={`${id}-context`} className={styles.stepTitle}>Saved parts <span className={styles.count}>{data.parts.length}</span></h3>
            <label className={styles.filter}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
              <input type="search" aria-label="Search saved parts by name, number or brand" placeholder="Search parts" value={search} onChange={event => {
                setSearch(event.target.value);
                setActionsFor(null);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}/>
            </label>
            {data.canAdd && <button type="button" className={maintenanceStyles.primaryAction} disabled={busy} onClick={startAdding}>+ Add part</button>}
          </div>
          {parts.length ? <div className={styles.list} ref={listRef}>
            <table aria-label="Saved parts">
              <thead><tr>
                <th><input type="checkbox" aria-label="Select all matching parts for PDF" checked={allPartsSelected}
                  ref={node => { if (node) node.indeterminate = !allPartsSelected && parts.some(part => selected.has(part.id)); }}
                  disabled={busy} onChange={event => toggleSelection(parts, event.target.checked)}/></th>
                <th>Part name</th><th>Part number</th><th>Brand</th><th aria-label="Details and actions"/>
              </tr></thead>
              <tbody>{parts.map(part => {
                const expanded = actionsFor === part.id;
                return <Fragment key={part.id}>
                  <tr data-selected={selected.has(part.id)}>
                    <td><input type="checkbox" aria-label={`Select ${part.name}, ${part.partNumber}`} checked={selected.has(part.id)} disabled={busy} onChange={event => toggleSelection([part], event.target.checked)}/></td>
                    <th scope="row">{part.canEdit ? <button type="button" className={styles.partName} disabled={busy} onClick={() => openManagement({ part })}>{part.name}</button> : part.name}</th>
                    <td>{part.partNumber}</td><td data-empty={!part.brand}>{part.brand || '—'}</td>
                    <td><button type="button" className={styles.more} disabled={busy} aria-label={`Actions for ${part.name}`} aria-expanded={expanded} onClick={() => setActionsFor(expanded ? null : part.id)}>⋮</button></td>
                  </tr>
                  {expanded && <tr><td colSpan={5}>
                    <div className={styles.details}>
                      <div>
                        {part.itemLabel !== part.name && <small>{part.itemLabel}</small>}
                        {part.notes && <p>{part.notes}</p>}
                        <small>{part.addedBy} · {new Date(part.createdAt).toLocaleDateString('en-ZA')}</small>
                      </div>
                      {part.canEdit && <div className={styles.rowActions}>
                        <ItemActionButton action="edit" name={part.name} disabled={busy} onClick={() => openManagement({ part })}/>
                        <ItemActionButton action="delete" name={part.name} disabled={busy} onClick={() => openManagement({ part }, true)}/>
                      </div>}
                    </div>
                  </td></tr>}
                </Fragment>;
              })}</tbody>
            </table>
          </div> : <p className={styles.empty}>No matching parts.</p>}
        </>)}
      </div>{footer}
    </section>
  </div>;
}
