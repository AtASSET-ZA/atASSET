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

export type ScheduleReview = {
  count: number;
  fromDate: string | null;
  fromUsage: number | null;
  nextDate: string | null;
  nextUsage: number | null;
  metric: string | null;
  reading: number | null;
  reviewedOn: string;
};

type ReviewableSchedule = {
  status: string; triggerType: string; recurringEnabled: boolean;
  recurringIntervalValue: number | null; recurringIntervalUnit: string | null;
  dueDate: string | null; dueUsage: number | null; currentUsage: number | null;
  usageMetric: string | null; readingWarning?: string;
  calendarLimit?: {months: number | null} | null;
};

// Count elapsed targets, never presumed work. Anchor each date to the original
// due day so February doesn't permanently move a month-end schedule.
export function scheduleReview(record: ReviewableSchedule, today: string): ScheduleReview | null {
  const interval = record.recurringIntervalValue;
  if (record.status !== 'upcoming' || !record.recurringEnabled || !interval || interval <= 0 ||
      !record.recurringIntervalUnit || record.readingWarning || !maintenanceDate(today)) return null;
  const meter = record.triggerType === 'usage';
  const reading = meter ? record.currentUsage : null;
  const fromUsage = meter ? record.dueUsage : null;
  const fromDate = !meter || record.calendarLimit ? record.dueDate : null;
  let nextUsage = fromUsage, nextDate = fromDate, meterCount = 0, dateCount = 0;
  if (meter) {
    if (reading == null || fromUsage == null || !record.usageMetric || record.usageMetric !== record.recurringIntervalUnit) return null;
    const step = Math.round(interval * 100);
    if (step < 1) return null;
    const start = Math.round(fromUsage * 100);
    meterCount = Math.max(0, Math.floor((Math.round(reading * 100) - start) / step) + 1);
    nextUsage = (start + meterCount * step) / 100;
  }
  if (!meter || record.calendarLimit) {
    const unit = meter ? 'months' : record.recurringIntervalUnit;
    const step = meter ? record.calendarLimit?.months : Math.round(interval);
    if (!fromDate || !maintenanceDate(fromDate) || !step || step < 1 || !['days','weeks','months'].includes(unit)) return null;
    if (fromDate <= today) {
      if (unit === 'months') {
        const monthIndex = (date: string) => Number(date.slice(0,4)) * 12 + Number(date.slice(5,7));
        dateCount = Math.floor((monthIndex(today) - monthIndex(fromDate)) / step);
        if (addDateInterval(fromDate, dateCount * step, unit) <= today) dateCount++;
      } else {
        const days = (Date.parse(today) - Date.parse(fromDate)) / 86400000;
        dateCount = Math.floor(days / (step * (unit === 'weeks' ? 7 : 1))) + 1;
      }
      nextDate = addDateInterval(fromDate, dateCount * step, unit);
    }
  }
  // A dual limit represents one job. Leave any still-future limit in place.
  const count = Math.max(meterCount, dateCount);
  if (count < 2 || (nextDate && nextDate <= today)) return null;
  return {count, fromDate, fromUsage, nextDate, nextUsage, metric: meter ? record.usageMetric : null, reading, reviewedOn: today};
}

export function reviewTarget(date: string | null, usage: number | null, metric: string | null) {
  const label = usage == null ? '' : usage.toLocaleString('en-GB').replaceAll(',', ' ') +
    (metric === 'percentage' ? '%' : ' ' + maintenanceUnit(metric, usage));
  return [label, maintenanceDate(date)].filter(Boolean).join(' or ');
}
