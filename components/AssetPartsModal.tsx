'use client';
import ExportFormatCards from './ExportFormatCards';
import report from './ReportDownload.module.css';
import flow from './ReportDownloadFlow.module.css';
import AssetPartSheet from './AssetPartSheet';
import { useVisibleRows } from './useVisibleRows';
import { useEffect, useId, useRef, useState } from 'react';
import { useLeadDialog } from './leads/useLeadDialog';
import maintenanceStyles from './MaintenanceDialog.module.css';
import checklistStyles from './MaintenanceChecklistBrowser.module.css';
import type { AssetPart, PartSuggestion, PartsData } from '../lib/asset-parts';
import styles from './AssetPartsModal.module.css';
import ItemActionButton from './ItemActionButton';

type Draft = { requestId: string; itemKey: string; name: string; partNumber: string; brand: string; notes: string };
const newDraft = (itemKey: string, name: string): Draft => ({ requestId: crypto.randomUUID(), itemKey, name, partNumber: '', brand: '', notes: '' });

type PartDetails = Pick<Draft, 'name' | 'partNumber' | 'brand' | 'notes'>;

function PartFields({ values, update, editing = false }: {
  values: PartDetails; update: (key: keyof PartDetails, value: string) => void; editing?: boolean;
}) {
  return <div className={styles.detailFields}>
    <label>Part name<input autoFocus={editing} required maxLength={160} value={values.name} onChange={event => update('name', event.target.value)}/></label>
    <label>Part number<input required maxLength={120} value={values.partNumber} onChange={event => update('partNumber', event.target.value)} placeholder="e.g. RE504836"/></label>
    <label>Brand (optional)<input placeholder="e.g. John Deere" maxLength={120} value={values.brand} onChange={event => update('brand', event.target.value)}/></label>
    <label className={styles.full}>Notes (optional)<textarea placeholder="Add any fitting or replacement notes" maxLength={2000} rows={2} value={values.notes} onChange={event => update('notes', event.target.value)}/></label>
  </div>;
}

function partSource(part: AssetPart) {
  const name = part.addedBy?.trim();
  // Older records can contain a login email instead of a display name.
  const displayName = name && !name.includes('@') && name !== part.addedByRole ? name : '';
  return displayName || part.addedByRole || '—';
}

