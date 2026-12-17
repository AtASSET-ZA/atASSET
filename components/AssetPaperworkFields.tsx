'use client';
import {editorQuestionVisible} from '../lib/paperwork-permissions';
import { financeUseReasons, type FinanceUseReason, assetFinanceStatus, normalizeFinanceStatusChoice, ownFinancePledge, financeLabels, financeQuestionApplies } from '../lib/asset-finance-status';
import { licenceExpiryNotice } from '../lib/licence-summary';
import { licenceDuplicates, licenceLabels, licenceHasDetails, licenceCanRenew, licenceRenewalConflict, licenceShowsRegistration, parseLicenceStatus } from '../lib/licence-share-readiness';
import { Fragment, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {TermsSwitch,type AssetVatBasis} from './asset-register/AssetVatPicker';
import {type BalloonBasis, percentageBalloon, agreementEndFromTerm, resolvePayments, repaymentTermsEstimate, sameDatedBalance, settlementChangeIssue, localFinanceDay, type DatedPayment, type RepaymentData,type PaymentEdits,type FacilityStatementRevision, scheduleIssue, balloonSummary, financeMoney, formatFinanceDate, rand} from '../lib/finance-repayments';
import {depreciationStatus, depreciationStatusChoices, isNewFixedAssetDisposal} from '../lib/accounting-paperwork';
import {financeAnswerText} from '../lib/secured-facilities';
import InsuranceClaims, {useClaimHistory} from './InsuranceClaims';
import {claimCaption} from '../lib/insurance-claims';
import PaperworkTaskHeader from './PaperworkTaskHeader';
import PaperworkDiscardDialog from './PaperworkDiscardDialog';
import {AgreementPayments,StatementBalanceAction,TermsSummary} from './AgreementPayments';
import SettlementConfirmation from './SettlementConfirmation';
import PaperworkHub from './PaperworkHub';
import { createPortal } from './WebsitePortal';
import ui from './AssetPaperworkFields.module.css';
import DateInput, {CalendarIcon} from './DateInput';
import { RegisterPaperworkField, usePaperworkRecord } from './RegisterPaperworkRecord';
import { actionFields, bookFields, paperworkFields, visibleQuestion, type Answers, type PaperworkSection } from '../lib/register-paperwork';
import { availableOwnerTopic, resolveInsuredAmount, type OwnerViewDestination, type OwnerViewField } from '../lib/owner-view-destinations';
import type { RegisterAsset } from '../app/asset-register/asset-register-client';
import AssetNetAmountField, {NetCurrencyInput} from './asset-register/AssetNetAmountField';
import StraightLineBookValues, {type BookValueEditor} from './StraightLineBookValues';
import {usesStraightLine} from '../lib/straight-line-estimate';
import {AccountingTreatmentDialog} from './AccountingPaperworkField';
import {accountingSections, accountingTile, accountingHelp, hasDepreciationTerms, hasAccountingDetails, type AccountingDocuments, type AccountingSection} from './accounting-paperwork-overview';
import PaperworkSectionOverview from './PaperworkSectionOverview';
import {licenceStatusOptions, licenceTile, type LicenceOverviewContext, type LicenceSection} from './licence-paperwork-overview';
import InsuranceGroupedAssets, {insuranceSelectionIds} from './InsuranceGroupedAssets';
import {insuranceTile,type InsuranceOverviewContext,type InsuranceSection} from './insurance-paperwork-overview';
import {completionHint, paperworkPlaceholder} from './paperwork-input-copy';
import {draftGuidance} from './paperworkDraftGuidance';
import {usePaperworkGuidance,useSharedPaperworkShortcut} from './usePaperworkGuidance';
import {sharedFinanceSummary} from '../lib/finance-guidance';
import type {SectionSummary} from './PaperworkSectionOverview';
import FinancePaperworkOverview, {financeSectionSummary, type FinanceOverviewContext, type FinanceSection} from './FinancePaperworkOverview';
import AssetChoiceCards, {AssetChoiceDialog} from './asset-register/AssetChoiceCards';
import {pulseRegisterField} from './asset-register/RegisterFieldPulse';
import {PaperworkCardContext, PaperworkHeaderContext} from './asset-register/paperworkCardLayout';
import styles from '../app/asset-register/page.module.css';
export type AssetStatusChoice = 'yes'|'no'|'unknown'|'not_applicable'|'expired'|'deregistered' | 'deregistration_pending';
export type FinanceStatusChoice = AssetStatusChoice|'paid'|'outright';
export type AssetStatusDraft = {
  financeStatus: FinanceStatusChoice;
  financeUseReason?: FinanceUseReason;
  financeType: string;
  financeCurrentOutstandingExVat: string;
  financierName: string;
  financeNote: string;
  financeBoughtWhen: string;
  financeBoughtForExVat: string;
  financeOriginalAmountExVat: string;
  financeMonthlyPaymentExVat: string;
  financeInterestRatePercent: string;
  financeTermMonths: string;
  financeBalloonPercent?: string;
  financeBalloonPrice?: string;
  financeBalloonPaymentExVat: string;
  financeSettlementDate: string;
  financeReferenceNumber: string;
  insuranceStatus: AssetStatusChoice;
  insuredValueExVat: string;
  insuredScheduleAmount: string;
  insuredScheduleVatBasis: string;
  insuranceInsurerName: string;
  insurancePolicyNumber: string;
  insuranceRenewalDate: string;
  insuranceNote: string;
  licenseStatus: AssetStatusChoice;
  licenseStatusConfirmed?: boolean;
  licenseRegistrationNumber: string;
  licenseRenewalDate: string;
  licenseNote: string;
};
const QUICK_FINANCE_STATUS_OPTIONS: Array<{ value: FinanceStatusChoice; label: string; description: string }> = [
  { value: 'yes', label: 'Financed', description: 'An active finance agreement' },
  { value: 'paid', label: 'Paid off', description: 'Agreement settled' },
  { value: 'outright', label: financeLabels.outright, description: 'Paid in full at purchase' },
  { value: 'no', label: 'Not financed', description: 'No current finance agreement recorded' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
  { value: 'not_applicable', label: 'Not applicable', description: 'Finance does not apply to this asset' },
];

const currentFinanceOptions = [
  {value:'yes',label:'Financed',description:'There’s an active finance agreement.'},
  {value:'paid',label:'Finance paid off',description:'The finance agreement has been settled.'},
  {value:'outright',label:'Bought outright',description:'You paid in full at purchase.'},
  {value:'not_applicable',label:'Not applicable',description:'You rent, borrow or hold it for someone else.'},
] as const;

export const QUICK_INSURANCE_STATUS_OPTIONS: Array<{ value: AssetStatusChoice; label: string; description: string }> = [
  { value: 'yes', label: 'Insured', description: 'Active policy' },
  { value: 'no', label: 'Not insured', description: 'No active cover' },
  { value: 'unknown', label: 'Unknown', description: 'Confirm later' },
  { value: 'not_applicable', label: 'Not applicable', description: 'Outside scope' },
];

const FINANCE_TYPE_OPTIONS: Array<{ value: string; label: string; description: string }> = [
  { value: 'asset_specific', label: 'This asset only', description: 'An individual finance agreement' },
  { value: 'bulk_group', label: 'Several assets', description: 'One shared finance facility' },
  { value: 'unknown', label: 'To confirm', description: 'Check the agreement later' },
];

type Section = Exclude<PaperworkSection, 'accounting'>;
export const PAPERWORK_LABELS: Record<PaperworkSection, string> = { accounting: 'Accounting', finance: 'Finance', insurance: 'Insurance', license: 'Licence' };

type Props = {
  initialDestination?: OwnerViewDestination;
  onReturnToSummary?: () => void;
  shortcutField?: string;
  onExitToCard?: () => void;
  assetStatusDraft: AssetStatusDraft;
  assetStatusEditView: PaperworkSection | 'hub';
  assetLicenseApplicable: boolean;
  openAssetStatusEditView: (section: Section) => void;
  updateAssetStatusDraftField: <K extends keyof AssetStatusDraft>(key: K, value: AssetStatusDraft[K]) => void;
  setAssetFinanceStatus: (value: FinanceStatusChoice, reason?:FinanceUseReason) => void;
  setAssetFinanceType: (value: string) => void;
  setAssetInsuranceStatus: (value: AssetStatusChoice) => void;
  setAssetLicenseStatus: (value: AssetStatusChoice) => void;
  handleInsuredValueChange: (value: string) => void;
  finishAssetStatusSection: (section: Section) => void | Promise<void>;
  isSavingAssetStatus: boolean;
  assetStatusError: string;
  summaries: Record<Section, string>;
  documentControls?: Partial<Record<PaperworkSection, ReactNode>>;
  accountingOverview?: AccountingDocuments;
  licenceOverview?: LicenceOverviewContext;
  financeOverview?: FinanceOverviewContext;
  insuranceAssets?:RegisterAsset[];
  insuranceOverview?: InsuranceOverviewContext;
  bulkFinanceControl?: ReactNode;
  changeOwnerBalloon?: (amount:string,basis:BalloonBasis|null)=>void;
  facilityTerms?: {repayments:RepaymentData; basis?:BalloonBasis|null; original:string; rate:string; balloon:string; change:(key:'original'|'rate'|'balloon',value:string)=>void};
  facilityReady?: boolean;
  facilityLoadError?: string;
  saveSharedDraft?: () => Promise<void>;
  sharedDraftDirty?: boolean;
  ownerPaperwork?: {
    assetId: string;
    openAccounting: () => void;
    returnToPaperwork: () => void;
    assetAutosaving?: boolean;
    refreshFacility?:()=>void;
    onSaved: (item: RegisterAsset, securityOnly?: boolean, refreshMembers?: boolean,
      statement?:{repayments:RepaymentData; facilityRevision?:FacilityStatementRevision}) => void;
    setSaving: (busy: boolean) => void;
    retryAssetSave?: () => void;
    assetSavePending: boolean;
    financeDirty: boolean;
    discardFinanceEdits: () => void;
    saveFinanceSection: (topic: BoardTopic) => Promise<boolean>;
    saveFinanceStatus: (status:FinanceStatusChoice, reason?:FinanceUseReason) => Promise<boolean>;
  };
  exitRef?: {current: (() => void) | null};
  onReturn?: () => void;
  footerHost?: HTMLElement | null;
};

export function PaperworkPanel({section,children}: {section:Props['assetStatusEditView']; children:ReactNode}) {
  return <section data-asset-paperwork data-paperwork-section={section} data-finance-slide={section !== 'hub' || undefined}
    className={`${ui.panel} ${styles.manualStageCard} ${styles.manualSingleStageCard} ${styles.manualCompactStageCard} ${styles.assetUpdateStageCard} ${styles.fullWidth} ${styles.assetStatusStageCard} ${styles.paperworkPanel}`}>
    <PaperworkCardContext.Provider value={true}>{children}</PaperworkCardContext.Provider>
  </section>;
}

export default function AssetPaperworkFields(props: Props) {
  const selected=props.ownerPaperwork && props.insuranceAssets?.find(asset=>asset.id===props.ownerPaperwork?.assetId);
  const insuranceOverview=props.insuranceOverview && {...props.insuranceOverview,replacementPriceExVat:selected?.replacementPriceExVat};
  const { assetStatusEditView, assetStatusError, openAssetStatusEditView, assetLicenseApplicable, isSavingAssetStatus, summaries } = props;
  return (
    <PaperworkPanel section={assetStatusEditView}>
      {assetStatusError && <p role="alert" className={styles.assetStatusError}>{assetStatusError}</p>}
      {assetStatusEditView === 'hub' ? (
        <PaperworkHub key={props.ownerPaperwork?.assetId} assetId={props.ownerPaperwork?.assetId}
          financeContext={props.financeOverview} insuranceContext={insuranceOverview}
          draft={props.assetStatusDraft} summaries={summaries} showLicence={assetLicenseApplicable} busy={isSavingAssetStatus}
          onOpen={section=>section==='accounting' ? props.ownerPaperwork?.openAccounting() : openAssetStatusEditView(section)}/>
      ) : (assetStatusEditView !== 'license' || assetLicenseApplicable) && (
        <PaperworkEditor key={`${props.ownerPaperwork?.assetId ?? ''}/${assetStatusEditView}`} form={{...props,insuranceOverview}} section={assetStatusEditView} />
      )}
    </PaperworkPanel>
  );
}

type TextFieldKey = Exclude<keyof AssetStatusDraft, 'financeStatus' | 'insuranceStatus' | 'licenseStatus' | 'licenseStatusConfirmed' | 'financeType'>;
type FieldOptions = { kind?: 'amount' | 'percent' | 'months' | 'registration'; placeholder?: string };
const sharedFinanceIcons = {'Agreement details':'briefcase','Agreement terms':'clock',Security:'key',Balance:'finance',Notes:'receipt'} as const;
type SharedFinanceTopic = keyof typeof sharedFinanceIcons;
type BoardTopic = SharedFinanceTopic | FinanceSection | InsuranceSection | AccountingSection | LicenceSection;
export const taskQuestions: Partial<Record<BoardTopic,string>> = {
  'Agreement details':'What are the agreement details?',
  'Agreement terms':'What are the repayment terms?',
  'Shared facility':'Which assets share this agreement?',
  Security:'What secures this agreement?',
  'Policy details':'What are the policy details?',
  'Policy schedule':'How is this asset listed on the policy?',
  'Sum insured':'How much is this asset insured for?',
  'Group cover':'What cover do these assets share?',
  'Usual location':'Where is this asset usually kept?',
  'Acquisition details':'How was this asset acquired?',
  'Asset status':'Is this asset still in use?',
  'Depreciation setup':'How is depreciation recorded?',
  'Value in your accounts':'What is the value in your accounts?',
  'Licence details':'What are the licence details?',
};

type PaperworkGroup = { sharedFinanceTopic?:SharedFinanceTopic; licenceTopic?: LicenceSection; accountingTopic?: AccountingSection; insuranceTopic?: InsuranceSection; topic?: FinanceSection; title: string; fields: ReactNode; hideHeading?: boolean; requiresFacility?: boolean };

function isSecurityField(key: string) {
  return key === 'pledged' || key === 'facility' || key === 'released' || key.startsWith('security');
}

function FinanceOption({title, caption, checked, onChange}: {
  title: string; caption: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return <label className={`${ui.financeOption} ${ui.paperworkCard}`} data-state={checked ? 'complete' : 'ready'} title={caption}>
    <input type="checkbox" aria-labelledby={id} aria-describedby={id+'-caption'} checked={checked} onChange={e=>onChange(e.target.checked)} />
    <span><strong id={id}>{title}</strong><small id={id+'-caption'}>{caption}</small></span>
  </label>;
}

type EditorControls = Pick<Props,'shortcutField'|'documentControls'|'accountingOverview'|'licenceOverview'|'isSavingAssetStatus'|'footerHost'|'exitRef'|'onReturn'> & {initialLicenceTopic?:LicenceSection; onLicenceStatus?:(status:string)=>void; accountingFlow?:readonly AccountingSection[]; initialAccountingTopic?:AccountingSection};
type SharedPaperworkRecord = Pick<NonNullable<Props['ownerPaperwork']>, 'returnToPaperwork'|'setSaving'> & {
  endpoint:string; onPersisted:()=>void; accounting?:{action:string;field?:string;scope?:string}; finance?:{action:string; field?:string};
};
type EditorProps = {section:PaperworkSection; form:Props} |
  (EditorControls & {section:'license'|'finance'|'accounting'; sharedRecord:SharedPaperworkRecord});

export function SharedPaperworkFields(props: EditorControls & {section:'license'|'finance'|'accounting'; sharedRecord:SharedPaperworkRecord}) {
  return <PaperworkPanel section={props.section}><PaperworkEditor {...props}/></PaperworkPanel>;
}

function PaperworkEditor(props: EditorProps) {
  const {section} = props;
  const form = 'form' in props ? props.form : undefined;
  const sharedRecord = 'sharedRecord' in props ? props.sharedRecord : undefined;
  const shortcutField = 'form' in props ? props.form.shortcutField : props.shortcutField;
  const {documentControls, isSavingAssetStatus, footerHost, onReturn, exitRef} = 'form' in props ? props.form : props;
  const draft = form?.assetStatusDraft;
  const {bulkFinanceControl, facilityTerms, facilityReady} = form ?? {};
  const ownerContext = form?.ownerPaperwork;
  const endpoint = sharedRecord?.endpoint ?? (ownerContext && `/api/asset-register/${encodeURIComponent(ownerContext.assetId)}/paperwork?section=${section}`);
  const partner = sharedRecord?.finance;
  const accounting = sharedRecord?.accounting;
  const accountingScope = accounting?.scope ? actionFields('accounting',accounting.scope) : undefined;
  const record = usePaperworkRecord(endpoint, section, Boolean(partner), Boolean((form?.insuranceOverview || form?.licenceOverview) && ownerContext));
  const ownerPaperwork = sharedRecord ?? ownerContext;
  const board = section === 'finance' ? form?.financeOverview : undefined;
  const insuranceBoard = section === 'insurance' ? form?.insuranceOverview : undefined;
  const claims = useClaimHistory(insuranceBoard && !sharedRecord ? ownerContext?.assetId : undefined);
  const closeClaims = useRef<(() => void) | null>(null);
  const accountingBoard = section === 'accounting' ? ('form' in props ? props.form : props).accountingOverview : undefined;
  const licenceBoard = section === 'license' ? ('form' in props ? props.form : props).licenceOverview : undefined;
  const financeSections = partner && !partner.field && ['agreementDetails','agreementTerms','security','editNote'].includes(partner.action);
  const hasBoard = Boolean(financeSections || board || insuranceBoard || accountingBoard || licenceBoard);
  const licenceEntry = 'initialLicenceTopic' in props ? props.initialLicenceTopic : undefined;
  const licenceOpened = useRef(false);
  const ownerEntry = ownerContext && form?.initialDestination?.section === section ? form.initialDestination : undefined;
  const ownerOpened = useRef(false);
  const [entryField,setEntryField] = useState<OwnerViewField>();
  const accountingFlow = 'accountingFlow' in props ? props.accountingFlow : undefined;
  const [chooseTreatment,setChooseTreatment] = useState(false);
  const [discardDestination,setDiscardDestination] = useState<(()=>void) | null>(null);
  const [addingGroupLimit,setAddingGroupLimit] = useState(false);
  const [savingSection,setSavingSection] = useState(false);
  const [openTopic,setOpenTopic] = useState<BoardTopic | undefined>('initialAccountingTopic' in props ? props.initialAccountingTopic : undefined);
  const [statusSelection,setStatusSelection] = useState<FinanceStatusChoice|''>();
  const [choosingReason,setChoosingReason] = useState(false);
  const [useReason,setUseReason] = useState<FinanceUseReason>();
  const [statusConfirmed,setStatusConfirmed] = useState(false);
  const [paymentEdits,setPaymentEdits]=useState<PaymentEdits>({});
  const paymentDirty=Object.keys(paymentEdits).length>0;
  const bookEditor = useRef<BookValueEditor>(null);
  const [bookSaveBlocked,setBookSaveBlocked] = useState(false);
  const mayEstimateBooks = !accounting || record.allowedFields?.includes('carrying') &&
    Object.hasOwn(record.answers,'acquisitionCost') && (!accountingBoard ||
      record.allowedFields.includes('life') && (record.answers.disposition!=='Disposed' || record.allowedFields.includes('disposalDate')));
  const diminishingBooks=accountingBoard && record.answers.depreciates==='Yes' && record.answers.method==='Diminishing balance' &&
    (!accounting || record.allowedFields?.includes('depreciationRate'));
  const estimatedBooks = section === 'accounting' && (usesStraightLine(record.answers) || diminishingBooks) &&
    Boolean((accountingBoard || accounting?.action==='books') && mayEstimateBooks);
  const lastTopic = useRef<BoardTopic>();
  const [termsChoice, setTermsChoice] = useState<boolean>();
  const selected = (key:string, fallback:boolean) => record.answers[key] ? record.answers[key] === 'Yes' : fallback;
  const [settlementOpen,setSettlementOpen] = useState(false);
  const [settlementDate,setSettlementDate] = useState('');
  const navigating = useRef(false);
  const documentsGroup = useRef<HTMLFieldSetElement>(null);
  const pledged = record.answers.pledged === 'Yes';
  const hasRelease = Boolean(record.answers.released);
  const [confirmEvent,setConfirmEvent] = useState<{proceed:()=>Promise<void>}>();
  const headerHost = useContext(PaperworkHeaderContext);
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hasBoard && !openTopic && !lastTopic.current) headerHost?.querySelector('h4')?.focus();
  }, [openTopic,headerHost,hasBoard]);

  function updateAgreementEnd(start:string, months:string) {
    const end=agreementEndFromTerm(start,months);
    if (end && end!==record.answers.agreementEnd) record.change('agreementEnd',end);
  }

  function field(key:TextFieldKey,label:string,options:FieldOptions={}) {
    const node=textControl(key,label,options);
    return section==='finance' ? node : <Fragment key={key}><template data-question={key}/>{node}</Fragment>;
  }
  function textControl(key: TextFieldKey, label: string, { kind, placeholder = paperworkPlaceholder(key) }: FieldOptions = {}) {
    if (!form && !partner) return null;
    const sharedTerm = key==='financeTermMonths' && groupFinance && !!board && !!ownerContext;
    const value = sharedTerm ? termMonths : partner ? record.answers[key] ?? '' : draft?.[key] ?? '';
    const update = form?.updateAssetStatusDraftField ?? record.change;
    if (kind === 'amount') {
      const sumInsured = key==='insuredValueExVat';
      const vatProps = key==='financeOriginalAmountExVat' && (partner || board && ownerContext) ? loanVatProps : {inlineVat:sumInsured || !!partner,initialInclusive:!!partner};
      return <AssetNetAmountField {...vatProps} placeholder={placeholder} explainBasis={section === 'finance' || Boolean(insuranceBoard)} wholeRand={section === 'insurance'} key={key} label={label.replace(/ (excl\.|excluding) VAT$/i,'')} value={value} className={sumInsured ? [ui.field,ui.inlineMoneyField,ui.sumInsured].join(' ') : ui.field}
        onChange={value=>{
          if (key==='insuredValueExVat') form?.handleInsuredValueChange(value);
          else {
            update(key,value);
            if (key==='financeOriginalAmountExVat') syncBalloonPrice(value);
          }
        }}/>;
    }
    const numeric = kind === 'percent' || kind === 'months';
    function change(value: string) {
      if (kind === 'registration') update(key, value.toUpperCase());
      else {
        if (sharedTerm) setPaymentEdits(current=>({...current,term:value}));
        else update(key, value);
        if (key==='financeTermMonths' && (board && ownerContext || partner && granted.includes('agreementEnd'))) {
          updateAgreementEnd(record.answers.agreementStart,value);
        }
      }
    }
    return (
      <label className={`${styles.field} ${ui.field}`}>
        <span>{label}</span>
        <input value={value} onChange={event => change(event.target.value)} placeholder={placeholder}
          type={numeric ? 'number' : 'text'} min={numeric ? 0 : undefined}
          step={numeric ? (kind === 'months' ? 1 : 0.01) : undefined} />
      </label>
    );
  }

  function date(key: TextFieldKey, label: string) {
    if (!form || !draft) return null;
    const update = form.updateAssetStatusDraftField;
    return (
      <Fragment key={key}><template data-question={key}/><label className={`${styles.field} ${ui.field}`}>
        <span>{label}</span>
        <DateInput value={draft[key]} onValueChange={value => update(key, value)} />
      </label></Fragment>
    );
  }

  let groups: PaperworkGroup[] = [];
  const definitions = [...paperworkFields[section].flat(), ...(section === 'accounting' ? bookFields : [])];
  const statusChoice = partner ? normalizeFinanceStatusChoice(record.answers.financeStatus) : assetFinanceStatus({specsJson:{financeStatus:draft?.financeStatus}});
  const financeStatus = financeLabels[statusChoice];
  const sharedStatus=partner?.action==='confirmStatus';
  useEffect(()=>{
    if (!sharedStatus || !record.loaded) return;
    setStatusSelection(statusChoice==='unknown' || statusChoice==='no' ? '' : statusChoice);
    setUseReason(financeUseReasons.find(reason=>reason.label===record.saved.financeUseReason)?.value);
  },[sharedStatus,record.loaded,statusChoice,record.saved.financeUseReason]);
  const financeStatusRecorded = Boolean(board?.statusRecorded || statusConfirmed || record.saved.financeStatusConfirmed==='Yes');
  const coverEditable=partner?.action==='agreementDetails' && record.allowedFields?.includes('financeType') && financeStatus==='Financed';
  const groupFinance = partner ? (coverEditable ? record.answers.financeType==='bulk_group' : record.answers.sharedFacility==='Yes') : draft?.financeType === 'bulk_group';
  const payments = record.repayments?.shared===groupFinance ? record.repayments : groupFinance ? facilityTerms?.repayments : undefined;
  const sharedSchedule=partner?.action==='agreementTerms' && partner.field==='agreementPayments';
  const sharedTerms=partner && payments && partner.action==='agreementTerms' && !partner.field;
  const termMonths = partner ? record.answers.financeTermMonths || '' : groupFinance ? paymentEdits.term ?? payments?.plan.term ?? '' : draft?.financeTermMonths || '';
  const [balanceVat,setBalanceVat]=useState<AssetVatBasis>('Including VAT');
  const [balanceDay,setBalanceDay]=useState(localFinanceDay);
  const [balanceEdit,setBalanceEdit]=useState<DatedPayment & {kind:'agree'|'clearAgreement'}>();
  const [loanVat,setLoanVat]=useState<AssetVatBasis>(partner ? 'Including VAT' : 'Excluding VAT');
  const [loanGross,setLoanGross]=useState('');
  const loanVatProps={inlineVat:true,basis:loanVat,onBasisChange:(next:AssetVatBasis)=>{setLoanVat(next);setLoanGross('');},onGrossEntry:setLoanGross};
  const priceVatLabel=loanVat==='Including VAT' ? 'incl. VAT' : 'excl. VAT';
  const balloonDetails=useRef<HTMLDivElement>(null);
  const [enteringBalloon,setEnteringBalloon]=useState(false);
  const balloon=(partner ? record.answers.financeBalloonPaymentExVat : groupFinance ? facilityTerms?.balloon : draft?.financeBalloonPaymentExVat) ?? '';
  const hasBalloon=enteringBalloon || Number(balloon)>0;
  const incompleteBalloon=openTopic==='Agreement terms' && hasBalloon && (!financeMoney(balloon) || Number(balloon)<=0);
  const [entryMode,setEntryMode]=useState<'percent'|'rand'>();
  const [sharedBasis,setSharedBasis]=useState<BalloonBasis>();
  function changeBalloon(amount:string,details:BalloonBasis|null) {
    if (partner) {
      record.change('financeBalloonPaymentExVat',amount);
      setSharedBasis(details ?? undefined);
    } else form?.changeOwnerBalloon?.(amount,details);
  }
  const basis=partner ? sharedBasis : groupFinance ? facilityTerms?.basis : draft && {percent:draft.financeBalloonPercent,purchasePrice:draft.financeBalloonPrice};
  const percentMode=(entryMode ?? (basis?.percent || !Number(balloon) ? 'percent' : 'rand'))==='percent';
  const percent=basis?.percent ?? '';
  const acquisitionPrice=groupFinance ? '' : draft?.financeBoughtForExVat || '';
  const originalLoan=partner ? record.answers.financeOriginalAmountExVat : groupFinance ? facilityTerms?.original : draft?.financeOriginalAmountExVat;
  const purchasePrice=entryMode==='percent' ? basis?.purchasePrice ?? '' : basis?.purchasePrice || originalLoan || acquisitionPrice || '';
  const balloonHint=percentMode ? 'Enter the purchase price and a balloon percentage up to 100%.' : 'Enter the final balloon amount.';
  const termsPlan=payments && openTopic==='Agreement terms' ? {
    ...payments.plan,balloon,balloonBasis:undefined,balloonDate:Number(balloon)>0 ? payments.plan.balloonDate : '',
    original:originalLoan || '',rate:(partner ? record.answers.financeInterestRatePercent : groupFinance ? facilityTerms?.rate : draft?.financeInterestRatePercent) || '',
    start:record.answers.agreementStart || '',end:record.answers.agreementEnd || '',term:termMonths,
  } : undefined;
  const editBalance=!payments?.balanceAccess || payments.balanceAccess==='update';
  const estimate=payments && termsPlan && repaymentTermsEstimate({...payments,plan:termsPlan},balanceDay);
  const displayedBalance=estimate && 'amount' in estimate.balance && !incompleteBalloon &&
    !payments?.needsFacility && balanceDay<=localFinanceDay() ? {day:balanceDay,amount:estimate.balance.amount} : undefined;
  const previouslyConfirmed=!!displayedBalance && sameDatedBalance(displayedBalance,payments?.agreed);
  const pendingConfirmation=balanceEdit && sameDatedBalance(balanceEdit,displayedBalance) ? balanceEdit : undefined;
  const balanceConfirmed=pendingConfirmation ? pendingConfirmation.kind==='agree' : previouslyConfirmed;
  // Older confirmations may predate the corresponding statement entry.
  const confirmationToSave=!editBalance ? undefined : pendingConfirmation ?? (previouslyConfirmed && displayedBalance && !sameDatedBalance(displayedBalance,payments?.statement)
    ? {...displayedBalance,kind:'agree' as const} : undefined);
  function changePercentage(price:string,rate:string) {
    setEntryMode('percent');
    const next={purchasePrice:price,percent:rate};
    changeBalloon(percentageBalloon(next),next);
  }
  function syncBalloonPrice(amount:string) {
    if (!hasBalloon || !percentMode || !basis || (!percent && entryMode!=='percent')) return;
    if (Number(basis.purchasePrice)===Number(originalLoan ?? '')) changePercentage(amount,percent);
  }
  const granted = partner ? record.allowedFields ?? [] : [];
  const financeApplies = (key:string) => partner && !record.saved.financeStatus ? granted.includes(key) : (!partner || granted.includes(key)) && financeQuestionApplies(key,
    partner && (key==='financeStatus' || key==='financeUseReason') ? record.saved.financeStatus : financeStatus, groupFinance,partner ? record.answers : undefined);
  const groupedInsurance = insuranceBoard && ownerContext && record.answers.listing === 'Under a group';
  const groupSize = groupedInsurance ? insuranceSelectionIds(ownerContext.assetId, record.answers.groupAssetIds).length : 0;
  const insuredAssetTitle = insuranceBoard && ownerContext ? form?.insuranceAssets?.find(asset => asset.id === ownerContext.assetId)?.title : undefined;

  function questionFields(...keys: string[]) {
    if (!ownerPaperwork) return [];
    return keys.flatMap(key => {
      const field = definitions.find(field => field.key === key);
      if (section === 'finance' && !financeApplies(key)) return [];
      if (accounting && (!record.allowedFields?.includes(key) || (accountingScope && !accountingScope.includes(key)))) return [];
      const addingLimit = key === 'groupLimit' && ownerContext && insuranceBoard && (addingGroupLimit || record.saved.groupLimit) &&
        record.answers.insuranceStatus === 'Insured' && record.answers.listing === 'Under a group';
      if (key==='policyPremium' && !ownerContext) return [];
      if (!field || (!addingLimit && !editorQuestionVisible(section, field, record.answers, record.allowedFields, Boolean(insuranceBoard || (licenceBoard && !sharedRecord))))) return [];
      if (section==='license' && key==='titleholder') {
        const linked = record.answers.titleholderSameAsOwner==='Yes';
        return <Fragment key={key}><template data-question={key}/>
          <div className={styles.field+" "+ui.field} data-licence-identity="titleholder">
            <span className={ui.holderHeading}>{field.label}
              <label><input type="checkbox" checked={linked} onChange={event=>
                record.change('titleholderSameAsOwner',event.target.checked ? 'Yes' : 'No')}/>Same as owner</label>
            </span>
            <input aria-label="Titleholder" placeholder={linked ? 'Owner not recorded' : completionHint} readOnly={linked}
              value={(linked ? record.answers.registeredOwner : record.answers.titleholder) || ''}
              maxLength={250} onChange={event=>record.change(key,event.target.value)}/>
          </div>
        </Fragment>;
      }
      if (accountingBoard && key==='depreciates') {
        return <Fragment key={key}><template data-question={key}/><AssetChoiceCards label="Depreciation status" className={ui.field}
          subtitle="What is this asset’s depreciation status in your books?" singleLine wrapDescriptions confirmLabel="Save choice"
          value={depreciationStatus(record.answers)} options={[...depreciationStatusChoices]} onChange={choice=>{
            const applies = choice==='current' || choice==='finished';
            const updates:Answers={depreciates:applies ? 'Yes' : choice==='none' ? 'No' : choice==='future' ? 'Not started yet' : 'Unknown'};
            if (applies) updates.fullyDepreciated=choice==='finished' ? 'Yes' : 'No';
            for (const [key,value] of Object.entries(updates)) record.change(key,value);
            const setup=accountingTile('Depreciation setup',{...record.answers,...updates},accountingBoard);
            void saveChoice(updates,setup.state!=='partial');
          }}/></Fragment>;
      }
      if (key === 'pledged' && record.saved.released && record.saved.pledged === 'No') {
        return <AssetChoiceCards key={key} label="Security status" className={ui.field} value="released"
          subtitle="A new pledge starts a separate security record for this asset." disabled={isSavingAssetStatus}
          options={[{value:'released',label:'Released',description:'The previous pledge has ended'},
            {value:'new',label:'Record a new pledge',description:'Enter the details of a new agreement'}]}
          confirmLabel="Save choice" onChange={choice=>{if (choice==='new') void saveChoice({pledged:'Yes'},false);}}/>;
      }
      return <Fragment key={key}>{section!=='finance' && <template data-question={key}/>}<RegisterPaperworkField finance={section==='finance' ? record.answers : undefined} disabled={section==='finance' && Boolean(field.options) && (isSavingAssetStatus || (ownerContext?.assetSavePending && !isSecurityField(key)) || Boolean(partner && key==='pledged' && record.saved.pledged==='Yes'))} insurance={section==='insurance' ? {...record,assetTitle:groupedInsurance ? insuredAssetTitle || 'This asset' : undefined,openCoverTerms:openTopic==='Cover terms',onCloseTerms:returnToOverview,coverTermSave: insuranceBoard && ownerContext ? {
        save:raw=>navigate(returnToOverview,{coverTerms:raw},false,openTopic),error:record.error,
      } : undefined} : undefined} accounting={section==='accounting' ? record : undefined} coverProfile={record.answers.coverProfile} pagedChoices={section !== 'license' || Boolean(licenceBoard)} key={key} field={key === 'securityPurpose'
        ? {...field, options: field.options?.filter(option => option !== ownFinancePledge || ['yes','paid'].includes(statusChoice))} : field} value={record.answers[key] || (key==='disposition' && (record.answers.disposalDate || record.answers.proceeds || record.answers.disposalReference) ? 'Disposed' : '')}
        onChange={value => {
          record.change(key,value);
          if (key==='agreementStart' && (board && ownerContext || partner && granted.includes('agreementEnd'))) {
            updateAgreementEnd(value,partner ? record.answers.financeTermMonths : termMonths);
          }
          const updates={[key]:value};
          if (accountingBoard && key==='disposition' && isNewFixedAssetDisposal(record.saved,{...record.answers, ...updates}) &&
              (!record.allowedFields || record.allowedFields.includes('inUse'))) {
            updates.inUse='';
            record.change('inUse','');
          }
          const next={...record.answers,...updates};
          if (accountingBoard && (key==='method' || key==='disposition' || key==='inUse')) {
            const topic=key==='method' ? 'Depreciation setup' : 'Asset status';
            void saveChoice(updates,accountingTile(topic,next,accountingBoard).state!=='partial');
          } else if (board && key==='pledged') {
            void saveChoice(updates,value!=='Yes' && !hasRelease);
          } else if (insuranceBoard && ['listing','cover','agriculturalMotorLevel'].includes(key)) {
            const schedule=insuranceTile('Policy schedule',next,insuranceRecorded,insuranceBoard);
            const chooseMembers=key==='listing' && value==='Under a group' && !next.groupAssetIds;
            void saveChoice(updates,schedule.state!=='partial' && !chooseMembers);
          }
          if (board || financeSections || sharedSchedule || section !== 'finance' || !field.options || partner?.action==='confirmStatus') return;
          // Security choices save independently of an in-flight asset status edit.
          void navigate(()=>{}, {[key]:value});
        }} /></Fragment>;
    });
  }

  function accountingSectionHelp(topic: AccountingSection) {
    if (topic === 'Asset status' && record.answers.treatment === 'Fixed asset' && record.answers.disposition === 'Disposed' && !record.answers.inUse)
      return 'Confirm whether the business still uses this asset after disposal.';
    if (topic === 'Value in your accounts' && estimatedBooks) return 'Choose a reporting date to estimate the figures, or enter the amounts from your accountant’s register.';
    if (topic === 'Value in your accounts' && record.answers.treatment === 'Fixed asset' &&
        accounting?.field !== 'carrying' && visibleQuestion(bookFields[2], record.answers) &&
        (!accounting || record.allowedFields?.includes('accumulated'))) {
      return 'Copy the date, net book value and total depreciation from your accountant’s fixed asset register.';
    }
    return accountingHelp[topic];
  }

  function questions(title: string, ...keys: string[]) {
    if (accounting?.field && (!keys.includes(accounting.field) || !record.allowedFields?.includes(accounting.field))) return;
    const fields = questionFields(...keys);
    if (fields.length) groups.push({title,fields});
  }

  const licenceStatus = ownerPaperwork && section === 'license'
    ? parseLicenceStatus(record.answers.licenseStatus) ?? 'unknown' : draft?.licenseStatus ?? 'unknown';
  const licenceRecorded = licenceStatus !== 'unknown' || statusConfirmed || record.hasRevision || Boolean(draft?.licenseStatusConfirmed);
  const licenceAnswers:Answers = ownerPaperwork ? record.saved : {
    licenseRegistrationNumber:draft?.licenseRegistrationNumber || '', licenseRenewalDate:draft?.licenseRenewalDate || '', licenseNote:draft?.licenseNote || '',
  };
  const renewalConflict = section==='license' && (!licenceBoard || openTopic==='Licence details') &&
    licenceRenewalConflict(licenceStatus,ownerPaperwork ? record.answers.licenseRenewalDate : licenceAnswers.licenseRenewalDate);
  // Legacy inconsistencies still permit unrelated corrections. A new expiry and the
  // user's explicit status choice must reach the owner together, in a single save.
  const confirmRenewal = renewalConflict && (!ownerPaperwork || record.dirtyKeys.includes('licenseRenewalDate'));
  const identityCheck=licenceBoard && ownerContext && form?.insuranceAssets ? licenceDuplicates([
    {registration:record.answers.licenseRegistrationNumber,serial:form.insuranceAssets.find(a=>a.id===ownerContext.assetId)?.serialNumber},
    ...form.insuranceAssets.filter(a=>a.id!==ownerContext.assetId && !a.disposal).map(a=>({registration:a.licenseRegistrationNumber,serial:a.serialNumber})),
  ])[0] : '';
  const nextLicenceStatus = licenceBoard && statusSelection ? parseLicenceStatus(statusSelection) : undefined;
  const clearsLicenceDetails = nextLicenceStatus && nextLicenceStatus !== licenceStatus &&
    paperworkFields.license.flat().some(field=>field.licenceStatuses && ['licenseRenewalDate','deregistrationDate','deregistrationReason'].includes(field.key) &&
      licenceAnswers[field.key] && field.licenceStatuses.includes(licenceStatus) && !field.licenceStatuses.includes(nextLicenceStatus));
  let showNotes = false;
  const insuranceStatus = ownerPaperwork ? record.answers.insuranceStatus :
    QUICK_INSURANCE_STATUS_OPTIONS.find(option=>option.value===draft?.insuranceStatus)?.label;
  const insuranceRecorded = statusConfirmed || Boolean(insuranceBoard?.statusRecorded || insuranceStatus==='Insured');
  const insuranceTopics: InsuranceSection[] = ['Insurance status'];
  function insuranceSection(topic: InsuranceSection, title:string, ...keys:string[]) {
    const start = groups.length;
    questions(title,...keys);
    for (const group of groups.slice(start)) group.insuranceTopic = topic;
  }
  if (section === 'finance') {
    const active = statusChoice === 'yes';
    const loanHint = (partner || board && payments) && !payments?.plan.revolving ? completionHint : undefined;
    const paid = statusChoice === 'paid';
    const securityApplies = active || paid || statusChoice==='no' || partner && !record.saved.financeStatus && granted.includes('pledged');
    const values = partner ? record.answers : draft;
    const includeTerms = selected('showPaymentTerms',termsChoice ?? [values?.financeOriginalAmountExVat,values?.financeMonthlyPaymentExVat,
      values?.financeInterestRatePercent,values?.financeTermMonths,values?.financeBalloonPaymentExVat,record.answers.agreementEnd,
      record.answers.agreementStart,record.answers.paymentFrequency,record.answers.nextPayment,draft?.financeSettlementDate,
      record.answers.scheduledInstalment,record.answers.paymentFrequencyOther].some(Boolean));
    showNotes = active || paid;

    function control(key:string):ReactNode {
      switch (key) {
        case 'financeStatus': return <AssetChoiceCards singleLine wrapDescriptions subtitle="How is this asset financed today?" confirmLabel="Save status" className={ui.field} label="Finance status"
          value={statusChoice} options={partner ? [...currentFinanceOptions] : QUICK_FINANCE_STATUS_OPTIONS} onChange={value=>{
            if (partner) record.change('financeStatus',QUICK_FINANCE_STATUS_OPTIONS.find(option=>option.value===value)!.label);
            else if (active && value==='paid') {setSettlementDate('');setSettlementOpen(true);}
            else form?.setAssetFinanceStatus(value);
          }}/>;
        case 'sharedCoverage': return coverEditable ? control('financeType') : <div className={ui.field}><span>Agreement cover</span><strong>{groupFinance ? 'Shared facility' : 'Asset-specific finance'}</strong></div>;
        case 'financeType': return (coverEditable || form) && <AssetChoiceCards singleLine wrapDescriptions subtitle="Check which assets are listed in the agreement." confirmLabel="Save type" className={ui.field} fieldLabel="Agreement cover" label="What does this agreement cover?"
          value={coverEditable ? record.answers.financeType : draft?.financeType ?? ''} options={FINANCE_TYPE_OPTIONS} onChange={value=>{
            if (coverEditable) {
              if (value==='bulk_group') setPaymentEdits({});
              record.change('financeType',value);
            } else if (form) {
              if (value!==draft?.financeType) setPaymentEdits({});
              form.setAssetFinanceType(value);
            }
          }} placeholder="Choose agreement coverage"/>;
        case 'showPaymentTerms': return <FinanceOption title="Payment terms" caption="Instalments, interest and dates" checked={includeTerms}
          onChange={checked=>ownerPaperwork ? record.change(key,checked?'Yes':'No') : setTermsChoice(checked)}/>;
        case 'groupAssets': return bulkFinanceControl;
        case 'facilityOriginal': return facilityTerms && <AssetNetAmountField {...loanVatProps} className={ui.field} label="Original loan amount" explainBasis placeholder={loanHint}
          value={facilityTerms.original} onChange={value=>{
            facilityTerms.change('original',value);
            syncBalloonPrice(value);
          }}/>;
        case 'facilityRate': return facilityTerms && <label className={`${styles.field} ${ui.field}`}><span>Interest rate %</span>
          <input type="number" min="0" max="1000" step="any" placeholder={loanHint} value={facilityTerms.rate}
            onChange={event=>facilityTerms.change('rate',event.target.value)}/></label>;
        case 'financierName': return field(key,'Financier',{placeholder:'Bank or finance house'});
        case 'financeReferenceNumber': return field(key,'Agreement reference');
        case 'financeCurrentOutstandingExVat': return field(key,'Outstanding balance',{kind:'amount',placeholder:partner ? completionHint : 'Optional'});
        case 'financeOriginalAmountExVat': return field(key,'Original loan amount',{kind:'amount',placeholder:loanHint});
        case 'financeMonthlyPaymentExVat': return field(key,record.answers.paymentFrequency==='Monthly' ? 'Monthly instalment excl. VAT' : 'Instalment excl. VAT',{kind:'amount'});
        case 'financeInterestRatePercent': return field(key,'Interest rate %',{kind:'percent',placeholder:loanHint});
        case 'financeTermMonths': return field(key,'Finance term (months)',{kind:'months',placeholder:loanHint && !record.answers.agreementEnd ? 'Enter term or end date' : 'Optional'});
        case 'financeBalloonPaymentExVat': return field(key,'Balloon excl. VAT',{kind:'amount'});
        case 'balloonChoice': return <div className={ui.fieldBox}>
          <strong>Balloon payment</strong>
          <div className={ui.balloonSwitchRow}><TermsSwitch label="Balloon payment" checked={hasBalloon}
            caption={hasBalloon ? 'Has a balloon' : 'No balloon'} onChange={yes=>{
                setEnteringBalloon(yes);
                if (yes) {
                  requestAnimationFrame(()=>{
                    const input=balloonDetails.current?.querySelector('input');
                    input?.focus({preventScroll:true});
                    input?.scrollIntoView({block:'center',inline:'nearest',
                      behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
                  });
                } else {setEntryMode(undefined);changeBalloon('0',null);}
            }}/></div>
        </div>;
        case 'balloonAmount': return hasBalloon && <div ref={balloonDetails} className={ui.fieldBox+' '+ui.balloonAmount}>
          <strong>Balloon details</strong>
          <div className={ui.balloonChoice} role="group" aria-label="Enter balloon as">
            <button type="button" aria-pressed={percentMode} onClick={()=>{
              if (percentMode) return;
              setEnteringBalloon(true);setEntryMode('percent');
              const rate=Number(purchasePrice)>0 && Number(balloon)>0 ? String(Number((Number(balloon)*100/Number(purchasePrice)).toFixed(2))) : '';
              changePercentage(purchasePrice,rate);
            }}>{percentMode && '✓ '}% of purchase price</button>
            <button type="button" aria-pressed={!percentMode} onClick={()=>{
              if (!percentMode) return;
              setEnteringBalloon(true);setEntryMode('rand');changeBalloon(balloon,null);
            }}>{!percentMode && '✓ '}Rand amount</button>
          </div>
          {percentMode ? <>
            <div className={ui.balloonValues}>
              <label className={ui.field}><span>Balloon percentage (%)</span>
                <input type="number" min="0.01" max="100" step="0.01" value={percent}
                  onChange={event=>{setEnteringBalloon(true);changePercentage(purchasePrice,event.target.value);}}/>
              </label>
              <label className={ui.field}><span>{groupFinance ? 'Agreement purchase price' : 'Purchase price'} ({priceVatLabel})</span>
                <span className={ui.purchaseInput}><b aria-hidden="true">R</b><NetCurrencyInput key={loanVat} basis={loanVat} recordedGross={purchasePrice===originalLoan ? loanGross : undefined} aria-label={`Purchase price ${priceVatLabel}`} placeholder="Enter purchase price" value={purchasePrice}
                  onChange={price=>{setEnteringBalloon(true);changePercentage(price,percent);}}/></span>
              </label>
            </div>
            <div className={ui.balloonTotal}><strong>Final balloon <small>excl. VAT</small></strong>
              <output>{Number(balloon)>0 ? rand(balloon) : '—'}</output>
            </div>
          </> : <AssetNetAmountField className={ui.field} label="Final balloon amount" explainBasis placeholder={completionHint}
            value={Number(balloon)>0 ? balloon : ''} onChange={amount=>{setEnteringBalloon(true);changeBalloon(amount,null);}}/>}
        </div>;
        case 'agreementPayments': return payments && <AgreementPayments data={payments} edits={paymentEdits} showFirstDue={sharedSchedule}
          focusSchedule={ownerEntry?.field==='agreementPayments' && Boolean(form?.onReturnToSummary)}
          change={patch=>setPaymentEdits(current=>({...current,...patch}))}/>;
        case 'monthlyEstimate': return payments && payments.balanceAccess!=='hidden' && estimate && <TermsSummary data={payments} estimate={estimate}
          issue={incompleteBalloon ? balloonHint : ''} balloon={Number(balloon)>0 ? balloonSummary(estimate.plan) : ''}
          balanceBasis={balanceVat} onBalanceBasisChange={setBalanceVat} asAt={balanceDay} onDateChange={setBalanceDay} confirmed={balanceConfirmed}
          confirmation={editBalance && <TermsSwitch label="Correct outstanding balance" caption="Correct outstanding balance"
            checked={balanceConfirmed} disabled={!displayedBalance} onChange={checked=>{
              setBalanceEdit(displayedBalance && checked!==previouslyConfirmed
                ? {...displayedBalance,kind:checked ? 'agree' : 'clearAgreement'} : undefined);
            }}/>}/>;
        case 'agreementEnd': if (!ownerPaperwork) return date('financeSettlementDate','Agreement end'); break;
      }
      const [question] = questionFields(key);
      return question;
    }
    function financeGroup(title: string, ...keys: string[]) {
      const allowed = keys.filter(key => !partner || key==='sharedCoverage' || (payments && ['agreementPayments','balloonChoice','balloonAmount','monthlyEstimate'].includes(key)) || financeApplies(key));
      if (partner?.field && !allowed.includes(partner.field) && !(sharedSchedule && title==='Repayment schedule')) return;
      const fields = allowed.flatMap(key => {
        const node = control(key);
        return node ? [{key, node}] : [];
      });
      if (fields.length) groups.push({
        sharedFinanceTopic: partner ? ({
          Agreement:'Agreement details', 'Agreement terms':'Agreement terms',
          Security:'Security', Balance:'Balance', 'Finance notes':'Notes',
        } as Record<string,SharedFinanceTopic>)[title] : undefined,
        topic: board ? title as FinanceSection : undefined,
        title, fields: fields.map(({key,node}) => <Fragment key={key}><template data-question={key}/>{node}</Fragment>),
        requiresFacility: fields.some(({key}) => key === 'groupAssets'),
      });
    }

    if (!board && !sharedStatus) financeGroup('Finance status','financeStatus',...(partner ? ['financeUseReason'] : []),...(active ? ['financeType'] : []),
      ...(paid && !partner ? ['settled'] : []),...(securityApplies && !partner ? ['pledged'] : []));

    const individual = draft?.financeType==='asset_specific';
    const balanceKeys = active && !groupFinance || partner && !record.saved.financeStatus && granted.includes('balanceDate') ? ['financeCurrentOutstandingExVat','balanceDate'] : [];
    if (active || paid) financeGroup(board ? 'Agreement details' : 'Agreement',
      ...(partner?.action==='agreementDetails' ? ['sharedCoverage'] : []), ...(board && active ? ['financeType'] : []), ...(board && paid ? ['settled'] : []), 'financierName','financeReferenceNumber',
      ...(active && (partner?.action==='agreementDetails' && payments || board && ownerContext && openTopic==='Agreement details' && (individual || groupFinance)) ? ['agreementPayments'] : []),
      ...(!board && active && !groupFinance && !partner ? ['showPaymentTerms'] : []));
    if (partner || (active && (board ? individual || groupFinance : !groupFinance && includeTerms))) {
      const ownerTerms=(sharedTerms || board && ownerContext && openTopic==='Agreement terms') && !payments?.plan.revolving;
      const facilityFields=board && groupFinance && !partner;
      financeGroup('Agreement terms',facilityFields ? 'facilityOriginal' : 'financeOriginalAmountExVat',facilityFields ? 'facilityRate' : 'financeInterestRatePercent','agreementStart','agreementEnd','financeTermMonths',
        ...(partner && !sharedTerms ? ['financeBalloonPaymentExVat'] : []),...(ownerTerms ? ['balloonChoice','balloonAmount'] : []),...(sharedTerms || board && ownerContext && openTopic==='Agreement terms' ? ['monthlyEstimate'] : []));
      const instalment = ownerPaperwork && record.answers.paymentFrequency!=='Monthly' && (record.answers.paymentFrequency || !values?.financeMonthlyPaymentExVat)
        ? 'scheduledInstalment' : 'financeMonthlyPaymentExVat';
      if (sharedSchedule && active && !groupFinance && granted.includes('paymentFrequency') && !payments?.plan.revolving) {
        // Original links can edit the paper fields without access to a schedule.
        financeGroup('Repayment schedule',...(payments ? ['agreementPayments'] : ['paymentFrequency','paymentFrequencyOther',instalment]));
      }
      if (partner && (!granted.includes('paymentFrequency') || partner.field==='nextPayment')) financeGroup('Agreement terms','nextPayment');
      if (!partner && !(board && ownerContext)) financeGroup('Repayments',...(board ? balanceKeys : []),'paymentFrequency','paymentFrequencyOther',instalment,'nextPayment','financeBalloonPaymentExVat');
    }
    if (!board) financeGroup('Balance',...balanceKeys);
    if (active && groupFinance && bulkFinanceControl) financeGroup('Shared facility','groupAssets');

    const securityKeys = (partner || board) && securityApplies ? ['pledged'] : [];
    if (securityApplies && (pledged || hasRelease || record.saved.released)) {
      securityKeys.push('securityPurpose','securityPurposeOther','securityHolder','facility','securityAmountBasis','securityAmount');
      if (!partner || (partner.action==='security' && granted.includes('released'))) securityKeys.push('released');
    } else if (partner && groupFinance) securityKeys.push('facility');
    financeGroup('Security',...securityKeys);

    if (partner?.action==='settlement') financeGroup('Settlement','settled');
    if (partner?.action==='release') financeGroup('Security release','released');
    if (partner) financeGroup('Finance notes','financeNote');
  } else if (section === 'insurance' && form && draft) {
    const {setAssetInsuranceStatus} = form;
    const insured = insuranceStatus === 'Insured';
    const value = QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.label===insuranceStatus)?.value ?? 'unknown';
    showNotes = insured;
    if (insuranceBoard) {
      if (ownerContext) {
        insuranceSection('Policy schedule','Policy schedule','listing','section','cover');
        if (insured && record.answers.listing==='Under a group' && form.insuranceAssets) groups.push({
          insuranceTopic:'Policy schedule',title:'Grouped assets',hideHeading:true,fields:<InsuranceGroupedAssets assets={form.insuranceAssets}
            assetId={ownerContext.assetId} value={record.answers.groupAssetIds || ''} onChange={ids=>record.change('groupAssetIds',ids)}/>
        });
        insuranceSection('Policy schedule','Agricultural motor','agriculturalMotorLevel');
        insuranceSection('Policy details','Policy details','insuranceInsurerName','insurancePolicyNumber','insuranceStartDate','insuranceRenewalDate','policyPremium');
        insuranceSection('Sum insured','Sum insured','scheduledAmount');
        if (insured && groupedInsurance) {
          const showLimit = addingGroupLimit || Boolean(record.saved.groupLimit);
          groups.push({insuranceTopic:'Group cover',title:'Group cover',fields:<>
            {questionFields('assetGroupAmount','groupAllocation')}
            <section className={ui.groupPanel} aria-label="Group cover">
              <header><h4 className={ui.heading}>Group cover</h4><span>{groupSize} {groupSize === 1 ? 'asset' : 'assets'}</span></header>
              {questionFields('groupPremium','group')}
              {showLimit ? <div className={ui.groupLimit}>
                {questionFields('groupLimit')}
                <p>Use the group reference from the policy schedule to identify which assets share this limit.</p>
              </div> : <button type="button" className={ui.addGroupLimit} onClick={()=>setAddingGroupLimit(true)}>
                <span aria-hidden="true">+ </span>Add group limit
              </button>}
            </section>
          </>});
        }
        insuranceSection('Valuation, excess & premium','Valuation, excess & premium','basis','excess','liabilityLimit','assetPremium');
        insuranceSection('Cover terms','Cover terms','coverTerms');
        insuranceSection('Usual location','Usual location','usualLocation');
        if (insuranceRecorded || record.answers.insuranceNote) insuranceSection('Notes','Notes','insuranceNote');
      } else {
        // Before the asset exists, use the same draft fields that the add-asset form can persist.
        if (insured) groups.push(
          {insuranceTopic:'Policy details',title:'Policy details',fields:<>{field('insuranceInsurerName','Insurer name')}{field('insurancePolicyNumber','Policy number')}{date('insuranceRenewalDate','Renewal date')}</>},
          {insuranceTopic:'Sum insured',title:'Sum insured',fields:field('insuredValueExVat','Sum insured',{kind:'amount'})},
        );
        if (insuranceRecorded || draft.insuranceNote) groups.push({insuranceTopic:'Notes',title:'Notes',fields:
          <label className={ui.field}><span>Insurance note</span><textarea rows={3} maxLength={2000} value={draft.insuranceNote}
            placeholder="Optional" onChange={e=>form.updateAssetStatusDraftField('insuranceNote',e.target.value)}/></label>});
      }
    } else {
      groups.push({title:'Insurance', fields:<>
        <template data-question="insuranceStatus"/><AssetChoiceCards singleLine confirmLabel="Save status" className={ui.field} label="Insurance status" value={value}
          options={QUICK_INSURANCE_STATUS_OPTIONS} onChange={next=>{
            if (!ownerPaperwork) {setAssetInsuranceStatus(next);return;}
            const label = QUICK_INSURANCE_STATUS_OPTIONS.find(option=>option.value===next)!.label;
            record.change('insuranceStatus',label);
          }} />
        {ownerPaperwork ? questionFields('listing') : insured && <>
          {field('insuredValueExVat','Insured amount excluding VAT',{kind:'amount'})}
          {field('insuranceInsurerName','Insurer name')}
        </>}
      </>});
      if (ownerPaperwork) {
        questions('Usual location','usualLocation');
        questions('Policy details','insuranceInsurerName','insurancePolicyNumber','insuranceStartDate','insuranceRenewalDate','policyPremium');
        questions('Schedule','section','cover');
        questions('Agricultural motor','agriculturalMotorLevel');
        questions('Cover terms','coverTerms');
        questions('Group cover','group','assetGroupAmount','groupAllocation','groupPremium');
        questions('Group limit','groupLimit');
        questions('Scheduled value','scheduledAmount');
        questions('Policy terms','basis','excess','liabilityLimit','assetPremium');
        if (insured) questions('Insurance notes','insuranceNote');
      } else if (insured) groups.push({title:'Policy details',fields:<>
        {field('insurancePolicyNumber','Policy number')}{date('insuranceRenewalDate','Renewal / expiry date')}
      </>});
    }
  } else if (licenceBoard) {
    function licenceQuestions(topic:LicenceSection, ...keys:string[]) {
      const start = groups.length;
      questions(topic,...keys);
      for (const group of groups.slice(start)) group.licenceTopic = topic;
    }
    if (ownerPaperwork) {
      licenceQuestions('Deregistration details','deregistrationDate','deregistrationReason');
      licenceQuestions('Licence details','licenseRegistrationNumber','type','licenseRenewalDate',
        ...['engineNumber','registeredOwner'].filter(key=>Object.hasOwn(record.answers,key)),'titleholder');
      if (licenceRecorded || licenceAnswers.licenseNote) licenceQuestions('Notes','licenseNote');
    } else if (form && draft) {
      if (licenceHasDetails(licenceStatus)) groups.push({licenceTopic:'Licence details',title:'Licence details',fields:<>
        {field('licenseRegistrationNumber','Registration number',{kind:'registration'})}
        {licenceCanRenew(licenceStatus) && date('licenseRenewalDate','Licence disc expiry date')}
      </>});
      if (licenceRecorded || draft.licenseNote) groups.push({licenceTopic:'Notes',title:'Notes',fields:
        <label className={ui.field+' '+ui.wide}><span>Licence note</span><textarea rows={3} maxLength={2000} value={draft.licenseNote} placeholder="Optional"
          onChange={event=>form.updateAssetStatusDraftField('licenseNote',event.target.value)}/></label>});
    }
  } else if (section === 'license') {
    showNotes = licenceShowsRegistration(licenceStatus);
    groups.push({
      title: 'Licence',
      fields: <>
        <template data-question="licenseStatus"/><AssetChoiceCards confirmLabel="Save status" className={ui.field} label="Licence status" value={licenceStatus} placeholder={licenceLabels[licenceStatus]}
          labelNote={licenceExpiryNotice(licenceStatus, (ownerPaperwork ? record.answers.licenseRenewalDate : draft?.licenseRenewalDate) || '')}
          options={licenceStatusOptions} onChange={value => {
            if (!ownerPaperwork) { form?.setAssetLicenseStatus(value); return; }
            const label = licenceLabels[value];
            record.change('licenseStatus', label);
          }} />
        {ownerPaperwork ? questionFields('licenseRegistrationNumber','type','licenseRenewalDate',
        ...['engineNumber','registeredOwner'].filter(key=>Object.hasOwn(record.answers,key)),'titleholder') : <>
          {licenceHasDetails(licenceStatus) && field('licenseRegistrationNumber','Registration number',{kind:'registration'})}
          {licenceCanRenew(licenceStatus) && date('licenseRenewalDate','Licence disc expiry date')}
        </>}
      </>,
    });
    questions('Deregistration details','deregistrationDate','deregistrationReason');
  } else {
    function accountingQuestions(topic:AccountingSection, title:string, ...keys:string[]) {
      const start = groups.length;
      questions(title,...keys);
      for (const group of groups.slice(start)) group.accountingTopic = topic;
    }
    if (!accountingBoard) accountingQuestions('Accounting treatment','Classification','treatment','assetClass');
    if (estimatedBooks && endpoint && (!accounting?.field || bookFields.some(f=>f.key===accounting.field))) {
      groups.push({accountingTopic:'Value in your accounts',title:'Value in your accounts',fields:
        <StraightLineBookValues key={endpoint+record.conflicts.join('|')} ref={bookEditor} endpoint={endpoint} answers={record.answers} onBlocked={setBookSaveBlocked}/>});
    } else if (visibleQuestion(bookFields[0],record.answers)) {
      const keys = accounting?.field === 'carrying' ? ['bookDate','carrying'] : ['bookDate','carrying','accumulated'];
      accountingQuestions('Value in your accounts','Value in your accounts',...keys);
    }
    if (accounting?.field === 'reference' || accounting?.field === 'supplier') {
      accountingQuestions('Acquisition details','Purchase details','supplier','reference');
    } else {
      accountingQuestions('Acquisition details','Acquisition details','acquisitionDate','acquisitionCost','supplier','reference');
    }
    accountingQuestions('Asset status','Asset status',...(accountingBoard ? ['assetClass'] : []),'disposition','inUse',...(!accountingBoard ? ['depreciates','fullyDepreciated'] : []));
    accountingQuestions('Disposal details','Disposal details','disposalDate','proceeds','disposalReference');
    // Keep the correction field mounted while the user resolves a saved date conflict.
    const reviewAcquisition = accountingBoard && record.answers.depreciates==='Yes' && record.saved.acquisitionDate && (
      (record.saved.start && record.saved.start < record.saved.acquisitionDate && record.saved.earlyStartConfirmed !== 'Confirmed by accountant') ||
      (record.saved.available && record.saved.available < record.saved.acquisitionDate));
    accountingQuestions('Depreciation setup','Depreciation setup',...(accountingBoard ? ['depreciates'] : []),
      ...(reviewAcquisition ? ['acquisitionDate'] : []),'available','start','earlyStartConfirmed','method','methodOther');
    const method=record.answers.method;
    const termsRecorded=hasDepreciationTerms(record.answers);
    const methodChosen=Boolean(method && method!=='To confirm');
    if (!accountingBoard || termsRecorded || methodChosen) {
      const keys=['life','depreciationRate','estimatedUnits','unitName','residual'].filter(key=>{
        if (!accountingBoard || record.answers[key]) return true;
        if (key==='residual' && record.answers.residualVat) return true;
        return methodChosen && (key!=='life' || method==='Straight-line');
      });
      const title=accountingBoard && method && method!=='To confirm' ? (method==='Other' ? record.answers.methodOther || 'Depreciation' : method)+' details' : 'Depreciation terms';
      accountingQuestions('Depreciation terms',title,...keys);
    }
    accountingQuestions('Notes',accountingBoard ? 'Notes' : 'Accounting notes','note');
  }

  if (section === 'finance' && form && draft) {
    const update = form.updateAssetStatusDraftField;
    const note = showNotes && <label className={`${styles.field} ${ui.field}`}>
      <span>Finance note</span><textarea rows={2} value={draft.financeNote} onChange={e=>update('financeNote',e.target.value)} placeholder="Optional" />
    </label>;
    if (note) groups.push({topic:'Notes',title:board ? 'Notes' : 'Finance notes',fields:note});
  } else if (section === 'license' && ownerPaperwork && !licenceBoard) {
    questions('Licence notes','licenseNote');
  } else if (((section === 'license' && !licenceBoard) || (section === 'insurance' && !ownerPaperwork && !insuranceBoard)) && showNotes && form && draft) {
    const update = form.updateAssetStatusDraftField;
    const label = PAPERWORK_LABELS[section];
    const key = `${section}Note` as const;
    groups.push({title:`${label} notes`,fields:<label className={`${styles.field} ${ui.field} ${ui.wide}`}>
      <span>{label} note <small>(optional)</small></span>
      <textarea rows={3} value={draft[key]} onChange={event => update(key, event.target.value)} placeholder="Optional" />
    </label>});
  }

  if (documentControls?.[section] && (!accounting || accountingBoard || (!accounting.field && groups.length>0)) && !partner) {
    groups.push({topic:'Documents',licenceTopic:'Documents',insuranceTopic:'Documents',accountingTopic:'Documents',title:section === 'accounting' || section === 'finance' || insuranceBoard || licenceBoard ? 'Documents' : 'Choose files', fields:<div className={ui.wide}>{documentControls[section]}</div>});
  }

  if (accounting && !groups.length) groups.push({title:'Accounting',fields:<p>This question does not apply to this asset.</p>});
  const financeUnavailable = partner && !groups.length;
  if (financeUnavailable) groups.push({title:'Finance',fields:<p>{
    partner.field ? 'This detail is no longer available to edit.' :
    partner.action==='confirmStatus' ? 'Choose a finance status.' :
    groupFinance && partner.action==='statement' ? 'The owner records the balance on the shared finance agreement.' :
    financeStatus==='Unknown' ? 'The owner or an authorised financier can confirm the finance status in Paperwork.' :
    'This action does not apply to the current finance status.'
  }</p>});

  const topics: FinanceSection[] = ['Finance status'];
  if (board) {
    for (const {topic} of groups) {
      if (topic === 'Documents' && statusChoice === 'unknown' && !financeStatusRecorded && !board.documents && !board.queuedDocuments) continue;
      if (topic && !topics.includes(topic)) topics.push(topic);
    }
    groups = groups.filter(item => item.topic === openTopic);
  }
  if (insuranceBoard) {
    for (const {insuranceTopic} of groups) {
      if (insuranceTopic === 'Documents' && !insuranceRecorded && !insuranceBoard.documents && !insuranceBoard.queuedDocuments) continue;
      if (insuranceTopic && !insuranceTopics.includes(insuranceTopic)) insuranceTopics.push(insuranceTopic);
    }
    if (claims.url) {
      const location = insuranceTopics.indexOf('Usual location');
      insuranceTopics.splice(location < 0 ? insuranceTopics.length : location + 1, 0, 'Claims history');
    }
    groups = groups.filter(group=>group.insuranceTopic === openTopic);
  }
  const licenceTopics:LicenceSection[] = sharedRecord && record.allowedFields && !record.allowedFields.includes('licenseStatus') ? [] : ['Licence status'];
  if (licenceBoard) {
    for (const {licenceTopic} of groups) {
      if (licenceTopic==='Documents' && !sharedRecord && !licenceRecorded && !licenceBoard.documents && !licenceBoard.queuedDocuments) continue;
      if (licenceTopic && !licenceTopics.includes(licenceTopic)) licenceTopics.push(licenceTopic);
    }
    groups = groups.filter(group=>group.licenceTopic===openTopic);
  }
  const accountingTopics = accountingBoard ? (accountingFlow ?? accountingSections).filter(topic=>
    (topic==='Accounting treatment' && (!accounting || record.allowedFields?.includes('treatment') && (!accountingScope || accountingScope.includes('treatment')))) || groups.some(group=>group.accountingTopic===topic) &&
      (accounting || record.saved.treatment || hasAccountingDetails(topic,record.saved,accountingBoard))) : [];
  // Opening a Manage action starts at the first applicable owner screen. For example,
  // a held asset needs a disposal status before it can have proceeds or a disposal date.
  const [enteredFlow,setEnteredFlow] = useState(false);
  const entryTopic = accountingTopics[0];
  useEffect(()=>{
    if (!accountingFlow || enteredFlow || !record.loaded) return;
    setEnteredFlow(true);
    if (entryTopic==='Accounting treatment') setChooseTreatment(true);
    else setOpenTopic(entryTopic);
  },[accountingFlow,enteredFlow,record.loaded,entryTopic]);

  const sharedTopics=Array.from(new Set(groups.flatMap(group=>group.sharedFinanceTopic ? [group.sharedFinanceTopic] : [])));
  const firstFinanceTopic=sharedTopics[0];
  const [enteredFinance,setEnteredFinance]=useState(false);
  useEffect(()=>{
    if (financeSections && record.loaded && !enteredFinance && firstFinanceTopic) {
      setOpenTopic(firstFinanceTopic);
      setEnteredFinance(true);
    }
  },[financeSections,record.loaded,enteredFinance,firstFinanceTopic]);
  if (financeSections && openTopic) groups=groups.filter(group=>group.sharedFinanceTopic===openTopic);
  const documentsGroupData = groups.find(item=>item.title==='Documents');
  if (accountingBoard) groups = groups.filter(group=>group.accountingTopic===openTopic);
  // Resolve shortcuts against the current server record, not a possibly older share snapshot.
  useLayoutEffect(()=>{
    if (!licenceEntry || !record.loaded || licenceOpened.current) return;
    licenceOpened.current = true;
    if ('onLicenceStatus' in props && record.saved.licenseStatus) props.onLicenceStatus?.(record.saved.licenseStatus);
    if (licenceTopics.includes(licenceEntry)) openBoardTopic(licenceEntry);
  },[licenceEntry,record.loaded,record.saved.licenseStatus]);
  useLayoutEffect(()=>{
    if (!ownerEntry || !record.loaded || !hasBoard || ownerOpened.current) return;
    ownerOpened.current = true;
    const available = board ? topics : insuranceBoard ? insuranceTopics : licenceBoard ? licenceTopics : accountingTopics;
    const entry = resolveInsuredAmount(ownerEntry,record.answers);
    const topic = availableOwnerTopic(entry,available);
    if (!topic) return;
    openBoardTopic(topic);
    setEntryField(entry.field);
    if (ownerEntry.field === 'financeUseReason' && statusChoice === 'not_applicable') setChoosingReason(true);
  },[ownerEntry,record.loaded,hasBoard]);
  const atOverview = hasBoard && !openTopic;
  function returnToOverview() {
    // A direct follow-up returns to the refreshed list only once the editor
    // has completed its normal validation, save or discard path.
    if (ownerEntry && form?.onReturnToSummary && !ownerContext?.assetSavePending) {
      form.onReturnToSummary();
      return;
    }
    setEntryField(undefined);
    setPaymentEdits({});
    setBalanceEdit(undefined);
    setAddingGroupLimit(false);
    if (licenceEntry || (financeSections && sharedTopics.length<=1) || accountingFlow?.length===1) { finish(); return; }
    setChooseTreatment(false);
    setStatusSelection(undefined);
    setOpenTopic(undefined);
  }
  const initialStatus = licenceBoard
    ? licenceRecorded && licenceStatusOptions.some(option => option.value === licenceStatus) ? licenceStatus : ''
    : insuranceBoard
      ? insuranceRecorded ? QUICK_INSURANCE_STATUS_OPTIONS.find(o=>o.label===insuranceStatus)?.value ?? 'unknown' : ''
      : statusChoice==='unknown' || statusChoice==='no' ? '' : statusChoice;
  function openBoardTopic(topic: BoardTopic) {
    setEntryField(undefined);
    if (topic==='Agreement terms') {
      setBalanceVat('Including VAT');
      setBalanceDay(localFinanceDay());
    }
    setEnteringBalloon(false);
    setEntryMode(undefined);
    lastTopic.current = topic;
    if (topic === 'Accounting treatment') setChooseTreatment(true);
    else if (topic === 'Finance status' || topic === 'Licence status' || topic === 'Insurance status') {
      if (topic === 'Finance status') {
        setChoosingReason(false);
        setUseReason(draft?.financeUseReason);
      }
      setStatusSelection(initialStatus);
    } else setOpenTopic(topic);
  }

  function cancelStatusChoice() {
    if (licenceEntry) return finish();
    record.discardChange(licenceBoard ? 'licenseStatus' : 'insuranceStatus');
    setStatusSelection(undefined);
  }

  const showPurchaseUpload = section === 'accounting' && documentsGroupData && groups.some(group=>group.title==='Acquisition details');
  const editorTitle = atOverview || !hasBoard ? PAPERWORK_LABELS[section]+' paperwork' : openTopic==='Depreciation terms' ? groups[0]?.title || openTopic : openTopic;
  const singleGroup = groups.length===1 ? groups[0] : undefined;
  const taskTopic = openTopic || singleGroup?.sharedFinanceTopic || singleGroup?.accountingTopic || singleGroup?.licenceTopic || singleGroup?.insuranceTopic;
  const taskTitle = partner?.field==='nextPayment' ? 'Next payment due' : (taskTopic && taskQuestions[taskTopic]) || (!openTopic && singleGroup ? singleGroup.title : editorTitle);
  const facilitySize = board?.facility?.members ?? 0;
  let taskHint: string | undefined;
  if (partner && record.saved.sharedFacility==='Yes' && !financeUnavailable && ['agreementDetails','agreementTerms'].includes(partner.action)) {
    taskHint = partner.action==='agreementDetails'
      ? 'The financier and reference apply to all linked assets. You need update access to each one.'
      : 'Agreement dates apply to all linked assets. You need update access to each one.';
  } else if (board && groupFinance && facilitySize>1 && ['Agreement details','Agreement terms'].includes(openTopic || '')) {
    taskHint = facilitySize===2 ? 'Applies to both selected assets.' : `Applies to all ${facilitySize} selected assets.`;
  } else if (openTopic === 'Valuation, excess & premium') {
    taskHint = insuredAssetTitle;
  } else if (openTopic === 'Policy details' && groupSize > 1) {
    taskHint = 'These assets share the same policy details.';
  } else if (accountingBoard && openTopic) {
    taskHint = accountingSectionHelp(openTopic as AccountingSection);
  }
  const loading = Boolean(ownerPaperwork && !record.loaded);
  const onlySecurityEdits = section === 'finance' && record.dirty && record.dirtyKeys.every(isSecurityField);
  const waitingForAsset = Boolean(ownerContext?.assetSavePending && record.dirty && !onlySecurityEdits);
  const busy = savingSection || isSavingAssetStatus || waitingForAsset;
  const hasPendingEdits = paymentDirty || record.dirty || form?.sharedDraftDirty || Boolean(ownerContext?.assetSavePending || ownerContext?.financeDirty);
  function finish() {
    if (sharedRecord) return sharedRecord.returnToPaperwork();
    if (section==='accounting' || (ownerContext && section!=='finance')) return ownerContext?.returnToPaperwork();
    return form?.finishAssetStatusSection(section);
  }

  async function saveSharedPayment(version:string,action:import('../lib/finance-repayments').RepaymentAction|{kind:'editSchedule';edits:PaymentEdits}) {
    if (!sharedRecord) throw Error('Reopen the shared agreement.');
    const response=await fetch(sharedRecord.endpoint.split('/role-paperwork')[0]+'/repayments',{
      method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,action}),
    });
    if (!response.ok) throw Error((await response.json()).error || 'Could not save repayments.');
    sharedRecord.onPersisted();
    return {item:undefined,repayments:await record.readRepayments()};
  }

  async function navigate(destination: () => void | Promise<void>, overrides?: Record<string,string>, confirmed = false, saveTopic?:BoardTopic):Promise<boolean> {
    const securityChoice = section === 'finance' && Boolean(overrides && Object.keys(overrides).every(isSecurityField));
    const securityOnly = overrides ? securityChoice : onlySecurityEdits;
    if (navigating.current || isSavingAssetStatus || (saveTopic==='Agreement terms' && incompleteBalloon)) return false;
    if (!securityOnly && ownerContext?.assetSavePending && (record.dirty || overrides)) return false;
    if (!securityChoice && editor.current?.querySelector<HTMLInputElement>('input:invalid')?.reportValidity() === false) return false;
    if (section==='finance' && !securityOnly) {
      const issue=settlementChangeIssue(record.saved,{...record.answers,...overrides});
      if (issue) {
        record.setError(issue);
        return false;
      }
    }
    if (partner && !confirmed && (!record.saved.financeStatus || record.saved.financeStatus==='Financed') &&
        ((record.dirtyKeys.includes('settled') && record.answers.settled) || overrides?.financeStatus==='Paid off')) {
      setConfirmEvent({proceed:async()=>{setConfirmEvent(undefined);await navigate(destination,overrides,true,saveTopic);}});
      return false;
    }
    navigating.current = true;
    if (saveTopic) setSavingSection(true);
    try {
      if (saveTopic && section==='finance' && ownerContext && !await ownerContext.saveFinanceSection(saveTopic)) return false;
      if ((record.dirty || overrides) && ownerPaperwork) {
        ownerPaperwork.setSaving(true);
        try {
          const item = await record.save(overrides, securityOnly ? isSecurityField : undefined);
          if (item) ownerContext?.onSaved(item, securityOnly, section==='insurance' && Boolean(record.answers.groupAssetIds?.includes(',') || record.saved.groupAssetIds?.includes(',')));
          if (licenceEntry && 'onLicenceStatus' in props && (overrides?.licenseStatus || record.dirtyKeys.includes('licenseStatus')))
            props.onLicenceStatus?.(overrides?.licenseStatus || record.answers.licenseStatus);
          sharedRecord?.onPersisted();
        } catch (error) {
          record.setError(error instanceof Error ? error.message : 'Could not save paperwork. Try again.');
          return false;
        } finally {
          ownerPaperwork.setSaving(false);
        }
      }
      const prior=payments;
      if ((ownerContext || partner) && section==='finance' && prior && (saveTopic==='Agreement terms' || saveTopic==='Agreement details')) {
        let fresh=await record.readRepayments();
        if (fresh.needsFacility || fresh.shared!==groupFinance) throw Error('The agreement coverage changed. Reopen the agreement to review its payments.');
        for (const key of Object.keys(paymentEdits) as (keyof PaymentEdits)[]) {
          if (JSON.stringify(fresh.plan[key])!==JSON.stringify(prior.plan[key]) && JSON.stringify(fresh.plan[key])!==JSON.stringify(paymentEdits[key])) {
            throw Error('The payment schedule changed. Reopen the agreement to review the latest details.');
          }
        }
        const {plan,automatic,proposal}=resolvePayments(fresh,paymentEdits);
        if (Object.keys(paymentEdits).length || (proposal && (plan.due!==fresh.plan.due || plan.frequency!==fresh.plan.frequency || Number(plan.instalment)!==Number(fresh.plan.instalment)))) {
          const issue=scheduleIssue(plan);
          if (issue) throw Error(issue);
          const result=partner ? await saveSharedPayment(fresh.version,{kind:'editSchedule',edits:paymentEdits}) :
            await record.saveRepaymentAction(fresh.version,{kind:'schedule',plan,automaticInstalment:automatic});
          fresh=result.repayments;
          if (ownerContext && result.item) ownerContext.onSaved(result.item);
        }
        if (saveTopic==='Agreement terms' && confirmationToSave) {
          const requested=confirmationToSave.kind==='agree' ? confirmationToSave : null;
          if (!sameDatedBalance(fresh.agreed,requested) || (requested && !sameDatedBalance(fresh.statement,requested))) {
            if (!sameDatedBalance(fresh.agreed,prior.agreed) || (requested && !sameDatedBalance(fresh.statement,prior.statement))) {
              setBalanceEdit(undefined);
              throw Error('The balance confirmation changed. Review the latest balance before saving.');
            }
            const result=partner ? await saveSharedPayment(fresh.version,confirmationToSave) : await record.saveRepaymentAction(fresh.version,confirmationToSave);
            if (requested && ownerContext && result.item) ownerContext.onSaved(result.item,false,false,result);
          }
        }
        if (groupFinance && (paymentDirty || proposal)) ownerContext?.refreshFacility?.();
      }
      if (section==='finance' && ownerContext?.financeDirty && saveTopic && !record.dirty && !overrides) record.retry();
      await destination();
      return true;
    } catch (error) {
      record.setError(error instanceof Error ? error.message : 'Could not save the agreement.');
      return false;
    } finally {
      navigating.current = false;
      if (saveTopic) setSavingSection(false);
    }
  }

  function saveChoice(updates:Answers,sectionFinished:boolean) {
    return navigate(()=>{if (sectionFinished) returnToOverview();},updates,false,openTopic);
  }

  async function saveFinanceChoice(status:FinanceStatusChoice, reason?:FinanceUseReason) {
    if (sharedStatus) {
      await navigate(finish,{financeStatus:financeLabels[normalizeFinanceStatusChoice(status)],...(reason ? {financeUseReason:financeUseReasons.find(option=>option.value===reason)!.label} : {})});
      return;
    }
    if (navigating.current) return;
    navigating.current=true;
    try {
      if (ownerContext) {
        if (status!==statusChoice || reason!==draft?.financeUseReason || !financeStatusRecorded) {
          if (!await ownerContext.saveFinanceStatus(status,reason)) return;
        }
      } else form?.setAssetFinanceStatus(status,reason);
      setStatusConfirmed(true);
      setSettlementOpen(false);
      returnToOverview();
    } finally { navigating.current=false; }
  }

  function leaveOwnerEditor(destination:()=>void, dialogDirty = false) {
    if (dialogDirty || pendingConfirmation || paymentDirty || record.dirty || (section==='finance' && ownerContext?.financeDirty) || bookEditor.current?.hasEdits()) {
      setDiscardDestination(()=>destination);
    } else destination();
  }

  function exitSection() {
    if (openTopic==='Claims history') return closeClaims.current?.();
    if (busy || ownerContext?.assetSavePending) return;
    if (licenceEntry && !loading) return leaveOwnerEditor(finish);
    if (ownerContext && !loading) {
      leaveOwnerEditor(openTopic ? returnToOverview : ownerContext.returnToPaperwork);
      return;
    }
    if (loading) ownerPaperwork?.returnToPaperwork();
    else if (hasBoard && openTopic) {
      if (hasPendingEdits) void navigate(returnToOverview,undefined,false,openTopic);
      else returnToOverview();
    } else void navigate(finish);
  }

  // A card shortcut skips the menu and overview on entry. Only its close
  // action should skip them on return. Explicit Back buttons keep their path.
  const returnToCard = ownerContext && form?.onExitToCard;
  const exitToCard = returnToCard ? (dialogDirty = false) => {
    if (busy || ownerContext?.assetSavePending || discardDestination) return;
    if (openTopic==='Claims history') return closeClaims.current?.();
    leaveOwnerEditor(returnToCard,dialogDirty);
  } : undefined;
  const closeEditor = exitToCard ? () => exitToCard() : exitSection;
  const closeChoice = entryField && exitToCard ? () => exitToCard(
    statusSelection!==initialStatus || Boolean(board && choosingReason && useReason!==draft?.financeUseReason),
  ) : undefined;
  useLayoutEffect(() => {
    if (!exitRef) return;
    exitRef.current = closeEditor;
    return () => { exitRef.current = null; };
  });

  const waitingForFacility = board && groupFinance && !facilityTerms && (openTopic==='Agreement details' || openTopic==='Agreement terms');
  const sectionBlocked = busy || loading || Boolean(waitingForFacility || ownerContext?.assetSavePending);
  const singleTopic=partner?.action==='settlement' ? 'Settlement' : partner?.action==='release' ? 'Security release' : undefined;
  function currentDetail():SectionSummary|undefined {
    if (sectionBlocked) return;
    if (singleTopic) return sharedFinanceSummary(singleTopic,record.answers,granted);
    if (!openTopic) return;
    // The dated book editor reviews its live selection rather than the last saved date.
    if (estimatedBooks && openTopic==='Value in your accounts') return;
    if (accountingBoard) return accountingTile(openTopic as AccountingSection,record.answers,accountingBoard);
    if (licenceBoard) return licenceTile(openTopic as LicenceSection,licenceStatus,licenceRecorded,ownerPaperwork ? record.answers : licenceAnswers,licenceBoard);
    if (insuranceBoard) return insuranceTile(openTopic as InsuranceSection,record.answers,insuranceRecorded,insuranceBoard);
    if (board && draft) return financeSectionSummary(openTopic as FinanceSection,draft,statusChoice,record.answers,{...board,statusRecorded:financeStatusRecorded,repayments:record.repayments});
    if (financeSections) return sharedFinanceSummary(openTopic,record.answers,granted);
  }
  const basicDraft=!hasBoard && draft && !ownerPaperwork;
  const detail=basicDraft ? draftGuidance(section,draft) : currentDetail();
  const overlay=Boolean(discardDestination || chooseTreatment || statusSelection!==undefined || confirmEvent || settlementOpen);
  usePaperworkGuidance(editor,basicDraft ? section : singleTopic ?? openTopic,detail,{financeType:draft?.financeType || '',...record.answers},sectionBlocked || overlay);
  useSharedPaperworkShortcut(editor,shortcutField,!atOverview && !sectionBlocked && !overlay);
  // The three status links on the standard Asset card open the section overview.
  useEffect(()=>{
    if (!returnToCard || ownerEntry || ownerOpened.current || !atOverview || sectionBlocked || overlay) return;
    const frame = requestAnimationFrame(()=>{
      const kind = section==='license' ? 'licence' : section;
      const tile = editor.current?.querySelector<HTMLElement>(`button[data-${kind}-section$=" status"]`);
      if (!tile) return;
      ownerOpened.current = true;
      tile.scrollIntoView({block:'nearest'});
      pulseRegisterField(tile);
    });
    return ()=>cancelAnimationFrame(frame);
  },[returnToCard,ownerEntry,atOverview,sectionBlocked,overlay,section]);
  const statementField = !sectionBlocked && !overlay && payments && !payments.needsFacility && !balanceConfirmed &&
    (entryField === 'financeCurrentOutstandingExVat' || entryField === 'balanceDate') ? entryField : undefined;
  useEffect(()=>{
    if (!entryField || !openTopic || sectionBlocked || overlay) return;
    // Wait for the task heading's normal focus and any shared facility data.
    // Consume the shortcut even if a conditional field is no longer visible.
    const frame = requestAnimationFrame(()=>{
      setEntryField(undefined);
      if (statementField) return; // The statement dialog handles its own focus.
      const key = entryField === 'sharedFacility' ? 'groupAssets'
        : entryField === 'financeCurrentOutstandingExVat' || entryField === 'balanceDate' ? 'monthlyEstimate' : entryField;
      const row = editor.current?.querySelector(`template[data-question="${key}"]`)?.nextElementSibling;
      const paymentDate = key==='agreementPayments' ? row?.querySelector<HTMLElement>('[data-payment-date] input:enabled:not([type=hidden])') : undefined;
      const control = paymentDate ?? row?.querySelector<HTMLElement>('input:enabled:not([type=hidden],[type=checkbox],[readonly]),textarea:enabled,select:enabled')
        ?? row?.querySelector<HTMLElement>('button:enabled,input[type=checkbox]:enabled');
      const target = key==='monthlyEstimate' ? row?.querySelector<HTMLElement>('[data-agreement-balance]')
        : control?.getClientRects().length ? control : undefined;
      const destination = target ?? (row instanceof HTMLElement ? row : editor.current?.querySelector('fieldset'));
      if (destination === control) control?.focus({preventScroll:true});
      destination?.scrollIntoView({block:'nearest'});
      pulseRegisterField(destination);
    });
    return ()=>cancelAnimationFrame(frame);
  },[entryField,openTopic,sectionBlocked,overlay,statementField,headerHost]);
  const incompleteFacility = facilityReady === false && groups.some(group=>group.requiresFacility);
  const sharedEditor = Boolean(sharedRecord || form?.saveSharedDraft);
  const sectionEditor = Boolean(form?.saveSharedDraft) || (hasBoard ? Boolean(openTopic) : Boolean(ownerPaperwork));
  const securitySaveAvailable = !hasBoard && onlySecurityEdits && !busy && !loading;
  const confirmingBooks = estimatedBooks && groups.some(g=>g.accountingTopic==='Value in your accounts') &&
    (Boolean(accountingBoard) || groups.length===1);
  function saveSection() {
    const books = bookEditor.current?.confirmedChanges();
    if (books===null) return;
    void navigate(()=>{
      if (form?.saveSharedDraft) return form.saveSharedDraft();
      if (hasBoard) returnToOverview();
      else if (!ownerContext?.assetSavePending) finish();
    },books,false,sharedSchedule && paymentDirty ? 'Agreement details' : openTopic);
  }
  const reviewMessages = <>
    {identityCheck && (atOverview || openTopic==='Licence details') && <p role="status" className={ui.reviewMessage}>Another asset has the same {identityCheck}. Check the licence disc.</p>}
    {renewalConflict ? <p role="status" className={ui.reviewMessage}>
      This disc is marked Expired. Check the expiry date or{' '}
      <button type="button" className={ui.textAction} disabled={sectionBlocked} onClick={()=>{
        if (ownerPaperwork) record.change('licenseStatus',licenceLabels.yes);
        else form?.setAssetLicenseStatus('yes');
      }}>Mark as Licensed</button>
    </p> : detail?.review && <p role="status" className={ui.reviewMessage}>{detail.review}</p>}
    {section==='license' && openTopic==='Licence details' && record.saved.licenseStatus===licenceLabels.expired &&
      licenceStatus==='yes' && !detail?.review && <p role="status" className={ui.guidance}>Save to mark this disc as Licensed.</p>}
  </>;
  if (openTopic==='Claims history' && claims.url) return <InsuranceClaims source={claims} footerHost={footerHost}
    closeRef={closeClaims} back={returnToOverview} insurer={record.saved.insuranceInsurerName || draft?.insuranceInsurerName || ''}
    policy={record.saved.insurancePolicyNumber || draft?.insurancePolicyNumber || ''}/>;
  const navigation = (
    <div className={styles.assetUpdateFooterActions}>
      {ownerContext?.retryAssetSave && <button type="button" className={styles.secondaryButton} onClick={ownerContext.retryAssetSave}>Retry save</button>}
      {openTopic && ((financeSections && sharedTopics.length>1) || (accountingFlow && accountingTopics.length>1)) && <button type="button" className={styles.secondaryButton}
        disabled={sectionBlocked} onClick={exitSection}>Back to sections</button>}
      {!hasBoard && exitRef && <button type="button" className={styles.secondaryButton} disabled={busy || ownerContext?.assetSavePending} onClick={closeEditor}>Exit</button>}
      {!hasBoard && !sharedEditor && onReturn && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={()=>void navigate(onReturn)}>Back to paperwork</button>}
      {(sharedTerms || board && ownerContext) && payments && editBalance && openTopic==='Agreement terms' && !balanceConfirmed && groups.some(group=>(sharedTerms ? group.sharedFinanceTopic : group.topic)===openTopic) &&
        <StatementBalanceAction initialField={statementField} onExitToCard={exitToCard} inclusiveDefault={!!partner} data={termsPlan ? {...payments,plan:termsPlan} : payments} balanceBasis={balanceVat} disabled={sectionBlocked} onSave={async (version,statement)=>{
          if (sharedTerms) {await saveSharedPayment(version,{kind:'statement',statement});return;}
          const result=await record.saveRepaymentAction(version,{kind:'statement',statement});
          ownerContext?.onSaved(result.item,false,false,result);
          if (!hasPendingEdits && (ownerEntry?.field==='financeCurrentOutstandingExVat' || ownerEntry?.field==='balanceDate')) {
            form?.onReturnToSummary?.();
          }
        }}/>}
      {financeUnavailable || (partner && !record.loaded) ? null : sectionEditor ? <button type="button" data-paperwork-save className={styles.primaryButton}
        disabled={(sectionBlocked && !securitySaveAvailable) || incompleteFacility || incompleteBalloon || bookSaveBlocked || confirmRenewal} onClick={saveSection}>
        {savingSection || isSavingAssetStatus ? 'Saving…' : confirmingBooks ? 'Confirm and save' : 'Save'}
      </button> : ownerContext && atOverview && !hasPendingEdits ? (
        <button type="button" className={styles.primaryButton} disabled={busy} onClick={form?.onReturnToSummary ? closeEditor : exitSection}>{form?.onReturnToSummary ? 'Back to summary' : 'Back to paperwork'}</button>
      ) : <button type="button" className={styles.primaryButton} disabled={sectionBlocked || incompleteFacility}
        onClick={()=>void navigate(finish)}>
        {loading ? 'Loading…' : ownerContext?.assetAutosaving || isSavingAssetStatus ? 'Saving…' : ownerContext && atOverview ? 'Save and return' : 'Done'}
      </button>}
    </div>
  );
  return (
    <>
      {discardDestination && <PaperworkDiscardDialog onKeep={()=>setDiscardDestination(null)} onDiscard={()=>{
        setPaymentEdits({});
        record.discardEdits();
        if (section === 'finance' && ownerContext?.financeDirty) ownerContext.discardFinanceEdits();
        setDiscardDestination(null);
        discardDestination();
      }}/>}
      {accountingBoard && chooseTreatment && <AccountingTreatmentDialog pulseOnOpen={shortcutField==='treatment' || Boolean(entryField)} onExitToCard={entryField ? exitToCard : undefined} answers={record.saved} busy={sectionBlocked} error={record.error}
        onClose={()=>{record.discardChange('treatment');record.discardChange('customTreatment');returnToOverview();}}
        onSave={(value,custom)=>{
          if (record.saved.treatment===value && (record.saved.customTreatment || '')===custom && !record.dirty) {
            returnToOverview();
            return;
          }
          void navigate(returnToOverview,{treatment:value,customTreatment:custom});
        }}/>}
      {(insuranceBoard || licenceBoard) && statusSelection !== undefined && <AssetChoiceDialog groupLabel={licenceBoard ? 'Licence status' : 'Insurance status'} title={licenceBoard ? 'What is the current licence status?' : 'Is this asset insured?'}
        subtitle={licenceBoard ? (clearsLicenceDetails ? 'Saving this status clears details specific to the previous status. Your registration number, notes and documents stay with the asset.' : 'Choose the current status from the asset’s licensing records.') : insuranceStatus === 'Insured' && statusSelection !== 'yes' ?
          'Saving this status clears the current policy and cover details. Your notes and documents stay with the asset.' : ''}
        singleLine wrapDescriptions options={licenceBoard ? licenceStatusOptions : QUICK_INSURANCE_STATUS_OPTIONS} value={statusSelection} busy={sectionBlocked}
        pulseOnOpen={!!entryField || shortcutField==='licenseStatus'} onSelect={setStatusSelection} onBack={cancelStatusChoice} onClose={closeChoice ?? cancelStatusChoice}
        error={record.error} confirmAction={<button type="button" className={styles.primaryButton} disabled={sectionBlocked || !statusSelection} onClick={()=>{
          const choices=licenceBoard ? licenceStatusOptions : QUICK_INSURANCE_STATUS_OPTIONS;
          const selected=choices.find(option=>option.value===statusSelection);
          if (!selected) return;
          const key=licenceBoard ? 'licenseStatus' : 'insuranceStatus';
          if (ownerPaperwork && (licenceBoard ? licenceRecorded : insuranceRecorded) && record.saved[key] === selected.label) {
            returnToOverview();
            return;
          }
          void navigate(()=>{
            if (!ownerPaperwork && licenceBoard) form?.setAssetLicenseStatus(selected.value);
            else if (!ownerPaperwork) form?.setAssetInsuranceStatus(selected.value);
            setStatusConfirmed(true);
            returnToOverview();
          }, ownerPaperwork ? {[key]:selected.label} : undefined);
        }}>Save status</button>} />}
      {(board || sharedStatus) && !confirmEvent && statusSelection !== undefined && (choosingReason
        ? <AssetChoiceDialog key="finance-reason" title="Why is this asset on your register?"
            singleLine wrapDescriptions options={[...financeUseReasons]} value={useReason ?? ''} busy={sectionBlocked}
            error={record.error || form?.assetStatusError} onSelect={setUseReason}
            pulseOnOpen={entryField==='financeUseReason'}
            onBack={()=>setChoosingReason(false)} onClose={closeChoice ?? (sharedStatus ? finish : ()=>setStatusSelection(undefined))}
            confirmAction={<button type="button" className={styles.primaryButton} disabled={sectionBlocked || !useReason}
              onClick={()=>useReason && void saveFinanceChoice('not_applicable',useReason)}>Save status</button>}/>
        : <AssetChoiceDialog key="finance-status" groupLabel="Finance status" title="How was this asset financed?"
            singleLine wrapDescriptions options={[...currentFinanceOptions]} value={statusSelection}
            busy={sectionBlocked} error={record.error || form?.assetStatusError} onSelect={setStatusSelection}
            pulseOnOpen={shortcutField==='financeStatus' || (!!entryField && entryField!=='financeUseReason')}
            onBack={sharedStatus ? finish : ()=>setStatusSelection(undefined)} onClose={closeChoice ?? (sharedStatus ? finish : ()=>setStatusSelection(undefined))}
            beforeBackAction={<button type="button" className={ui.textAction} disabled={sectionBlocked} onClick={()=>{
                if (sharedStatus) return finish();
                if (statusChoice==='unknown' && ownerContext && !financeStatusRecorded) {
                  void navigate(()=>{setStatusConfirmed(true);returnToOverview();},{financeStatusConfirmed:'Yes'});
                } else if (statusChoice==='unknown') void saveFinanceChoice('unknown');
                else returnToOverview();
              }}>Confirm later</button>}
            confirmAction={<button type="button" className={styles.primaryButton} disabled={sectionBlocked || !statusSelection} onClick={()=>{
                if (statusSelection==='not_applicable') setChoosingReason(true);
                else if (!partner && statusChoice==='yes' && statusSelection==='paid') {
                  setStatusSelection(undefined); setSettlementDate(''); setSettlementOpen(true);
                } else if (statusSelection) void saveFinanceChoice(statusSelection);
              }}>{statusSelection==='not_applicable' ? 'Continue' : 'Save status'}</button>}/> )}
      {confirmEvent && <SettlementConfirmation busy={busy} error={record.error}
        onClose={()=>setConfirmEvent(undefined)} onConfirm={()=>void confirmEvent.proceed()}/>}
      {settlementOpen && <SettlementConfirmation
        agreementStart={record.answers.agreementStart}
        date={ownerPaperwork && !groupFinance ? settlementDate : undefined} onDate={setSettlementDate}
        group={groupFinance} busy={busy || Boolean(ownerContext?.assetSavePending)}
        error={record.error} onClose={()=>setSettlementOpen(false)}
        onConfirm={()=>{
          if (ownerPaperwork && !groupFinance) {
            void navigate(()=>{
              setSettlementOpen(false);
              if (board) returnToOverview();
            },{settled:settlementDate});
          } else if (board) void saveFinanceChoice('paid');
          else {
            setSettlementOpen(false);
            form?.setAssetFinanceStatus('paid');
          }
        }} />}
      <div ref={editor} className={ui.editor} data-overlay={overlay || undefined}>
        {ownerPaperwork && record.error && <p role="alert" className={styles.assetStatusError}>{record.error}</p>}
        {atOverview && headerHost ? createPortal(reviewMessages, headerHost) : reviewMessages}
        {atOverview ? !headerHost && <h4 className={ui.heading}>{editorTitle}</h4> :
          <PaperworkTaskHeader title={taskTitle || PAPERWORK_LABELS[section]+' paperwork'} hint={taskHint}/>}
        {showPurchaseUpload && !loading && <button type="button" className={ui.textAction} disabled={busy}
          onClick={()=>{
            if (accountingBoard && ownerContext) leaveOwnerEditor(()=>openBoardTopic('Documents'));
            else if (accountingBoard) void navigate(()=>openBoardTopic('Documents'),undefined,false,openTopic);
            else documentsGroup.current?.focus();
          }}>Attach a purchase document</button>}
        {partner && record.error && record.loaded && <button type="button" className={styles.secondaryButton} onClick={sharedRecord?.returnToPaperwork}>Leave without saving these edits</button>}
        {record.conflicts.length>0 && <div role="group">{record.conflicts.map(key=><p key={key}>{definitions.find(f=>f.key===key)?.label || key} · Saved: {financeAnswerText(key, record.saved[key]) || 'Empty'} · Yours: {financeAnswerText(key, record.answers[key]) || 'Empty'}</p>)}
          <button type="button" className={styles.secondaryButton} onClick={()=>record.resolveConflicts(false)}>Keep my edits</button>
          <button type="button" className={styles.secondaryButton} onClick={()=>record.resolveConflicts(true)}>Use saved values</button></div>}
        {waitingForFacility && (form?.facilityLoadError
          ? <p role="alert">{form.facilityLoadError} <button type="button" onClick={ownerContext?.refreshFacility}>Retry</button></p>
          : <p role="status">Loading agreement…</p>)}
        {loading ? record.error
          ? <button type="button" className={styles.secondaryButton} onClick={record.retry}>Retry</button>
          : <p role="status"><span aria-hidden="true" className={ui.spinner} />Loading paperwork…</p>
          : financeSections && atOverview && sharedTopics.length>0 ? <PaperworkSectionOverview kind="Finance" busy={sectionBlocked} lastSection={lastTopic.current}
              onOpen={topic=>{lastTopic.current=topic;setOpenTopic(topic);}}
              tiles={sharedTopics.map(title=>{
                return {title,icon:sharedFinanceIcons[title],...sharedFinanceSummary(title,record.saved,granted)};
              })}/>
          : licenceBoard && atOverview ? <PaperworkSectionOverview kind="Licence" busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}
            tiles={licenceTopics.map(topic=>licenceTile(topic,licenceStatus,licenceRecorded,licenceAnswers,licenceBoard))}/>
          : accountingBoard && atOverview ? <PaperworkSectionOverview kind="Accounting" busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}
            tiles={accountingTopics.map(topic=>accountingTile(topic,record.saved,accountingBoard))}/>
          : board && draft && atOverview ? <FinancePaperworkOverview topics={topics} draft={draft} status={statusChoice}
            answers={record.answers} context={{...board,statusRecorded:financeStatusRecorded,repayments:record.repayments}} busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}/>
          : insuranceBoard && draft && atOverview ? <PaperworkSectionOverview kind="Insurance" busy={sectionBlocked} onOpen={openBoardTopic} lastSection={lastTopic.current}
            tiles={insuranceTopics.map(topic=>topic==='Claims history' ? {
              title:topic, icon:'clock', state:claims.history?.confirmed || claims.history?.claims.length ? 'complete' : 'optional',
              caption:claimCaption(claims.history),
            } : insuranceTile(topic, ownerContext ? record.saved : {
              insuranceInsurerName:draft.insuranceInsurerName, insurancePolicyNumber:draft.insurancePolicyNumber, insuranceRenewalDate:draft.insuranceRenewalDate,
              insuranceNote:draft.insuranceNote, scheduledAmount:draft.insuredScheduleAmount ?? draft.insuredValueExVat, vatBasis:draft.insuredScheduleVatBasis || 'Excluding VAT', insuranceStatus:insuranceStatus || '',
            }, insuranceRecorded, insuranceBoard))}/>
          : groups.map(group=><fieldset key={group.title}
              data-insurance-layout={ownerContext && (group.insuranceTopic==='Policy details' || group.insuranceTopic==='Group cover' || group.insuranceTopic==='Valuation, excess & premium') ? group.insuranceTopic : undefined} className={section === 'finance' ? `${ui.fields} ${ui.financeFields}` : ui.fields}
              ref={group===documentsGroupData ? documentsGroup : undefined} tabIndex={group===documentsGroupData ? -1 : undefined}
              disabled={isSavingAssetStatus || savingSection || Boolean(waitingForFacility)} aria-label={group.title}>
              {!group.hideHeading && !(singleGroup && taskTopic) && group.title!==editorTitle && group.title!==taskTitle && <legend className={ui.groupHeading}>{group.title}</legend>}
              {accounting && !accountingBoard && group.accountingTopic && <p className={ui.sectionHelp+' '+ui.wide}>{accountingSectionHelp(group.accountingTopic)}</p>}
              {ownerEntry && group.accountingTopic==='Value in your accounts' && record.saved.bookDraft==='Yes' &&
                <p role="status" className={ui.sectionHelp+' '+ui.wide}>You’re editing a draft. Check the reporting date before saving.</p>}
              {group.fields}
            </fieldset>)}
      </div>
      {footerHost ? createPortal(navigation, footerHost) : navigation}
    </>
  );
}
