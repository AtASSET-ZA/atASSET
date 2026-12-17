'use client';
import SharedLiveReports from './asset-register/SharedLiveReports';
import type {FacilityBalance} from '../lib/finance-summary';
import {purchaseInclVat} from '../lib/accounting-paperwork';
import {rand,formatFinanceDate} from '../lib/finance-repayments';
import {useEffect,useState,type ComponentProps} from 'react';
import {useRouter} from 'next/navigation';
import AssetActionIcon from './asset-register/AssetActionIcon';
import ManageActionGrid from './leads/ManageActionGrid';
import registerActions from './asset-register/RegisterActionButton.module.css';
import SharedAssetContributionDialog from './leads/SharedAssetContributionDialog';
import SharedStatementDialog from './leads/SharedStatementDialog';
import {canUpdate,canView,type PermissionSelection} from '../lib/asset-permissions';
import {allowedPaperworkField} from '../lib/paperwork-permissions';
import SharedAssetLocationDialog from './leads/SharedAssetLocationDialog';
import {ownershipGrant} from '../lib/shared-ownership';
import SharedIdentityDialog from './leads/SharedIdentityDialog';
import {insuranceTopics,type InsuranceCard} from '../lib/shared-insurance-card';
import type {FactEditor} from '../lib/shared-fact-editor';
import SharedPaperworkDialog from './leads/SharedPaperworkDialog';
import SharedAssetDocuments from './leads/SharedAssetDocuments';
import LeadActionDialog from './leads/LeadActionDialog';
import {createPortal} from './WebsitePortal';
import SharedEnquiryAccess from './SharedEnquiryAccess';
import RegisterPaperworkDialog from './RegisterPaperworkDialog';
import type {ReportRow} from '../lib/register-audience-report';
import type {AccountingSection} from './accounting-paperwork-overview';
import {accountingEditFields,specialistActions,type Audience} from '../lib/register-paperwork';
import {specialistSection} from '../lib/register-audience-report';
import styles from '../app/asset-register/page.module.css';

import type {LicenceSection} from './licence-paperwork-overview';
import {licenceHasDetails, licenceCanRenew, licenceShowsRegistration, parseLicenceStatus} from '../lib/licence-share-readiness';

const licenceTopics = {
  'Licence status': {icon:'status',description:'Confirm licence status',tone:'amber'},
  'Licence details': {icon:'serialNumber',description:'Registration & expiry',tone:'purple'},
  'Deregistration details': {icon:'release',description:'Confirmation date & reason',tone:'blue'},
  Notes: {icon:'details',description:'Manage licence notes'},
  Documents: {icon:'documents',description:'Add licence files'},
} as const satisfies Record<LicenceSection, {icon:ComponentProps<typeof AssetActionIcon>['action']; description:string; tone?:string}>;

function licenceShortcut(key?:string):LicenceSection {
  if (key==='licenseStatus') return 'Licence status';
  if (key==='licenseNote') return 'Notes';
  if (key?.startsWith('deregistration')) return 'Deregistration details';
  return 'Licence details';
}

const financeGroups = [
  {label:'Update asset',description:'Edit asset details',icon:'details',actions:['assetIdentity','serialNumber']},
  {label:'Photos',description:'View or add photos',icon:'addPhotos',actions:['addPhotos']},
  {label:'Reports',description:'Valuation & depreciation',icon:'reports',actions:['reports']},
  {label:'Finance status',description:'Confirm finance status',icon:'status',tone:'amber',actions:['confirmStatus']},
  {label:'Agreement details',description:'Financier & reference',icon:'details',tone:'purple',actions:['agreementDetails']},
  {label:'Agreement terms',description:'Amount, interest & term',icon:'finance',tone:'purple',actions:['agreementTerms']},
  {label:'Outstanding balance',description:'Balance & statement date',icon:'finance',tone:'blue',actions:['statement','facilityBalance']},
  {label:'Record settlement',description:'Confirm the settlement date',icon:'finance',tone:'green',actions:['settlement']},
  {label:'Security',description:'Pledge & security holder',icon:'release',tone:'green',actions:['security','release']},
  {label:'Notes',description:'Manage finance notes',icon:'details',actions:['editNote','viewNote']},
  {label:'Documents',description:'Upload finance documents',icon:'documents',actions:['viewDocuments','upload']},
] as const;

