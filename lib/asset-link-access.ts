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
