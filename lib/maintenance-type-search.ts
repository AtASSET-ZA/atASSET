import { createBasicTypeSearch } from './basic-type-search';
import { maintenanceCatalogueSeed } from './maintenance-catalogue-seed';
import { maintenanceType } from './maintenance-profiles';
import type { MaintenanceFamily, MaintenanceIdentity } from './maintenance-catalogue';

// Index the same source, release and sector scopes used by the checklist resolver.
// A null entry means a legacy key without a sector would be ambiguous.
function createSearch() {
  const families = maintenanceCatalogueSeed.families;
  const keys = new Map<string, MaintenanceFamily | null>();
  for (const family of families) {
    const { source, sector, release, familyKey, familyId } = family;
    for (const scope of [sector, '']) {
      for (const version of release ? [release, ''] : ['']) {
        for (const identifier of familyId ? [familyKey, '#' + familyId] : [familyKey]) {
          const key = [source, scope, version, identifier].join('/');
          keys.set(key, keys.has(key) ? null : family);
        }
      }
    }
  }
  return { keys, search: createBasicTypeSearch(families, maintenanceType) };
}
let index: ReturnType<typeof createSearch> | undefined;
export function matchMaintenanceType(query: string) {
  if (!query.trim()) return () => true;
  const { keys, search } = index ??= createSearch();
  const matches = new Set(search(query));
  return (f?: MaintenanceIdentity) => {
    if (!f) return false;
    const id = f.source === 'advanced' && f.familyId ? '#' + f.familyId : f.familyKey;
    const family = keys.get([f.source, f.sector, f.release, id].join('/'));
    return !!family && matches.has(family);
  };
}
