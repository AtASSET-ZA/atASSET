'use client';
import {useRouter} from 'next/navigation';
import SharedAssetDocuments from '../leads/SharedAssetDocuments';
import SharedMarketPriceEditor from '../leads/SharedMarketPriceEditor';
import SharedAssetValueDialog from '../leads/SharedAssetValueDialog';
import registerActions from './RegisterActionButton.module.css';
import SharedMaintenanceMenu from '../leads/SharedMaintenanceMenu';
import AssetPartsModal from '../AssetPartsModal';
import ManageActionGrid from '../leads/ManageActionGrid';
import SharedAssetLocationDialog from '../leads/SharedAssetLocationDialog';
import SharedProblems from '../leads/SharedProblems';
import AssetActionIcon from './AssetActionIcon';
import { useEffect, useState } from 'react';
import {canUpdate,type PermissionSelection} from '../../lib/asset-permissions';
import type { ExternalLeadAccess } from '../../lib/external-lead-access';
import { EXTERNAL_SHARE_OPTIONS, type ExternalSharePermission, type ExternalSharePermissions } from '../../lib/external-share-permissions';
import type { LeadReport } from '../../lib/guest-leads';
import SharedAssetWorkDialog from '../leads/SharedAssetWorkDialog';
import SharedCostLabel from '../leads/SharedCostLabel';
import SharedAssetContributionDialog from '../leads/SharedAssetContributionDialog';
import SharedLiveReports from './SharedLiveReports';
import ExternalAccessRequests from './ExternalAccessRequests';
import LeadDocuments from './LeadDocuments';
import leadStyles from '../../app/leads/page.module.css';
import assetStyles from '../../app/asset-register/page.module.css';
import dialogStyles from '../AccountDialog.module.css';
import styles from './ExternalLeadActions.module.css';
export type ExternalLeadActionData = {
    token: string;
    permissions: ExternalSharePermissions;
    reports: LeadReport[];
    access: ExternalLeadAccess;
    reply?: {
        email: string;
        phone: string;
        name: string;
    };
};

