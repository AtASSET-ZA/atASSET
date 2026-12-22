// Shared presentation and date arithmetic for maintenance schedules.
export function maintenanceUnit(unit: string | null | undefined, value?: number | null): string {
  if (unit === 'hours') return value === 1 ? 'machine hour' : 'machine hours';
  return unit === 'percentage' ? '%' : unit ?? '';
}

const calendarDate = new Intl.DateTimeFormat('en-GB', {dateStyle: 'long', timeZone: 'UTC'});

export function maintenanceDate(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(value) ? calendarDate.format(day) : '';
}

type ReminderTarget = {
  triggerType: 'date' | 'usage';
  dueDate: string | null;
  calendarLimit?: object | null;
  dueUsage: number | null;
  usageMetric: string | null;
  assetUsageMetric?: string | null;
};

// A combined schedule still has a visible calendar deadline when its meter is private.
export function reminderDeadline(record: ReminderTarget, showUsage = true): string {
  const date = record.triggerType === 'date' || record.calendarLimit ? maintenanceDate(record.dueDate) : '';
  if (!showUsage || record.triggerType === 'date' || record.dueUsage == null) return date ? `Due ${date}` : '';
  const unit = maintenanceUnit(record.usageMetric ?? record.assetUsageMetric, record.dueUsage);
  return `Due at ${record.dueUsage.toLocaleString('en-ZA')} ${unit}` + (date ? ` or ${date}` : '');
}

// Shared dealer cards receive formatted service facts, including legacy hour readings.
export function serviceIcon(reading: string | number | undefined) {
  return /(?:\bhours?|\bkm|percentage points?|%)$/i.test(String(reading)) ? 'usage' : 'clock';
}

export function addDateInterval(dateIso: string, value: number, unit: string | null): string {
  const date = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`);
  const interval = Math.round(value);

  if (unit === 'weeks') date.setUTCDate(date.getUTCDate() + interval * 7);
  else if (unit === 'months') {
    // Keep month-end schedules at the end of the target month instead of
    // allowing JavaScript's date overflow (for example, 31 Jan -> 3 Mar).
    const originalDay = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + interval);
    const lastDayOfTargetMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(originalDay, lastDayOfTargetMonth));
  }
  else date.setUTCDate(date.getUTCDate() + interval);

  // Very large legacy offsets must not break the full maintenance register.
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear()<1 || date.getUTCFullYear()>9999)
    return interval<0?'0001-01-01':'9999-12-31';
  return date.toISOString().slice(0, 10);
}

export function nextCalendarDate(record: {
  triggerType?:string; dueDate?:string|null; calendarLimit?:{months:number|null}|null;
  recurringIntervalValue?:number|null; recurringIntervalUnit?:string|null;
}, completedOn:string) {
  if (record.calendarLimit?.months) return addDateInterval(completedOn,record.calendarLimit.months,'months');
  if (record.triggerType !== 'date' || !record.recurringIntervalValue || !record.recurringIntervalUnit) return null;
  const start = record.dueDate && record.dueDate > completedOn ? record.dueDate : completedOn;
  return addDateInterval(start,Math.max(1,Math.round(record.recurringIntervalValue)),record.recurringIntervalUnit);
}

export function nextMaintenancePreview(record: Parameters<typeof nextCalendarDate>[0] & {
  usageMetric?:string|null;assetUsageMetric?:string|null;
}, completedOn:string, reading:number|null) {
  if (!record.recurringIntervalValue || !/^\d{4}-\d{2}-\d{2}$/.test(completedOn) ||
      !Number.isFinite(Date.parse(completedOn))) return '';
  const date=nextCalendarDate(record,completedOn);
  const targets:string[]=[];
  if (record.triggerType==='usage') {
    if (reading==null || !Number.isFinite(reading) || reading<0) return 'Confirm the completion reading to calculate the next target.';
    const next=Math.round((reading+record.recurringIntervalValue)*100)/100;
    const unit=maintenanceUnit(record.usageMetric??record.assetUsageMetric,next);
    targets.push('at '+next.toLocaleString('en-ZA')+(unit==='%'?'%':' '+unit));
  }
  if(date)targets.push('on '+new Date(date+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',dateStyle:'long'}));
  return targets.length?'Next due '+targets.join(' or ')+(targets.length===2?', whichever comes first.':'.'):'';
}
