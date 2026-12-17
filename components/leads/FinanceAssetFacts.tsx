import SharedDetailRow,{type InlineTarget} from './SharedDetailRow';
import {savedDetail} from '../../lib/asset-display-details';
import type {AccountantIdentityFact} from '../../lib/accountant-card';
import {pledgeQuestion} from '../../lib/asset-finance-status';
import {financeCardMoney,financeSecuredPurpose} from '../../lib/finance-summary';
import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import AssetPriceRow from '../asset-register/AssetPriceRow';
import {DisclosureHeading} from './AccountantAssetFacts';
import {factStatusMark} from './SharedAssetFacts';
import card from '../asset-register/AssetCardDetails.module.css';
import owner from '../../app/asset-register/page.module.css';
import styles from './FinanceDetails.module.css';

const identityKeys = ['Serial / VIN','Engine number','Registration','Make','Model','Year','Usage','Condition'];
const balance = 'Outstanding balance excl. VAT';
const replacement = 'Replacement price excl. VAT';
const estimated = 'Estimated balance excl. VAT';
const pledged = 'Pledged as security?';
const purposeKeys = [pledgeQuestion,'What is this asset pledged against?','What does it secure?','Which agreement does it secure?','Describe the facility'];
const icons:Record<string,string> = {
  Make:'cube',Model:'market',Year:'year',Registration:'registration',Usage:'usage',Condition:'condition',
  Financier:'sharedBy',Agreement:'registration','Finance type':'finance','Serial / VIN':'serial','Engine number':'engine','Owner':'sharedBy',
};
function fieldIcon(key:string) {
  if (icons[key]) return icons[key];
  if (/date|expiry|due|as at/i.test(key)) return 'year';
  if (/instalment|amount|balance|balloon/i.test(key)) return 'finance';
  if (/frequency|term/i.test(key)) return 'recurring';
  if (/security|secure/i.test(key)) return 'insurance';
  return 'info';
}

export type FinanceFactSection = 'asset' | 'finance';

