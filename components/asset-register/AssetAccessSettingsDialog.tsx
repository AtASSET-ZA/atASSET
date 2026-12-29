'use client';
import { createContext, useEffect, useId, useState, type Ref, type ReactNode } from 'react';
import { createPortal } from '../WebsitePortal';
import { useLeadDialog } from '../leads/useLeadDialog';
import ShareModalCloseButton from './ShareModalCloseButton';
import flow from './ShareFlowLayout.module.css';
import layout from './AssetAccessSettingsDialog.module.css';
import styles from '../../app/asset-register/page.module.css';

/** The same settings surface for inside sharing and asset links. */
export const TrackingTitleContext = createContext<((existing: boolean) => void) | null>(null);

export default function AssetAccessSettingsDialog({licensing,headerActionRef,title,assetTitle,onClose,children,footer,linkSettings=false,onViewOnly,onAllowUpdating,onChoosePermissions,viewDescription,subjectHeader=false,locationLayout=false,documentsLayout=false,compactLayout=false,guideLayout=false,shareLayout=linkSettings || guideLayout || subjectHeader,focusSelector='input',guideDescription,permissionsDescription='Choose what they can edit or download.'}: {
  licensing?:boolean;
  headerActionRef?:Ref<HTMLSpanElement>;
  title:string;assetTitle:ReactNode;onClose:()=>void;children:ReactNode;footer?:ReactNode;linkSettings?:boolean;onViewOnly?:()=>void;onAllowUpdating?:()=>void;onChoosePermissions?:()=>void;viewDescription?:string;subjectHeader?:boolean;locationLayout?:boolean;documentsLayout?:boolean;compactLayout?:boolean;guideLayout?:boolean;shareLayout?:boolean;focusSelector?:string;guideDescription?:string;permissionsDescription?:string;
}) {
  const useCards = Boolean(onAllowUpdating || onChoosePermissions);
  const [existingTracker, setExistingTracker] = useState(false);
  const displayTitle = existingTracker ? "Connect an existing tracker" : title;
  const titleId=useId();
  const hintId=useId();
  const [showGuide,setShowGuide]=useState(linkSettings);
  const dismiss=()=>onClose();
  const ref=useLeadDialog(dismiss);
  useEffect(()=>{ref.current?.querySelector<HTMLElement>(showGuide?'[data-access-start]':focusSelector)?.focus();},[showGuide,focusSelector,ref]);
  return createPortal(<div className={`${styles.modalOverlay} ${styles.subModalOverlay} ${styles.quoteTrackingSettingsOverlay}`} data-website-overlay data-page-scroll-lock>
    <div className={`${styles.modalBackdrop} ${layout.backdrop}`} data-website-overlay onClick={dismiss}/>
    <section ref={ref} tabIndex={-1} className={`${styles.modalCard} ${styles.pricingModal} ${styles.dealerTrackingModal} ${styles.quoteTrackingSettingsModal} ${layout.dialog} ${shareLayout ? flow.frame : ''} ${compactLayout && !showGuide ? layout.compactDialog : ''} ${documentsLayout ? layout.documentsDialog : ''} ${locationLayout ? `${styles.assetSettingsLocationModal} ${layout.locationDialog}` : ''} ${(showGuide || guideLayout) ? layout.guideDialog : ''} ${subjectHeader ? layout.subjectDialog : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} data-asset-access-mode={useCards || undefined} data-asset-link-dialog={linkSettings || guideLayout || undefined}>
      <div className={`${styles.modalHeader} ${styles.pricingModalHeader} ${styles.dealerTrackingHeader} ${layout.header} ${shareLayout ? flow.heading : ''}`}>
        <div className={styles.modalHeaderText}><h3 id={titleId}>{displayTitle}</h3><p>{assetTitle}</p></div>
        {headerActionRef && <span className={layout.headerAction} ref={headerActionRef}/>}
        <ShareModalCloseButton onClick={dismiss} aria-label={`Close ${displayTitle}`} />
      </div>
      <div className={`${styles.modalScrollBody} ${styles.pricingModalBody} ${styles.dealerTrackingBody} ${layout.body}`}>{showGuide ? <div className={layout.guideBody}>
        {guideDescription && <p className={layout.guideDescription}>{guideDescription}</p>}
        <div className={`${layout.accessChoices} ${useCards ? layout.linkCards : ''}`} data-access-choices>
          {onViewOnly && <button type="button" aria-label="View only" className={`${layout.accessChoice} ${layout.viewChoice}`} onClick={()=>{onViewOnly();setShowGuide(false);}}>
            <span className={layout.choiceIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></span>
            <span className={layout.choiceTitle}>View only</span>
            <span className={layout.choiceDescription}>{viewDescription ?? (onAllowUpdating ? 'They can view shared asset details.' : guideDescription ? 'View without editing.' : 'Share asset details for viewing.')}</span>
            {!useCards && <span aria-hidden="true" className={layout.choiceChevron} />}
          </button>}
          <button type="button" aria-label={onAllowUpdating ? "Allow updating" : "Choose permissions"} aria-describedby={guideDescription ? undefined : hintId} data-access-start className={`${layout.accessChoice} ${layout.permissionsChoice}`} onClick={onAllowUpdating ?? onChoosePermissions ?? (()=>setShowGuide(false))}>
            <span className={layout.choiceIcon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">{onAllowUpdating ? <path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15v5Z"/> : <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="9" cy="18" r="2" fill="currentColor"/></>}</svg></span>
            <span className={layout.choiceTitle}>{onAllowUpdating ? 'Allow updating' : 'Choose permissions'}</span>
            <span className={layout.choiceDescription}>{onAllowUpdating ? 'They can edit shared asset details.' : permissionsDescription}</span>
            {!useCards && <span aria-hidden="true" className={layout.choiceChevron} />}
            {!guideDescription && <span id={hintId} className={layout.signInHint}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>
              </svg>
              Recipient sign-in required.
            </span>}
          </button>
        </div>
      </div> : <TrackingTitleContext.Provider value={title === "Asset tracking" ? setExistingTracker : null}>{children}</TrackingTitleContext.Provider>}</div>
      {!showGuide && footer && <div className={layout.footer} data-access-footer>{footer}</div>}
    </section>
  </div>,document.body);
}
