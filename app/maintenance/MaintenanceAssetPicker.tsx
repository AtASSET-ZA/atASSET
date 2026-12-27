'use client';

import {useLeadDialog} from '../../components/leads/useLeadDialog';
import styles from './page.module.css';
import AssetChooseIcon from '../../components/AssetChooseIcon';
import AssetPickerDetail from '../../components/AssetPickerDetail';
import pickerStyles from '../../components/AssetPicker.module.css';
import AssetSerialNumber from '../../components/AssetSerialNumber';

export default function MaintenanceAssetPicker<T extends {id:string; title:string; meta?:string|null; serialNumber?:string|null}>({
  title, subtitle='Choose a saved asset.', empty='No saved assets found.', filteredAssets,
  pickerSearch, setPickerSearch, closeModal, selectAsset, detail,
}: {
  title:string; subtitle?:string; empty?:string; filteredAssets:readonly T[];
  pickerSearch:string; setPickerSearch:(query:string)=>void; closeModal:()=>void;
  selectAsset:(asset:T)=>void; detail:(asset:T)=>string;
}) {
  const dialog = useLeadDialog(closeModal);
  return (
    <div className={`${styles.modalBackdrop} ${pickerStyles.overlay}`} data-website-overlay>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="asset-picker-title" className={`${styles.assetModal} ${pickerStyles.modal}`} data-asset-choice-surface="true" data-asset-choice-modal="true">
        <header className={styles.modalHeader} data-asset-choice-header="true">
          <div>
            <h2 id="asset-picker-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className={styles.closeButton} type="button" onClick={closeModal} aria-label="Close asset picker" data-modal-close="true">
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className={styles.modalDivider} />
        <div className={styles.pickerToolbar} data-asset-choice-toolbar="true">
          <input
            value={pickerSearch}
            onChange={(event) => setPickerSearch(event.target.value)}
            placeholder="Search assets..."
            aria-label="Search saved assets"
          />
          <button className={styles.secondaryButton} type="button" onClick={() => setPickerSearch('')}>Clear</button>
        </div>
        <div className={styles.assetList} data-asset-choice-list="true">
          {filteredAssets.length ? (
            filteredAssets.map((asset) => (
              <button key={asset.id} className={styles.assetRow} type="button" onClick={() => selectAsset(asset)} data-asset-choice-row="true">
                <span className={styles.assetInfo} data-asset-choice-copy="true">
                  <strong>{asset.title}</strong>
                  {asset.meta && <small data-asset-choice-meta="true">{asset.meta}</small>}
                  <AssetPickerDetail>{detail(asset)}</AssetPickerDetail>
                  <AssetSerialNumber value={asset.serialNumber} />
                </span>
                <span className={styles.assetValue} data-asset-choice-value="true">
                  <AssetChooseIcon />
                </span>
              </button>
            ))
          ) : (
            <div className={styles.emptyState}>{empty}</div>
          )}
        </div>
      </section>
    </div>
  );
}
