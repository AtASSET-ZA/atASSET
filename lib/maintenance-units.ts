// Display labels only. Schedules and meter readings keep their original unit keys.
export function maintenanceUnit(unit: string | null | undefined, value?: number | null): string {
  if (unit === 'hours') return value === 1 ? 'machine hour' : 'machine hours';
  return unit === 'percentage' ? '%' : unit ?? '';
}

// Shared dealer cards receive formatted service facts, including legacy hour readings.
export function serviceIcon(reading: string | number | undefined) {
  return /(?:\bhours?|\bkm|percentage points?|%)$/i.test(String(reading)) ? 'usage' : 'clock';
}
