import SharedDetailRow,{type InlineTarget} from './SharedDetailRow';
import {licenceDisplayDate, reportDay} from '../../lib/licence-summary';
import {licenceHasDetails, licenceCanRenew, parseLicenceStatus} from '../../lib/licence-share-readiness';
import {DisclosureHeading} from './AccountantAssetFacts';
import finance from './FinanceDetails.module.css';
import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetActionIcon from '../asset-register/AssetActionIcon';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import guidance from '../AssetPaperworkFields.module.css';
import layout from '../asset-register/AssetCardDetails.module.css';
import styles from '../../app/asset-register/page.module.css';

const icons: Record<string, string> = {
  'Serial / VIN': 'serial', Make: 'replacement', Model: 'market', Year: 'year',
  'Engine number':'engine', 'Titleholder':'sharedBy', 'Owner':'sharedBy', 'Days remaining':'year', 'Days overdue':'year', Status: 'license', Registration: 'registration', Expiry: 'year', Register: 'sharedBy',
  'Required licence type': 'license',
  'Confirmed deregistration date': 'year',
};

const captions:Record<string,string> = {
  Owner:'Registered owner', Status:'Licence status', Expiry:'Disc expiry', 'Required licence type':'Required type',
};

export default function LicenceAssetFacts({inlineTarget,facts, licence=true, editing=false, editorFor, onEdit}: {
  editing?:boolean;
  facts:[string,string|number][]; licence?:boolean; editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  inlineTarget?:InlineTarget;
  onEdit?:(editor:FactEditor, trigger:HTMLButtonElement)=>void;
}) {
  function row([label,value]:[string,string|number]) {
    const caption = licence ? captions[label] ?? label : label;
    const formatted = licence && (label==='Expiry' || label==='Confirmed deregistration date') ? licenceDisplayDate(value) : value;
    const display = licence && (formatted==='Not available' || formatted==='') ? 'Not recorded' : formatted;
    const editor = licence && label==='Registration' && Object.hasOwn(values,'Status') && !licenceHasDetails(status) ? undefined : editorFor?.(label,value);
    const content = <>
      {licence ? <span className={layout.detailLabel}><AssetDetailIcon kind={icons[label] || 'info'}/>{caption}</span> : <span>{label}</span>}
      <strong>{display}{editor && onEdit && <span className={layout.factEdit} aria-hidden="true"><AssetActionIcon action="details"/> Edit</span>}</strong>
    </>;
    return editor && onEdit ? <SharedDetailRow key={label} target={label==='Titleholder' && values['Same as owner']==='Yes' ? undefined : inlineTarget}
      editor={editor} value={value} label={caption} icon={icons[label] || 'info'} ariaLabel={`Edit ${caption}: ${display}`}
      guidance={licence && label==='Expiry' && !editing && expiry===null ? 'pending' : undefined}
      className={`${styles.assetDetailRow} ${styles.assetDetailRowButton} ${layout.editableFact} ${licence && label==='Expiry' ? guidance.sharedExpiry : ''}`}
      onEdit={onEdit}>{content}</SharedDetailRow>
      : <div key={label} className={styles.assetDetailRow}>{content}</div>;
  }
  if (!licence) return <div className={styles.assetPrimaryDetails}>{facts.map(row)}</div>;
  const values = Object.fromEntries(facts);
  const primary = ['Check identity','Registration','Serial / VIN','Engine number','Year','Owner','Titleholder','Status','Required licence type','Expiry'];
  const more = facts.filter(([label])=>!primary.includes(label));
  const status = parseLicenceStatus(values.Status) ?? 'unknown';
  const renewable = licenceCanRenew(status);
  const expiry = renewable ? reportDay(values.Expiry) : null;
  const today = reportDay(new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}));
  const days = expiry!==null && today!==null ? (expiry-today)/86400000 : null;
  return <>
    <div className={styles.assetPrimaryDetails+' '+styles.licenceFacts}>
      {primary.map(key=>{
        if (key==='Expiry' && !renewable) return null;
        if (!(key in values) && key!=='Expiry') return null;
        return row([key,values[key] ?? 'Not recorded']);
      })}
      {days!==null && row([days<0 ? 'Days overdue' : 'Days remaining', Math.abs(days)+(Math.abs(days)===1 ? ' day' : ' days')])}
    </div>
    {more.length>0 && <details className={finance.disclosure}>
      <DisclosureHeading label="See more licensing details" icon="license"/>
      <div className={finance.supportingFacts+' '+styles.licenceFacts}>{more.map(row)}</div>
    </details>}
  </>;
}
