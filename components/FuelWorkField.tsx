'use client';
import type { FuelGuide } from './FuelGuidance';
import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { appRealmForPath } from '../lib/app-realm';
import { DEFAULT_FUEL_WORK_CHOICES, fuelActivityChoices, fuelActivityProfile, fuelActivitySuggestions, type FuelActivityAsset, type FuelWorkChoice } from '../lib/fuel-work-choice-options';
import styles from './FuelWorkField.module.css';

export const ActivityFooter = createContext<HTMLDivElement | null>(null);
export const ActivityToolbar = createContext<HTMLDivElement | null>(null);

export default function FuelWorkField({ value, onChange, choices: provided, asset, guidance, invalid, autoFocus = false, dropdown = false, guided = false }: {
  guidance?: FuelGuide;
  asset?: FuelActivityAsset | null; value: string; onChange: (value: string) => void; choices?: FuelWorkChoice[]; invalid?: boolean; autoFocus?: boolean; dropdown?: boolean; guided?: boolean;
}) {
  const hintId = useId();
  const chooserRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const [manual, setManual] = useState(false);
  const footer = useContext(ActivityFooter);
  const toolbar = useContext(ActivityToolbar);
  const [managing, setManaging] = useState(false);
  const manageRef = useRef<HTMLButtonElement>(null);
  const [entryMode, setEntryMode] = useState<'saved' | 'manual' | 'selected'>(value.trim() ? 'selected' : 'saved');
  const [choices, setChoices] = useState(provided ?? DEFAULT_FUEL_WORK_CHOICES);
  const [revision, setRevision] = useState<number | null>(null);
  const [editing, setEditing] = useState<FuelWorkChoice | null>(null);
  const [deleting, setDeleting] = useState<FuelWorkChoice | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const compact = dropdown && !guided;
  const compactRows = compact || guided;
  const panelRef = useRef<HTMLDivElement>(null);
  const [actionsFor, setActionsFor] = useState<string | null>(null);

  useEffect(() => {
    const chooser = chooserRef.current;
    const panel = panelRef.current;
    if (!compact || !chooser || !panel) return;
    // The form can scroll inside a clipped modal. Keep the menu in the top layer.
    panel.setAttribute('popover', 'manual');
    function position() {
      const trigger = summaryRef.current;
      if (!trigger || !panel || !chooser?.open) return;
      const rect = trigger.getBoundingClientRect();
      // Viewport coordinates already include the workspace zoom.
      const zoom = (panel as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
      const px = (distance: number) => distance / zoom + 'px';
      const above = rect.top - 14;
      const below = window.innerHeight - rect.bottom - 14;
      panel.style.width = px(rect.width);
      panel.style.left = px(rect.left);
      // Measure the full menu even when its list was shortened by a small viewport.
      panel.style.maxHeight = 'none';
      const up = below < panel.getBoundingClientRect().height && above > below;
      panel.style.maxHeight = px(Math.max(0, up ? above : below));
      panel.style.top = up ? 'auto' : px(rect.bottom + 6);
      panel.style.bottom = up ? px(window.innerHeight - rect.top + 6) : 'auto';
    }
    function reposition(event: Event) {
      if (event.target instanceof Node && panel?.contains(event.target)) return;
      position();
    }
    function dismiss(event: Event) {
      if (chooser?.open && !chooser.contains(event.target as Node)) chooser.open = false;
    }
    const observer = new ResizeObserver(position);
    function toggle() {
      if (!chooser || !panel) return;
      setActionsFor(null);
      if (chooser.open) {
        panel.showPopover?.();
        position();
        observer.observe(panel);
        observer.observe(chooser);
      } else {
        setEditing(null);
        setDeleting(null);
        panel.hidePopover?.();
        observer.disconnect();
      }
    }
    chooser.addEventListener('toggle', toggle);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', reposition, true);
    return () => {
      observer.disconnect();
      chooser.removeEventListener('toggle', toggle);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', reposition, true);
      panel.removeAttribute('popover');
    };
  }, [compact]);
  const headers = () => ({ 'Content-Type': 'application/json', 'x-aim4price-client-realm': appRealmForPath(window.location.pathname) ?? 'website' });
  useEffect(() => {
    if (provided) { setChoices(provided); return; }
    let active = true;
    fetch('/api/fuel/work-choices', { credentials: 'include', cache: 'no-store', headers: headers() })
      .then(async response => { if (!response.ok) throw new Error('Saved work choices could not be loaded. You can still type the activity.'); return response.json(); })
      .then(data => { if (active) { setChoices(data.choices); setRevision(data.revision); } })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [provided]);
  async function save(next: FuelWorkChoice[]) {
    if (busy || revision === null) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/fuel/work-choices', { method: 'PUT', credentials: 'include', headers: headers(), body: JSON.stringify({ choices: next, revision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save work choices.');
      const saved = editing && data.choices.find((choice: FuelWorkChoice) => choice.id === editing.id);
      if (saved && inlineEdit?.name === value) onChange(saved.name);
      if (saved && guided && !inlineEdit) { onChange(saved.name); switchMode('saved'); }
      if (guided && deleting?.name === value) switchMode('selected');
      setChoices(data.choices); setRevision(data.revision); setEditing(null); setDeleting(null); setName('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save work choices.'); }
    finally { setBusy(false); }
  }
  const savedChoices = new Map(choices.map(choice => [choice.id, choice]));
  // A renamed default keeps its ID. Don't reintroduce the original as a second tile.
  const visibleChoices = fuelActivityChoices(choices, asset).filter(choice =>
    !guided || !savedChoices.has(choice.id) || savedChoices.get(choice.id) === choice);
  const inlineEdit = compactRows && editing && savedChoices.has(editing.id) ? editing : null;
  const hideList = Boolean(deleting || (editing && !inlineEdit));
  function cancelEditor() {
    if (busy) return;
    setEditing(null);
    setDeleting(null);
    setError('');
    summaryRef.current?.focus();
  }
  function saveEditor() {
    if (!editing || name.trim().length < 2) return;
    const choice = { ...editing, name: name.trim() };
    void save(savedChoices.has(choice.id)
      ? choices.map(c => c.id === choice.id ? choice : c)
      : [...choices, choice]);
  }
  function handleNameKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    saveEditor();
  }
  const examples = fuelActivitySuggestions(asset).slice(0, 2).map(c => c.name.toLowerCase()).join(" or ");
  const editable = provided === undefined && revision !== null;
  const pencil = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14z" /></svg>;
  const guidedRef = useRef<HTMLDivElement>(null);
  const editTarget = useRef<string | null>(null);
  const savedMode = entryMode === 'saved' || (entryMode === 'selected' && visibleChoices.some(choice => choice.name === value));
  const manualAction = <button type="button" className={styles.manualAction} disabled={busy || !!inlineEdit} onClick={() => switchMode('manual')}>{pencil}Enter manually</button>;
  function switchMode(mode: typeof entryMode) {
    setActionsFor(null);
    setManaging(false);
    setEntryMode(mode);
  }
  useLayoutEffect(() => {
    const root = guidedRef.current;
    if (!root) return;
    if (entryMode === 'manual') {
      root.querySelector('input')?.select();
      return;
    }
    if (editing || deleting) {
      editTarget.current = (editing ?? deleting)?.id ?? null;
      return;
    }
    if (editTarget.current) {
      const tile = root.querySelector<HTMLButtonElement>(`button[data-activity-id="${CSS.escape(editTarget.current)}"]`);
      editTarget.current = null;
      (tile ?? manageRef.current ?? root).focus();
      return;
    }
    const selected = root.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (selected) selected.scrollIntoView({ block: 'nearest' });
    else if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
  }, [entryMode, savedMode, editing, deleting]);
  const addActivity = editable && <button type="button" className={styles.add} data-tooltip={guided ? undefined : 'Add activity'}
    disabled={busy || !!inlineEdit} onClick={() => {
      setActionsFor(null);
      setName('');
      setEditing({ id: crypto.randomUUID(), name: '', profile: fuelActivityProfile(asset) });
    }}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    <span>Add activity</span>
  </button>;
  const activityPanel = (
      <div ref={panelRef} className={compactRows ? styles.panel : undefined}>
        {!guided && <div className={styles.toolbar} hidden={hideList}>
          <strong>Saved activities</strong>
          {addActivity}
        </div>}
        <div className={styles.list} hidden={hideList} id={guided ? hintId : undefined}>
          {visibleChoices.map(choice => <div className={styles.row} key={savedChoices.get(choice.id) === choice ? choice.id : 'suggestion:' + choice.id}>
            {inlineEdit === choice ? <div className={styles.rename}>
              <input autoFocus aria-label="Work choice name" maxLength={120} value={name} disabled={busy}
                onChange={event => setName(event.target.value)} onKeyDown={handleNameKey} />
              <button type="button" aria-label="Save activity" disabled={busy || name.trim().length < 2} onClick={saveEditor}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7" /></svg>
              </button>
              <button type="button" aria-label="Cancel edit" disabled={busy} onClick={cancelEditor}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div> : <>
            <button type="button" disabled={!!inlineEdit} className={styles.select} title={compactRows ? choice.name : undefined}
              data-activity-id={guided ? choice.id : undefined} aria-pressed={guided ? value === choice.name : undefined} onClick={() => {
              onChange(choice.name);
              if (guided) switchMode('saved');
              else if (dropdown) {
                setManual(false);
                if (chooserRef.current) chooserRef.current.open = false;
                summaryRef.current?.focus();
              }
            }}>{guided ? <>
              <span aria-hidden="true" className={styles.radio}>{value === choice.name &&
                <svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7" /></svg>}
              </span>
              <span className={styles.choiceName}>{choice.name}</span>
            </> : choice.name}</button>
            {editable && savedChoices.get(choice.id) === choice ? <>
              {compact ? <button type="button" className={styles.more} aria-label={`Actions for ${choice.name}`}
                aria-expanded={actionsFor === choice.id} disabled={busy || !!inlineEdit}
                onClick={() => setActionsFor(actionsFor === choice.id ? null : choice.id)}>
                <span aria-hidden="true">⋮</span>
              </button> : null}
              {(guided ? managing : !compact || actionsFor === choice.id) && <>
                <button type="button" className={styles.edit} data-tooltip="Edit" disabled={busy || !!inlineEdit} aria-label={`Edit ${choice.name}`}
                  onClick={() => { setActionsFor(null); setEditing(choice); setDeleting(null); setName(choice.name); }}>{pencil}</button>
                <button type="button" className={styles.delete} data-tooltip="Delete" disabled={busy || !!inlineEdit} aria-label={`Delete ${choice.name}`}
                  onClick={() => { setActionsFor(null); setDeleting(choice); setEditing(null); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" /></svg>
                </button>
              </>}
            </> : null}
            </>}
          </div>)}
          {!visibleChoices.length ? <p>No saved work yet. Use manual entry to describe the activity.</p> : null}
          {guided && addActivity}
        </div>

        {editing && !inlineEdit && <div className={styles.editor}>
          <label className={styles.editorLabel}>
            <span>{savedChoices.has(editing.id) ? 'Edit activity' : 'Add activity'}</span>
            <input autoFocus placeholder="For example, Delivery" aria-label="Work choice name" maxLength={120}
              value={name} onChange={e => setName(e.target.value)} onKeyDown={guided ? handleNameKey : undefined} disabled={busy} />
          </label>
          <div className={styles.actions}>
            <button type="button" disabled={busy} onClick={cancelEditor}>Cancel</button>
            <button type="button" className={styles.save} disabled={busy || name.trim().length < 2} onClick={saveEditor}>{busy ? 'Saving…' : 'Save activity'}</button>
          </div>
        </div>}
        {deleting && <div className={styles.editor}>
          <p>Delete “{deleting.name}” from saved work? Existing fuel records stay unchanged.</p>
          <div className={styles.actions}>
            <button type="button" autoFocus={guided} disabled={busy} onClick={cancelEditor}>Cancel</button>
            <button type="button" className={styles.delete + ' appRedActionStrong'} disabled={busy} onClick={() => void save(choices.filter(c => c.id !== deleting.id))}>Delete</button>
          </div>
        </div>}
        {compact && !hideList ? <button disabled={!!inlineEdit} type="button" className={styles.manualToggle} onClick={() => {
          if (chooserRef.current) chooserRef.current.open = false;
          setManual(true);
        }}>Enter activity manually</button> : null}
        {compact && error ? <p className={styles.error} role="alert">{error}</p> : null}
      </div>
  );

  if (guided) {
    const isManual = entryMode === 'manual';
    const control = guidance?.field('activityText', '', { choice: !isManual });
    const activityProps = {
      ...control,
      'data-fuel-slip-field': 'activityText',
      'aria-invalid': invalid ?? control?.['aria-invalid'],
    };
    const change = <button type="button" className={styles.change} onClick={() => switchMode('saved')}>{pencil}Change</button>;
    const manageAction = savedMode && !hideList && editable && (managing || visibleChoices.some(choice => savedChoices.has(choice.id))) &&
      <button type="button" ref={manageRef} className={styles.manage} aria-expanded={managing} aria-controls={hintId}
        disabled={busy || !!inlineEdit} onClick={() => setManaging(!managing)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d="M10 2h4l.7 2.5 2.1.9 2.2-1.2 2.8 2.8-1.2 2.2.9 2.1L24 12v4l-2.5.7-.9 2.1 1.2 2.2-2.8 2.8-2.2-1.2-2.1.9L14 26h-4l-.7-2.5-2.1-.9L5 23.8 2.2 21l1.2-2.2-.9-2.1L0 16v-4l2.5-.7.9-2.1L2.2 7 5 4.2l2.2 1.2 2.1-.9z" transform="translate(2 .33) scale(.8333)" />
          <circle cx="12" cy="12" r="3.5" />
        </svg>
        {managing ? 'Done' : 'Manage activities'}
      </button>;
    return <div {...(!isManual && activityProps)} ref={guidedRef} tabIndex={-1}
      className={`${styles.field} ${styles.guidedField}`} onKeyDown={event => {
        if (event.key !== 'Escape' || (savedMode && !editing && !deleting && !managing)) return;
        event.stopPropagation();
        if (busy) return;
        if (editing || deleting) cancelEditor();
        else if (managing) { setManaging(false); manageRef.current?.focus(); }
        else switchMode('saved');
      }}>
      {manageAction && (toolbar ? createPortal(manageAction, toolbar) : manageAction)}
      {savedMode && activityPanel}
      {savedMode && !hideList && (footer ? createPortal(manualAction, footer) : manualAction)}
      {!savedMode && entryMode === 'selected' && <div className={styles.activityCard}>
        <span className={styles.check} aria-hidden="true">✓</span>
        <div role="status"><strong>{value}</strong><span>Activity selected</span></div>
        {change}
      </div>}
      {isManual && <div className={styles.activityCard}>
        <input {...activityProps} autoFocus aria-label="Work activity" value={value} maxLength={120}
          onChange={event => onChange(event.target.value)} placeholder="Describe the activity…" />
        {change}
      </div>}
      {savedMode && error && <p className={styles.error} role="alert">{error}</p>}
    </div>;
  }

  const activityControl = guidance?.field('activityText');
  return <div className={`${styles.field} ${dropdown ? styles.dropdownField : ''}`}>
    {!dropdown || manual ? <>
    <input {...activityControl} aria-label="Work activity" aria-describedby={activityControl?.['aria-describedby'] ?? hintId} aria-invalid={invalid ?? activityControl?.['aria-invalid']} data-fuel-slip-field="activityText" value={value} maxLength={120} onChange={event => onChange(event.target.value)} placeholder="Choose saved work or describe the job" autoFocus={autoFocus || (dropdown && manual)} />
    <p id={hintId} className={styles.hint}>Describe the work, for example: {examples}. Add the job or destination if useful.</p>
    </> : null}
    <details hidden={(compact && manual)} ref={chooserRef} className={styles.choices} onKeyDown={event => { if (event.key === 'Escape' && chooserRef.current?.open) { event.stopPropagation(); if (inlineEdit) { cancelEditor(); return; } if (actionsFor) { setActionsFor(null); return; } chooserRef.current.open = false; summaryRef.current?.focus(); } }}>
      <summary ref={summaryRef} aria-label={dropdown ? 'Choose saved activity' : undefined} aria-invalid={dropdown && !manual ? invalid : undefined} data-fuel-slip-field={dropdown && !manual ? 'activityText' : undefined}>
        {dropdown ? <><span>{value || 'Choose an activity'}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></> : 'Saved Activities'}
      </summary>
      {activityPanel}
    </details>
    {compact && manual ? <button type="button" className={styles.manualToggle} onClick={() => {
      setManual(false);
      if (chooserRef.current) chooserRef.current.open = true;
      requestAnimationFrame(() => summaryRef.current?.focus());
    }}>Use saved activity</button> : null}
    {!compact && error ? <p className={styles.error} role="alert">{error}</p> : null}
  </div>;
}
