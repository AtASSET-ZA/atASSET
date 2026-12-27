'use client';

import { useId, type Ref } from 'react';
import WholeRowGrid from '../../components/WholeRowGrid';
import umbrellaStyles from '../../components/asset-register/AssetGroupManagerModal.module.css';
import registerStyles from '../asset-register/page.module.css';
import styles from './page.module.css';
import accountStyles from '../account/page.module.css';

export default function FuelManageMenu({ dialogRef, subtitle, movement, review, dismiss, close, edit, remove }: {
  dialogRef: Ref<HTMLElement>;
  subtitle: string;
  movement?: boolean;
  review?: boolean;
  dismiss: () => void;
  close: () => void;
  edit: () => void;
  remove: () => void;
}) {
  const titleId = useId();
  const noun = movement ? 'fuel movement' : 'fuel slip';
  return (
    <div className={`${styles.fuelSlipSubModalBackdrop} ${styles.accountFuelBackdrop} ${styles.slipManageBackdrop}`} data-website-overlay onClick={dismiss}>
      <section className={`${umbrellaStyles.accountModal} ${accountStyles.modalTheme} ${registerStyles.umbrellaAccountModal} ${registerStyles.optionsModal} ${umbrellaStyles.manageModal} ${umbrellaStyles.manageTypography}`} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <header className={`${registerStyles.modalHeader} ${registerStyles.optionsModalHeader} ${umbrellaStyles.manageHeader}`}>
          <div className={registerStyles.modalHeaderText}><h2 id={titleId}>Manage {noun}</h2><p>{subtitle}</p></div>
          <button type="button" className={`${accountStyles.modalCloseButton} ${accountStyles.passwordModalCloseButton}`} onClick={close} aria-label={'Close manage '+noun} data-modal-close="true">×</button>
        </header>
        <div className={`${registerStyles.modalScrollBody} ${registerStyles.optionsScrollBody} ${umbrellaStyles.manageMenuBody}`}>
          <div className={`${registerStyles.optionsContent} ${umbrellaStyles.manageMenuContent}`}>
            <WholeRowGrid className={`${registerStyles.optionsGrid} ${registerStyles.assetOptionsGrid} ${umbrellaStyles.manageMenuGrid} ${umbrellaStyles.softActions}`}>
          <button type="button" data-action-tone="edit" className={`${registerStyles.optionActionButton} ${registerStyles.optionFeaturedButton} ${umbrellaStyles.manageMenuAction}`} onClick={edit}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuEditIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m16 3 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z" /></svg></i>
            <span><strong>{review ? 'Review / complete' : 'Edit'}</strong><small className={umbrellaStyles.menuOptionSubtitle}>Check and update {movement ? 'movement' : 'slip'} details.</small></span>
          </button>
          <button type="button" data-action-tone="danger" className={`${registerStyles.optionActionButton} ${registerStyles.optionDangerButton} ${umbrellaStyles.manageMenuAction}`} onClick={remove}>
            <i className={`${umbrellaStyles.manageMenuIconTile} ${umbrellaStyles.manageMenuRemoveIcon}`} aria-hidden="true"><svg className={umbrellaStyles.manageMenuIconGlyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg></i>
            <span><strong>{movement ? 'Delete' : 'Void'}</strong><small className={umbrellaStyles.menuOptionSubtitle}>{movement ? 'Delete this fuel movement.' : 'Void this fuel slip.'}</small></span>
          </button>
            </WholeRowGrid>
          </div>
        </div>
      </section>
    </div>
  );
}
