import {estimatedServiceDate, workingDaysBetween, usageToday, validUsageDate, validWorkingDays, type MeasuredUsage} from './average-usage-math';

export type Plan = {start?:string;metric:string; daily:number; days:number[]; until:string};
export type Suggestion = Plan & {name:string; reason:string; id:string};
export const allDays = [1,2,3,4,5,6,0];

export function validPlan(value:unknown,metric:string,today=usageToday()):value is Plan {
  const p=value as Plan;
  if(metric==='percentage') return !!p && p.metric===metric && Number.isFinite(p.daily) &&
    p.daily>0 && p.daily<=100/365 && validWorkingDays(p.days) && p.days.length===7 && p.until==='';
  return !!p && ['hours','km'].includes(metric) && p.metric===metric &&
    Number.isFinite(p.daily) && p.daily>=0.0001 && p.daily<=(metric==='hours'?24:10000) &&
    validWorkingDays(p.days) && (p.until==='' || (validUsageDate(p.until,'9999-12-31') && p.until>=today));
}

export function confidence(rate:MeasuredUsage,today=usageToday()) {
  const age=(Date.parse(today)-Date.parse(rate.date))/86400000;
  if(age>30) return 'Stale';
  if(!rate.daily || rate.unstable || (rate.count??0)<3 || rate.days<30) return 'Low';
  return (rate.count??0)>=5 && rate.days>=60 ? 'High' : 'Medium';
}

// Count a temporary override through its last day. Beyond it, use the measured
// rate only when the available readings support that extrapolation.
export function forecast(rate:MeasuredUsage|undefined,plan:Plan|undefined,current:number|null,target:number|null,calendar:string|null,today=usageToday()){
  if(!rate || current===null || current!==rate.value || target===null || target<=current) return;
  const quality=confidence(rate,today);
  if(rate.metric==='percentage' && validPlan(plan,rate.metric)){
    const date=estimatedServiceDate(current,target,plan.daily,allDays,rate.date);
    return date && (!calendar || date<calendar)?{date,note:'Adjusted · '+Number((plan.daily*365).toFixed(2))+'% per year'}:undefined;
  }
  if(quality==='Stale') return {note:'Record a fresh meter reading to update the forecast.'};
  // Retain the seasonal days already worked until a reading supersedes them.
  const custom=validPlan(plan,rate.metric,rate.date);
  if(!custom && quality==='Low') return {note:'Check recent readings or adjust average usage in the Asset Register.'};
  const daily=custom?plan.daily:rate.daily;
  const days=custom?plan.days:allDays;
  const start=custom && quality!=='Low' && plan.start && plan.start>rate.date ? plan.start : rate.date;
  const previous=quality==='Low'?0:workingDaysBetween(rate.date,start,allDays)*rate.daily;
  const reachedBeforeChange=previous>=target-current;
  let date=reachedBeforeChange?estimatedServiceDate(current,target,rate.daily,allDays,rate.date)
    :estimatedServiceDate(current+previous,target,daily,days,start);
  let label=custom?'Adjusted':'Measured';
  if(reachedBeforeChange) return date && (!calendar || date<calendar)?{date,note:'Target estimated before your adjustment. Check the meter.'}:undefined;
  if(custom && plan.until && date && date>plan.until){
    if(quality==='Low') return {note:'The target falls beyond this adjustment. Add more readings for a forecast.'};
    const resume=new Date(Date.parse(plan.until)+86400000).toISOString().slice(0,10);
    const used=previous+workingDaysBetween(start,resume,days)*daily;
    date=estimatedServiceDate(current+used,target,rate.daily,allDays,resume);
    label+=' until '+plan.until+', then '+rate.daily.toFixed(2)+' '+rate.metric+'/day';
  }
  if(!date || (calendar && calendar<=date)) return;
  if(rate.metric==='percentage')return {date,note:'Measured · '+Number((daily*365).toFixed(2))+'% per year'};
  return {date,note:label+' · '+Number(daily.toFixed(4))+' '+rate.metric+' per '+(days.length===7?'day':'working day')+' · Last reading '+rate.date};
}

// Project from the confirmed meter only. An expired seasonal rate applies only
// through its end date, then reliable measured usage resumes.
export function registerProjection(base:number,from:string,today:string,metric:string,plan:Plan|undefined,rate:MeasuredUsage|undefined){
  const measured=rate && rate.metric===metric && rate.value===base && ['Medium','High'].includes(confidence(rate,today)) ? rate.daily : 0;
  let added=0;
  if(validPlan(plan,metric,from)){
    const start=measured && plan.start && plan.start>from ? plan.start : from;
    const end=plan.until && plan.until<today ? new Date(Date.parse(plan.until)+86400000).toISOString().slice(0,10) : today;
    added=workingDaysBetween(from,start,allDays)*measured+workingDaysBetween(start,end,plan.days)*plan.daily+
      workingDaysBetween(end,today,allDays)*measured;
  }else added=workingDaysBetween(from,today,allDays)*measured;
  const projected=Math.round((base+added)*100)/100;
  return metric==='percentage'?Math.min(100,projected):projected;
}
