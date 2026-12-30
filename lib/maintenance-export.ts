import type {AssetMaintenanceRecord} from './asset-maintenance';
import {workKind} from './maintenance-display';

export function selectionIds(value:FormDataEntryValue|null) {
  if(typeof value!=='string' || value.length>2_000_000) return null;
  try {
    const ids:unknown=JSON.parse(value);
    if(!Array.isArray(ids) || !ids.length || ids.some(id=>typeof id!=='string' || !id.trim() || id.length>128)) return null;
    return new Set<string>(ids);
  } catch { return null; }
}

// Intersect only with rows the signed-in viewer may currently report on.
// A stale selection should never silently expand to an entire register.
export function exactRecords<T extends {id:string}>(records:T[],ids:Set<string>) {
  const selected = records.filter(record=>ids.has(record.id));
  return selected.length===ids.size && new Set(selected.map(item=>item.id)).size===ids.size ? selected : null;
}

export function filterMaintenanceWork(records:AssetMaintenanceRecord[], work:string|null) {
  return work && work!=='all' ? records.filter(record=>workKind(record)===work) : records;
}

function maintenanceRecordReportDate(record: AssetMaintenanceRecord): Date | null {
  const value = record.status === 'done'
    ? record.completedAtIso || record.updatedAtIso
    : record.dueDate || record.updatedAtIso;
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

export function filterRecordsByPeriod(records: AssetMaintenanceRecord[], year: number | null, month: number | null): AssetMaintenanceRecord[] {
  if (!year) return records;
  const localYear = new Intl.DateTimeFormat('en-ZA', { year: 'numeric', timeZone: 'Africa/Johannesburg' });
  const localMonth = new Intl.DateTimeFormat('en-ZA', { month: 'numeric', timeZone: 'Africa/Johannesburg' });
  return records.filter((record) => {
    const date = maintenanceRecordReportDate(record);
    if (!date) return false;
    const recordYear = Number(localYear.format(date));
    if (recordYear !== year) return false;
    if (!month) return true;
    const recordMonth = Number(localMonth.format(date));
    return recordMonth === month;
  });
}
