/** Dates are calendar days in South Africa, independent of server timezone. */
export const usageToday = (now = new Date()) => new Date(now.getTime() + 7200000).toISOString().slice(0, 10);
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;
export function validUsageDate(date: unknown, today = usageToday()): date is string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '1900-01-01' && date <= today &&
    Number.isFinite(dayNumber(date)) && new Date(dayNumber(date) * 86400000).toISOString().slice(0,10) === date;
}
export function validWorkingDays(days: unknown): days is number[] {
  return Array.isArray(days) && days.length > 0 && days.length <= 7 && new Set(days).size === days.length && days.every(d => Number.isInteger(d) && d >= 0 && d <= 6);
}
/** Count completed selected calendar days: [start, end). No daily increments to replay. */
export function workingDaysBetween(start: string, end: string, days: number[]): number {
  const count = Math.max(0, Math.floor(dayNumber(end) - dayNumber(start)));
  if (!Number.isFinite(count) || !validWorkingDays(days)) return 0;
  let total = Math.floor(count / 7) * days.length;
  const first = new Date(`${start}T00:00:00Z`).getUTCDay();
  for (let i = 0; i < count % 7; i++) if (days.includes((first + i) % 7)) total++;
  return total;
}
export function estimatedAverageUsage(baseline: number, baselineDate: string, dailyUsage: number, days: number[], today = usageToday()) {
  return Math.round((baseline + dailyUsage * workingDaysBetween(baselineDate, today, days)) * 100) / 100;
}
export function suggestedDailyUsage(reading: number, inService: string, readingDate: string, days: number[]) {
  const count = workingDaysBetween(inService, readingDate, days);
  return reading > 0 && count > 0 ? Math.round(reading / count * 100) / 100 : null;
}
export function estimatedServiceDate(reading: number, target: number, daily: number, days: number[], today = usageToday()): string | null {
  if (![reading,target,daily].every(Number.isFinite) || daily <= 0 || !validWorkingDays(days)) return null;
  if (target <= reading) return today;
  const needed = Math.ceil((target - reading) / daily);
  // Jump complete weeks, then at most one week. Cap forecasts at 100 years.
  let offset = Math.floor((needed - 1) / days.length) * 7, remaining = needed - Math.floor((needed - 1) / days.length) * days.length;
  if (offset > 36525) return null;
  const first = new Date(`${today}T00:00:00Z`).getUTCDay();
  while (remaining > 0) { if (days.includes((first + offset) % 7)) remaining--; offset++; }
  return new Date((dayNumber(today) + offset) * 86400000).toISOString().slice(0,10);
}

export type MeterSample = {date:string; value:number; metric:string};
export type MeasuredUsage = MeterSample & {days:number; count?:number; unstable?:boolean; daily:number; monthly:number; annual:number};

/** Closing readings per day prevent multiple entries and duplicate sources from weighting busy days. */
export function measuredUsage(samples:MeterSample[], metric:string, today=usageToday()):MeasuredUsage|null {
  if (metric !== 'hours' && metric !== 'km' && metric !== 'percentage') return null;
  const closing = new Map<string,number>();
  for (const sample of samples) {
    const {date,value} = sample;
    if (sample.metric !== metric || !validUsageDate(date,today) || dayNumber(today)-dayNumber(date)>90 ||
        !Number.isFinite(value) || value<0 || (metric==='percentage' && value>100)) continue;
    closing.set(date,Math.max(value,closing.get(date) ?? 0));
  }
  const entries = Array.from(closing).sort(([a],[b])=>a.localeCompare(b));
  if (entries.length<2) return null;
  let first = entries[0];
  for (let i=1;i<entries.length;i++) {
    const [date,value] = entries[i], [prev,reading] = entries[i-1];
    // Start a fresh series after a reset or impossible jump. Allow partial days at both ends.
    if (value<reading || value-reading > (dayNumber(date)-dayNumber(prev)+1)*(metric==='hours'?24:10000)) first=entries[i];
  }
  const [date,value] = entries[entries.length-1];
  const days = dayNumber(date)-dayNumber(first[0]);
  if (!days) return null;
  const daily = (value-first[1])/days;
  if (daily>(metric==='percentage'?100/365:metric==='hours'?24:10000)) return null;
  const series=entries.slice(entries.indexOf(first));
  // Compare multi-day intervals so weekends and same-day entries do not dominate.
  const unstable=series.some(([end,v],i)=>{
    if(!i) return false;
    const [start,prev]=series[i-1];
    const span=dayNumber(end)-dayNumber(start);
    const pace=(v-prev)/span;
    return pace>daily*3 || (span>=7 && Math.abs(pace-daily)>daily*0.6);
  });
  return {date,value,metric,days,count:series.length,unstable,daily,monthly:daily*365/12,annual:daily*365};
}

export function measuredDueDate(rate:MeasuredUsage|undefined, target:number|null, current:number|null, calendar:string|null, today=usageToday()) {
  if (!rate || !rate.daily || target==null || current==null || current!==rate.value ||
      target<=current || dayNumber(today)-dayNumber(rate.date)>30) return null;
  const date=estimatedServiceDate(current,target,rate.daily,[0,1,2,3,4,5,6],rate.date);
  return date && (!calendar || date<calendar) ? date : null;
}

export function seasonalCountdown(work:string,date:string,today=usageToday()) {
  const days=dayNumber(date)-dayNumber(today);
  if(days<0)return 'Estimate passed · Check the meter';
  return 'Estimated '+work+(days===0?' today':` in ${days} ${days===1?'day':'days'}`);
}

export function forecastCountdown(date:string,today=usageToday()) {
  const days=dayNumber(date)-dayNumber(today);
  return days<0 ? 'Estimate passed' : days===0 ? 'Estimated today' : days===1 ? 'About 1 day left' : `About ${days} days left`;
}
