import {licenceDisplayDate, reportDay} from '../../lib/licence-summary';
import {licenceCanRenew, parseLicenceStatus} from '../../lib/licence-share-readiness';
import {DisclosureHeading} from './AccountantAssetFacts';
import finance from './FinanceDetails.module.css';
import type {FactEditor} from '../../lib/shared-fact-editor';
import AssetActionIcon from '../asset-register/AssetActionIcon';
import AssetDetailIcon from '../asset-register/AssetDetailIcon';
import layout from '../asset-register/AssetCardDetails.module.css';
import styles from '../../app/asset-register/page.module.css';

const icons: Record<string, string> = {
  'Serial / VIN': 'serial', Make: 'replacement', Model: 'market', Year: 'year',
  'Engine number':'engine', 'Owner':'sharedBy', 'Days remaining':'year', 'Days overdue':'year', Status: 'license', Registration: 'registration', Expiry: 'year', Register: 'sharedBy',
  'Licence type': 'license', 'Deregistration submitted': 'year',
  'Confirmed deregistration date': 'year', 'Deregistration reference': 'registration',
};

export default function LicenceAssetFacts({facts, licence=true, editorFor, onEdit}: {
  facts:[string,string|number][]; licence?:boolean; editorFor?:(label:string,value:string|number)=>FactEditor|undefined;
  onEdit?:(editor:FactEditor, trigger:HTMLButtonElement)=>void;
}) {
  function row([label,value]:[string,string|number]) {
    const caption = licence && label==='Status' ? 'Licence status' : licence && label==='Expiry' ? 'Licence disc expiry' : label;
    const display = licence && label==='Expiry' ? licenceDisplayDate(value) : value;
    const editor = editorFor?.(label,value);
    const content = <>
      {licence ? <span className={layout.detailLabel}><AssetDetailIcon kind={icons[label] || 'info'}/>{caption}</span> : <span>{label}</span>}
      <strong>{display}{editor && onEdit && <span className={layout.factEdit} aria-hidden="true"><AssetActionIcon action="details"/> Edit</span>}</strong>
    </>;
    return editor && onEdit ? <button key={label} type="button" aria-label={`Edit ${label}: ${value}`}
      className={`${styles.assetDetailRow} ${styles.assetDetailRowButton} ${layout.editableFact}`}
      onClick={e=>onEdit(editor,e.currentTarget)}>{content}</button>
      : <div key={label} className={styles.assetDetailRow}>{content}</div>;
  }
  if (!licence) return <div className={styles.assetPrimaryDetails}>{facts.map(row)}</div>;
  const values = Object.fromEntries(facts);
  const primary = ['Registration','Serial / VIN','Engine number','Owner','Status','Expiry'];
  const more = facts.filter(([label])=>!primary.includes(label));
  const renewable = licenceCanRenew(parseLicenceStatus(values.Status) ?? 'unknown');
  const expiry = renewable ? reportDay(values.Expiry) : null;
  const today = reportDay(new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'}));
  const days = expiry!==null && today!==null ? (expiry-today)/86400000 : null;
  return <>
    <div className={styles.assetPrimaryDetails+' '+styles.licenceFacts}>
      {primary.map(key=>{
        if (key==='Expiry' && !renewable) return null;
        if (!(key in values) && key!=='Expiry') return null;
        return row([key,['Engine number','Owner'].includes(key) && values[key]==='Not available' ? 'Not recorded' : values[key] ?? 'Not recorded']);
      })}
      {days!==null && row([days<0 ? 'Days overdue' : 'Days remaining', Math.abs(days)+(Math.abs(days)===1 ? ' day' : ' days')])}
    </div>
    {more.length>0 && <details className={finance.disclosure}>
      <DisclosureHeading label="See more licensing details" icon="license" pulse/>
      <div className={finance.supportingFacts+' '+styles.licenceFacts}>{more.map(row)}</div>
    </details>}
  </>;
}

// Licensing uses Status for the disc. The shared asset layout reserves it for finance.
export function licenceAssetViewFacts(facts:[string,string|number][]):[string,string|number][] {
  return facts.map(([key,value])=>[key==='Status' ? 'Licence status' : key,value]);
}
