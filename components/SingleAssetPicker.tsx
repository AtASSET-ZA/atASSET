'use client';

import { useId, useState } from 'react';
import { useLeadDialog } from './leads/useLeadDialog';
import AssetPickerDetail from './AssetPickerDetail';
import AssetSerialNumber from './AssetSerialNumber';
import picker from './AssetPicker.module.css';
import styles from '../app/documents/page.module.css';

type Choice = {
  id: string;
  title: string;
  detail?: string;
  serialNumber?: string;
  registrationNumber?: string;
  client: string;
};

export default function SingleAssetPicker<T extends Choice>({ assets, subtitle, heading = 'Choose asset', matches, loading, busy, error, initialId, onNext, onBack, onClose }: {
  assets: T[];
  subtitle: string;
  heading?: string;
  matches?: (asset: T, query: string) => boolean;
  loading?: boolean;
  busy?: boolean;
  error?: string;
  initialId?: string;
  onNext: (asset: T) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useLeadDialog(onClose);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(initialId);
  const query = search.trim().toLowerCase();
  const visible = assets.filter(a => matches?.(a, query) || [a.title, a.detail, a.serialNumber, a.registrationNumber, a.client]
    .some(value => value?.toLowerCase().includes(query)));
  const choice = visible.find(a => a.id === selected);
  return (
    <div className={styles.uploadHost} data-document-flow="upload">
      <div className={`${styles.modalBackdrop} ${styles.assetPickerBackdrop}`} data-website-overlay
        onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section ref={dialog} className={`${styles.assetSelectionModal} ${picker.modal}`} role="dialog"
          data-asset-choice-modal="true" aria-modal="true" aria-labelledby={titleId}>
          <header className={styles.assetSelectionHeader} data-asset-choice-header="true">
            <div><h2 id={titleId}>{heading}</h2><p>{subtitle}</p></div>
            <button type="button" aria-label="Close asset chooser" data-modal-close="true" onClick={onClose}>×</button>
          </header>
          <div className={styles.assetSelectionBody} data-asset-choice-surface="true">
            <div className={styles.assetSelectionToolbar} data-asset-choice-toolbar="true">
              <input autoFocus className={styles.assetSelectionSearch} type="search" aria-label="Search assets"
                placeholder="Search assets..." value={search} disabled={busy} onChange={event => setSearch(event.target.value)} />
              <div className={styles.assetSelectionToolbarActions}>
                <button type="button" className={styles.cancelButton} disabled={busy} onClick={() => setSearch('')}>Clear</button>
              </div>
            </div>
            <div className={styles.assetSelectionList} data-asset-choice-list="true">
              {error && <p role="alert" className={styles.assetSelectionEmpty}>{error}</p>}
              {loading ? <p role="status">Loading assets…</p> : visible.map(asset => {
                const checked = asset.id === selected;
                return (
                  <label key={asset.id} data-asset-choice-row="true" data-asset-choice-selected={checked || undefined}
                    className={`${styles.assetSelectionRow} ${checked ? styles.assetSelectionRowSelected : ''}`}>
                    <input type="radio" name={titleId} checked={checked} disabled={busy} onChange={() => setSelected(asset.id)} />
                    <span className={styles.assetSelectionCopy} data-asset-choice-copy="true">
                      <strong>{asset.title}</strong>
                      {asset.detail && <small data-asset-choice-meta="true">{asset.detail}</small>}
                      <AssetPickerDetail>{[asset.client, asset.registrationNumber].filter(Boolean).join(' · ')}</AssetPickerDetail>
                      <AssetSerialNumber value={asset.serialNumber} />
                    </span>
                    <span className={styles.assetSelectionValue} data-asset-choice-value="true">
                      <span className={`${picker.select} ${picker.multi}`}>
                        <i aria-hidden="true">{checked ? '✓' : ''}</i><strong>{checked ? 'Selected' : 'Select'}</strong>
                      </span>
                    </span>
                  </label>
                );
              })}
              {!error && !loading && !visible.length && <p className={styles.assetSelectionEmpty}>
                {query ? 'No matching assets.' : 'No eligible assets available.'}
              </p>}
            </div>
          </div>
          <footer className={styles.assetSelectionFooter} data-asset-choice-footer="true">
            <span role="status">{choice ? '1 asset selected' : 'Select one asset'}</span>
            <button type="button" className={styles.cancelButton} onClick={onBack}>Back</button>
            <button type="button" data-document-next data-asset-choice-action="primary" className={styles.uploadButton}
              disabled={!choice || busy || loading} onClick={() => choice && onNext(choice)}>{busy ? 'Opening…' : 'Next'}</button>
          </footer>
        </section>
      </div>
    </div>
  );
}