export default function FinanceAssetFacts({inlineTarget,facts,identity,showMakeModel=false,section,amounts,included,editorFor,onEdit}: {
  amounts:Record<string,number>; included:boolean;
  showMakeModel?:boolean; identity?:AccountantIdentityFact[]; facts:[string,string|number][]; section:FinanceFactSection;
  editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  inlineTarget?:InlineTarget;
  onEdit?:(editor:FactEditor,trigger:HTMLButtonElement)=>void;
}) {
  const values = Object.fromEntries(facts);
  const directRepayments=values.Status==='Financed' && values['Finance type']!=='Shared facility';
  const scheduleFields=['Payment frequency','Payment schedule','Monthly instalment excl. VAT','Instalment excl. VAT','Next payment due'];
  const identityLabels = new Map<string,AccountantIdentityFact>();
  for (const fact of identity ?? []) {
    const key = fact.icon==='year' ? 'Year' : fact.icon==='serial' ? 'Serial / VIN' : fact.label;
    identityLabels.set(key,fact);
    values[key]=fact.value || values[key] || '';
  }

  function row(key:string,label=key,display?:string,icon=fieldIcon(key)) {
    if (!Object.hasOwn(values,key)) return null;
    const value=key==='Status' && values[key]==='Not applicable' ? 'Not applicable' : savedDetail(display ?? values[key]);
    const editor=editorFor?.(key,values[key]);
    const action=value ? 'Edit '+label : key==='Serial / VIN' ? 'Add serial / VIN' : 'Add '+label.toLowerCase();
    const cells=<><span className={card.detailLabel} data-short-label={label==='Reference' || label==='Type' || undefined}><AssetDetailIcon kind={icon}/>{label}</span>
      <strong>{value || (key==='Owner' || key==='Engine number' ? 'Not recorded' : editor && onEdit ? '+ '+action : 'To confirm')}</strong></>;
    return editor && onEdit
      ? <SharedDetailRow key={key} target={values['Finance type']==='Shared facility' && editor.action==='agreementDetails' ? undefined : inlineTarget}
          editor={editor} value={values[key]} label={label} icon={icon} className={[owner.assetDetailRow,owner.assetDetailRowButton,styles.supportRow].join(' ')}
          ariaLabel={action} onEdit={onEdit}>{cells}</SharedDetailRow>
      : <div key={key} className={owner.assetDetailRow+' '+styles.supportRow}>{cells}</div>;
  }
  function fullWidthFact(key:string,label=key.replace(/ (incl|excl)\. VAT$/i,''),icon=fieldIcon(key),vatBasis?:string) {
    if (!Object.hasOwn(values,key)) return null;
    const value=savedDetail(values[key]);
    const editor=!directRepayments && scheduleFields.includes(key) ? undefined : editorFor?.(key,values[key]);
    const money=Object.hasOwn(amounts,key) ? financeCardMoney(amounts[key],key,included) : undefined;
    const vat=money?.basis ?? vatBasis ?? (/ excl\. VAT$/i.test(key) ? 'Excl. VAT' : / incl\. VAT$/i.test(key) ? 'Incl. VAT' : '');
    const dateKey=key===balance ? 'Balance as at' : key===estimated ? 'Estimate as at'
      : key.startsWith('Shared facility balance') ? key.replace('Shared facility balance','Facility statement date') : '';
    const asAt=dateKey && savedDetail(values[dateKey]);
    const rate=key==='Interest rate %';
    return <AssetPriceRow key={key} label={rate ? 'Interest rate' : label} icon={icon}
      aria-label={editor && onEdit ? (value ? 'Edit ' : 'Add ')+label.toLowerCase() : undefined}
      onClick={editor && onEdit ? e=>onEdit(editor,e.currentTarget) : undefined}>
      <strong>{money?.value || value || 'To confirm'}{rate && value && !value.endsWith('%') && '%'}</strong>
      {value && vat && <small>{vat}{asAt && <> · <b className={key===estimated ? styles.estimatedDate : styles.statementDate}>{key===estimated ? 'Estimate' : 'Statement'} · As at {asAt}</b></>}</small>}
    </AssetPriceRow>;
  }
  function status(label:string,mark:string,icon:string) {
    return <div className={owner.assetStatusRow}><span className={card.detailLabel}><AssetDetailIcon kind={icon}/>{label}</span>{factStatusMark(mark)}</div>;
  }
  const financeStatus=String(values.Status || '');
  const financeIndicator=financeStatus==='Financed' || financeStatus==='Paid off' || financeStatus==='Bought outright'
    ? status(financeStatus,'yes','finance') : financeStatus==='Not financed' ? status('Financed','no','finance') : null;
  const released=savedDetail(values['Security release date']);
  const isPledged=values[pledged]==='Yes';
  const securityIndicator=released && !isPledged ? status('Released','yes','insurance') : isPledged || values[pledged]==='No'
    ? status('Pledged',isPledged ? 'yes' : 'no','insurance') : null;
  const insured=values['Insurance status'];
  const insuranceIndicator=insured && status('Insured',
    insured==='Not insured' ? 'no' : insured==='Unknown' ? 'unknown' : 'yes','insurance');
  const licensed=values['Licence status'];
  const licenceIndicator=licensed && status('Licensed',licensed==='Unlicensed' ? 'no' : String(licensed).toLowerCase().replaceAll(' ','_'),'license');
  const insuredAmount=facts.find(([key])=>key.startsWith('Insured for '))?.[0];
  const assetView=section==='asset';
  const facilityRows=facts.filter(([key])=>key==='Shared facility balance' || key.startsWith('Shared facility balance · '));
  const mainKeys=new Set([...identityKeys,'Owner','Asset valuation excl. VAT','Valuation date','Status','Financier','Agreement','Finance type',pledged,
    ...(directRepayments ? ['Payment frequency','Next payment due'] : []),
    replacement,insuredAmount,'Insurance status','Licence status',balance,'Balance as at',estimated,'Estimate as at',...(isPledged ? purposeKeys : [])]);
  const other=facts.filter(([key])=>!mainKeys.has(key) && !/^(Shared facility balance|Facility statement date|Settlement quote)/.test(key)
    && !(isPledged && /^Secured facility \d+( · Description)?$/.test(key)));
  return <>
    <div className={owner.assetDetailsGrid+' '+card.statusFacts}>
      <div className={owner.assetPrimaryDetails}>
        {assetView ? identityKeys.filter(key=>showMakeModel || (key!=='Make' && key!=='Model')).map(key=>{
          if (key==='Engine number') return row(key,'Engine');
          const fact=identityLabels.get(key);
          if (identity && !fact && (key!=='Registration' || !savedDetail(values.Registration))) return null;
          const label=key==='Serial / VIN' && (!fact || fact.label===key) ? 'Serial' : key==='Year' && fact?.label==='Year model' ? 'Year' : fact?.label ?? key;
          return row(key,label,undefined,fact?.icon);
        }) : <>
          {row('Financier')}{row('Owner')}{row('Agreement','Reference')}{row('Finance type','Type')}
          {isPledged && row(pledged,'Secures',financeSecuredPurpose(values),'insurance')}
          {!financeIndicator && !securityIndicator && row('Status')}
        </>}
      </div>
      {(financeIndicator || insuranceIndicator || (assetView ? licenceIndicator : securityIndicator)) && <div className={owner.assetStatusDetails}>
        {financeIndicator}{!assetView && securityIndicator}{insuranceIndicator}{assetView && licenceIndicator}
      </div>}
    </div>
    {assetView ? <>{fullWidthFact(replacement,'Replacement price','replacement')}{insuredAmount && fullWidthFact(insuredAmount,'Insured for','insurance')}</> : <>
      {(!financeStatus || financeStatus==='Financed') && values['Finance type']!=='Shared facility' && fullWidthFact(balance,'Outstanding balance')}
      {fullWidthFact(estimated,'Estimated balance')}
      {directRepayments && fullWidthFact('Next payment due')}
      {directRepayments && fullWidthFact('Payment frequency')}
      {facilityRows.map(([key])=>fullWidthFact(key,key,'finance','Excl. VAT'))}
      {other.length>0 && <details className={styles.disclosure}>
        <DisclosureHeading label="See more finance details" icon="finance" pulse/>
        <div className={styles.supportingFacts}>{other.map(([key])=>fullWidthFact(key))}</div>
      </details>}
    </>}
  </>;
}
