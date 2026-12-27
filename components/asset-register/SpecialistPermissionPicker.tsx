'use client';
import AtAssetSelect from '../AdminSelect';
import {collateralPermissions} from '../../lib/financier-permissions';
import styles from '../DealerMaintenanceAccessSettings.module.css';
import {specialistActions, type Audience} from '../../lib/register-paperwork';
import {SharePermissionGrid, type SharePermissionGroup} from '../DealerMaintenanceAccessSettings';

import LicenceDocumentSelection, {type LicenceDocumentSelectionProps} from './LicenceDocumentSelection';

type SpecialistAudience = Exclude<Audience, 'Dealer' | 'Owner'>;

const specialistSections: Record<SpecialistAudience, {
  details: string; secondary?: string; secondaryActions: string[]; disclosure?: string;
}> = {
  Financier: {details:'Finance agreement',secondaryActions:[]},
  Accountant: {details: 'Accounting paperwork', secondary: 'Book figures and disposal', secondaryActions: ['bookFigures','disposal']},
  Insurer: {details: 'Insurance details', secondary: 'Group insurance', secondaryActions: [], disclosure: 'Include group insurance limits'},
  'Licence renewal partner': {details: 'Licence details', secondaryActions: []},
};

export default function SpecialistPermissionPicker({ audience, actions, onActionsChange, downloadReports, onDownloadReportsChange,
  licenceDocuments, includeGroupFigures, onGroupFiguresChange, includeFinanceFigures, onFinanceFiguresChange, includePhotos, onPhotosChange }: {
  audience: SpecialistAudience;
  licenceDocuments?:LicenceDocumentSelectionProps;
  actions: string[];
  onActionsChange: (actions: string[]) => void;
  downloadReports: boolean;
  onDownloadReportsChange: (enabled: boolean) => void;
  includeFinanceFigures?:boolean;
  onFinanceFiguresChange?:(enabled:boolean)=>void;
  includePhotos?: boolean;
  onPhotosChange?: (enabled:boolean) => void;
  includeGroupFigures?: boolean;
  onGroupFiguresChange?: (enabled: boolean) => void;
}) {
  const note = actions.includes('editNote') ? 'edit' : actions.includes('viewNote') ? 'view' : 'off';
  const labels = specialistActions[audience]!;
  const section = specialistSections[audience];
  const individualFiles = audience==='Licence renewal partner' || audience==='Accountant';
  const actionKeys = Object.keys(labels).filter(key=>audience!=='Accountant' || !['classify','books','dispose'].includes(key) || actions.includes(key));
  const detailKeys = actionKeys.filter(key => key !== 'upload' && key !== 'addPhotos' && !section.secondaryActions.includes(key));
  function actionChoice(key: string) {
    return {
      label: labels[key], checked: actions.includes(key),
      onChange: (checked: boolean) => onActionsChange(checked ? [...actions, key] : actions.filter(action => action !== key)),
    };
  }
  const download = {label: 'Download reports', checked: downloadReports, onChange: onDownloadReportsChange};
  if (audience==='Financier') {
    const balance=actionChoice('statement');
    const groups:SharePermissionGroup[]=[
      {title:'Agreement and identity',choices:['confirmStatus','agreementDetails','agreementTerms','security','assetIdentity','serialNumber'].map(key => ({...actionChoice(key),label:labels[key].replace(/^Update /, 'Edit ')}))},
      {title:'Balances and settlement',choices:[
        {label:'View finance figures',checked:!!includeFinanceFigures,onChange:checked=>{
          onFinanceFiguresChange?.(checked);
          if (!checked) onActionsChange(actions.filter(key=>key!=='statement'));
        }},
        {...balance,onChange:checked=>{if (checked) onFinanceFiguresChange?.(true);balance.onChange(checked);}},
        actionChoice('settlement'),actionChoice('release')],
        disclosure:{label:'View shared facility balance',checked:!!includeGroupFigures,onChange:checked=>onGroupFiguresChange?.(checked)}},
      {title:'Documents and photos',choices:[...(actions.includes('viewDocuments') ? [{...actionChoice('viewDocuments'),label:'Share all finance documents (existing link)'}] : []),actionChoice('upload'),
        {label:'Show asset photos',checked:!!includePhotos,onChange:checked=>onPhotosChange?.(checked)},actionChoice('addPhotos')]},
      {title:'Insurance and licensing',choices:collateralPermissions.map(actionChoice)},
    ];
    const extraSelection = note === 'edit' && downloadReports ? 'all' : note !== 'off' || downloadReports ? 'some' : 'none';
    return <><SharePermissionGrid groups={groups} extraSelection={extraSelection}
      introduction="Finance partners can view asset values and available replacement prices. Choose what else to share."
      onSelectAll={checked => {
        onActionsChange(checked ? actionKeys.filter(key => key !== 'viewDocuments' || actions.includes(key)) : []);
        onFinanceFiguresChange?.(checked);
        onDownloadReportsChange(checked);
        onPhotosChange?.(checked);
      }}/>
      <div className={styles.financeExtras}>
        <details className={styles.extraPermissions}>
          <summary>Notes and reports</summary>
          <div>
            <label className={styles.notePermission}>Finance notes <AtAssetSelect aria-label="Finance notes" value={note}
              onChange={event=>onActionsChange([...actions.filter(key=>key!=='viewNote' && key!=='editNote'),
                ...(event.target.value==='edit' ? ['viewNote','editNote'] : event.target.value==='view' ? ['viewNote'] : [])])}>
              <option value="off">Off</option><option value="view">View</option><option value="edit">Edit</option></AtAssetSelect></label>
            <label className={styles.notePermission}>
              <input type="checkbox" checked={download.checked} onChange={event => download.onChange(event.target.checked)} />
              {download.label}
            </label>
          </div>
        </details>
        {!actions.includes('viewDocuments') && licenceDocuments && <LicenceDocumentSelection {...licenceDocuments} audience="Financier"/>}
      </div>
    </>;
  }
  const groups: SharePermissionGroup[] = [
    {title: section.details, choices: detailKeys.map(actionChoice)},
    ...(section.secondary ? [{title: section.secondary, choices: section.secondaryActions.map(actionChoice),
      disclosure: section.disclosure && onGroupFiguresChange ? {label: section.disclosure, checked: !!includeGroupFigures, onChange: onGroupFiguresChange} : undefined}] : []),
    {title: individualFiles ? 'Documents and photos' : 'Documents', choices: [
      actionChoice('upload'),
      ...(individualFiles ? [
        ...(onPhotosChange ? [{label:'Show asset photos',checked:!!includePhotos,onChange:onPhotosChange}] : []),
        actionChoice('addPhotos'),
      ] : []),
    ]},
    {title:'Reports', choices:[download]},
  ];
  return <><SharePermissionGrid groups={groups} onSelectAll={checked => {
    onActionsChange(checked ? actionKeys : []);
    onDownloadReportsChange(checked);
    onPhotosChange?.(checked);
  }} />
    {individualFiles && licenceDocuments && <LicenceDocumentSelection {...licenceDocuments} audience={audience}/>}
  </>;
}
