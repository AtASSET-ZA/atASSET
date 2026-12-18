'use client';
import { useLeadDialog } from './useLeadDialog';
import { useId, type ReactNode } from 'react';
import styles from '../DealerAssetCorrectionEditor.module.css';
import dialogStyles from '../AccountDialog.module.css';

export default function LeadActionDialog({title, beforeTitle, titleIcon, headerActions, assetTitle, assetSubtitle, onClose, busy = false, children, footer, progress, compactConfirmation = false, closeLabel = 'Close action form', className = ''}: {
  title: string; beforeTitle?: ReactNode; titleIcon?: ReactNode; headerActions?: ReactNode; assetTitle: string; assetSubtitle?: string; onClose: () => void; busy?: boolean; children: ReactNode; footer?: ReactNode; progress?: ReactNode; compactConfirmation?: boolean; closeLabel?: string; className?: string;
}) {
  const titleId = useId();
  const dialogRef = useLeadDialog(onClose, busy);
  return <div className={styles.overlay} data-website-overlay role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section ref={dialogRef} tabIndex={-1} className={`${styles.modal} ${dialogStyles.surface} ${compactConfirmation ? dialogStyles.confirmation : ''} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={compactConfirmation ? titleId+'-description' : undefined}>
      <header className={`${styles.modalHeader} ${dialogStyles.header}`}>
        {beforeTitle}
        <div className={styles.modalTitleGroup}><div className={styles.modalHeaderCopy}><h2 id={titleId}>{titleIcon}{title}</h2><p id={compactConfirmation ? titleId+'-description' : undefined}>{assetTitle}</p>{assetSubtitle ? <p>{assetSubtitle}</p> : null}</div></div>
        {headerActions}
        <button type="button" className={`${styles.closeButton} ${dialogStyles.close}`} onClick={onClose} disabled={busy} aria-label={closeLabel} data-modal-close="true">×</button>
        {progress}
      </header>
      {(!compactConfirmation || children) && <div className={`${styles.modalBody} ${dialogStyles.body}`}>{children}</div>}
      {footer && <footer className={`${styles.modalFooter} ${dialogStyles.footer}`}>{footer}</footer>}
    </section>
  </div>;
}
