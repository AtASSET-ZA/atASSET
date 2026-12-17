'use client';
import {allowedPaperworkField} from '../lib/paperwork-permissions';
import {canView,type PermissionSelection} from '../lib/asset-permissions';
import {isFinanceReadPermission} from '../lib/financier-permissions';
import type {SharedRegisterGroups} from '../lib/shared-register-groups';
import {licenceDuplicates} from '../lib/licence-share-readiness';
import {insuranceCard} from '../lib/shared-insurance-card';
import {accountantCard} from '../lib/accountant-card';
import {financeAmount,financeCardDetails} from '../lib/finance-summary';
import {financeQuestionApplies} from '../lib/asset-finance-status';
import {actionFields, licenceShareActions} from '../lib/register-paperwork';
import { savedDetail, sharedAssetFilterDetails } from '../lib/asset-display-details';
import type {SharedRegisterMessage} from '../lib/shared-register-messages';
import type {Audience} from '../lib/register-paperwork';
import type {AudienceReport} from '../lib/register-audience-report';
import SharedAssetCards from './asset-register/SharedAssetCards';

/** Construct the specialist view exclusively from the rows approved for this audience. */
export default function SharedAudienceRegister({fullFinance=false,permissionSelection,report,ids,token,canDownload,photos,includesPhotos,businessName,umbrellaName,groups,messages,readOwner,actions:suppliedActions,showFiles,guestReturnTo,readOnly,fieldRules,financeExportVersions}:{
  permissionSelection?:PermissionSelection; fullFinance?:boolean; groups?:SharedRegisterGroups; businessName?:string; umbrellaName?:string; messages?:SharedRegisterMessage[];
  report:AudienceReport; ids:string[]; token:string; canDownload:boolean; photos:string[][]; includesPhotos?:boolean;
  financeExportVersions?:Record<string,string>;fieldRules?:({serial:boolean;year:boolean}|undefined)[]; readOwner?:string; actions:string[]; showFiles:boolean; guestReturnTo?:string; readOnly?:boolean;
}) {
  const {audience}=report;
  const visible=(category:string)=>canView(permissionSelection,category);
  const licence=audience==='Licence renewal partner';
  const assetValue=audience==='Financier' ? visible('collateral') : audience==='Insurer' && (visible('insured') || visible('valuation'));
  const actions=(licence && !permissionSelection ? licenceShareActions(suppliedActions) : suppliedActions)
    .filter(key=>key!=='history' && key!=='showAssetValue');
  const valueLabel = audience==='Insurer' ? 'Individual sum insured excl. VAT' : audience==='Accountant' ? 'Carrying amount'
    : audience==='Financier' ? 'Asset valuation excl. VAT' : 'Expiry';
  const assets = report.rows.map((row,index) => ({
    assetId:ids[index], title:String(row.Asset), photoUrls:visible('photos') ? photos[index] ?? [] : [], publicUrl:null,
    serialNumber:visible('identity') ? savedDetail(row['Serial / VIN']) : '', yearModel:null, usage:'', condition:'', replacementPriceExVat:audience==='Financier' && assetValue ? financeAmount(row['Replacement price excl. VAT']) : null,
    valueExVat:assetValue ? financeAmount(row['Asset valuation excl. VAT']) : null,
  }));
  const duplicates=audience==='Licence renewal partner' ? licenceDuplicates(report.rows.map((row,index)=>({
    registration:visible('registration') ? savedDetail(row.Registration) : '',serial:!visible('identity') || fieldRules?.[index]?.serial===false ? '' : savedDetail(row['Serial / VIN']),
  }))) : [];
  const audienceCards = report.rows.map((row,index) => {
    const identity=report.ownership?.[ids[index]];
    const ownershipFacts:[string,string|number][] = [];
    if (identity) {
      if (visible(licence?'ownership':'identity')) ownershipFacts.push(['Owner',identity.registeredOwner || 'Not recorded']);
      if (visible(licence?'registration':'identity') && identity.engineNumber!==undefined) ownershipFacts.push(['Engine number',identity.engineNumber || 'Not recorded']);
    }
    if (duplicates[index]) ownershipFacts.push(['Check identity','Duplicate '+duplicates[index]]);
    const status = savedDetail(row.Status ?? row['Asset class']);
    const serial = assets[index].serialNumber;
    const summary = audience==='Licence renewal partner'
      ? [visible('licence') && (status || (row.Status === 'Not applicable' ? 'Licence not applicable' : 'Licence status not recorded')),
          savedDetail(row.Registration), serial && 'Serial '+serial]
      : [serial, status];
    const pledged = row['Pledged as security?']==='Yes';
    const released = savedDetail(row['Security release date']);
    const insurance=audience==='Insurer' ? insuranceCard(row,report.date,permissionSelection) : undefined;
    const hasInsuranceEditor=!permissionSelection || insurance?.topics.some(topic=>
      topic.fields.some(field=>allowedPaperworkField(permissionSelection,'insurance',field)));
    if(insurance?.renewalLabel) summary.push(insurance.renewalLabel);
    const accounting=audience==='Accountant' ? accountantCard(row) : undefined;
    // A blank optional figure is different from an unfinished set of book figures.
    const bookApplies=accounting && visible('books') && Object.hasOwn(row,'Carrying amount') && accounting.status!=='Disposed';
    const optionalBook=bookApplies && accounting.needsBooks && !accounting.draftOnly;
    const bookReminder=bookApplies && (accounting.draftOnly || row['Book figure status']==='Draft') ? 'Draft available' : undefined;
    const finance=audience==='Financier' ? financeCardDetails(row,report.facilitiesByAsset?.[ids[index]]) : undefined;
    if (finance && !visible('agreement')) {
      finance.status='';
      finance.summary=serial;
      finance.expandedSummary='';
      finance.gap=undefined;
      if (Object.hasOwn(row,'Outstanding balance excl. VAT')) finance.headline='Outstanding balance excl. VAT';
      else if (Object.hasOwn(finance.amounts,'Shared facility balance')) finance.headline='Shared facility balance';
    }
    if (finance && !visible('balance') && finance.gap?.field==='Confirmed settlement date') finance.gap=undefined;
    const rawValue=row[valueLabel];
    const value = savedDetail(rawValue) && audience!=='Licence renewal partner' && Number.isFinite(Number(rawValue))
      ? new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:2}).format(Number(rawValue))
      : rawValue === 'Not available' ? rawValue : savedDetail(rawValue);
    return {
      insurance,
      identity:report.cardDetails?.[ids[index]],
      filters:licence ? undefined : sharedAssetFilterDetails(row,report.cardDetails?.[ids[index]]),
      photoCategory:report.photoCategories?.[ids[index]],
      licenceDocumentCount:visible('documents') && (audience==='Licence renewal partner' || audience==='Accountant' || audience==='Financier') ? (report.documents ?? []).filter(doc=>doc.assetId===ids[index]).length : undefined,
      editorSubtitle:finance ? [savedDetail(row.Financier),savedDetail(row.Agreement),savedDetail(row['Finance type'])].filter(Boolean).join(' · ') || status : audience==='Licence renewal partner' && savedDetail(row.Year) ? `Year model: ${row.Year}` : undefined,
      actions:audience==='Licence renewal partner' && readOnly ? [] : audience==='Licence renewal partner' ? actions.filter(action=>
        (action!=='yearModel' || fieldRules?.[index]?.year!==false) && (action!=='serialNumber' || fieldRules?.[index]?.serial!==false)) : audience==='Financier' ? [...actions.filter(action=>{
        if (action==='viewNote') return Object.hasOwn(row,'Finance note');
        if (readOnly) return false;
        if ((fullFinance || permissionSelection) && action==='confirmStatus') return row['Finance type']!=='Shared facility';
        if (action==='agreementTerms' && row.Status!=='Financed') return false;
        if (action==='agreementDetails' && !['Financed','Paid off'].includes(String(row.Status))) return false;
        if (action==='serialNumber' && fieldRules?.[index]?.serial===false || isFinanceReadPermission(action)) return false;
        if (action==='statement' && (row['Finance type']==='Shared facility' || !Object.hasOwn(row,'Outstanding balance excl. VAT'))) return false;
        if (!visible('agreement')) {
          if(action==='statement') return true;
          if(action==='security') return Object.hasOwn(row,'Pledged as security?');
          if(action==='release') return pledged || Boolean(released);
          if(action==='settlement') return Object.hasOwn(row,'Outstanding balance excl. VAT') || Object.hasOwn(row,'Confirmed settlement date');
        }
        const keys=actionFields('finance',action);
        return !keys.length || keys.some(key=>financeQuestionApplies(key,String(row.Status),row['Finance type']==='Shared facility',{pledged:pledged?'Yes':'No',released:released || ''}));
      }), ...(!permissionSelection && !readOnly && canDownload ? ['reports'] : []),
        ...(actions.includes('viewDocuments') || report.documents?.some(doc=>doc.assetId===ids[index]) ? ['viewDocuments'] : []),
        ...((row['Finance type']==='Shared facility' || !visible('agreement')) && visible('balance') && report.facilitiesByAsset?.[ids[index]]?.length ? ['facilityBalance'] : [])]
        : insurance ? [...(visible('claims') ? ['claims'] : []),
          ...(!readOnly ? actions.filter(key=>['cover','location','addPhotos','serialNumber'].includes(key) &&
            (key!=='cover' || hasInsuranceEditor) &&
            (key!=='serialNumber' || fieldRules?.[index]?.serial!==false)) : []),
          ...(!readOnly && actions.includes('upload') ? ['upload'] : []),
          ...(report.documents?.some(doc=>doc.assetId===ids[index]) || (showFiles && !report.documents) ? ['viewDocuments'] : [])]
        : readOnly ? [] : audience==='Accountant' ? actions.filter(action=>{
        if(action==='serialNumber' && fieldRules?.[index]?.serial===false) return false;
        const hasBooks=Object.hasOwn(row,'Carrying amount');
        const hasDepreciation=Object.hasOwn(row,'Does depreciation apply?');
        if(action==='bookFigures')return hasBooks;
        if(action==='depreciation')return hasDepreciation;
        return action!=='books' || hasBooks || hasDepreciation || Object.hasOwn(row,'Still in use?');
      }) : undefined,
      finance:finance && {note:savedDetail(row['Finance note']),facilities:report.facilitiesByAsset?.[ids[index]],amounts:finance.amounts,headline:finance.headline,classification:finance.classification,status:finance.status,identity:report.cardDetails?.[ids[index]]},
      accounting:accounting && {row:ownershipFacts.length ? {...row,...Object.fromEntries(ownershipFacts)} : row,identity:report.cardDetails?.[ids[index]] ?? [],needsBooks:accounting.needsBooks,bookReminder,classification:accounting.classification,status:accounting.status},
      summary:accounting?.summary ?? finance?.summary ?? summary.filter(Boolean).join(' · '), position:finance?.position,pledge:finance?.pledge,
      expandedSummary:finance?.expandedSummary,balanceAsAt:finance?.balanceAsAt,gap:finance?.gap,
      value:optionalBook ? 'Not added' : accounting?.value ?? value,
      valueLabel:optionalBook ? accounting.valueLabel+' · Optional' : accounting?.valueLabel ?? valueLabel,
      date:accounting?.date || '',
      facts:[...ownershipFacts, ...(finance?.facts ?? Object.entries(row).filter(([key,cell])=>{
        if (key==='Asset') return false;
        if (audience!=='Licence renewal partner') return Boolean(savedDetail(cell));
        const rules=fieldRules?.[index];
        if ((key==='Year' && rules?.year===false) || (rules?.serial===false && ['Serial / VIN','Make','Model'].includes(key))) return false;
        return savedDetail(cell) || key==='Required licence type' || key==='Engine number' || key==='Owner' || key==='Titleholder' || key==='Serial / VIN' || key==='Status' || !readOnly && ((key==='Year' && actions.includes('yearModel')) || (['Make','Model'].includes(key) && actions.includes('assetIdentity')));
      })
        .map(([key,cell]):[string,string|number]=>[key,cell])).filter(([key])=>!ownershipFacts.some(([name])=>name===key))],
    };
  });
  return <SharedAssetCards permissionSelection={permissionSelection} groups={groups} workspaceMessages={messages} readOwner={readOwner} share={{assets,includesPhotos:visible('photos') && includesPhotos,createdAt:report.date,senderName:businessName,umbrellaName}} audienceCards={audienceCards}
    shareToken={token} guestReturnTo={guestReturnTo}
    roleAccess={{audience,financeExportVersions,actions,showFiles,canDownload,readOnly}}
    />;
}
