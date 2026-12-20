"use client";
import { assetValueMethodLabel, assetDisplayFacts, assetDetailLine } from '../../lib/asset-display-details';
import { creditAction,CreditNotice } from '../BusinessCreditControls';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { SharedRegisterGroups } from '../../lib/shared-register-groups';
import type { PublicAssetShare } from "../../lib/asset-share-links";
import {useReceivedMember} from './ReceivedRegisterMember';
import {SummaryJumpContext,type SummaryJump} from './SummaryJump';
import SharedRegisterWorkspace, {SharedRegisterViewContext, type WorkspaceAsset} from './SharedRegisterWorkspace';
import type {SharedRegisterMessage} from '../../lib/shared-register-messages';
import {canView,canUpdate,type PermissionSelection} from '../../lib/asset-permissions';
import {sharedFactEditor,sharedReviewEditor,type FactEditor} from '../../lib/shared-fact-editor';
import type {AccountantIdentityFact} from '../../lib/accountant-card';
import AccountantAssetFacts from '../leads/AccountantAssetFacts';
import type {ReportRow} from '../../lib/register-audience-report';
import {hasSharedAssetView, type FinanceView} from '../../lib/finance-summary';
import FinanceAssetFacts, {type FinanceFactSection} from "../leads/FinanceAssetFacts";
import LicenceCardHeader from '../leads/LicenceCardHeader';
import LicenceAssetFacts from '../leads/LicenceAssetFacts';
import type {Audience} from '../../lib/register-paperwork';
import RoleAssetActions from '../RoleAssetActions';
import SharedAssetValueDialog from "../leads/SharedAssetValueDialog";

import InsuranceAssetFacts from '../leads/InsuranceAssetFacts';
import type {InsuranceCard} from '../../lib/shared-insurance-card';
import FinanceCardHeader from '../leads/FinanceCardHeader';
import FinanceViewButton, {ViewSwitcher} from '../leads/FinanceViewButton';
import SharedCardValue from "../leads/SharedCardValue";
import {pulseRegisterField} from './RegisterFieldPulse';
import SharedAssetWorkDialog from '../leads/SharedAssetWorkDialog';
import DealerMaintenanceReportModal from '../DealerMaintenanceReportModal';
import SharedProblems from "../leads/SharedProblems";
import ExternalLeadActions, { type ExternalLeadActionData } from "./ExternalLeadActions";
import LeadManageDialog from "../leads/LeadManageDialog";
import BusinessAcceptanceForm from "../business-network/BusinessAcceptanceForm";
import { createPortal } from "../WebsitePortal";
import sharedStyles from "../../app/leads/shared-assets.module.css";
import SharedAssetExport from "../leads/SharedAssetExport";
import SharedAssetSend from "./SharedAssetSend";
import LeadManageButton from "../leads/LeadManageButton";
import LeadAssetCard from "../leads/LeadAssetCard";
import { useOutsideCardDismiss } from "../leads/useOutsideCardDismiss";
import LeadAssetDetails from "../leads/LeadAssetDetails";
import SharedAssetDocuments from "../leads/SharedAssetDocuments";
import SharedAssetFacts, {factStatusMark as statusMark} from "../leads/SharedAssetFacts";
import {useRouter} from "next/navigation";
import LeadPhotoViewerModal from "../LeadPhotoViewerModal";
import assetStyles from "../../app/asset-register/page.module.css";
import workspaceStyles from "../WorkspacePrimitives.module.css";
import leadStyles from "../../app/leads/page.module.css";
import styles from "./SharedAssetCards.module.css";

const cardDate = new Intl.DateTimeFormat('en-ZA', {
  day:'numeric', month:'short', year:'numeric', timeZone:'Africa/Johannesburg',
});

// A combined register can remount the same card while a review is open.
const openedJumps = new WeakSet<SummaryJump>();