import DealerMaintenanceReportModal from '../DealerMaintenanceReportModal';
import DealerCostOfOwnershipReportModal from '../DealerCostOfOwnershipReportModal';
import DealerMaintenanceScheduleModal from '../DealerMaintenanceScheduleModal';
import LeadActionDialog from '../leads/LeadActionDialog';
import LeadReportDialog from '../leads/LeadReportDialog';
import { createPortal } from '../WebsitePortal';
import SharedEnquiryAccess from '../SharedEnquiryAccess';
export default function ExternalLeadActions({ permissionSelection, dealerReadOnly, dealer, dealerFiles, token, permissions: suppliedPermissions, reports, access, assetTitle, assetId, serialNumber, replacementPrice, assetSubtitle = '', onDialogChange }: ExternalLeadActionData & {
  permissionSelection?:PermissionSelection; dealer?:boolean; dealerReadOnly?:boolean; dealerFiles?:{upload:boolean;download:boolean};
  assetSubtitle?: string; onDialogChange?: (open: boolean) => void;
  assetIndex: number; assetId?: string; assetTitle: string; serialNumber: string; replacementPrice: number | null;
}) {
  const router=useRouter();
  const endpoint=`/api/asset-share-links/${token}/assets/${assetId}`;
  const viewing=dealer && (permissionSelection || access!=='owner') && (dealerReadOnly || access==='read-only');
  const permissions: ExternalSharePermissions = viewing ? {
    reports:suppliedPermissions.reports,allReports:suppliedPermissions.allReports,
    loggedProblems:suppliedPermissions.loggedProblems,maintenanceReports:suppliedPermissions.maintenanceReports,
    costOfOwnership:suppliedPermissions.costOfOwnership,viewParts:suppliedPermissions.viewParts,
    replacementPrice:false,serialNumber:false,documents:false,
  } : !permissionSelection && access === 'owner' ? {...suppliedPermissions,viewParts:true,addParts:true,history:true,suggestValue:true,updateDetails:true,location:true,yearModel:true,usage:true,condition:true,addMaintenance:true,addPhotos:true,addCosts:true,serialNumber:true,replacementPrice:true,maintenanceSchedules:true,loggedProblems:true,maintenanceReports:true,costOfOwnership:true,directUpdates:true} : {...suppliedPermissions,history:false};
  if(permissionSelection) {
    permissions.reports=false;
    permissions.allReports=false;
  }
  const readProblems=permissionSelection && !permissions.loggedProblems && permissions.maintenanceReports;
  const showRecipientAccess = !permissionSelection && !dealer && access === 'owner';
  const [selectedAction, setAction] = useState<ExternalSharePermission | 'access' | 'history' | 'maintenance' | 'values' | null>(null);
  const action = selectedAction === 'access' && !showRecipientAccess ? null : selectedAction;
  const sharedAsset = assetId ? {token,assetId} : undefined;
  const canRead = ['active','read-only','owner'].includes(access);
  const canCorrect = !viewing && ['active','owner'].includes(access) && Boolean(assetId);
  const allowed = access === 'active' || access === 'owner' || (access === 'read-only' && ['reports','loggedProblems','maintenanceReports','costOfOwnership'].includes(action || ''));
  const [maintenanceMenuOpen, setMaintenanceMenuOpen] = useState(false);
  useEffect(() => { onDialogChange?.(action !== null); return () => onDialogChange?.(false); }, [action, onDialogChange]);
  const [maintenanceParent, setMaintenanceParent] = useState(false);
  const close = () => { if (action === 'maintenanceSchedules' && maintenanceParent) { setMaintenanceParent(false); setAction('addMaintenance'); } else if (maintenanceMenuOpen && action !== 'maintenance') setAction('maintenance'); else { setMaintenanceMenuOpen(false); setAction(null); } };
  const actionClassName = `${assetStyles.optionActionButton} ${assetStyles.ownerCommandAction}`;
  const prices=([
    ['suggestValue','Current value'],['replacementPrice','Replacement price'],['marketPrice','Realistic market value'],
  ] as const).filter(([key])=>permissions[key]);
  const title = action === 'access' ? 'Recipient access' : EXTERNAL_SHARE_OPTIONS.find(option => option.key === action)?.label || 'Manage enquiry';
  return <>
    <div className={assetStyles.optionsContent}>
      <ManageActionGrid dealer={dealer} className={`${assetStyles.optionsGrid} ${assetStyles.assetOptionsGrid} ${assetStyles.ownerCommandGrid} ${registerActions.menu}`}>
        {dealer && dealerFiles && canRead && assetId && <button type="button" data-manage-action="addDocuments" className={actionClassName} onClick={()=>setAction('addDocuments')}>
          <AssetActionIcon action="documents" className={assetStyles.buttonIcon}/><span><strong>Documents</strong><small>{dealerFiles.upload?'View and add asset documents.':'View shared documents.'}</small></span>
        </button>}
        {dealer && canCorrect && prices.length>0 && <button type="button" data-manage-action="suggestValue" className={actionClassName} onClick={()=>setAction('values')}>
          <AssetActionIcon action="suggestValue" className={assetStyles.buttonIcon}/><span><strong>Update values</strong><small>Review or suggest asset prices.</small></span>
        </button>}
        {readProblems && <button data-manage-action="loggedProblems" type="button" className={actionClassName} onClick={()=>setAction('loggedProblems')}>
          <AssetActionIcon action="loggedProblems" className={assetStyles.buttonIcon}/><span><strong>Logged problems</strong><small>Review recorded problems.</small></span>
        </button>}
        {EXTERNAL_SHARE_OPTIONS.filter(option => !['addDocuments','marketPrice','addMaintenance','maintenanceSchedules','updateDetails','yearModel','usage','condition','viewParts','addParts','suggestValue','serialNumber','replacementPrice'].includes(option.key) && permissions[option.key] && !(permissions.allReports && ['maintenanceReports','costOfOwnership'].includes(option.key)) && !(canCorrect && ['serialNumber','replacementPrice'].includes(option.key))).map(option => <button data-manage-action={option.key} key={option.key} type="button" className={actionClassName} onClick={() => setAction(option.key)}>
          <AssetActionIcon action={option.key} className={assetStyles.buttonIcon} />
          {option.key==='addCosts' ? <SharedCostLabel endpoint={endpoint+'/costs'}/> :
            <span><strong>{option.label}</strong><small>{option.description}</small></span>}
        </button>)}
        {(permissions.updateDetails||permissions.yearModel||permissions.usage||permissions.condition||permissions.serialNumber||(!permissionSelection && (permissions.suggestValue||permissions.replacementPrice)))&&<button data-manage-action="details" type="button" className={actionClassName} onClick={()=>setAction('yearModel')}><AssetActionIcon action="details" className={assetStyles.buttonIcon} /><span><strong>Update asset details</strong><small>{permissionSelection ? [permissions.usage && 'Usage and condition',permissions.serialNumber && 'Serial number'].filter(Boolean).join(' · ') : dealer?'Year, usage, condition and serial number.':'Details, finance, insurance and licensing.'}</small></span></button>}

        {showRecipientAccess && <button data-manage-action="access" type="button" className={actionClassName} onClick={() => setAction('access')}><AssetActionIcon action="access" className={assetStyles.buttonIcon} /><span><strong>Recipient access</strong><small>See who can view and update.</small></span></button>}
        {permissionSelection && !permissions.addMaintenance && !permissions.maintenanceSchedules && !permissions.maintenanceReports && (permissions.viewParts || permissions.addParts)
          ? <button data-manage-action="viewParts" type="button" className={actionClassName} onClick={()=>setAction('viewParts')}><AssetActionIcon action="viewParts" className={assetStyles.buttonIcon}/><span><strong>Parts</strong><small>{permissions.addParts ? 'View or update parts.' : 'View recorded parts.'}</small></span></button>
          : (permissions.addMaintenance || permissions.maintenanceSchedules || permissions.maintenanceReports || permissions.viewParts || permissions.addParts) && <button data-manage-action="maintenance" type="button" className={actionClassName} onClick={() => { setMaintenanceMenuOpen(true); setAction('maintenance'); }}><AssetActionIcon action="addMaintenance" className={assetStyles.buttonIcon}/><span><strong>Maintenance</strong><small>Add or review maintenance records.</small></span></button>}
      </ManageActionGrid>
    </div>
    {!dealerFiles && !EXTERNAL_SHARE_OPTIONS.some(option=>permissions[option.key]) && <p className={styles.hint}>The sender shared read-only asset details. No additional actions are enabled.</p>}
    {dealer && dealerFiles && action==='addDocuments' && assetId && canRead ?
      createPortal(<SharedAssetDocuments onDismiss={close} assetId={assetId} title={assetTitle} endpoint={endpoint+'/documents'}
        audience="Dealer" canView canDownload={dealerFiles.download} canAdd={dealerFiles.upload && canCorrect}/>,document.body)
    : dealer && canCorrect && action==='values' ? createPortal(<LeadActionDialog title="Update values" assetTitle={assetTitle} onClose={close}>
      <ManageActionGrid className={assetStyles.optionsGrid}>
        {prices.map(([key,label])=><button key={key} type="button" data-manage-action={key} className={actionClassName} onClick={()=>setAction(key)}>
          <AssetActionIcon action={key} className={assetStyles.buttonIcon}/><span><strong>{label}</strong></span>
        </button>)}
      </ManageActionGrid>
    </LeadActionDialog>,document.body)
    : dealer && canCorrect && action==='marketPrice' && permissions.marketPrice ? createPortal(
      <SharedMarketPriceEditor endpoint={endpoint+'/market-price'} assetTitle={assetTitle} onClose={close} onSaved={()=>router.refresh()}/>,document.body)
    : dealer && canCorrect && (action==='suggestValue'||action==='replacementPrice') && permissions[action] ? createPortal(
      <SharedAssetValueDialog endpoint={endpoint} assetTitle={assetTitle} field={action==='suggestValue'?'current':'replacement'} onClose={close} onSaved={()=>router.refresh()}/>,document.body)
    : action === 'maintenance' ? createPortal(<SharedMaintenanceMenu partsReadOnly={!permissions.addParts} title={assetTitle} description={assetSubtitle} onClose={close}
      scheduled={sharedAsset && canRead && (permissions.maintenanceSchedules || permissions.maintenanceReports) ? {
        accessId:sharedAsset.assetId,link:sharedAsset,selection:permissionSelection,onChanged:()=>router.refresh()
      }:undefined}
      onRecord={permissions.addMaintenance ? () => setAction('addMaintenance') : undefined}
      onParts={permissions.viewParts || permissions.addParts ? () => setAction('viewParts') : undefined}
      onSchedule={permissions.maintenanceSchedules ? () => setAction('maintenanceSchedules') : undefined}
    />, document.body) : action === 'viewParts' && canRead && assetId ? createPortal(<AssetPartsModal endpoint={`/api/asset-share-links/${token}/assets/${assetId}/parts`} assetTitle={assetTitle} assetSubtitle={assetSubtitle} onClose={close}/>,document.body) : action === 'location' && ['active','owner'].includes(access) && assetId ? createPortal(<SharedAssetLocationDialog endpoint={`/api/asset-share-links/${token}/assets/${assetId}`} assetTitle={assetTitle} onClose={close}/>,document.body) : action === 'loggedProblems' && canRead && assetId ? createPortal(<SharedProblems endpoint={`/api/asset-share-links/${token}/assets/${assetId}/problems`} assetTitle={assetTitle} canWrite={canCorrect && !!permissions.loggedProblems} onClose={close}/>,document.body) : (['serialNumber','replacementPrice','yearModel','usage','condition','addMaintenance','history'].includes(action||'') && (action==='history' ? canRead : ['active','owner'].includes(access)) && assetId) ? createPortal(<SharedAssetWorkDialog permissionSelection={permissionSelection} dealer={dealer} initialField={action==='serialNumber'?'serial':action==='replacementPrice'?'replacement':undefined} endpoint={`/api/asset-share-links/${token}/assets/${assetId}`} action={action==='addMaintenance'?'maintenance':action==='history'?'history':'details'} onSchedule={permissions.maintenanceSchedules ? () => { setMaintenanceParent(true); setAction('maintenanceSchedules'); } : undefined} assetTitle={assetTitle} onClose={close}/>,document.body) : (action === 'addPhotos' || action === 'addCosts') && ['active','owner'].includes(access) && assetId ? createPortal(<SharedAssetContributionDialog canUploadDocuments={canUpdate(permissionSelection,'documents')} kind={action === 'addPhotos' ? 'photos' : 'costs'} endpoint={`/api/asset-share-links/${token}/assets/${assetId}/${action === 'addPhotos' ? 'photos' : 'costs'}`} assetTitle={assetTitle} onClose={close}/>,document.body) : action === 'maintenanceReports' && canRead && sharedAsset ? createPortal(<DealerMaintenanceReportModal accessId={assetId!} externalShare={sharedAsset} onClose={close}/>,document.body) : action === 'costOfOwnership' && canRead && sharedAsset ? createPortal(<DealerCostOfOwnershipReportModal accessId={assetId!} externalShare={sharedAsset} assetTitle={assetTitle} assetMeta="Shared asset" onClose={close}/>,document.body) : action === 'maintenanceSchedules' && ['active','owner'].includes(access) && sharedAsset ? createPortal(<DealerMaintenanceScheduleModal accessId={assetId!} externalShare={sharedAsset} onClose={close} onAssetUpdated={()=>close()}/>,document.body) : action && createPortal(action === 'reports' && allowed && permissions.allReports && assetId ? <SharedLiveReports permissions={permissions} token={token} assetId={assetId} assetTitle={assetTitle} onClose={close}/> : action === 'reports' && allowed ? <LeadReportDialog title={assetTitle} description="Shared reports" onClose={close}>
      {reports.map(report => <a className={assetStyles.assetReportOptionButton} data-download-option="true" key={report.id} href={`/api/asset-share-links/${token}/reports/${report.id}`} target="_blank" rel="noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/></svg><span><strong>{report.label}</strong><small>Open shared report</small></span></a>)}
      {!reports.length && <p>No reports were attached.</p>}
    </LeadReportDialog> : <LeadActionDialog title={title} assetTitle={assetTitle} onClose={close} className={action === 'access' ? styles.accessModal : undefined}>
      {action === 'access' ? <ExternalAccessRequests token={token}/> : !allowed && access === 'read-only' ? <div className={styles.gate}><p>Verify your business to send documents or proposed updates.</p><a className={styles.primary} href={`/business?details=1&returnTo=${encodeURIComponent(`/asset-share/${token}?open=1`)}`}>Verify business</a></div> : !allowed ? <SharedEnquiryAccess returnTo={`/asset-share/${token}?open=1`} access={access} embedded/> : action === 'documents' ? <LeadDocuments embedded token={token} owner={access === 'owner'}/> : <p className={styles.hint}>{permissions.directUpdates ? 'The approved recipient can save this change directly to your live asset.' : 'The recipient sends proposed changes from this action. You review them in your asset register before the asset changes.'}</p>}
    </LeadActionDialog>, document.body)}
  </>;
}
