export type MaintenanceSource = 'own' | 'shared' | 'registers';

export type MaintenanceChoice = {
  assetId: string;
  assetTitle: string;
  detail?: string;
  registrationNumber: string;
  serialNumber: string;
  ownerUserId: string;
  ownerName: string;
  registerId?: string;
  permissions: { canAddMaintenance?: boolean; canCreateMaintenanceSchedules?: boolean };
};

export type MaintenanceAssetOption = MaintenanceChoice & { source: MaintenanceSource };

export const maintenanceSources = {
  own: 'My own assets',
  shared: 'Shared assets',
  registers: 'Client registers',
} as const;

// Use the same identity when filtering, displaying and opening an asset. Two
// clients can have the same name, and a client can share multiple registers.
export function maintenanceSearchRows(choices: MaintenanceAssetOption[]) {
  return choices.filter(item => item.permissions.canAddMaintenance || item.permissions.canCreateMaintenanceSchedules)
    .map(item => {
      const clientId = item.registerId ?? item.ownerUserId;
      const client = item.source === 'own' ? maintenanceSources.own
        : [item.ownerName, item.source === 'shared' ? 'Shared asset' : 'Client register']
          .filter((part, index, values) => part && values.indexOf(part) === index).join(' · ');
      const searchable = [item.assetTitle, item.ownerName, item.detail, item.serialNumber, item.registrationNumber]
        .filter(Boolean).join(' ').toLowerCase();
      return {
        ...item, client, clientId, title: item.assetTitle, searchable,
        id: JSON.stringify([item.source, clientId, item.assetId]),
      };
    }).sort((a, b) => a.title.localeCompare(b.title) || a.client.localeCompare(b.client));
}

export function searchMaintenanceAssets(
  rows: ReturnType<typeof maintenanceSearchRows>, source: MaintenanceSource | 'all', search: string,
) {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(item => (source === 'all' || item.source === source) &&
    words.every(word => item.searchable.includes(word)));
}

export function maintenanceClients(assets: MaintenanceChoice[]) {
  const clients = new Map<string, { id: string; name: string; assets: MaintenanceChoice[] }>();
  for (const asset of assets) {
    const { canAddMaintenance, canCreateMaintenanceSchedules } = asset.permissions;
    if (!canAddMaintenance && !canCreateMaintenanceSchedules) continue;
    const id = asset.registerId ?? asset.ownerUserId;
    const client = clients.get(id) ?? { id, name: asset.ownerName, assets: [] };
    client.assets.push(asset);
    clients.set(id, client);
  }
  return Array.from(clients.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function pickerResults(clients: ReturnType<typeof maintenanceClients>, clientId: string | null, search: string, source: MaintenanceSource = 'shared') {
  const client = source === 'own' ? clients[0] : clients.find(item => item.id === clientId);
  const query = search.trim().toLowerCase();
  const visibleClients = clients.filter(item => item.name.toLowerCase().includes(query));
  const visibleAssets = client?.assets.filter(asset => [asset.assetTitle, asset.serialNumber, asset.registrationNumber]
    .some(value => value?.toLowerCase().includes(query))) ?? [];
  return { client, visibleClients, visibleAssets };
}
