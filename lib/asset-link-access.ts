import { parsePermissionSelection } from "./asset-permissions";
import { EXTERNAL_SHARE_OPTIONS, EMPTY_EXTERNAL_PERMISSIONS, normalizeExternalPermissions } from './external-share-permissions';
import { collateralPermissions } from './financier-permissions';
import { specialistActions, type Audience } from './register-paperwork';

export type AssetLinkAccess = 'view-only' | 'allow-updating';

export function isAssetLinkAccess(value: unknown): value is AssetLinkAccess {
  return value === 'view-only' || value === 'allow-updating';
}

/** Expand a sender's explicit choice into the grants enforced by the shared asset workflows. */
export function assetLinkGrant(audience: Audience | undefined, access: AssetLinkAccess) {
  const updating = access === 'allow-updating';
  const specialist = audience && specialistActions[audience];
  const finance = audience === 'Financier';
  const permissions = normalizeExternalPermissions(specialist ? EMPTY_EXTERNAL_PERMISSIONS : {
    ...Object.fromEntries(EXTERNAL_SHARE_OPTIONS.map(({key}) => [key, updating])),
    directUpdates: updating,
    allReports: updating,
    viewParts: true,
    costOfOwnership: true,
    maintenanceReports: true,
  });
  const roleActions = specialist && updating
    ? Object.keys(specialist).filter(key => !['viewDocuments', 'classify', 'books', 'dispose'].includes(key))
    : finance ? [...collateralPermissions, 'viewNote'] : audience && updating ? ['upload'] : [];
  return {
    assetLinkAccess: access,
    permissions,
    roleActions,
    downloadReports: updating,
    allowSubmissions: permissions.documents,
    documentIds: [] as string[],
    includeGroupFigures: finance || audience === 'Insurer',
    ...(finance ? { financeSharingVersion: 2, includeFinanceFigures: true } : {}),
  };
}

/**
 * Translate the owner's selection to the existing service capabilities. The client
 * never gets to attach extra actions, even when it knows an older action name.
 */
export function selectedAssetLinkGrant(audience:Audience|undefined, access:AssetLinkAccess, input:unknown) {
  const updating=access==='allow-updating';
  const permissionSelection=parsePermissionSelection(input,audience,updating);
  const view=(key:string)=>permissionSelection.view.includes(key);
  const edit=(key:string)=>permissionSelection.update.includes(key);
  const dealer=!audience || audience==='Dealer' || audience==='Owner';
  const permissions=normalizeExternalPermissions(dealer ? {
    directUpdates:updating && permissionSelection.update.length>0,
    serialNumber:edit('identity'), usage:edit('usage'), condition:edit('usage'),
    location:edit('location'), addPhotos:edit('photos'),
    marketPrice:edit('values'), suggestValue:edit('values'), replacementPrice:edit('values'),
    addMaintenance:edit('maintenance'), maintenanceSchedules:edit('maintenance'),
    loggedProblems:edit('maintenance'), maintenanceReports:view('maintenance'),
    viewParts:view('parts'), addParts:edit('parts'),
    costOfOwnership:view('costs'), addCosts:edit('costs'),
    documents:edit('documents'), addDocuments:edit('documents'),
  } : EMPTY_EXTERNAL_PERMISSIONS);
  const roleActions:string[]=[];
  if(edit('documents')) roleActions.push('upload');
  if(!dealer) {
    if(edit('identity')) {
      roleActions.push('serialNumber');
      if(audience==='Financier' || audience==='Licence renewal partner') roleActions.push('assetIdentity');
    }
    if(edit('photos')) roleActions.push('addPhotos');
    if(edit('location')) roleActions.push('location');
  }
  switch(audience) {
    case 'Insurer':
      if(['policy','insured','premiums','location'].some(edit)) roleActions.push('cover');
      if(edit('claims')) roleActions.push('claims');
      break;
    case 'Financier':
      if(view('collateral')) roleActions.push(...collateralPermissions);
      if(view('agreement')) roleActions.push('viewNote');
      if(edit('agreement')) roleActions.push('confirmStatus','agreementDetails','agreementTerms','editNote');
      if(edit('security')) roleActions.push('security','release');
      if(edit('balance')) roleActions.push('statement','settlement');
      break;
    case 'Accountant':
      if(edit('purchase') || edit('classification')) roleActions.push('accountingDetails');
      if(edit('books')) roleActions.push('depreciation','bookFigures');
      if(edit('disposal')) roleActions.push('disposal');
      break;
    case 'Licence renewal partner':
      if(['registration','ownership','licence'].some(edit)) roleActions.push('licence');
      break;
  }
  return {
    permissionSelection, assetLinkAccess:access, roleActions, permissions,
    downloadReports: updating && !dealer,
    allowSubmissions:permissions.documents,
    includeGroupFigures:audience==='Insurer' ? view('insured') || view('premiums') :
      audience==='Financier' && (view('balance') || view('agreement') || view('security')),
    ...(audience==='Financier' ? {financeSharingVersion:2,includeFinanceFigures:['agreement','balance','security'].some(view)} : {}),
  };
}
