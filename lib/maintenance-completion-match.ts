type Schedule = {
  status: string;
  maintenanceType: string;
  problemRepair?: boolean;
};

// The caller supplies only this asset's authorised open work. Repairs are
// stored as services, but must never advance the regular service interval.
export function matchingSchedule<T extends Schedule>(
  records: readonly T[],
  type: 'service' | 'checkup',
  repair = false,
): T | undefined {
  if (repair) return;
  return records.find(record => record.status === 'upcoming' && !record.problemRepair && record.maintenanceType === type);
}