export default function AssetPartsModal({ endpoint, assetTitle, assetSubtitle, onClose, onBack = onClose, downloadOnly = false, showManageShortcut = false }: {
  endpoint: string; assetTitle: string; assetSubtitle?: string; onClose: () => void; onBack?: () => void; downloadOnly?: boolean; showManageShortcut?: boolean;
}) {
  const [data, setData] = useState<PartsData | null>(null);
  const [adding, setAdding] = useState(false);
  type Page = 'home' | 'addMethods' | 'saved' | 'addFromSaved' | 'format' | 'pdf' | 'xlsx';
  const [requestedPage, setPage] = useState<Page>(downloadOnly ? 'format' : 'home');
  const hasParts = !!data?.canView && data.parts.length > 0;
  const page = requestedPage === 'saved' && !hasParts ? (downloadOnly ? 'format' : 'home') : requestedPage;
  const [includeNotes, setIncludeNotes] = useState(true);
  const format = page === 'pdf' || page === 'xlsx' ? page : null;
  const formatName = format === 'xlsx' ? 'Excel' : 'PDF';
  const [bulk, setBulk] = useState(false);
  const [step, setStep] = useState(0);
  const rowLimit = useVisibleRows(step === 0 ? 4 : 0);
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
  const addOnly = data?.canAdd && !data.canView && page === 'home';
  const choosing = !adding && !management && data?.canAdd && (addOnly || page === 'addMethods' || page === 'addFromSaved');
  const threeActions = page === 'home' && hasParts && data?.canAdd;
  const savedList = !management && !adding && hasParts && (page === 'saved' || !!format);
  const selecting = !adding && (page === 'home' || page === 'format' || choosing);
  function navigate(next: Page) {
    setActionsFor(null);
    setNotice('');
    setError('');
    setPage(next);
    if (next === 'home' || next === 'addMethods') {
      setSearch('');
      setSelected(new Set());
      setIncludeNotes(true);
    }
  }
  const activeCell = useRef<HTMLTableCellElement>(null);
  useEffect(() => {
    if (!savedList || !actionsFor) return;
    const cell = activeCell.current;
    cell?.querySelector<HTMLButtonElement>('[data-action="edit"]')?.focus({ preventScroll: true });
    function dismiss(event: Event) {
      if (event.target instanceof Node && !cell?.contains(event.target)) setActionsFor(null);
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss, true);
    };
  }, [savedList, actionsFor]);
  function goBack() {
    if (busy) return;
    setActionsFor(null);
    setError('');
    if (management) setManagement(null);
    else if (adding && step > 0) setStep(step - 1);
    else if (adding) cancel();
    else if (!data || page === 'home' || (downloadOnly && page === 'format')) onBack();
    else if (format) navigate('format');
    else if (page === 'addFromSaved' && hasParts) navigate('saved');
    else if (downloadOnly) navigate('format');
    else navigate('home');
  }
  const dialogRef = useLeadDialog(() => {
    if (actionsFor) {
      const cell = activeCell.current;
      setActionsFor(null);
      if (cell) requestAnimationFrame(() => cell.querySelector('button')?.focus());
    }
    else goBack();
  }, busy);
  useEffect(() => { const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = previous; }; }, []);
  async function load(signal?: AbortSignal) {
    const response = await fetch(endpoint, { cache: 'no-store', signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load parts.');
    setData(result);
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
      setPage('saved'); setAdding(another);
      setStep(0);
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the part.');
    } finally { setBusy(false); }
  }
  const parts = (data?.parts || []).filter(part => `${part.name} ${part.partNumber} ${part.brand} ${part.itemLabel} ${partSource(part)} ${part.addedByRole || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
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
  async function downloadParts() {
    if (!format || busy || !selectedParts.length) return;
    setBusy(true); setError('');
    try {
      const url = new URL(endpoint, window.location.origin);
      url.searchParams.set('format', format);
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ includeNotes, partIds: selectedParts.map(part => part.id) }), cache: 'no-store' });
      if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Could not download the parts list.'); }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = objectUrl; link.download = 'asset-parts.' + format;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not download the parts list.'); }
    finally { setBusy(false); }
  }
  function cancel() {
    setActionsFor(null); setDraft(null); setError(''); setNotice(''); setStep(0);
    setAdding(false);
  }
  const footer = data && <footer className={checklistStyles.footer}>
    {management ? <>
      {management.part && !management.deleting && <button type="button" className={styles.back} disabled={busy} onClick={goBack}>Back</button>}
      <button type="submit" form={`${id}-manage`} className={management.deleting ? checklistStyles.danger : undefined} data-primary-action disabled={busy}>{busy ? 'Saving…' : management.deleting ? 'Delete' : 'Save changes'}</button></> : adding && data.canAdd ? <>
      <button type="button" className={styles.back} disabled={busy} onClick={goBack}>Back</button>
      {step === 2 && <button type="button" disabled={busy} onClick={() => void save(true)}>Save &amp; add another</button>}
      {step > 0 && <button type="submit" form={`${id}-form`} data-primary-action disabled={busy || !draft}>{busy ? 'Saving…' : step === 2 ? 'Save part' : 'Next'}</button>}
    </> : <>
      <button type="button" className={styles.back} disabled={busy} onClick={goBack}>Back</button>
      {savedList && format && <>
        <span className={styles.count} aria-live="polite">{selectedParts.length} selected</span>
        <button type="button" className={styles.download} disabled={busy || !selectedParts.length} onClick={downloadParts}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
          {busy ? 'Preparing…' : 'Download ' + formatName}
        </button>
      </>}
    </>}
  </footer>;
  if (bulk && data?.canAdd) return <AssetPartSheet key={endpoint} data={data} assetTitle={assetTitle}
    endpoint={endpoint} onBack={()=>setBulk(false)} onClose={onClose} onSaved={message=>{
      setBulk(false); setPage('saved'); setSearch(''); setNotice(message);
      void load().catch(()=>setError('Parts saved. Reopen Parts to refresh the list.'));
    }}/>;
  if (page === 'format' && data && hasParts) return (
    <div className={`${flow.overlay} ${report.backdrop} ${styles.formatOverlay}`} data-website-overlay onClick={event => {
      event.stopPropagation();
      if (event.target === event.currentTarget) goBack();
    }}>
      <section ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
        className={`${flow.surface} ${report.dialog}`} data-download-dialog="true">
        <header data-download-header="true">
          <div><h2 id={`${id}-title`}>Download parts list</h2><p>{assetTitle}</p></div>
          <button type="button" onClick={onClose} aria-label="Close download" data-modal-close="true"><span aria-hidden="true">×</span></button>
        </header>
        <div className={flow.body} data-download-body="true">
          <ExportFormatCards onChoose={navigate}/>
        </div>
        <footer data-download-footer="true">
          {showManageShortcut && data.canAdd && <button type="button" onClick={()=>navigate('saved')}>Manage parts</button>}
          <button type="button" data-export-back onClick={goBack}>Back</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </footer>
      </section>
    </div>
  );
  return <div className={`${checklistStyles.overlay} ${styles.overlay}`} data-website-overlay onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) goBack(); }}>
    <section ref={dialogRef} tabIndex={-1} className={`${checklistStyles.dialog} ${maintenanceStyles.dialog} ${styles.modal}`} data-three-actions={!!threeActions} data-saved-list={!!savedList} data-rename={!!renaming} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={data && (savedList || management || (selecting || (!adding && data.canView && !data.parts.length)) || step > 0) ? `${id}-context` : undefined}>
      <header className={checklistStyles.header}>
        <div>
          <h2 id={`${id}-title`}>{savedList ? (format ? 'Select parts for ' + formatName : 'Saved parts') : choosing ? 'Add parts' : page === 'home' && !adding ? 'Parts' : page === 'format' ? 'Download parts list' : renaming ? 'Rename part' : assetTitle}</h2>
          {savedList ? (
            <p id={`${id}-context`}>{assetTitle}{subtitle && ` · ${subtitle.replace(/^Usage:\s*/i, '')}`}</p>
          ) : selecting ? <><p id={`${id}-context`}>{assetTitle}</p>{subtitle && <p>{subtitle}</p>}</> : renaming ? <p id={`${id}-context`}>{assetTitle}</p> : subtitle && <p>{subtitle}</p>}
        </div>
        <button type="button" className={maintenanceStyles.close} onClick={management || adding || page === 'addFromSaved' ? goBack : onClose} disabled={busy} aria-label={management || (adding && (step > 0 || data?.canView)) ? "Back to previous step" : "Back to maintenance"} data-modal-close="true">×</button>
      </header>
      <div className={`${maintenanceStyles.body} ${styles.body}`}>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        {management?.part && !management.deleting ? (
          <form id={`${id}-manage`} onSubmit={saveManagement}>
            <div className={styles.toolbar}><h3 id={`${id}-context`} className={styles.stepTitle}>Edit part</h3></div>
            <fieldset className={styles.fields} disabled={busy}>
              <div className={styles.full}>
                <PartFields editing values={editFields} update={(key,value)=>setEditFields(current=>({...current,[key]:value}))}/>
              </div>
            </fieldset>
          </form>
        ) : management ? <form id={`${id}-manage`} className={`${checklistStyles.editor} ${styles.management}`} onSubmit={saveManagement}>
          {management.deleting ? <>
            <h3 id={`${id}-context`}>Delete part</h3>
            <p>Delete <strong>{editFields.name}</strong>?</p>
            <p className={styles.hint}>{management.item ? 'Removed from this asset’s choices. Saved parts stay unchanged.' : 'This cannot be undone.'}</p>
          </> : <label>Part name<input autoFocus required maxLength={160} disabled={busy} value={editFields.name} onChange={event => setEditFields(current => ({ ...current, name: event.target.value }))}/></label>}
        </form> : !data ? <p>{error ? 'Close and reopen Parts to try again.' : 'Loading parts…'}</p> : !adding && !choosing && !hasParts ? (
          <div className={styles.first}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M12 2 22 7.5v10L12 23 2 17.5v-10ZM2 7.5 12 13l10-5.5M12 13v10M7 10.25v3.5M7 10.25 17 4.75"/>
            </svg>
            <h3>{data.canView ? 'No parts saved yet' : 'Parts viewing access required'}</h3>
            {data.canView && data.canAdd && <>
              <p>{page === 'format' ? 'Add parts to this asset to download your parts list.' : 'Save part numbers and brands here for future services.'}</p>
              <button type="button" className={maintenanceStyles.primaryAction} onClick={()=>navigate('addMethods')}>+ Add your first part</button>
            </>}
          </div>
        ) : page === 'home' && !addOnly && !adding ? (
          <div className={styles.methods}>
            <button type="button" aria-label={data.canAdd ? 'Manage parts' : 'View parts'} onClick={()=>navigate('saved')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2h4l.6 2.6 2.2 1.2 2.5-.7 2 3.5-1.9 1.9v3l1.9 1.9-2 3.5-2.5-.7-2.2 1.2L14 22h-4l-.6-2.6-2.2-1.2-2.5.7-2-3.5 1.9-1.9v-3L2.7 8.6l2-3.5 2.5.7 2.2-1.2Z"/><circle cx="12" cy="12" r="3.2"/></svg>
              <strong>{data.canAdd ? 'Manage parts' : 'View parts'}</strong>
              <span>{data.canAdd ? 'View, edit or remove saved parts.' : 'View saved parts.'}</span>
            </button>
            {data.canAdd && <button type="button" aria-label="Add parts" onClick={()=>navigate('addMethods')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11V6l-9-5-9 5v11l9 5 2-1M2 6l9 5 9-5M11 11v11M6.5 8.5l9-5M18 14v8m-4-4h8"/></svg>
              <strong>Add parts</strong>
              <span>Add a single part or upload in bulk.</span>
            </button>}
            <button type="button" aria-label="Download parts" onClick={()=>navigate('format')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
              <strong>Download parts</strong>
              <span>Download as PDF or Excel.</span>
            </button>
          </div>
        ) : choosing ? (
          <div className={styles.methods}>
            <button type="button" aria-label="Add single part" onClick={startAdding}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11V6l-9-5-9 5v11l9 5 2-1M2 6l9 5 9-5M11 11v11M6.5 8.5l9-5M18 14v8m-4-4h8"/></svg>
              <strong>Add single part</strong><span>Enter one part manually.</span>
            </button>
            <button type="button" aria-label="Bulk upload" onClick={()=>{setError('');setNotice('');setBulk(true);}}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11V3H2v17h10M2 8h18M2 14h10M8 8v12M18 22V12m-4 4 4-4 4 4"/></svg>
              <strong>Bulk upload</strong><span>Upload a spreadsheet or paste from Excel.</span>
            </button>
          </div>
        ) : adding && data.canAdd ? <form id={`${id}-form`} onSubmit={event => { event.preventDefault(); if (!step || !draft) return;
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
          <fieldset ref={rowLimit} disabled={busy} className={styles.fields}>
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
              <PartFields values={draft} update={update}/>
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
        </form> : data.canView && <>
          <div className={styles.toolbar}>
            <label className={styles.filter}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
              <input type="search" aria-label="Search saved parts by name, number, brand or contributor" placeholder="Search by part name, number or brand" value={search} onChange={event => {
                setActionsFor(null); setSearch(event.target.value);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}/>
            </label>
            {format && data.parts.some(part=>part.notes) && <label className={styles.notesChoice}>
              <input type="checkbox" checked={includeNotes} disabled={busy} onChange={event=>setIncludeNotes(event.target.checked)}/> Include notes
            </label>}
            {!format && data.canAdd && <button type="button" className={maintenanceStyles.primaryAction} disabled={busy} onClick={()=>{ setActionsFor(null); setPage('addFromSaved'); }}>+ Add part</button>}
          </div>
          {parts.length ? <div className={styles.list} data-selectable={!!format} ref={listRef}>
            <table aria-label="Saved parts">
              <thead><tr>
                <th>{format && <input type="checkbox" aria-label={"Select all matching parts for " + formatName} checked={allPartsSelected}
                  ref={node => { if (node) node.indeterminate = !allPartsSelected && parts.some(part => selected.has(part.id)); }}
                  disabled={busy} onChange={event => toggleSelection(parts, event.target.checked)}/>}</th>
                <th>Part name</th><th>Part number</th><th>Brand</th><th>Added by</th><th aria-label="Actions"/>
              </tr></thead>
              <tbody>{parts.map(part => (
                <tr key={part.id} data-selected={selected.has(part.id)}>
                  <td>{format && <input type="checkbox" aria-label={`Select ${part.name}, ${part.partNumber}`} checked={selected.has(part.id)} disabled={busy} onChange={event => toggleSelection([part], event.target.checked)}/>}</td>
                  <th scope="row">
                    {!format && part.canEdit ? <button type="button" className={styles.partName} disabled={busy} onClick={() => openManagement({ part })}>{part.name}</button> : part.name}
                    {actionsFor === part.id && (format || !part.canEdit) && part.notes && <small className={styles.rowNote}>{part.notes}</small>}
                  </th>
                  <td>{part.partNumber}</td>
                  <td data-empty={!part.brand}>{part.brand || '—'}</td>
                  <td className={styles.contributor}>{partSource(part)}</td>
                  <td ref={actionsFor === part.id ? activeCell : undefined}>
                    {actionsFor === part.id && !format && part.canEdit ? (
                      <div className={styles.inlineActions}>
                        <ItemActionButton action="edit" name={part.name} disabled={busy} onClick={()=>openManagement({ part })}/>
                        <ItemActionButton action="delete" name={part.name} disabled={busy} onClick={()=>openManagement({ part },true)}/>
                      </div>
                    ) : ((!format && part.canEdit) || part.notes) && (
                    <button type="button" className={styles.rowMenu} disabled={busy}
                      aria-label={`Actions for ${part.name}`} aria-expanded={actionsFor === part.id}
                      onClick={() => setActionsFor(actionsFor === part.id ? null : part.id)}>
                      <svg width="24" height="20" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true">
                        <circle cx="4" cy="10" r="2"/><circle cx="12" cy="10" r="2"/><circle cx="20" cy="10" r="2"/>
                      </svg>
                    </button>
                  )}</td>
                </tr>
              ))}</tbody>
            </table>
          </div> : <p className={styles.empty}>No matching parts.</p>}
        </>}
      </div>{footer}
    </section>
  </div>;
}
