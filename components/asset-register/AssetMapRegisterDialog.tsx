'use client';

import CreateAssetRegisterModal, { type RegisterDetailsDraft } from './CreateAssetRegisterModal';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from '../WebsitePortal';
import { useLeadDialog } from '../leads/useLeadDialog';
import ShareModalCloseButton from './ShareModalCloseButton';
import register from '../../app/asset-register/page.module.css';
import styles from './AssetMapRegisterDialog.module.css';

type Props = {
  options: { id: string; label: string; total: number; count: number }[];
  selectedId: string;
  onCreated?: () => void;
  onSelect: (id: string) => void;
  onClose: () => void;
};

export default function AssetMapRegisterDialog({ options, selectedId, onSelect, onClose, onCreated }: Props) {
  const [draft, setDraft] = useState<RegisterDetailsDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function dismissForm() {
    if (!busy) { setDraft(null); setError(''); }
  }
  async function createRegister() {
    if (!onCreated || !draft || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/asset-registers', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok || !data?.ok || !data.register) throw new Error(data?.error || 'Could not create register.');
      setDraft(null);
      setSearch('');
      onCreated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create register.');
    } finally { setBusy(false); }
  }
  const [search, setSearch] = useState('');
  const titleId = useId();
  const ref = useLeadDialog(onClose);
  const searchRef = useRef<HTMLInputElement>(null);
  const visible = options.filter(option => option.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  const creating = draft !== null;
  useEffect(() => {
    if (creating) return;
    // The website portal mounts its host after commit.
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [creating]);

  if (draft) return createPortal(<CreateAssetRegisterModal draft={draft} onChange={setDraft}
    onSubmit={event=>{event.preventDefault();void createRegister();}} onBack={dismissForm}
    onClose={dismissForm} busy={busy} error={error} />, document.body);

  return createPortal(
    <div className={styles.overlay} data-website-overlay data-page-scroll-lock>
      <div className={styles.backdrop} onClick={onClose} />
      <section id="asset-map-register-dialog" ref={ref} tabIndex={-1} className={styles.dialog}
        role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className={styles.header}>
          <div><h2 id={titleId}>Choose asset register</h2><p>Which assets would you like to see on the map?</p></div>
          <ShareModalCloseButton onClick={onClose} aria-label="Close asset register picker" />
        </header>
        <div className={styles.searchRow}>
        <label className={register.changeRegisterSearchWrap}>
          <svg className={register.changeRegisterSearchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
          <input ref={searchRef} type="search" aria-label="Search asset registers" placeholder="Search asset registers..." value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        {onCreated && <button type="button" className={styles.add} onClick={()=>setDraft({
          businessName:'', email:'', phone:'', addressLine1:'', includeInCombinedTotals:true,
        })}>+ Add Register</button>}
        </div>
        <div className={`${register.changeRegisterList} ${styles.list}`} aria-label="Asset registers">
          {visible.map(option => <button key={option.id} type="button"
            className={styles.row} aria-pressed={option.id === selectedId} onClick={() => onSelect(option.id)}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M2 20V4h7l3 3h10v13z"/></svg>
            <span><strong>{option.label}</strong><small>{option.total.toLocaleString('en-ZA')} {option.total === 1 ? 'asset' : 'assets'}</small></span>
            <strong className={styles.mapped}>{option.count.toLocaleString('en-ZA')} mapped {option.count === 1 ? 'asset' : 'assets'}</strong>
            <span aria-hidden="true" className={styles.tick}>{option.id === selectedId && '✓'}</span>
          </button>)}
          {!visible.length && <div className={register.changeRegisterEmptyState}><strong>No asset registers match your search.</strong><button type="button" className={styles.clear} onClick={() => setSearch('')}>Clear search</button></div>}
        </div>
      </section>
    </div>, document.body,
  );
}
