import type { AssetLinkAccess } from '../../lib/asset-link-access';
import { permissionRows, type PermissionSelection } from '../../lib/asset-permissions';
import type { ExternalSharePermissions } from '../../lib/external-share-permissions';
import type { Audience } from '../../lib/register-paperwork';

type SavedAccess = {
  audience: Audience | null;
  access_mode: string | null;
  permission_selection?: PermissionSelection | null;
  role_actions: string[] | null;
  permissions: ExternalSharePermissions | null;
  include_photos: boolean;
  include_finance_figures?: boolean;
  include_group_figures?: boolean;
  show_valuation?:boolean;
  document_ids: string[] | null;
};

const updateActions: Record<string, string[]> = {
  policy:['cover'], insured:['cover'], premiums:['cover'],
  agreement:['confirmStatus','agreementDetails','agreementTerms','editNote'],
  balance:['statement','settlement'], security:['security','release'],
  purchase:['accountingDetails','classify'], classification:['accountingDetails','classify'],
  books:['depreciation','bookFigures','books'], disposal:['disposal','dispose'],
  registration:['licence'], ownership:['licence'], licence:['licence'],
  identity:['assetIdentity','serialNumber'], photos:['addPhotos'], location:['location'],
  documents:['upload','addDocuments','documents'], usage:['usage','condition'],
  values:['replacementPrice','marketPrice','suggestValue'],
  maintenance:['addMaintenance','maintenanceSchedules','loggedProblems'], parts:['addParts'], costs:['addCosts'],
};

// Older links can have individual capabilities that don't match a whole row.
// Show their closest categories but keep the original grant for password-only edits.
export function shareHistoryPermissions(row:SavedAccess):{initialSelection:PermissionSelection;legacyAccess?:AssetLinkAccess} {
  if(row.permission_selection) {
    const current=row.permission_selection;
    if(row.audience==='Insurer' && row.show_valuation && current.view.includes('insured') && !current.view.includes('valuation'))
      return {initialSelection:{...current,view:[...current.view,'valuation']}};
    return {initialSelection:current};
  }
  const actions=new Set(row.role_actions ?? []);
  for(const [action,enabled] of Object.entries(row.permissions ?? {})) if(enabled) actions.add(action);
  const rows=permissionRows(row.audience ?? undefined);
  const allowed=rows.filter(({key})=>{
    if(key==='valuation') return row.show_valuation===true;
    if(key==='claims') return false;
    if(key==='photos') return row.include_photos;
    if(key==='location') return row.audience==='Insurer' || actions.has('location');
    if(row.audience==='Financier') {
      if(key==='collateral') return ['showInsuranceStatus','showInsuredAmount','showLicenceStatus'].every(action=>actions.has(action));
      if(['agreement','balance','security'].includes(key)) return row.include_finance_figures!==false && row.include_group_figures!==false;
    }
    if(row.audience==='Insurer' && row.include_group_figures===false && ['insured','premiums'].includes(key)) return false;
    if(key==='parts') return actions.has('viewParts') || actions.has('addParts');
    if(key==='costs') return actions.has('costOfOwnership') || actions.has('addCosts');
    if(key==='maintenance') return ['maintenanceReports','addMaintenance','maintenanceSchedules','loggedProblems'].some(action=>actions.has(action));
    if(key==='documents') return Boolean(row.document_ids?.length) || ['viewDocuments','updateDetails','upload','documents','addDocuments'].some(action=>actions.has(action));
    return true;
  });
  const editable=({key}: {key:string})=>updateActions[key]?.some(action=>actions.has(action));
  const legacyAccess = row.access_mode==='allow-updating' || (!row.access_mode && rows.some(editable))
    ? 'allow-updating' : 'view-only';
  return {
    initialSelection:{
      view:allowed.map(row=>row.key),
      update:legacyAccess==='allow-updating' ? allowed.filter(editable).map(row=>row.key) : [],
    },
    legacyAccess,
  };
}
