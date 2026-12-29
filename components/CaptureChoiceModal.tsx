'use client';

import WholeRowGrid from './WholeRowGrid';
import { useId } from 'react';
import { useLeadDialog } from './leads/useLeadDialog';
import choice from '../app/maintenance/page.module.css';
import account from '../app/account/page.module.css';
import dialog from './MaintenanceDialog.module.css';
import styles from './CaptureChoiceModal.module.css';

type Props = {
  kind: 'cost' | 'slip';
  title: string;
  subtitle: string;
  onManual: () => void;
  onUpload: () => void;
  onBulk?: () => void;
  accountingTitle?: string;
  onAccounting?: () => void;
  onBack?: () => void;
  choicesClassName?: string;
  backLabel?: string;
  onClose: () => void;
  onCancel: () => void;
};

function CaptureIcon({ type }: { type: 'manual' | 'accounting' | 'upload' | 'bulk' }) {
  return <span className={choice.maintenanceChoiceIcon}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {type === 'manual' ? <>
        <path d="M10 21H4V3l2 1.5L8 3l2 1.5L12 3l2 1.5L16 3v6M7 9h6M7 13h3" />
        <path d="m12 18 7-7 2 2-7 7-3 1zM17 13l2 2" />
      </> : type === 'accounting' ? <>
        <path d="M2.5 10a9.7 9.7 0 0 1 17.7-3M20.5 2.8V7h-4.2M21.5 14a9.7 9.7 0 0 1-17.7 3M3.5 21.2V17h4.2" />
        <path d="M9.6 16V8h2.9a2.25 2.25 0 0 1 0 4.5H9.6m2.8 0 2.5 3.5" />
      </> : type === 'bulk' ? <path d="M3 3h18v18H3z M3 9h18M3 15h18M9 3v18" /> : <path d="M7 18H6a5 5 0 0 1-.6-10A7 7 0 0 1 19 10a4 4 0 0 1-1 8h-1m-5 3V11m-4 4 4-4 4 4" />}
    </svg>
  </span>;
}

export default function CaptureChoiceModal({ kind, title, subtitle, onManual, onBulk, accountingTitle, onAccounting, onUpload, onBack, choicesClassName, backLabel = 'Back', onClose, onCancel }: Props) {
  const titleId = useId();
  const modal = useLeadDialog(onClose);
  const cost = kind === 'cost';
  return (
    <div className={`${choice.page} ${choice.modalBackdrop} ${choice.maintenanceChoiceBackdrop}`}
      data-fuel-recording={cost ? undefined : true} data-website-overlay data-dialog-initial-focus style={{ zIndex: 26000 }}
      role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={node => { modal.current = node; }}>
      <section className={`${choice.formModal} ${choice.maintenanceStepModal} ${choice.schedulingDialog} ${styles.captureDialog}`}
        data-cost-choice-modal={cost ? 'true' : undefined} data-fuel-slip-choice-modal={cost ? undefined : 'add'}
        data-bulk-choices={onBulk && cost ? true : undefined} data-three-choices={(onAccounting && !onBulk) || (!cost && onBulk) ? 'true' : undefined}>
        <header className={choice.modalHeader}>
          <div><h2 id={titleId}>{title}</h2><p>{subtitle}</p></div>
          <button type="button" className={`${account.modalCloseButton} ${account.passwordModalCloseButton}`}
            onClick={onClose} aria-label={`Close ${title.toLowerCase()}`} data-modal-close="true"><span aria-hidden="true">×</span></button>
        </header>
        <div className={choice.modalDivider} />
        <div className={choice.maintenanceChoiceBody}>
          <WholeRowGrid className={`${choice.maintenanceChoiceGrid} ${styles.cards} ${choicesClassName ?? ''}`}>
            <button type="button" className={choice.maintenanceChoiceCard} data-tone="orange" onClick={onManual}>
              <CaptureIcon type="manual" />
              <strong>{cost ? 'Enter cost manually' : 'Enter slip manually'}</strong>
              <small>{cost ? 'Enter the supplier, date, VAT and work details.' : 'Enter the slip details yourself.'}</small>
            </button>
            {onAccounting && <button type="button" className={choice.maintenanceChoiceCard} data-tone="purple" onClick={onAccounting}>
              <CaptureIcon type="accounting" />
              <strong>{accountingTitle ?? 'Connect accounting'}</strong>
              <small>{accountingTitle === 'Review imported costs' ? 'Check costs awaiting approval.' : 'Review and import costs from your accounting software.'}</small>
            </button>}
            <button type="button" className={choice.maintenanceChoiceCard} data-tone="green" onClick={onUpload}>
              <CaptureIcon type="upload" />
              <strong>Automatic upload</strong>
              <small>{cost ? 'Upload a photo or PDF for capture within 24 hours.' : 'atASSET captures and allocates your slip within 24 hours.'}</small>
            </button>
            {onBulk && <button type="button" className={choice.maintenanceChoiceCard} data-tone="blue" onClick={onBulk}>
              <CaptureIcon type="bulk" />
              <strong>Bulk upload</strong>
              <small>{cost ? 'Enter multiple costs in a sheet or import CSV or Excel.' : 'Enter multiple slips in a sheet or import CSV or Excel.'}</small>
            </button>}
          </WholeRowGrid>
        </div>
        <footer className={choice.modalFooter}>
          {onBack && <button type="button" className={choice.secondaryButton} onClick={onBack}>{backLabel}</button>}
          <button type="button" className={dialog.cancelAction} onClick={onCancel}>Cancel</button>
        </footer>
      </section>
    </div>
  );
}
