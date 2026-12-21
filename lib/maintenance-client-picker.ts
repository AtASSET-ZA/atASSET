import type { DealerMaintenanceTrackedAsset } from './dealer-maintenance-tracker';

export function maintenanceClients(assets: DealerMaintenanceTrackedAsset[]) {
  const clients = new Map<string, { id: string; name: string; assets: DealerMaintenanceTrackedAsset[] }>();
  for (const asset of assets) {
    const { canAddMaintenance, canCreateMaintenanceSchedules } = asset.permissions;
    if (!canAddMaintenance && !canCreateMaintenanceSchedules) continue;
    const id = asset.ownerUserId;
    const client = clients.get(id) ?? { id, name: asset.ownerName, assets: [] };
    client.assets.push(asset);
    clients.set(id, client);
  }
  return Array.from(clients.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function pickerResults(clients: ReturnType<typeof maintenanceClients>, clientId: string | null, search: string) {
  const client = clientId === null && clients.length === 1
    ? clients[0] : clients.find(item => item.id === clientId);
  const query = search.trim().toLowerCase();
  const visibleClients = clients.filter(item => item.name.toLowerCase().includes(query));
  const visibleAssets = client?.assets.filter(asset => [asset.assetTitle, asset.serialNumber, asset.registrationNumber]
    .some(value => value?.toLowerCase().includes(query))) ?? [];
  return { client, visibleClients, visibleAssets };
}
