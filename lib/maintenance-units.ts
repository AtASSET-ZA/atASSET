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
export function scheduleReview(record: ReviewableSchedule, today: string, includeLast = false): ScheduleReview | null {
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
  if (count < (includeLast ? 1 : 2) || (nextDate && nextDate <= today)) return null;
  return {count, fromDate, fromUsage, nextDate, nextUsage, metric: meter ? record.usageMetric : null, reading, reviewedOn: today};
}

export function reviewTarget(date: string | null, usage: number | null, metric: string | null) {
  const label = usage == null ? '' : usage.toLocaleString('en-GB').replaceAll(',', ' ') +
    (metric === 'percentage' ? '%' : ' ' + maintenanceUnit(metric, usage));
  return [label, maintenanceDate(date)].filter(Boolean).join(' or ');
}

// The original preview is the optimistic concurrency check. Restart targets are
// derived independently on the server, using the locked job and confirmed meter.
export type RestartInterval = { value: number; months?: number };

export function restartTargets(record: ReviewableSchedule, plan: ScheduleReview, interval: RestartInterval) {
  const meter = record.triggerType === 'usage';
  const { value, months } = interval;
  if (!Number.isFinite(value) || value <= 0 || value !== Number(value.toFixed(2))) return null;
  if (!meter && (!Number.isInteger(value) || value > 36500)) return null;
  if (record.calendarLimit && (!months || !Number.isInteger(months) || months < 1 || months > 1200)) return null;
  if (meter && plan.reading == null) return null;
  const nextUsage = plan.reading == null ? null : Math.round((plan.reading + value) * 100) / 100;
  if (nextUsage != null && (nextUsage >= 1e12 || (plan.metric === 'percentage' && nextUsage > 100))) return null;
  const nextDate = !meter ? addDateInterval(plan.reviewedOn,value,record.recurringIntervalUnit)
    : record.calendarLimit ? addDateInterval(plan.reviewedOn,months!,'months') : null;
  if (nextDate && (nextDate <= plan.reviewedOn || nextDate === '9999-12-31')) return null;
  return {nextUsage,nextDate};
}

export type PastCompletion = { index:number; date:string; reading:number|null };
export type CompletionBatch = {updatedAtIso:string; reviewedOn:string; reading:number|null; entries:PastCompletion[]; confirmGaps:boolean};
export const batchLimit = 50;

export function elapsedTarget(record:ReviewableSchedule, plan:ScheduleReview, index:number) {
  const interval=record.recurringIntervalValue!;
  const usage=plan.fromUsage==null ? null : Math.round((plan.fromUsage+index*interval)*100)/100;
  const date=plan.fromDate && addDateInterval(plan.fromDate,index*(record.calendarLimit?.months ?? interval),
    record.calendarLimit ? 'months' : record.recurringIntervalUnit);
  return {
    usage:usage!=null && plan.reading!=null && usage<=plan.reading ? usage : null,
    date:date && date<=plan.reviewedOn ? date : null,
  };
}

export function validatePastWork(record:ReviewableSchedule, plan:ScheduleReview, batch:CompletionBatch) {
  if (!Array.isArray(batch.entries) || !batch.entries.length || batch.entries.length>batchLimit ||
      batch.reviewedOn!==plan.reviewedOn || batch.reading!==plan.reading) return 'Refresh and review the schedule again.';
  let last=-1, date='', reading=-1;
  for(const entry of batch.entries){
    if(!entry || !Number.isInteger(entry.index) || entry.index<=last || entry.index>=Math.min(batchLimit,plan.count))
      return 'Check the selected intervals.';
    if(entry.index!==last+1 && batch.confirmGaps!==true) return 'Confirm the earlier intervals to skip.';
    const target=elapsedTarget(record,plan,entry.index);
    if(typeof entry.date!=='string' || !maintenanceDate(entry.date) || entry.date>plan.reviewedOn || entry.date<date)
      return 'Enter the actual completion dates in order, up to today.';
    if(plan.reading!=null){
      const actual=entry.reading;
      if(typeof actual!=='number' || !Number.isFinite(actual) || actual<0 || actual<=reading || actual>plan.reading ||
         actual!==Number(actual.toFixed(2)) || (target.usage!=null && actual!==target.usage))
        return 'Check the completion readings. Use detailed entry for work done at a different reading.';
      if(plan.metric==='percentage' && actual+record.recurringIntervalValue!>100)
        return 'The next interval exceeds 100%. Record details to end the schedule or change the interval first.';
      reading=actual;
    }else if(entry.reading!==null) return 'A date-only schedule does not need a reading.';
    last=entry.index;
    date=entry.date;
  }
  return '';
}
