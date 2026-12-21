'use client';

import {useState} from 'react';
import {PinSettings,PinIcon} from './ScopedPin';
import accountStyles from '../app/account/page.module.css';
import QrCodePreview from './QrCodePreview';
import styles from './AssetQrDialog.module.css';

type AssetQrDialogProps = {
  assetId?: string;
  titleId: string;
  title: string;
  kind: 'asset' | 'tank';
  value: string | null;
  copied: boolean;
  onClose: () => void;
  onPrint: () => void;
  onDownload: () => void;
  onCopy: () => void;
};

export default function AssetQrDialog({
  assetId, titleId, title, kind, value, copied, onClose, onPrint, onDownload, onCopy,
}: AssetQrDialogProps) {
  const [editing,setEditing]=useState(false);
  return (
    <div className={`${styles.dialog} ${accountStyles.modalTheme}`} role="dialog" aria-modal="true"
      aria-labelledby={titleId} aria-describedby={`${titleId}-description`}>
      <div className={styles.header}>
        <div>
          <h3 id={titleId}>{title}</h3>
          <p id={`${titleId}-description`}>{kind === 'tank'
            ? 'Scan to access this tank. Fuel PIN required.'
            : 'Scan to access this asset. General or asset PIN required.'}</p>
        </div>
        <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`}
          onClick={onClose} aria-label="Close QR code" data-modal-close="true">
          <span aria-hidden="true">×</span>
        </button>
      </div>
      {editing && assetId ? <PinSettings kind="asset" id={assetId} back={()=>setEditing(false)}/> : <div className={styles.body}>
        <div className={styles.preview}>
          <QrCodePreview branded value={value} label={`QR code for ${title}`} />
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.print} onClick={onPrint} disabled={!value}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM6 11h1" />
            </svg>
            <span>Print QR label</span>
          </button>
          <button type="button" onClick={onDownload} disabled={!value}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3v12m-6-6 6 6 6-6M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" />
            </svg>
            <span>Download QR</span>
          </button>
          <button type="button" onClick={onCopy} disabled={!value}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
            </svg>
            <span aria-live="polite">{copied ? 'Copied' : 'Copy scan link'}</span>
          </button>
          {assetId && kind==='asset' && <button type="button" onClick={()=>setEditing(true)}><PinIcon/><span>Manage asset PIN</span></button>}
        </div>
      </div>}
    </div>
  );
}