const accountingCards = [
  {label:'Accounting treatment',fields:['treatment'],icon:'status',description:'How the asset is recorded',tone:'amber'},
  {label:'Acquisition details',fields:['acquisitionDate','supplier'],icon:'details',description:'Date, cost, supplier & reference',tone:'purple'},
  {label:'Asset status',fields:['assetClass','inUse','disposition'],icon:'status',description:'Classification, use & disposal',tone:'amber'},
  {label:'Depreciation setup',fields:['depreciates','method'],icon:'calculator',description:'Method & start dates',tone:'purple'},
  {label:'Depreciation terms',fields:['life','residual'],icon:'calculator',description:'Useful life, rate & residual value',tone:'purple'},
  {label:'Value in your accounts',fields:['carrying'],icon:'finance',description:'Reporting date & net book value',tone:'blue'},
  {label:'Disposal details',fields:['disposalDate'],icon:'release',description:'Date, proceeds & reference',tone:'green'},
  {label:'Notes',fields:['note'],icon:'details',description:'Manage accounting notes'},
] as const;

function SpecialistActionCard({card,label,onClick}: {
  card:{icon:ComponentProps<typeof AssetActionIcon>['action'];description?:string;tone?:string}; label:string; onClick:()=>void;
}) {
  const {icon,description} = card;
  return <button type="button" data-manage-action={icon} data-finance-tone={card.tone} className={`${styles.optionActionButton} ${styles.ownerCommandAction}`} onClick={onClick}>
    <AssetActionIcon action={icon} className={styles.buttonIcon}/>
    <span><strong>{label}</strong>{description && <small className={registerActions.singleLineCaption}>{description}</small>}</span>
  </button>;
}

