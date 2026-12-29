'use client';
import SharedCostChoice from '../SharedCostChoice';
import { useVisibleRows } from '../useVisibleRows';

import type { ReactNode } from 'react';
import type { AssetLinkAccess } from '../../lib/asset-link-access';
import { permissionRows, togglePermission, type PermissionSelection } from '../../lib/asset-permissions';
import type { Audience } from '../../lib/register-paperwork';
import AssetAccessSettingsDialog from './AssetAccessSettingsDialog';
import buttons from '../../app/asset-register/page.module.css';
import styles from './AssetPermissionDialog.module.css';

const names: Record<Audience, string> = {
  Insurer: 'Insurance', Financier: 'Finance', Accountant: 'Accounting',
  'Licence renewal partner': 'Licence', Dealer: 'Dealer or supplier', Owner: 'Asset',
};

const icons: Record<string, string> = {
  all: 'm4 7 5 5 10-10M4 16l5 5 10-10',
  policy: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z',
  valuation: 'M3 3v18h18M6 15l5-5 4 4 6-8M16 6h5v5',
  insured: 'M2 12a10 9 0 1 1 20 0q-3-3-6 0-4-3-8 0-3-3-6 0ZM12 3V1m0 10v8a2 2 0 0 0 4 0',
  premiums: 'M2 5h20v14H2ZM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0M5 12h.5m13 0h.5',
  claims: 'M3 4v5h5M3 9a9 9 0 1 1 .4 7M12 7v5l3 2',
  documents: 'M5 2h9l5 5v15H5Zm9 0v6h5M9 13h6M9 17h4',
  identity: 'M2 4h20v16H2ZM11 10a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0M5 17a4 4 0 0 1 7 0m2-8h5m-5 5h4',
  photos: 'M3 4h18v16H3Zm0 12 5-5 5 5 3-3 5 5M17 9a1.5 1.5 0 1 0-3 0 1.5 1.5 0 1 0 3 0',
  location: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  purchase: 'M3 3h3l3 13h10l2-9H7M11 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0M19 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  classification: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  books: 'M12 6Q8 2 2 4v15q6-2 10 2 4-4 10-2V4q-6-2-10 2v15',
  disposal: 'M11 4H3v16h8m-2-8h13m-6-6 6 6-6 6',
  agreement: 'M2 9 12 3l10 6H2Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
  balance: 'M3 6h18v14H3Zm0 0 13-4v4m5 5h-6v4h6',
  security: 'M5 10h14v11H5Zm3 0V7a4 4 0 1 1 8 0v3m-4 4v3',
  collateral: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6',
  registration: 'M2 6h20v12H2ZM5 12h2m3 0h4m3 0h2',
  ownership: 'M16 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0ZM4 21a8 8 0 0 1 16 0',
  licence: 'M3 5h18v16H3ZM3 10h18M8 3v4m8-4v4m-8 8 3 3 5-5',
  usage: 'M3 17a10 10 0 1 1 18 0ZM12 15l4-7M6 12h1m10 0h1',
  values: 'M3 3v18h18M6 15l5-5 3 3 7-8m-6 0h6v6',
  maintenance: 'M21 8a6 6 0 0 1-8 6L6 21a2 2 0 0 1-3-3l7-7a6 6 0 0 1 7-8l-4 4 4 4 4-4Z',
  parts: 'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M8 5l9 5',
  costs: 'M5 2h14v20l-4-2-3 2-3-2-4 2ZM9 7h6m-6 4h6m-6 4h3',
};

function Icon({name}: {name:string}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[name] ?? icons.documents}/>
  </svg>;
}

type Props = {
  audience?: Audience;
  subject: string;
  hint?: string;
  access: AssetLinkAccess;
  selection: PermissionSelection;
  onChange: (selection: PermissionSelection) => void;
  onBack: () => void;
  onContinue: () => void;
  onClose: () => void;
  children?: ReactNode;
};

