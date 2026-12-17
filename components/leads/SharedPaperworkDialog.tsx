'use client';

import {useEffect, useRef, useState} from 'react';
import type {LicenceSection} from '../licence-paperwork-overview';
import type {AccountingSection} from '../accounting-paperwork-overview';
import {useRouter} from 'next/navigation';
import InsuranceClaims,{useClaimHistory} from '../InsuranceClaims';
import {PaperworkPanel, SharedPaperworkFields} from '../AssetPaperworkFields';
import SharedPaperworkDocuments from '../documents/SharedPaperworkDocuments';
import {useLeadDialog} from './useLeadDialog';
import styles from '../../app/asset-register/page.module.css';
import layout from '../../app/asset-register/asset-update-refinements.module.css';
import {PaperworkHeaderContext} from '../asset-register/paperworkCardLayout';
import ui from '../AssetPaperworkFields.module.css';
import account from '../../app/account/page.module.css';

type Props = {
  claims?:{insurer:string;policy:string};
  title:string; subtitle?:string; assetId:string; endpoint:string;
  accounting?:{action:string;field?:string;scope?:string}; finance?:{action:string;field?:string};
  licenceDocumentCount?:number; canUploadDocuments:boolean; canDownload:boolean;
  shortcutField?:string;
  initialLicenceTopic?:LicenceSection; onLicenceStatus?:(status:string)=>void;
  initialAccountingTopic?:AccountingSection; accountingFlow?:readonly AccountingSection[];
  onDialogChange?:(open:boolean)=>void; onClose:(saved:boolean)=>void;
};

export default function SharedPaperworkDialog({shortcutField,claims,title,assetId,endpoint,finance,accounting,initialLicenceTopic,onLicenceStatus,initialAccountingTopic,accountingFlow,licenceDocumentCount=0,canUploadDocuments,canDownload,onDialogChange,onClose}:Props) {
  const router=useRouter();
  const history=useClaimHistory(undefined,claims ? endpoint+'/claims' : undefined);
  const exit = useRef<(()=>void)|null>(null);
  const saved = useRef(false);
  const [busy,setBusy] = useState(false);
  const [footer,setFooter] = useState<HTMLDivElement|null>(null);
  const [header,setHeader] = useState<HTMLDivElement|null>(null);
  const close = () => exit.current?.();
  const dialog = useLeadDialog(close,busy);
  useEffect(()=>{
    onDialogChange?.(true);
    return ()=>onDialogChange?.(false);
  },[onDialogChange]);

  const section = accounting ? 'accounting' : finance ? 'finance' : 'license';
  const name = claims ? 'insurance' : section==='license' ? 'licence' : section;
  const [documentCount,setDocumentCount] = useState(licenceDocumentCount);
  const licenceOverview = section==='license' ? {documents:documentCount,queuedDocuments:0,draft:false} : undefined;
  const documents = (canUploadDocuments || ((section==='license' || section==='accounting') && licenceDocumentCount>0)) && <SharedPaperworkDocuments section={section} assetId={assetId} assetTitle={title}
    endpoint={endpoint+'/documents'} specialist canView canUpload={canUploadDocuments} allowDownload={canDownload}
    onDocumentCount={setDocumentCount} onUploaded={()=>{saved.current=true;}}/>;
  return <div className={styles.modalOverlay} data-website-overlay data-account-asset-modal>
    <div className={styles.modalBackdrop} data-website-overlay onClick={close}/>
    <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={claims?'Claims history':'Update '+name+' details'}
      className={`${styles.modalCard} ${styles.assetFormModal} ${layout.pagedDialog} ${styles.managementAccountModal} ${account.modalTheme} ${styles.assetUpdateModal}`}>
      <div className={`${styles.modalHeader} ${styles.assetFormModalHeader} ${styles.manualWizardHeader} ${styles.assetFormModalChromeHeader}`}>
        <div className={styles.assetUpdateHeaderContent}><div className={styles.assetUpdateIdentity} data-claim-heading={claims ? true:undefined}>
          <h3>{title}</h3>
          <div ref={setHeader} className={ui.overviewHeader} data-paperwork-header>
            <h4 tabIndex={-1} className={ui.heading}>{name[0].toUpperCase()+name.slice(1)} paperwork</h4>
          </div>
        </div></div>
        <button type="button" className={`${account.modalCloseButton} ${account.passwordModalCloseButton}`}
          onClick={close} disabled={busy} aria-label={'Back to '+name+' management'} data-modal-close="true"><span aria-hidden="true">×</span></button>
      </div>
      <div className={`${styles.modalScrollBody} ${styles.manualStepScrollBody} ${layout.pagedBody}`}>
        <form className={`${styles.modalForm} ${styles.manualAssetForm} ${styles.manualStepForm}`} onSubmit={e=>e.preventDefault()}>
          <PaperworkHeaderContext.Provider value={header}>
          {claims ? <PaperworkPanel section="insurance"><InsuranceClaims source={history} footerHost={footer} closeRef={exit}
            back={()=>onClose(false)} insurer={claims.insurer} policy={claims.policy}/></PaperworkPanel> : <SharedPaperworkFields shortcutField={shortcutField} section={section} sharedRecord={{finance,accounting,endpoint:endpoint+'/role-paperwork?action='+encodeURIComponent(accounting?.action ?? finance?.action ?? 'licence'),
            setSaving:setBusy,returnToPaperwork:()=>onClose(saved.current),onPersisted:()=>{saved.current=true;if(accounting?.action==='accountingPaperwork')router.refresh();}}}
            accountingOverview={accounting?.action==='accountingPaperwork' ? {documents:documentCount,queuedDocuments:0} : undefined}
            initialLicenceTopic={initialLicenceTopic} onLicenceStatus={onLicenceStatus}
            initialAccountingTopic={initialAccountingTopic} accountingFlow={accountingFlow} licenceOverview={licenceOverview} documentControls={{[section]:documents}} exitRef={exit} isSavingAssetStatus={busy} footerHost={footer}/>}
          </PaperworkHeaderContext.Provider>
        </form>
      </div>
      <div className={styles.assetUpdateFooter}>
        {!claims && <span className={styles.assetUpdateSaveText} role="status">{busy ? 'Saving…' : saved.current ? '✓ Saved' : ''}</span>}
        <div ref={setFooter} style={claims?{marginInlineStart:'auto',width:'100%'}:undefined}/>
      </div>
    </section>
  </div>;
}