export default function RoleAssetActions({permissionSelection,accountingRow,insurance,licenceStatus,token,id,title,assetSubtitle,financeVatIncluded,financeNote,facilities,onDialogChange,direct,onDirectClose,audience,actions,contact,guestReturnTo,licenceDocumentCount,canUploadDocuments=false,canDownload=false}:{
  permissionSelection?:PermissionSelection; accountingRow?:ReportRow; insurance?:InsuranceCard; licenceStatus?:string|number; financeNote?:string;facilities?:FacilityBalance[];financeVatIncluded:boolean;direct?:FactEditor;onDirectClose?:()=>void;token:string;id:string;title:string;assetSubtitle?:string;onDialogChange?:(open:boolean)=>void;audience:Audience;actions:string[];licenceDocumentCount?:number;canUploadDocuments?:boolean;canDownload?:boolean;contact?:string;guestReturnTo?:string;
}) {
  const initialView = direct?.action ?? '';
  const shortcutField = direct?.focusKey ?? direct?.paperworkKey;
  const [view,setView]=useState(initialView && guestReturnTo ? 'sign-in' : initialView);
  const router=useRouter();
  const section=specialistSection[audience];
  const options=specialistActions[audience] || {};
  const endpoint='/api/asset-share-links/'+token+'/assets/'+id;
  const open = (action:string) => setView(guestReturnTo ? 'sign-in' : action);
  const close = () => {
    setView('');
    onDirectClose?.();
  };
  const isLicence = audience==='Licence renewal partner';
  const isInsurance = audience==='Insurer';
  const [insuranceField,setInsuranceField]=useState<string>();
  const isFinance = audience==='Financier';
  const isAccounting = audience==='Accountant';
  const [savedStatus,setSavedStatus] = useState<string>();
  const status = parseLicenceStatus(savedStatus ?? licenceStatus) ?? 'unknown';
  const [topic,setTopic] = useState<LicenceSection>(()=>licenceShortcut(direct?.paperworkKey));
  const edits=(category:string)=>canUpdate(permissionSelection,category);
  const topics:LicenceSection[] = [];
  if (edits('licence')) topics.push('Licence status');
  if (licenceHasDetails(status) || !canView(permissionSelection,'licence')) topics.push('Licence details');
  if (edits('licence') && status==='deregistered') topics.push('Deregistration details');
  if (edits('licence') && licenceShowsRegistration(status)) topics.push('Notes');
  if (canUploadDocuments || licenceDocumentCount) topics.push('Documents');
  const editIdentity = actions.includes('assetIdentity');
  const [accountingTopic,setAccountingTopic]=useState<AccountingSection | undefined>(
    direct?.fromSummary || direct?.accountingTopic==='Accounting treatment' ? direct?.accountingTopic : undefined);
  const allowed = isAccounting ? accountingEditFields(actions).filter(key=>allowedPaperworkField(permissionSelection,'accounting',key)) : [];
  const hasAccountingEditor = isAccounting && view==='accountingPaperwork' && allowed.length>0;
  const menuActions=accountingCards.filter(card=>{
    if (!card.fields.some(key=>allowed.includes(key))) return false;
    if (card.label==='Disposal details') return accountingRow?.['Disposal status']==='Disposed';
    if (card.label==='Value in your accounts') return !!accountingRow && Object.hasOwn(accountingRow,'Carrying amount');
    if (card.label==='Depreciation setup') return !!accountingRow && Object.hasOwn(accountingRow,'Does depreciation apply?');
    if (card.label==='Depreciation terms') return accountingRow?.['Does depreciation apply?']==='Yes' &&
      ['Depreciation method','Useful life in years','Residual value','Annual rate (%)','Expected lifetime units']
        .some(key=>!['','Not available','To confirm'].includes(String(accountingRow[key] ?? '')));
    return true;
  });
  useEffect(()=>{
    if (!(isFinance || isAccounting || isInsurance || view==='location') || !view || !onDialogChange) return;
    onDialogChange(true);
    return ()=>onDialogChange(false);
  },[isFinance,isAccounting,isInsurance,view,onDialogChange]);
  const serialGrant=permissionSelection && (isInsurance || isAccounting) && actions.includes('serialNumber');
  const showOwnerAction = !isLicence && !actions.includes('assetIdentity') && edits('identity') &&
    (serialGrant || ownershipGrant(audience,'registeredOwner',actions));
  const grant = view==='registeredOwner' || view==='engineNumber'
    ? serialGrant ? 'serialNumber' : ownershipGrant(audience,view,actions) : undefined;
  const identityScope = !isFinance && view==='serialNumber' && actions.includes('assetIdentity') ? 'assetIdentity' : view;
  const identityField = view==='serialNumber' || view==='yearModel' ? view : direct?.field;
  const contactOwner = contact && (guestReturnTo
    ? <button type="button" className={styles.optionActionButton} onClick={()=>open('sign-in')}>Contact owner</button>
    : <a className={styles.optionActionButton} href={'mailto:'+encodeURIComponent(contact)}>Contact owner</a>);
  const financeMenu=financeGroups.map(group=>{
    const permitted=group.actions.filter(key=>actions.includes(key)).filter(key=>
      !(key==='serialNumber' && actions.includes('assetIdentity')) &&
      !(key==='viewNote' && actions.includes('editNote')) &&
      !(key==='release' && actions.includes('security')));
    return {...group,permitted};
  }).filter(group=>group.permitted.length);

  return <>{!direct && (isLicence || isFinance || isAccounting || isInsurance ? <div className={styles.optionsContent}>
    <ManageActionGrid className={`${styles.optionsGrid} ${styles.assetOptionsGrid} ${styles.ownerCommandGrid} ${registerActions.menu}`}>
      {actions.includes('location') && <SpecialistActionCard label="Asset location" card={{icon:'location',description:'Update where the asset is kept'}} onClick={()=>open('location')}/>}
      {serialGrant && <SpecialistActionCard label="Update serial / VIN" card={{icon:'serialNumber',description:'Edit the identifier'}} onClick={()=>open('serialNumber')}/>}
      {isInsurance && actions.includes('addPhotos') && <SpecialistActionCard label="Photos" card={{icon:'addPhotos',description:'View or add photos'}} onClick={()=>open('addPhotos')}/>}
      {isLicence && <>
        {editIdentity && <SpecialistActionCard label="Update asset" card={{icon:'updateDetails',description:'Edit asset details'}} onClick={()=>open('assetIdentity')}/>}
        {!editIdentity && actions.includes('serialNumber') && <SpecialistActionCard label="Update serial / VIN" card={{icon:'serialNumber',description:'Edit the identifier'}} onClick={()=>open('serialNumber')}/>}
        {!editIdentity && actions.includes('yearModel') && <SpecialistActionCard label="Update year model" card={{icon:'yearModel',description:'Edit the model year'}} onClick={()=>open('yearModel')}/>}
        {actions.includes('addPhotos') && <SpecialistActionCard label="Photos" card={{icon:'addPhotos',description:'View or add photos'}} onClick={()=>open('addPhotos')}/>}
        {actions.includes('licence') ? topics.map(name=>{
          const card = licenceTopics[name];
          const description = name==='Documents' && !canUploadDocuments ? 'View licence files'
            : name==='Licence details' && permissionSelection
              ? [edits('registration') && 'Registration',edits('ownership') && 'Ownership',edits('licence') && 'Expiry'].filter(Boolean).join(' & ')
              : name==='Licence details' && !licenceCanRenew(status) ? 'Registration & ownership' : card.description;
          return <SpecialistActionCard key={name} label={name} card={{...card,description}} onClick={()=>{setTopic(name);open('licence');}}/>;
        }) : canUploadDocuments && <SharedAssetDocuments assetId={id} title={title} endpoint={endpoint+'/documents'} audience={audience} canAdd guestReturnTo={guestReturnTo}
          renderUploadAction={onClick=><SpecialistActionCard card={licenceTopics.Documents} label="Documents" onClick={onClick}/>} onSaved={()=>router.refresh()}/>}
      </>}
      {isInsurance && actions.includes('cover') && (insurance?.topics ?? insuranceTopics).map(topic=>{
        const field=allowedPaperworkField(permissionSelection,'insurance',topic.key) ? topic.key
          : topic.fields.find(key=>allowedPaperworkField(permissionSelection,'insurance',key));
        if(!field) return null;
        const label=topic.key!=='basis' ? topic.label : !edits('insured') ? 'Asset premium'
          : !edits('premiums') ? 'Valuation & excess' : topic.label;
        const description=label==='Asset premium' ? 'Amount & frequency' : label==='Valuation & excess' ? 'Value basis, limits and excess'
          : topic.key==='group' && !edits('policy') ? 'Group allocation'
          : topic.key==='group' && !edits('insured') ? 'Group reference' : topic.description;
        return <SpecialistActionCard key={topic.key} card={{...topic,description}} label={label}
          onClick={()=>{setInsuranceField(field);open('cover');}}/>;
      })}
      {isInsurance && actions.includes('claims') && canView(permissionSelection,'claims') && <SpecialistActionCard label="Claims history"
        card={{icon:'history',description:edits('claims')?'View and update claims':'View insurance claims',tone:'green'}} onClick={()=>open('claims')}/>}
      {isInsurance && (canUploadDocuments || actions.includes('viewDocuments')) &&
        <SharedAssetDocuments assetId={id} title={title} endpoint={endpoint+'/documents'} audience={audience}
          canView={actions.includes('viewDocuments')} canAdd={canUploadDocuments} canDownload={canDownload} guestReturnTo={guestReturnTo}
          renderManageAction={onClick=><SpecialistActionCard card={{icon:'documents',description:canUploadDocuments ? 'Manage insurance documents' : 'View shared documents'}} label="Documents" onClick={onClick}/>}
          onSaved={()=>router.refresh()}/>}
      {isFinance && financeMenu.map(group=>group.label==='Documents'
        ? <SharedAssetDocuments key={group.label} assetId={id} title={title} endpoint={endpoint+'/documents'} audience={audience}
            canView={actions.includes('viewDocuments')} canAdd={canUploadDocuments} canDownload={canDownload} guestReturnTo={guestReturnTo}
            renderManageAction={onClick=><SpecialistActionCard card={{...group,description:canUploadDocuments ? group.description : 'View document names'}} label={group.label} onClick={onClick}/>} onSaved={()=>router.refresh()}/>
        : <SpecialistActionCard key={group.label} card={group} label={group.label}
            onClick={()=>open(group.permitted[0])}/>)}
      {isAccounting && <>
        {actions.includes('addPhotos') && <SpecialistActionCard label="Photos" card={{icon:'addPhotos',description:'View or add photos'}} onClick={()=>open('addPhotos')}/>}
        {menuActions.map(card=><SpecialistActionCard key={card.label} card={card} label={card.label}
          onClick={()=>{setAccountingTopic(card.label);open('accountingPaperwork');}}/>)}
        {(canUploadDocuments || Boolean(licenceDocumentCount)) && <SharedAssetDocuments assetId={id} title={title}
          endpoint={endpoint+'/documents'} audience={audience} canView canAdd={canUploadDocuments} guestReturnTo={guestReturnTo}
          renderManageAction={onClick=><SpecialistActionCard card={{icon:'documents',description:canUploadDocuments ? 'Manage accounting documents' : 'View shared documents'}} label="Documents" onClick={onClick}/>}
          onSaved={()=>router.refresh()}/>}
      </>}
      {showOwnerAction && <SpecialistActionCard card={{icon:'updateDetails',description:'Update the asset owner'}} label="Owner" onClick={()=>open('registeredOwner')}/>}
      {contactOwner}
    </ManageActionGrid>
  </div> : section && <div className={styles.optionsGrid}>
    {actions.filter(action=>action!=='upload').map(action=><button type="button" key={action} className={styles.optionActionButton} onClick={()=>open(action)}>{options[action]}</button>)}
    {showOwnerAction && <button type="button" className={styles.optionActionButton} onClick={()=>open('registeredOwner')}>Owner</button>}
    {contactOwner}
  </div>)}
  {view && createPortal(<>
    {view==='sign-in' && guestReturnTo && <LeadActionDialog title="Oops, we need you to sign in..." assetTitle={title} onClose={close}><SharedEnquiryAccess embedded access="sign-in" returnTo={guestReturnTo}/></LeadActionDialog>}
    {isInsurance && view==='claims' && actions.includes('claims') && canView(permissionSelection,'claims') && <SharedPaperworkDialog title={title}
      assetId={id} endpoint={endpoint} claims={{insurer:insurance?.insurer||'',policy:insurance?.policy||''}}
      canDownload={canDownload} canUploadDocuments={false} onClose={close}/>}
    {isFinance && view==='reports' && canDownload && actions.includes('reports') &&
      <SharedLiveReports financier token={token} assetId={id} assetTitle={title} onClose={close}/>}
    {isFinance && view==='viewNote' && actions.includes(view) && <LeadActionDialog title="Notes" assetTitle={title} onClose={close}>
      <p>{financeNote || 'No finance note recorded.'}</p></LeadActionDialog>}
    {isFinance && view==='facilityBalance' && actions.includes(view) && <LeadActionDialog title="Shared facility" assetTitle={title} onClose={close}>
      {facilities?.map(facility=><section key={facility.id || facility.name}><h3>{facility.name}</h3>
        <p>Shared facility balance · {rand(financeVatIncluded ? purchaseInclVat(String(facility.balance)) : String(facility.balance))} · {financeVatIncluded ? 'Incl. VAT' : 'Excl. VAT'}</p>
        {facility.date && <p>Statement date · {formatFinanceDate(facility.date)}</p>}</section>)}</LeadActionDialog>}
    {view==='location' && actions.includes(view) && <SharedAssetLocationDialog fromRegisterCard={!!direct} endpoint={endpoint} assetTitle={title} onClose={close} onSaved={close}/>}
    {grant && <SharedIdentityDialog fromRegisterCard={!!direct} licenceLayout={isLicence} title={title} compactActions initialField={view==='registeredOwner' ? 'registeredOwner' : 'engineNumber'}
      endpoint={endpoint+'/identity?scope='+view+'&grant='+grant} onDialogChange={onDialogChange}
      onClose={close} onSaved={()=>{close();router.refresh();}}/>}
    {(isLicence || isFinance || serialGrant) && ['assetIdentity','yearModel','serialNumber'].includes(view) && actions.includes(view) && <SharedIdentityDialog fromRegisterCard={!!direct} licenceLayout={isLicence} title={title} compactActions
      endpoint={endpoint+'/identity'+(identityScope==='assetIdentity' && actions.includes('yearModel') ? '' : '?scope='+identityScope+(isFinance && view==='assetIdentity' && actions.includes('serialNumber') ? '&serial=1' : ''))}
      initialField={identityField} onDialogChange={onDialogChange} onClose={close} onSaved={()=>{close();router.refresh();}}/>}
    {(isLicence || isFinance || isAccounting || isInsurance) && view==='addPhotos' && actions.includes(view) && <SharedAssetContributionDialog
      kind="photos" manageUploads endpoint={endpoint+(!isLicence ? '/photos?specialist=1' : '/photos?licence=1')} assetTitle={title} onClose={()=>{close();router.refresh();}}/>}
    {section==='license' && view==='licence' && actions.includes(view) && <SharedPaperworkDialog shortcutField={shortcutField} initialLicenceTopic={topic} onLicenceStatus={setSavedStatus} title={title} subtitle={assetSubtitle}
      assetId={id} endpoint={endpoint} licenceDocumentCount={licenceDocumentCount} canUploadDocuments={canUploadDocuments} canDownload={canDownload} onDialogChange={onDialogChange}
      onClose={saved=>{close();if(saved)router.refresh();}}/>}
    {hasAccountingEditor && <SharedPaperworkDialog shortcutField={shortcutField} title={title} subtitle={assetSubtitle} assetId={id} endpoint={endpoint}
      accounting={{action:'accountingPaperwork'}} initialAccountingTopic={accountingTopic ? undefined : direct?.accountingTopic} accountingFlow={accountingTopic ? [accountingTopic] : undefined}
      licenceDocumentCount={licenceDocumentCount} canUploadDocuments={canUploadDocuments} canDownload={canDownload}
      onClose={saved=>{close();if(saved)router.refresh();}}/>}
    {isFinance && view==='statement' && actions.includes('statement') && <SharedStatementDialog
      initialField={shortcutField==='balanceDate' || shortcutField==='financeCurrentOutstandingExVat' ? shortcutField : undefined}
      vatIncluded={financeVatIncluded} title={title} endpoint={endpoint} onClose={close} onSaved={()=>router.refresh()}/>}
    {section && view!=='claims' && view!=='reports' && view!=='statement' && section!=='accounting' && section!=='license' && actions.includes(view) && !['location','files','history','upload','assetIdentity','yearModel','serialNumber','addPhotos','viewDocuments','viewNote','facilityBalance'].includes(view) && <RegisterPaperworkDialog shortcutField={shortcutField} asset={{id,title}} subtitle={assetSubtitle} section={section}
      share={{token,action:view,field:direct?.paperworkKey ?? insuranceField}} canUploadDocuments={canUploadDocuments} canDownload={canDownload} onClose={close} onSaved={()=>{close();router.refresh();}}/>}
  </>, document.body)}
  </>;
}
