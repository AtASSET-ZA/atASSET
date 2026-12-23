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
