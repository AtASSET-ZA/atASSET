import { assetDetailLine, assetDisplayFacts, registerAssetDetailLine } from './asset-display-details';
import { createHash } from 'node:crypto';
import { listAssetRegisterItemsForRegisters } from './asset-register-db';
import { listAssetRegisters } from './asset-registers';
import { dealerMaintenanceChoices, getDealerTrackedAsset, getLiveSharedTrackedAsset, grantDealerMaintenanceTracking } from './dealer-maintenance-tracker';
import { externalLeadAccess, leadAllows } from './external-lead-access';
import { readLeadPage } from './guest-leads';
import { latestGrants, receivedGrants, type ShareViewer } from './received-grants';
import type { PermissionSelection } from './asset-permissions';
import type { MaintenanceAssetOption, MaintenanceSource } from './maintenance-client-picker';

type Candidate = MaintenanceAssetOption & { token?: string; accessId?: string; selection?: PermissionSelection };
type Context = { viewer: ShareViewer; inventory: boolean; source: MaintenanceSource };
type ListContext = Omit<Context, 'source'> & { source: MaintenanceSource | 'all' };

async function inventoryChoices({ viewer, inventory, source }: ListContext): Promise<Candidate[]> {
  if (!inventory || source === 'shared') return [];
  const registers = (await listAssetRegisters(viewer.id)).filter(r => source === 'all' || r.isPrimary === (source === 'own'));
  const byId = new Map(registers.map(r => [r.id, r]));
  const items = await listAssetRegisterItemsForRegisters(viewer.id, [...byId.keys()]);
  return items.flatMap<Candidate>(item => {
    const register = item.registerId && byId.get(item.registerId);
    if (!register || item.userId !== viewer.id) return [];
    return [{
      source: register.isPrimary ? 'own' : 'registers', registerId: register.id, ownerUserId: viewer.id,
      ownerName: register.isPrimary ? 'My own assets' : register.businessName || 'Client register',
      assetId: item.id, assetTitle: item.title, detail: registerAssetDetailLine(item), serialNumber: item.serialNumber,
      registrationNumber: item.licenseRegistrationNumber,
      permissions: { canAddMaintenance: true, canCreateMaintenanceSchedules: true },
    }];
  });
}

async function sharedChoices({ viewer, source }: ListContext, assetId?: string): Promise<Candidate[]> {
  if (source === 'own') return [];
  const latest = latestGrants(await receivedGrants(viewer));
  const choices: Candidate[] = [];
  const links = new Set<string>();
  for (const grant of latest.values()) {
    if (assetId && grant.asset_id !== assetId) continue;
    if (grant.enabled && !grant.lead) links.add(grant.source);
  }
  // Read each link once. Only expose identifiers from the recipient's scoped view.
  for (const token of links) {
    const lead = await readLeadPage(token);
    if (!lead || lead.disposed) continue;
    const register = !lead.share.umbrellaName && Boolean(lead.details?.registerName ||
      (lead.details?.audience && (lead.indexAssetIds?.length ?? 0) > 1));
    if (source !== 'all' && register !== (source === 'registers')) continue;
    const selection = lead.details?.permissionSelection;
    if (selection && (lead.details?.assetLinkAccess !== 'allow-updating' ||
      !selection.view.includes('maintenance') || !selection.update.includes('maintenance'))) continue;
    const canAddMaintenance = leadAllows(lead, 'addMaintenance');
    const canCreateMaintenanceSchedules = leadAllows(lead, 'maintenanceSchedules');
    if (!canAddMaintenance && !canCreateMaintenanceSchedules) continue;
    const { access, user } = await externalLeadAccess(lead);
    if (access !== 'active' || user?.id !== viewer.id) continue;
    for (const item of lead.share.assets) {
      if (!item.assetId || (assetId && assetId !== item.assetId)) continue;
      const grant = latest.get(item.assetId);
      if (!grant?.enabled || grant.lead || grant.source !== token || grant.owner_id !== lead.ownerId) continue;
      const sender = lead.share.senderName || grant.sender;
      choices.push({
        source: register ? 'registers' : 'shared',
        token, selection, ownerUserId: lead.ownerId, ownerName: register && lead.details?.registerName
          ? [sender, lead.details.registerName].filter((v,i,a) => a.indexOf(v) === i).join(' · ') : sender,
        registerId: register ? 'link:' + createHash('sha256').update(token).digest('hex') : undefined,
        assetId: item.assetId, assetTitle: item.title, detail: assetDetailLine(assetDisplayFacts(item)),
        serialNumber: item.serialNumber || '', registrationNumber: item.registrationNumber || '',
        permissions: { canAddMaintenance, canCreateMaintenanceSchedules },
      });
    }
  }
  for (const item of await dealerMaintenanceChoices(viewer.id)) {
    if (assetId && assetId !== item.assetId) continue;
    const grant = latest.get(item.assetId);
    if (grant && (!grant.enabled || !grant.lead || grant.settings?.maintenanceTrackingEnabled === false || grant.owner_id !== item.ownerUserId)) continue;
    const register = Boolean(grant?.settings?.registerShare);
    if (source !== 'all' && register !== (source === 'registers')) continue;
    choices.push({ ...item, source: register ? 'registers' : 'shared', registerId: register ? 'lead:' + grant!.source : undefined });
  }
  return choices;
}

// Read each register and grant once for the combined picker. Opening a record
// still requires an exact source, register/owner and asset, checked afresh.
export async function listMaintenanceChoices(context: ListContext): Promise<MaintenanceAssetOption[]> {
  const [inventory, shared] = await Promise.all([inventoryChoices(context), sharedChoices(context)]);
  return [...inventory, ...shared].map(({ token, accessId, selection, ...item }) => item);
}

export async function resolveMaintenanceChoice(context: Context, assetId: string, clientId: string, registerOnly=false) {
  const { viewer } = context;
  const own = (await inventoryChoices(context)).find(item => item.assetId === assetId && item.registerId === clientId);
  if (own) {
    // Use the same maintenance routes for stock and hosted registers. Neither account ID comes from the browser.
    const access = await grantDealerMaintenanceTracking({
      ownerUserId: viewer.id, dealerUserId: viewer.id, assetId, actorType: 'owner', actorId: viewer.id,
      actorName: own.ownerName, permissions: {
        canAddMaintenance: true, canCreateMaintenanceSchedules: true, canViewMaintenanceReports: true,
        canViewLoggedProblems: false, canViewCostOfOwnership: false, canUpdateSerial: false, canUpdateReplacementPrice: false,
      },
    });
    return getDealerTrackedAsset(viewer.id, access.id);
  }
  if (registerOnly) return null;
  const item = (await sharedChoices(context, assetId)).find(a => a.assetId === assetId && (a.registerId ?? a.ownerUserId) === clientId);
  if (!item) return null;
  if (item.accessId) return getDealerTrackedAsset(viewer.id, item.accessId);
  if (!item.token) return null;
  const asset = await getLiveSharedTrackedAsset(item.token, assetId,
    item.permissions.canCreateMaintenanceSchedules ? 'maintenanceSchedules' : 'addMaintenance');
  if (asset.dealerUserId !== viewer.id || asset.ownerUserId !== item.ownerUserId) return null;
  return { ...asset, sharedLink: { token: item.token, assetId, selection: item.selection } };
}