export default function AssetPermissionDialog({audience,subject,hint,access,selection,onChange,onBack,onContinue,onClose,children}:Props) {
  const rowLimit = useVisibleRows(5);
  const updating = access === 'allow-updating';
  const rows = permissionRows(audience).map(row => updating && row.key === 'documents'
    ? {...row,description:'View selected files · Upload new files'} : row);
  const columns: ('view'|'update')[] = updating ? ['view','update'] : ['view'];
  const title = (audience ? names[audience] : 'Asset')+' permissions';
  const toggle = (column:'view'|'update', key:string) => onChange(togglePermission(selection,audience,column,key));

  return <AssetAccessSettingsDialog title={title} assetTitle={subject+'  •  '+(updating ? 'Allow updating' : 'View only')}
    onClose={onClose} guideLayout focusSelector="[data-share-permissions] input"
    footer={<div className={styles.footer}>
      <span className={styles.hint}><Icon name="security"/>{hint ?? 'Unchecked details stay hidden.'}</span>
      <div data-access-actions className={`${buttons.formActions} ${buttons.exportActions} ${buttons.quoteTrackingSettingsActions}`}>
        <button type="button" className={buttons.secondaryButton} onClick={onBack}>Back</button>
        <button type="button" className={buttons.primaryButton} onClick={onContinue}>Continue</button>
      </div>
    </div>}>
    <div className={styles.frame} data-share-permissions={access}>
      <table className={styles.matrix} aria-label={title}>
        <thead><tr>
          <th scope="col" className={styles.permission}>Permission</th>
          <th scope="col" className={styles.includes}>Includes</th>
          {columns.map(column=><th scope="col" key={column} data-column={column}>
            {column === 'view' ? 'View' : 'Update'}
          </th>)}
        </tr></thead>
        <tbody ref={rowLimit}>
          {rows.map(row=><tr key={row.key} data-permission={row.key}>
            <th scope="row">
              <div className={styles.name}>
                <span className={styles.icon}><Icon name={row.key}/></span>
                <span>{row.label}<small>{row.key==='costs' && updating && selection.update.includes('costs')
                  ? <SharedCostChoice value={selection.invoiceOnly} onChange={invoiceOnly=>onChange({...selection,invoiceOnly})}/>
                  : row.description}</small></span>
              </div>
            </th>
            <td className={styles.includes}>{row.key==='costs' && updating && selection.update.includes('costs')
              ? <SharedCostChoice value={selection.invoiceOnly} onChange={invoiceOnly=>onChange({...selection,invoiceOnly})}/>
              : row.description}</td>
            {columns.map(column=><td key={column} data-column={column}>
              {column==='update' && row.readOnly ? <span aria-label="View only">—</span> :
                <label><input type="checkbox" checked={selection[column].includes(row.key)}
                  aria-label={(column==='update' ? 'Update ' : 'View ')+row.label} onChange={()=>toggle(column,row.key)}/></label>}
            </td>)}
          </tr>)}
        </tbody>
        <tfoot><tr>
          <th scope="row">
            <div className={styles.name}>
              <span className={styles.icon}><Icon name="all"/></span>
              Select all
            </div>
          </th>
          <td className={styles.includes}/>
          {columns.map(column=>{
            const eligible = column === 'view' ? rows : rows.filter(row => !row.readOnly);
            const selected = eligible.filter(row => selection[column].includes(row.key)).length;
            const all = selected === eligible.length;
            return <td key={column} data-column={column}>
              <label>
                <input type="checkbox" checked={all}
                  ref={input=>{ if (input) input.indeterminate = selected > 0 && !all; }}
                  aria-label={(all ? 'Clear all' : 'Select all')+' '+column+' permissions'}
                  onChange={()=>toggle(column,'all')}/>
              </label>
            </td>;
          })}
        </tr></tfoot>
      </table>
    </div>
    {children}
  </AssetAccessSettingsDialog>;
}