export type AudienceCardDetails = {
  filters?:{year:string;search:string};
  identity?:AccountantIdentityFact[];
  actions?: string[];
  accounting?: {row:ReportRow;identity:AccountantIdentityFact[];needsBooks:boolean;bookReminder?:string;classification:string;status:string};
  insurance?:InsuranceCard;
  finance?: {note?:string;facilities?:import('../../lib/finance-summary').FacilityBalance[];amounts:Record<string,number>;headline?:string;classification:string;status:string;identity?:AccountantIdentityFact[]};
  photoCategory?: string;
  editorSubtitle?: string;
  licenceDocumentCount?: number;
  summary: string;
  position?:string;
  pledge?:string;
  expandedSummary?:string;
  balanceAsAt?:string;
  gap?:{field:string;prompt:string;caption:string};
  value: string;
  valueLabel: string;
  date: string;
  facts: [string, string | number][];
};
export default function SharedAssetCards({
  share,
  request,
  actions,
  enquiry,
  example = false,
  senderName = "",
  allowBusinessDetails = false,
  groups, workspaceMessages, readOwner, dealerDetails, permissionSelection, roleAccess:suppliedAccess, guestReturnTo, creditToken, shareToken, initialAssetId, expandOnOpen, trackViews, audienceCards,
}: {
  example?: boolean;
  share: PublicAssetShare | null;
  request?: ReactNode;
  actions?: ReactNode;
  groups?: SharedRegisterGroups;
  workspaceMessages?: SharedRegisterMessage[];
  dealerDetails?:Record<string,Array<[string,string|number]>>;
  readOwner?: string;
  enquiry?: ExternalLeadActionData;
  senderName?: string;
  allowBusinessDetails?: boolean;
  audienceCards?: AudienceCardDetails[]; initialAssetId?: string; expandOnOpen?: boolean; trackViews?: boolean;
  permissionSelection?:PermissionSelection;
  roleAccess?:{financeExportVersions?:Record<string,string>;audience:Audience;canDownload:boolean;actions:string[];showFiles:boolean;contact?:string;readOnly?:boolean};
  guestReturnTo?: string; creditToken?: string; shareToken?: string;
}) {
  const member=useReceivedMember();
  const visible=(category:string)=>canView(permissionSelection,category);
  // General asset links use the same categories and actions as a dealer link.
  const roleAccess=permissionSelection && (!suppliedAccess || suppliedAccess.audience==='Owner')
    ? {...suppliedAccess,audience:'Dealer' as const,canDownload:false,
      actions:canUpdate(permissionSelection,'documents') && enquiry?.permissions.addDocuments ? ['upload'] : [],
      showFiles:visible('documents') && (suppliedAccess?.showFiles ?? true),
      readOnly:suppliedAccess?.readOnly || enquiry?.access==='read-only' || !permissionSelection.update.length}
    : suppliedAccess;
  const ownerAccess=!permissionSelection && enquiry?.access==='owner';
  const router=useRouter();
  const openAttempt = useRef(0);
  function availabilityUrl(assetId?: string, includeReports = false) {
    if (!shareToken || !assetId) return undefined;
    const query = new URLSearchParams({asset:assetId});
    if (permissionSelection) query.set('permissionView',JSON.stringify(permissionSelection.view));
    if (permissionSelection && roleAccess && includeReports) query.set('exportAudience',roleAccess.audience);
    if (includeReports && roleAccess?.audience==='Accountant') query.set('accountingExport','1');
    if (includeReports && roleAccess?.audience === 'Licence renewal partner') query.set('licenceExport','1');
    if (includeReports && roleAccess?.audience === 'Financier') query.set('financeExport',roleAccess.financeExportVersions?.[assetId] || 'unavailable');
    if (!permissionSelection && includeReports && enquiry?.permissions.reports) {
      for (const report of enquiry.reports) query.append('report', report.id);
    }
    return `/api/asset-share-links/${shareToken}/activity?${query}`;
  }
  async function openAsset(index: number, assetId?: string, onOpen?:()=>void, signal?:AbortSignal) {
    const attempt = ++openAttempt.current;
    const url = availabilityUrl(assetId);
    if (url && !await fetch(url, {method:'HEAD', cache:'no-store', signal}).then(r => r.ok).catch(() => false)) {
      if (!signal?.aborted) router.refresh();
      return;
    }
    if (attempt === openAttempt.current && !signal?.aborted) {
      onOpen?.();
      setOpened(index);
    }
  }
  const [creditError,setCreditError]=useState('');
  const manageBusy=useRef(false);
  const visit=useRef<{token:string;assetKey:string;requestId:string}|null>(null);
  const attempt=useRef<{assetKey:string;requestId:string}|null>(null);
  function closeVisit(){
    const current=visit.current;
    visit.current=null;attempt.current=null;
    if(current) void creditAction(current,'manage','close',current.requestId).catch(()=>{});
  }
  useEffect(()=>{
    window.addEventListener('pagehide',closeVisit);
    return ()=>{window.removeEventListener('pagehide',closeVisit);closeVisit();};
  },[creditToken]);
  const review = useRef<SummaryJump | null>(null);
  async function openManage(index:number,editor?:FactEditor,jump?:SummaryJump){
    function show(){
      if(jump?.signal?.aborted){closeVisit();return;}
      review.current=jump ?? null;
      setDirectEditor(editor);setManaged(index);
    }
    if(!creditToken){show();return;}
    if(manageBusy.current || visit.current)return;
    manageBusy.current=true;
    const assetKey=share?.assets[index]?.assetId||String(index);
    if(attempt.current?.assetKey!==assetKey)attempt.current={assetKey,requestId:crypto.randomUUID()};
    const current={token:creditToken,...attempt.current};
    try{
      await creditAction(current,'manage','complete',current.requestId);
      visit.current=current;show();
    }catch(e){setCreditError(e instanceof Error?e.message:'Could not open Manage.');}
    finally{manageBusy.current=false;}
  }
  const [manageSuspended, setManageSuspended] = useState(false);
  const [valueAsset,setValueAsset]=useState<{id:string;title:string}|null>(null);
  useEffect(()=>{
    if(roleAccess?.audience!=='Dealer')return;
    const refresh=()=>router.refresh();
    window.addEventListener('aim4price:problems-updated',refresh);
    return ()=>window.removeEventListener('aim4price:problems-updated',refresh);
  },[router,roleAccess?.audience]);
  const receivedView = useContext(SharedRegisterViewContext);
  const [directView, setDirectView] = useState<FinanceView>('finance');
  const registerView = member ? receivedView : directView;
  const [selectedView,setSelectedView]=useState<FinanceView>(registerView);
  useEffect(()=>setDirectView('finance'),[shareToken,roleAccess?.audience]);
  useEffect(()=>setSelectedView(registerView),[registerView,shareToken,roleAccess?.audience]);
  const [vatIncluded,setVatIncluded]=useState<Record<string,boolean>>({});
  const [opened, setOpened] = useState<number | null>(null);
  function closeCard() {
    ++openAttempt.current;
    setOpened(null);
  }
  const openedCardRef = useOutsideCardDismiss(opened !== null, closeCard);
  const [serviceJump,setServiceJump]=useState<SummaryJump>();
  useEffect(()=>{
    if (!serviceJump || serviceJump.signal?.aborted || opened===null) return;
    const row=openedCardRef.current?.querySelector<HTMLElement>('[data-dealer-service-alert]');
    if (row) {
      row.scrollIntoView({block:'nearest'});
      pulseRegisterField(row);
    }
    setServiceJump(undefined);
  },[serviceJump,opened,openedCardRef]);
  const [directEditor,setDirectEditor] = useState<FactEditor>();
  const [managed, setManaged] = useState<number | null>(null);
  const [photoIndexes, setPhotoIndexes] = useState<Record<number, number>>({});
  const [photoViewer, setPhotoViewer] = useState<{
    assetIndex: number;
    photoIndex: number;
  } | null>(null);
  const selectionKey=(share?.assets.map(asset=>asset.assetId||asset.title).join('|')||'')+(JSON.stringify(permissionSelection) || '');
  useEffect(()=>{
    closeVisit();
    review.current=null;
    ++openAttempt.current;
    setOpened(null);
    setManaged(null);
    setPhotoViewer(null);
    setDirectEditor(undefined);
    setValueAsset(null);
    return ()=>{++openAttempt.current;};
  },[selectionKey, initialAssetId, shareToken]);
  // Use the same live permission check as the View details button.
  useEffect(() => {
    if (!expandOnOpen || !initialAssetId || !shareToken) return;
    const index = share?.assets.findIndex(item => item.assetId === initialAssetId) ?? -1;
    if (index < 0) return;
    const controller = new AbortController();
    void openAsset(index, initialAssetId, undefined, controller.signal);
    return () => controller.abort();
  }, [expandOnOpen, selectionKey, initialAssetId, shareToken]);
  function handleSummaryJump(jump:SummaryJump) {
    if (!shareToken || !roleAccess || !share || jump.signal?.aborted || openedJumps.has(jump)) return;
    if ((member && member!==jump.assetId) || (initialAssetId && initialAssetId!==jump.assetId)) return;
    const index=share.assets.findIndex(item=>item.assetId===jump.assetId);
    const card=audienceCards?.[index];
    if (index<0 || (!card && roleAccess.audience!=='Dealer')) return;
    void openAsset(index,jump.assetId,()=>{
      if (openedJumps.has(jump)) return;
      openedJumps.add(jump);
      setSelectedView('finance');
      if (!card) {
        // The expanded card already shows maintenance and open problems for
        // readers. Resolve any shortcut against the current asset and grant.
        // A due service is an existing alert, not a request to create another schedule.
        if (jump.field==='Maintenance due' && visible('maintenance')) setServiceJump(jump);
        if (!enquiry || roleAccess.readOnly || !['active','owner'].includes(enquiry.access)) return;
        const permissions=enquiry.permissions;
        const rules=share.assets[index].fieldRules;
        const key=jump.field;
        let action:string|undefined;
        if (key==='Serial / VIN' && rules?.serial!==false && canUpdate(permissionSelection,'identity') && (ownerAccess || permissions.serialNumber)) action='serial';
        if (key==='Condition' && rules?.condition!==false && canUpdate(permissionSelection,'usage') && (ownerAccess || permissions.condition || permissions.updateDetails)) action='condition';
        if (key==='Year' && rules?.year!==false && !permissionSelection && (ownerAccess || permissions.yearModel || permissions.updateDetails)) action='year';
        if (key==='Unresolved problems' && canUpdate(permissionSelection,'maintenance') && (ownerAccess || permissions.loggedProblems)) action='loggedProblems';
        if (action) void openManage(index,{action},jump);
        return;
      }
      const editor=jump.field && sharedReviewEditor(roleAccess.audience,jump.field,card,permissionSelection,roleAccess.readOnly);
      if (editor) void openManage(index,editor,jump);
    },jump.signal);
  }
  const memberJump=useContext(SummaryJumpContext);
  useEffect(()=>{
    if (member && memberJump?.assetId===member) handleSummaryJump(memberJump);
  },[member,memberJump]);
  const viewedId = initialAssetId ?? (opened === null ? undefined : share?.assets[opened]?.assetId);
  useEffect(()=>{
    if (trackViews && viewedId && shareToken) {
      void fetch(`/api/asset-share-links/${shareToken}/activity?asset=${encodeURIComponent(viewedId)}`, {method:'POST', keepalive:true}).catch(()=>{});
    }
  },[trackViews,shareToken,viewedId]);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const photoTrigger = useRef<HTMLElement | null>(null);
  const panelPrefix = useId();
  const asset = managed == null ? null : share?.assets[managed];
  const managedDetails = asset && managed !== null ? audienceCards?.[managed]?.summary ?? assetDetailLine(assetDisplayFacts(asset)) : "";
  const viewedAsset = photoViewer
    ? share?.assets[photoViewer.assetIndex]
    : null;
  const dealerUpload=roleAccess?.audience==='Dealer' && canUpdate(permissionSelection,'documents') && roleAccess.actions.includes('upload') && !roleAccess.readOnly && enquiry?.access!=='read-only';
  const dealerFiles=roleAccess?.audience==='Dealer' && visible('documents') && (roleAccess.showFiles || dealerUpload)
    ? {upload:dealerUpload,download:roleAccess.canDownload} : undefined;
  const rows: WorkspaceAsset[] = share?.assets.flatMap((item,index) => {
    if (!share || (member && item.assetId!==member) || (initialAssetId && item.assetId !== initialAssetId)) return [];
    const audienceCard = audienceCards?.[index];
    const cardKey=(shareToken || panelPrefix)+':'+(item.assetId || index);
    const licensing = roleAccess?.audience==='Licence renewal partner' && !!audienceCard;
    const insurance=audienceCard?.insurance;
    const defaultVat=!licensing && roleAccess?.audience!=='Dealer';
    const included=vatIncluded[cardKey] ?? defaultVat;
    const toggleFinanceVat=()=>setVatIncluded(current=>({...current,[cardKey]:!(current[cardKey] ?? defaultVat)}));
    const finance = roleAccess?.audience==='Financier' && !!audienceCard;
    const accounting=audienceCard?.accounting;
    const dealer=roleAccess?.audience==='Dealer';
    const operational=dealer && item.assetId ? Object.fromEntries(dealerDetails?.[item.assetId] ?? []) : {};
    const maintenance=dealer && visible('maintenance') ? Number(operational['Maintenance due'] ?? 0) : 0;
    const problems=visible('maintenance') ? Number(operational['Unresolved problems'] ?? 0) : 0;
    const reminder=String(operational['Service reminder'] || '');
    const dealerNotice=[reminder,maintenance>0 && maintenance+' maintenance alert'+(maintenance===1?'':'s'),problems>0 && problems+' open problem'+(problems===1?'':'s')].filter(Boolean).join(' · ');
    const dealerFacts = dealer ? assetDisplayFacts(item).filter(fact=>visible('usage') || !['usage','condition'].includes(fact.key)) : [];
    const dealerSummary=dealer ? [...dealerFacts.filter(f=>f.key!=='year').map(f=>f.value),operational.Category].filter(Boolean).join(' · ') : '';
    const specialist=dealer ? 'Dealer' : licensing ? 'Licensing' : accounting ? 'Accounting' : insurance ? 'Insurance' : 'Finance';
    const assetActions=audienceCard?.actions ?? roleAccess?.actions ?? [];
    const viewingDealer=dealer && !ownerAccess && (roleAccess.readOnly || enquiry?.access==='read-only' || permissionSelection?.update.length===0);
    const canManage=viewingDealer ? !!(dealerFiles || (!permissionSelection && enquiry?.permissions.reports) || enquiry?.permissions.maintenanceReports ||
      enquiry?.permissions.loggedProblems || enquiry?.permissions.costOfOwnership || enquiry?.permissions.viewParts) : (!accounting && !licensing && !finance && !insurance) || assetActions.length>0;
    const canEdit=Boolean(shareToken && item.assetId && !roleAccess?.readOnly);
    const inlineTarget=canEdit && roleAccess && !dealer && !guestReturnTo ? {
      endpoint:`/api/asset-share-links/${shareToken}/assets/${item.assetId}/inline`,
      assetTitle:item.title, onSaved:()=>router.refresh(),
    } : undefined;
    const canUploadPhotos = canEdit && canUpdate(permissionSelection,'photos') && assetActions.includes('addPhotos');
    const showValues=Boolean(insurance && visible('valuation')) || visible(finance ? 'collateral' : insurance ? 'insured' : 'values');
    const assetViewAvailable=dealer || !!insurance || !!accounting || Boolean(audienceCard?.finance && hasSharedAssetView(audienceCard.facts,
      Boolean(audienceCard.finance.identity?.length || share.includesPhotos || item.photoUrls.length || canUploadPhotos || item.valueExVat!=null)));
    const financeView=opened===index && assetViewAvailable ? selectedView : 'finance';
    const assetMode=financeView==='asset';
    const specialistPhotoPanel = dealer || !!insurance || finance || licensing || assetMode || !!accounting;
    const editFact=(editor:FactEditor,button:HTMLButtonElement)=>{trigger.current=button;void openManage(index,editor);};
    const editBooks=accounting && !assetMode && canEdit && canUpdate(permissionSelection,'books') && Object.hasOwn(accounting.row,'Carrying amount') &&
      (assetActions.includes('books') || assetActions.includes('bookFigures'))
      ? (button:HTMLButtonElement)=>editFact({action:'accountingPaperwork',accountingTopic:'Value in your accounts',paperworkKey:'carrying'},button) : undefined;
    const bookReminder=accounting?.bookReminder;
    const isOpen = opened === index;
    const audienceFacts = (section?:FinanceFactSection) => {
      if (!audienceCard || !roleAccess) return null;
      const editorFor = shareToken && item.assetId && !roleAccess.readOnly
        ? (label:string,value:string|number)=>sharedFactEditor(roleAccess.audience,label,audienceCard.actions ?? roleAccess.actions,value,permissionSelection)
        : undefined;
      const onEdit = editFact;
      if (insurance && !section) return <InsuranceAssetFacts inlineTarget={inlineTarget} permissionSelection={permissionSelection} model={insurance} included={included} values={Object.fromEntries(audienceCard.facts)} editorFor={editorFor} onEdit={onEdit}/>;
      return section ? <FinanceAssetFacts inlineTarget={inlineTarget} showMakeModel={!!accounting} amounts={audienceCard.finance?.amounts ?? {}} included={included} identity={audienceCard.identity ?? audienceCard.finance?.identity} facts={finance ? audienceCard.facts : audienceCard.facts.filter(([key])=>['Serial / VIN','Registration','Engine number','Year','Usage','Condition'].includes(key))} section={section} editorFor={editorFor} onEdit={onEdit}/>
        : <LicenceAssetFacts inlineTarget={inlineTarget} editing={managed!==null} facts={audienceCard.facts} licence={roleAccess.audience==='Licence renewal partner'} editorFor={editorFor} onEdit={onEdit}/>;
    };
    const gap = finance ? audienceCard.gap : undefined;
    const gapEditor = gap && shareToken && item.assetId && !roleAccess?.readOnly
      ? sharedFactEditor('Financier',gap.field,audienceCard?.actions ?? roleAccess?.actions ?? [],gap.field==='Status' ? 'Unknown' : '',permissionSelection) : undefined;
    const balanceGap = gap?.field==='Outstanding balance excl. VAT';
    const gapAction = gap && gapEditor && <button type="button" className={balanceGap ? styles.inlineBalance : styles.financeGap}
      aria-label={balanceGap ? `${gap.caption}. ${gap.prompt}` : undefined}
      onClick={e=>{trigger.current=e.currentTarget;void openManage(index,gapEditor);}}>
      {balanceGap ? gap.caption : <><span aria-hidden="true">＋</span>{gap.prompt}</>}
    </button>;
    const details = audienceCard?.summary ?? assetDetailLine(assetDisplayFacts(item));
    const updated = item.updatedAtIso ? new Date(item.updatedAtIso) : undefined;
    const dated = updated && Number.isFinite(updated.getTime()) ? updated : new Date(share.createdAt);
    const showDetails = isOpen;
    const photoIndex = Math.min(photoIndexes[index] ?? 0, Math.max(0,item.photoUrls.length - 1));
    const canSetValue=canUpdate(permissionSelection,'values') && !!enquiry && !!item.assetId && (ownerAccess || (['active','owner'].includes(enquiry.access) && !roleAccess?.readOnly && enquiry.permissions.suggestValue));
    const changeValue=canSetValue ? ()=>setValueAsset({id:item.assetId!,title:item.title}) : undefined;
    const generalFacts=showDetails && !audienceCard && <SharedAssetFacts permissionSelection={permissionSelection} privatePaperwork={dealer}
      dealer={dealer && !assetMode ? {facts:operational, owner:share.senderName, sender:senderName,
        history:enquiry && item.assetId && ['owner','active','read-only'].includes(enquiry.access) && (ownerAccess||enquiry.permissions.maintenanceReports)
          ? button=>editFact({action:'maintenanceReports'},button) : undefined} : undefined}
      propertySize={item.propertySize} fieldRules={item.fieldRules} financeStatus={item.financeStatus} documentTarget={!roleAccess && item.assetId && enquiry && (ownerAccess || (enquiry.access === 'active' && enquiry.permissions.addDocuments)) ? {assetId:item.assetId,client:senderName || 'Client',canView:ownerAccess || enquiry.permissions.updateDetails} : undefined} vatIncluded={dealer ? included : !!vatIncluded[item.assetId||String(index)]} assetTitle={item.title} serial={item.serialNumber} year={item.yearModel} usage={item.usage} condition={item.condition} replacementPrice={item.replacementPriceExVat} marketAssessment={item.marketAssessment}
      statuses={{finance:statusMark(item.financeStatus),insurance:statusMark(item.insuranceStatus),license:statusMark(item.licenseStatus),location:statusMark(item.mapped===undefined?'unknown':item.mapped?'yes':'no')}}
      permissions={enquiry && (!dealer || !roleAccess?.readOnly || ownerAccess) && item.assetId && ['active','owner'].includes(enquiry.access) ? {
        serial:ownerAccess||enquiry.permissions.serialNumber,
        replacement:ownerAccess||enquiry.permissions.replacementPrice,
        market:ownerAccess||enquiry.permissions.marketPrice,
        year:ownerAccess||enquiry.permissions.updateDetails||enquiry.permissions.yearModel,
        usage:ownerAccess||enquiry.permissions.updateDetails||enquiry.permissions.usage,
        condition:ownerAccess||enquiry.permissions.updateDetails||enquiry.permissions.condition,
        finance:!dealer && (ownerAccess||enquiry.permissions.updateDetails),
        insurance:!dealer && (ownerAccess||enquiry.permissions.updateDetails),
        license:!dealer && (ownerAccess||enquiry.permissions.updateDetails),
        location:ownerAccess||enquiry.permissions.location,
      } : {}}
      endpoint={`/api/asset-share-links/${enquiry?.token}/assets/${item.assetId}`} sourceId={`${enquiry?.token}:${item.assetId}`} externalShare={enquiry && item.assetId ? {token:enquiry.token,assetId:item.assetId}:undefined} directUpdates={ownerAccess||enquiry?.permissions.directUpdates} onSaved={()=>router.refresh()}/>;
    const shareControl = <SharedAssetExport disabled={Boolean(roleAccess && !roleAccess.canDownload && !guestReturnTo)}
                    details={audienceCard?.facts.map(([label,value]) => `${label}: ${value}`).join('\n')} availabilityUrl={availabilityUrl(item.assetId, true)} creditTarget={creditToken?{token:creditToken,assetKey:item.assetId||String(index)}:undefined} signInReturnTo={guestReturnTo} title={item.title} photos={item.photoUrls} asset={item} attachments={!permissionSelection && enquiry && enquiry.permissions.reports && ['owner','active','read-only'].includes(enquiry.access) ? enquiry.reports.map(report => ({name:report.label, url:`/api/asset-share-links/${enquiry.token}/reports/${report.id}`})) : []}/>;
    function toggleDetails() {
      if (showDetails) closeCard();
      else void openAsset(index,item.assetId,()=>setSelectedView(registerView));
    }
    const cardActions = <>
      {showDetails && assetViewAvailable && <ViewSwitcher specialist={specialist} title={item.title} panelId={`${panelPrefix}-${index}`} view={financeView} onChoose={setSelectedView}/>}
      <div data-read-only={!canManage || undefined} className={`${assetStyles.assetHeaderActions} ${sharedStyles.registerActions}`}>
        {shareControl}
        {dealer || finance || licensing || insurance || accounting ? <FinanceViewButton title={item.title} panelId={`${panelPrefix}-${index}`} expanded={showDetails} onToggle={toggleDetails}/>
          : <button type="button"
          className={`${assetStyles.expandButton} ${assetStyles.cardViewDetailsButton} ${leadStyles.leadQuickActionButton}`}
          aria-expanded={showDetails} aria-controls={`${panelPrefix}-${index}`}
          onClick={toggleDetails}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"
            className={`${assetStyles.buttonIcon} ${assetStyles.assetDetailsChevron}`}>
            <path d={showDetails ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}/>
          </svg>
          <span>{showDetails ? 'Hide details' : 'View details'}</span>
        </button>}
        {canManage && <LeadManageButton
          label={`Manage ${item.title}`}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            void openManage(index);
          }}
        />}
      </div>
    </>;
    const card = (
      <article
        key={item.assetId || index}
        id={item.assetId ? `asset-${item.assetId}` : undefined}
        ref={isOpen ? openedCardRef : null}
        className={`${assetStyles.assetCardRow} ${sharedStyles.registerRow}`}
      >
        <LeadAssetCard registerLayout expanded={showDetails}
            header={dealer ? <FinanceCardHeader hideValue={!showValues} expanded={showDetails} register view={financeView} title={item.title}
                dealer={{label:assetValueMethodLabel(item.selectedMethod)+' value',onOpen:changeValue,
                  allowVat:item.replacementPriceExVat!=null || !!item.marketAssessment,owner:share.senderName,sender:senderName,
                  reminder,reading:dealerFacts.find(f=>f.key==='usage')?.value,next:operational['Next service'],serviceStatus:operational['Service status'],maintenance,problems}}
                classification={dealerSummary} status="" amounts={{}} included={included} onToggle={toggleFinanceVat}
                value={item.valueExVat} actions={cardActions} followUp={assetMode ? undefined : dealerNotice}/>
              : licensing && audienceCard ? <LicenceCardHeader showStatus={visible('licence')} expanded={showDetails} title={item.title} facts={audienceCard.facts} actions={cardActions}/>
              : audienceCard?.finance ? <FinanceCardHeader hideValue={assetMode && !showValues} expanded={showDetails} register view={financeView} included={included} onToggle={toggleFinanceVat} title={item.title} {...audienceCard.finance} position={audienceCard.position}
                  value={item.valueExVat} followUp={gapAction || gap?.caption} actions={cardActions}/>
              : insurance ? <FinanceCardHeader expanded={showDetails} register view={financeView} included={included} onToggle={toggleFinanceVat}
                  title={item.title} status={insurance.status} classification={insurance.classification} insurance={insurance}
                  amounts={{}} value={item.valueExVat} followUp={insurance.renewalLabel} actions={cardActions}/>
              : accounting && audienceCard ? <FinanceCardHeader hideValue={!visible(assetMode?'identity':'books')} expanded={showDetails} register view={financeView}
                  title={item.title} status={accounting.status} classification={accounting.classification}
                  amounts={{}} included={included} onToggle={toggleFinanceVat} value={null} actions={cardActions}
                  accounting={assetMode ? {
                    amount:item.serialNumber || accounting.identity.find(fact=>fact.icon==='serial')?.value || 'Not recorded',
                    caption:'Serial / VIN',
                  } : {
                    amount:audienceCard.value,
                    caption:[audienceCard.valueLabel,audienceCard.date].filter(Boolean).join(' · '),
                    edit:editBooks && {label:accounting.needsBooks ? 'Add net book value' : 'Edit net book value',onClick:editBooks},
                  }}
                  followUp={!assetMode && bookReminder && (editBooks
                    ? <button type="button" className={styles.inlineBalance} onClick={event=>editBooks(event.currentTarget)}>{bookReminder}</button>
                    : bookReminder)}/> : undefined}
            identity={
              <>
                <h2>{item.title}</h2>
                {details && <p>{details}</p>}
                {!audienceCard && <div className={assetStyles.assetMetaRow}>
                  <span className={assetStyles.assetValueMethodLabel}>
                    {assetValueMethodLabel(item.selectedMethod)} value
                  </span>
                  <span className={assetStyles.assetSavedDateLabel}>
                    {Number.isFinite(dated.getTime()) && `${updated === dated ? 'Updated' : 'Shared'} ${cardDate.format(dated)}`}
                  </span>
                </div>}
              </>
            }
            aside={
              <>
                {audienceCard ? <div className={assetStyles.valueBlock}>
                  <div className={assetStyles.assetValueVatText}>
                    {audienceCard.value && <><strong>{audienceCard.value}</strong><span>{audienceCard.valueLabel}</span></>}
                    {audienceCard.date && <span>{audienceCard.date}</span>}
                  </div>
                </div> : <SharedCardValue register onOpen={changeValue} value={item.valueExVat} included={!!vatIncluded[item.assetId||String(index)]} onToggle={()=>setVatIncluded(current=>({...current,[item.assetId||String(index)]:!current[item.assetId||String(index)]}))}/>}
                {cardActions}
              </>
            }
          >
            {showDetails && <LeadAssetDetails
              id={`${panelPrefix}-${index}`}
              title={item.title}
              photos={item.photoUrls}
              familyLabel={dealer ? String(operational.Category || 'Asset') : specialistPhotoPanel ? audienceCard?.photoCategory : undefined}
              ownerEmptyPhoto={specialistPhotoPanel}
              showPhotoCategory={specialistPhotoPanel && (!licensing || !!audienceCard?.photoCategory)}
              showGallery={visible('photos') && Boolean((licensing && financeView!=='asset') || share.includesPhotos || item.photoUrls.length || canUploadPhotos)}
              onUploadPhotos={(finance || licensing || accounting || insurance) && canUploadPhotos
                ? button => editFact({action:'addPhotos'}, button) : undefined}
              photoIndex={photoIndex}
              onPhotoIndexChange={(next) =>
                setPhotoIndexes((current) => ({
                  ...current,
                  [index]: next,
                }))
              }
              onOpenPhoto={(next) => {
                photoTrigger.current =
                  document.activeElement as HTMLElement;
                setPhotoViewer({
                  assetIndex: index,
                  photoIndex: next,
                });
              }}
              view={financeView}
              singlePanel={licensing}
              assetView={dealer ? generalFacts : (finance || insurance || accounting || assetMode) && audienceFacts("asset")}
              detailsLabel={licensing || assetViewAvailable ? specialist+" details" : undefined}
              details={accounting ? <AccountantAssetFacts inlineTarget={inlineTarget} permissionSelection={permissionSelection} row={accounting.row} actions={canEdit ? assetActions : []} onEdit={editFact}/> : audienceCard && roleAccess ? audienceFacts(finance ? "finance" : undefined) : <>
                {enquiry && item.assetId && visible('maintenance') && (enquiry.permissions.loggedProblems || ownerAccess || (permissionSelection && enquiry.permissions.maintenanceReports)) && ['owner','active','read-only'].includes(enquiry.access) && <SharedProblems endpoint={`/api/asset-share-links/${enquiry.token}/assets/${item.assetId}/problems`} assetTitle={item.title} notesOnly canWrite={ownerAccess || (['active','owner'].includes(enquiry.access) && Boolean(enquiry.permissions.loggedProblems) && canUpdate(permissionSelection,'maintenance') && !roleAccess?.readOnly)}/>}


                {generalFacts}
              </>}
            >
              {visible('documents') && roleAccess && shareToken && item.assetId && (accounting || (finance ? Boolean(audienceCard?.licenceDocumentCount || roleAccess.actions.includes('viewDocuments')) : licensing ? Boolean(audienceCard?.licenceDocumentCount) : insurance ? assetActions.includes('viewDocuments') : roleAccess.showFiles) || (dealer ? dealerUpload || roleAccess.showFiles : assetActions.includes('upload'))) && <SharedAssetDocuments key={shareToken+item.assetId}
                assetId={item.assetId} title={item.title} endpoint={`/api/asset-share-links/${shareToken}/assets/${item.assetId}/documents`}
                audience={roleAccess.audience} canDownload={roleAccess.canDownload} canView canAdd={assetActions.includes('upload') && !roleAccess.readOnly && (!dealer || enquiry?.access==='owner' || enquiry?.access==='active')}
                guestReturnTo={guestReturnTo}/>}
              {enquiry && (enquiry.reply || ownerAccess || guestReturnTo) && item.assetId && <SharedAssetSend creditTarget={creditToken?{token:creditToken,assetKey:item.assetId}:undefined} enquiry={enquiry} assetId={item.assetId} assetTitle={`${item.title}${senderName ? ` · ${senderName}` : ""}`}/>}
            </LeadAssetDetails>}
          </LeadAssetCard>
      </article>
    );
    const serial = audienceCard?.facts.find(([key]) => key === 'Serial / VIN')?.[1] ?? item.serialNumber;
    return [{assetViewAvailable,id:item.assetId || String(index),title:item.title,year:audienceCard?.filters?.year || item.yearModel?.toString(),condition:visible('usage') ? item.condition : undefined,
      search:[item.brandName,item.modelName,audienceCard?.filters?.search,visible('identity') ? serial : '',licensing && visible('registration') ? audienceCard?.facts.find(([key])=>key==='Registration')?.[1] : ''].join(' '), value:showValues ? item.valueExVat : null,card,
      shareControl:roleAccess && !roleAccess.canDownload && !guestReturnTo ? undefined : shareControl,
      licenceExportToken:roleAccess?.audience === 'Licence renewal partner' && roleAccess.canDownload && !guestReturnTo ? shareToken : undefined,
      financeExportToken:roleAccess?.audience==='Financier' && roleAccess.canDownload && !guestReturnTo ? shareToken : undefined,
      manage:canManage ? () => void openManage(index) : undefined,
      group:initialAssetId ? undefined : share.umbrellaName ? {...groups?.[item.assetId || ''],key:shareToken || share.umbrellaName,name:share.umbrellaName} : groups?.[item.assetId || '']}];
  }) ?? [];
  function closeManage() {
    closeVisit();setManaged(null);setDirectEditor(undefined);setManageSuspended(false);
    const jump=review.current;
    review.current=null;
    if (jump) {jump.onReturn();return;}
    trigger.current?.focus({preventScroll:true});
  }
  const uploadInManage = !roleAccess?.readOnly && (['Licence renewal partner','Financier','Accountant','Insurer'].includes(roleAccess?.audience ?? ''));
  function dealerDestination() {
    if (!asset?.assetId || !enquiry || !directEditor) return null;
    const externalShare={token:enquiry.token,assetId:asset.assetId};
    const endpoint='/api/asset-share-links/'+enquiry.token+'/assets/'+asset.assetId;
    const action=directEditor.action;
    if (action==='maintenanceReports' && (enquiry.permissions.maintenanceReports || ownerAccess))
      return <DealerMaintenanceReportModal showHistory accessId={asset.assetId} externalShare={externalShare} onClose={closeManage}/>;
    if (roleAccess?.readOnly || !['active','owner'].includes(enquiry.access)) return null;
    if (action==='loggedProblems')
      return <SharedProblems endpoint={endpoint+'/problems'} assetTitle={asset.title} initialList onClose={closeManage}/>;
    if (action==='serial' || action==='condition' || action==='year')
      return <SharedAssetWorkDialog fromRegisterCard dealer permissionSelection={permissionSelection} endpoint={endpoint}
        action="details" initialField={action} assetTitle={asset.title} onClose={closeManage}/>;
  }
  const roleActions = roleAccess?.audience==='Dealer' && directEditor
    ? createPortal(dealerDestination(),document.body)
    : asset && audienceCards && roleAccess && shareToken && asset.assetId && <RoleAssetActions permissionSelection={permissionSelection} accountingRow={audienceCards[managed!]?.accounting?.row} key={asset.assetId} insurance={audienceCards[managed!]?.insurance} licenceStatus={audienceCards[managed!]?.facts.find(([key])=>key==='Status')?.[1]} financeNote={audienceCards[managed!]?.finance?.note} facilities={audienceCards[managed!]?.finance?.facilities} financeVatIncluded={vatIncluded[shareToken+':'+asset.assetId] ?? true} token={shareToken} id={asset.assetId} title={asset.title} assetSubtitle={audienceCards[managed!]?.editorSubtitle || managedDetails} direct={directEditor} onDirectClose={directEditor ? closeManage : undefined} onDialogChange={directEditor ? undefined : setManageSuspended} {...roleAccess} licenceDocumentCount={audienceCards[managed!]?.licenceDocumentCount} canUploadDocuments={(audienceCards[managed!]?.actions ?? roleAccess.actions).includes('upload') && !roleAccess.readOnly} actions={audienceCards[managed!]?.actions ?? roleAccess.actions} guestReturnTo={guestReturnTo}/>;
  return (
    <>

      {creditError&&<CreditNotice message={creditError} onClose={()=>setCreditError('')}/>}
      {valueAsset&&enquiry&&createPortal(<SharedAssetValueDialog fromRegisterCard endpoint={`/api/asset-share-links/${enquiry.token}/assets/${valueAsset.id}`} assetTitle={valueAsset.title} field="current" onClose={()=>setValueAsset(null)} onSaved={()=>router.refresh()}/>,document.body)}
      {member ? rows.map(row=>row.card) : <main className={`${assetStyles.page} ${leadStyles.leadsPage} ${leadStyles.dealerOwnerParity} ${leadStyles.dealerDesktopLeads} ${styles.page}`}>
      <section className={`${assetStyles.shell} ${workspaceStyles.shell}`}>
      {!share ? (
        <section className={styles.empty}>
          <h1>This link is no longer available</h1>
          <p>Ask the sender for a new asset link.</p>
        </section>
      ) : (
        <>
          {example && <header className={styles.shareHeader}>
            <div className={styles.intro}><h1>Example enquiry</h1><span>Fictional assets for illustration.</span></div>
            {request}
          </header>}
          <div className={`${assetStyles.registerPanel} ${sharedStyles.openedPanel}`}>
            {example ? <div className={leadStyles.leadStack}>{rows.map(row => row.card)}</div>
              : <SharedRegisterWorkspace onRegisterViewChange={setDirectView} key={shareToken || selectionKey} onJump={handleSummaryJump} businessName={senderName || share.senderName || ''} assets={rows} messages={workspaceMessages} readOwner={readOwner} presented={shareToken} guestReturnTo={guestReturnTo}
                  report={roleAccess && shareToken ? {token:shareToken, audience:roleAccess.audience, canDownload:roleAccess.canDownload && roleAccess.audience!=='Financier'} : undefined}
                  />}
          </div>
          {allowBusinessDetails && (
            <details className={styles.businessDetails}>
              <summary>Add your business details</summary>
              <BusinessAcceptanceForm embedded />
            </details>
          )}
          {example && <p className={styles.note}>
            Only the details selected by the sender are shared. Values are saved
            estimates and remain subject to inspection.
          </p>}
        </>
      )}
      </section></main>}
      {viewedAsset && photoViewer && (
        <LeadPhotoViewerModal
          assetKey={`${panelPrefix}-${photoViewer.assetIndex}`}
          title={viewedAsset.title}
          urls={viewedAsset.photoUrls}
          initialIndex={photoViewer.photoIndex}
          onClose={() => {
            setPhotoViewer(null);
            photoTrigger.current?.focus();
          }}
        />
      )}
      {asset && (directEditor ? roleActions :
        createPortal(
          <LeadManageDialog suspended={manageSuspended} title={asset.title} description={roleAccess?.audience==='Financier' ? audienceCards?.[managed!]?.editorSubtitle || managedDetails : managedDetails} onClose={closeManage}>
              {roleActions}
              {enquiry ? <ExternalLeadActions permissionSelection={permissionSelection} dealerFiles={dealerFiles} dealer={roleAccess?.audience==='Dealer'} dealerReadOnly={roleAccess?.readOnly} key={asset.assetId||managed} {...enquiry} onDialogChange={setManageSuspended} assetSubtitle={managedDetails} assetTitle={asset.title} assetIndex={managed!} assetId={asset.assetId} serialNumber={asset.serialNumber||''} replacementPrice={asset.replacementPriceExVat}/> : actions ? (
                <section aria-label="Enquiry actions">
                  <p className={styles.note}>
                    These actions apply to the shared enquiry.
                  </p>
                  {actions}
                </section>
              ) : audienceCards ? (
                !((audienceCards[managed!]?.actions ?? roleAccess?.actions)?.some(action=>action!=='upload' || uploadInManage)) &&
                  <p className={styles.note}>No management actions were shared for this asset.</p>
              ) : (
                <p className={styles.note}>
                  The sender has shared asset details only. No reports or reply
                  actions were included.
                </p>
              )}
              {visit.current && enquiry?.reply && asset.assetId && <div className={assetStyles.assetHeaderActions}>
                <SharedAssetSend enquiry={enquiry} assetId={asset.assetId} assetTitle={asset.title} creditTarget={{...visit.current,visitId:visit.current.requestId}} onDialogChange={setManageSuspended}/>
              </div>}
          </LeadManageDialog>,
          document.body,
        ))}
    </>
  );
}
