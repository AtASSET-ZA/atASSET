import {canUpdate,canView,type PermissionSelection} from './asset-permissions';
import {financeQuestionApplies} from './asset-finance-status';
import {allowedPaperworkField} from './paperwork-permissions';
import {ownershipGrant} from './shared-ownership';
import {actionFields, bookFields, paperworkFields, type Audience} from './register-paperwork';
import {specialistSection} from './register-audience-report';

export const identityLabels = {title:'Asset title', serialNumber:'Serial / VIN', brand:'Brand', model:'Model', yearModel:'Year model',registeredOwner:'Owner',engineNumber:'Engine number'} as const;
export type IdentityField = keyof typeof identityLabels;
export type FactEditor = {action:string; accountingTopic?:import('../components/accounting-paperwork-overview').AccountingSection; fromSummary?:boolean; field?:IdentityField; paperworkKey?:string; focusKey?:string};

const reportKeys: Partial<Record<Audience,Record<string,string>>> = {
  'Licence renewal partner': {Status:'licenseStatus',Registration:'licenseRegistrationNumber',Expiry:'licenseRenewalDate'},
  Insurer: {Status:'insuranceStatus',Insurer:'insuranceInsurerName',Policy:'insurancePolicyNumber',Renewal:'insuranceRenewalDate',
    'Sum insured as recorded':'scheduledAmount','Individual sum insured excl. VAT':'scheduledAmount','Recorded scheduled amount excl. VAT':'scheduledAmount'},
  Financier: {Status:'financeStatus',Agreement:'financeReferenceNumber'},
  Accountant: {'Draft reporting date':'bookDate','Draft carrying amount':'carrying','Draft accumulated depreciation':'accumulated'},
};

export function sharedFactEditor(audience:Audience, label:string, actions:string[], value:string|number, selection?:PermissionSelection):FactEditor | undefined {
  if (label==='Owner' || label==='Engine number') {
    const field=label==='Owner' ? 'registeredOwner' : 'engineNumber';
    const category=audience==='Licence renewal partner' ? (field==='registeredOwner' ? 'ownership' : 'registration') : 'identity';
    if(!canUpdate(selection,category)) return;
    if(selection && (audience==='Insurer' || audience==='Accountant') && actions.includes('serialNumber')) return {action:field,field};
    const grant=ownershipGrant(audience,field,actions);
    return grant ? {action:field,field} : undefined;
  }
  const section = specialistSection[audience];
  if (!section || (section==='finance' && label==='Status' && value!=='Unknown')) return;
  if (label==='Serial / VIN') {
    if(!canUpdate(selection,'identity')) return;
    if (selection && actions.includes('serialNumber')) return {action:'serialNumber'};
  }
  if (section==='license' || section==='finance') {
    const field = ({'Serial / VIN':'serialNumber',Make:'brand',Model:'model',Year:'yearModel'} as Record<string,IdentityField>)[label];
    if (field && !canUpdate(selection,'identity')) return;
    const action = field==='yearModel' ? 'yearModel' : 'assetIdentity';
    if (section==='finance' && field==='serialNumber') return actions.includes('serialNumber') ? {action:'serialNumber'} : undefined;
    if (field && actions.includes(action)) return {action,field};
    if (field==='serialNumber' && actions.includes('serialNumber')) return {action:'serialNumber'};
  }
  const fields = [...paperworkFields[section].flat(), ...(section==='accounting' ? bookFields : [])];
  const key = reportKeys[audience]?.[label] ?? (section==='insurance' && label.startsWith('Cover terms · ') ? 'coverTerms' : fields.find(f=>f.label===label || f.reportKey===label)?.key);
  if (!key || !allowedPaperworkField(selection,section,key)) return;
  if (section==='finance' && ['paymentFrequency','paymentFrequencyOther','financeMonthlyPaymentExVat','scheduledInstalment','nextPayment'].includes(key)) {
    if (actions.includes('agreementTerms')) return key==='nextPayment'
      ? {action:'agreementTerms',paperworkKey:key}
      : {action:'agreementTerms',paperworkKey:'agreementPayments',focusKey:key};
    return actions.includes('repayments') ? {action:'repayments'} : undefined;
  }
  const action = key && actions.find(a=>actionFields(section,a).includes(key));
  if (action) return {action,paperworkKey:key,
    ...(key==='coverTerms' && label.startsWith('Cover terms · ') ? {focusKey:label} : {})};
}

type ReviewCard = Pick<import('../components/asset-register/SharedAssetCards').AudienceCardDetails,
  'actions' | 'facts' | 'accounting' | 'insurance'>;

// A summary target names a field, never an authority to edit it. Resolve it
// against the recipient's current card. No editor means expand the card only.
export function sharedReviewEditor(audience:Audience,label:string,card:ReviewCard,selection?:PermissionSelection,readOnly=false):FactEditor | undefined {
  const actions=card.actions ?? [];
  if (audience==='Insurer' && label==='Claims history') {
    return actions.includes('claims') && canView(selection,'claims') ? {action:'claims'} : undefined;
  }
  if (audience==='Financier' && label==='Facility balance') {
    return actions.includes('facilityBalance') && canView(selection,'balance') ? {action:'facilityBalance'} : undefined;
  }
  if (readOnly) return;
  const facts=Object.fromEntries(card.facts);
  const editor=sharedFactEditor(audience,label,actions,facts[label] ?? '',selection);
  if (!editor) return;
  if (audience==='Licence renewal partner') return editor;
  if (audience==='Insurer') {
    if (card.insurance?.topics.some(topic=>topic.fields.some(key=>key===editor.paperworkKey))) return editor;
  } else if (audience==='Financier') {
    const grouped=facts['Finance type']==='Shared facility' || facts['Outstanding balance excl. VAT']==='Shared facility';
    if (grouped && !financeQuestionApplies(editor.paperworkKey || '',String(facts.Status),true)) return;
    return editor;
  } else if (audience==='Accountant' && card.accounting) {
    const {row}=card.accounting;
    let accountingTopic:FactEditor['accountingTopic'];
    if (label==='Acquisition date') accountingTopic='Acquisition details';
    if (label==='Disposal date' && card.accounting.status==='Disposed') accountingTopic='Disposal details';
    if (label==='Still in use?' && Object.hasOwn(row,label)) accountingTopic='Asset status';
    if ((label==='Carrying amount' || label==='Book figure date') && Object.hasOwn(row,'Carrying amount')) accountingTopic='Value in your accounts';
    if (accountingTopic) return {action:'accountingPaperwork',accountingTopic,paperworkKey:editor.paperworkKey,fromSummary:true};
  }
}
