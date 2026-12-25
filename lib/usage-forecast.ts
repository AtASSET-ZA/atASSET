import {estimatedServiceDate, workingDaysBetween, usageToday, validUsageDate, validWorkingDays, type MeasuredUsage} from './average-usage-math';

export type Plan = {seasons?:Season[];start?:string;metric:string; daily:number; days:number[]; until:string};
export type Suggestion = Plan & {name:string; reason:string; id:string};
export const allDays = [1,2,3,4,5,6,0];

export type SeasonalBasis = {name:string; weekly:number; metric:string};
export type Season={name:string;start:string;end:string;repeat:boolean;daily:number;days:number[]};
const yearOf=(date:string)=>Number(date.slice(0,4));
export const nextDay=(date:string)=>new Date(Date.parse(date)+86400000).toISOString().slice(0,10);

// On non-leap years use February's last day for a February 29 boundary.
function anniversary(date:string,year:number){
  const result=year+date.slice(4);
  return result.endsWith('-02-29') && !validUsageDate(result,'9999-12-31')?year+'-02-28':result;
}

function occurrence(s:Season,year:number){
  const start=anniversary(s.start,year);
  const end=anniversary(s.end,year+yearOf(s.end)-yearOf(s.start));
  return {start,end,season:s};
}

export function activeSeason(seasons:Season[],date=usageToday()){
  return seasons.find(s=>s.start<=date && (s.repeat?[yearOf(date)-1,yearOf(date)].some(y=>{
    const range=occurrence(s,y);
    return range.start>=s.start && range.start<=date && range.end>=date;
  }):s.end>=date));
}

function overlaps(a:Season,b:Season):boolean{
  if(!a.repeat&&!b.repeat)return a.start<=b.end && b.start<=a.end;
  if(!a.repeat)return overlaps(b,a);
  // Compare a repeating schedule with the first applicable cycle of the other.
  // Include a leap year and adjacent years for February boundaries.
  const first=b.repeat?Math.max(yearOf(a.start),yearOf(b.start)):yearOf(b.start);
  for(let year=first;year<=first+(b.repeat?8:0);year++){
    const right=occurrence(b,year);
    for(let y=Math.max(year-1,yearOf(a.start));y<=year+1;y++){
      const left=occurrence(a,y);
      if(left.start<=right.end && right.start<=left.end)return true;
    }
  }
  return false;
}

export function seasonError(seasons:Season[],metric:string):string{
  if(!Array.isArray(seasons)||seasons.length>32||!['hours','km'].includes(metric))return 'Check your seasonal usage settings.';
  for(const [i,s] of seasons.entries()){
    if(!s||typeof s.name!=='string'||!s.name.trim()||s.name.length>60)return 'Enter a season name.';
    if(!validUsageDate(s.start,'9998-12-31')||!validUsageDate(s.end,'9998-12-31')||s.end<s.start||
      typeof s.repeat!=='boolean')return 'Choose a start date and an end date in order.';
    if(s.end>=anniversary(s.start,yearOf(s.start)+1))return 'Choose a season shorter than a year.';
    if(!validWorkingDays(s.days))return 'Choose at least one working day.';
    if(!Number.isFinite(s.daily)||s.daily<.0001||s.daily>(metric==='hours'?24:10000))return metric==='hours'?'Enter more than 0 and up to 24 hours.':'Enter more than 0 and up to 10 000 km.';
    if(seasons.slice(0,i).some(other=>overlaps(s,other)))return 'Season dates overlap. Choose separate dates for each season.';
  }
  return '';
}

// Both the register and service dates count completed working days in [from,to).
// Each season replaces the normal rate for its inclusive range, never adds to it.
function seasonalUsage(plan:Plan,from:string,to:string,measured:number,target?:number){
  const ranges=(plan.seasons??[]).flatMap(s=>{
    const rows=[];
    const first=s.repeat?Math.max(yearOf(s.start),yearOf(from)-1):yearOf(s.start);
    const last=s.repeat?yearOf(to):first;
    for(let y=first;y<=last;y++){
      const r=occurrence(s,y);
      if(r.end>=from && r.start<to)rows.push(r);
    }
    return rows;
  }).sort((a,b)=>a.start.localeCompare(b.start));
  const included = new Set<Season>();
  let added=0,cursor=from;
  let date:string|null=null;
  function consume(end:string,daily:number,days:number[]){
    if(end<=cursor||date)return;
    const amount=workingDaysBetween(cursor,end,days)*daily;
    if(target!==undefined && added+amount>=target)date=estimatedServiceDate(added,target,daily,days,cursor);
    added+=amount;
    cursor=end;
  }
  function normal(end:string){
    if(measured && plan.start)consume(plan.start<end?plan.start:end,measured,allDays);
    consume(end,plan.daily,plan.days);
  }
  for(const range of ranges){
    normal(range.start);
    const end=nextDay(range.end);
    if(date)break;
    const before=added;
    consume(end<to?end:to,range.season.daily,range.season.days);
    // Only describe seasons that supplied working days before the target.
    if(target!==undefined && added>before)included.add(range.season);
    if(date)break;
  }
  normal(to);
  const seasons=Array.from(included,s=>({name:s.name.trim(),weekly:s.daily*s.days.length,metric:plan.metric}));
  return {added,date:date as string|null,seasons};
}

export function validPlan(value:unknown,metric:string,today=usageToday()):value is Plan {
  const p=value as Plan;
  if(p?.seasons!==undefined && (p.until!=='' || seasonError(p.seasons,metric)))return false;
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
export function forecast(rate:MeasuredUsage|undefined,plan:Plan|undefined,current:number|null,target:number|null,calendar:string|null,today=usageToday()):{date?:string;note:string;seasons?:SeasonalBasis[]}|undefined {
  if(!rate || current===null || current!==rate.value || target===null || target<=current) return;
  const quality=confidence(rate,today);
  const readingDate = () => new Date(rate.date).toLocaleDateString('en-GB', {dateStyle:'long',timeZone:'UTC'});
  if(rate.metric==='percentage' && validPlan(plan,rate.metric)){
    const date=estimatedServiceDate(current,target,plan.daily,allDays,rate.date);
    return date && (!calendar || date<calendar)?{date,note:'Adjusted · '+Number((plan.daily*365).toFixed(2))+'% per year'}:undefined;
  }
  if(quality==='Stale') return {note:'Record a fresh meter reading to update the forecast.'};
  // Retain the seasonal days already worked until a reading supersedes them.
  const custom=validPlan(plan,rate.metric,rate.date);
  if(!custom && quality==='Low') return {note:'Check recent readings or adjust average usage in the Asset Register.'};
  if(custom && plan.seasons?.length){
    const horizon=new Date(Date.parse(rate.date)+36525*86400000).toISOString().slice(0,10);
    const {date,seasons}=seasonalUsage(plan,rate.date,horizon,quality==='Low'?0:rate.daily,target-current);
    if(!date || (calendar && calendar<=date))return;
    return {date,seasons,note:(seasons.length?'Includes seasonal usage':'Normal usage')+' · Last reading '+readingDate()};
  }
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
  return {date,note:label+' · '+Number(daily.toFixed(4))+' '+rate.metric+' per '+(days.length===7?'day':'working day')+' · Last reading '+readingDate()};
}

// Project from the confirmed meter only. An expired seasonal rate applies only
// through its end date, then reliable measured usage resumes.
export function registerProjection(base:number,from:string,today:string,metric:string,plan:Plan|undefined,rate:MeasuredUsage|undefined){
  const measured=rate && rate.metric===metric && rate.value===base && ['Medium','High'].includes(confidence(rate,today)) ? rate.daily : 0;
  let added=0;
  if(validPlan(plan,metric,from)){
    if(plan.seasons?.length)return Math.round((base+seasonalUsage(plan,from,today,measured).added)*100)/100;
    const start=measured && plan.start && plan.start>from ? plan.start : from;
    const end=plan.until && plan.until<today ? new Date(Date.parse(plan.until)+86400000).toISOString().slice(0,10) : today;
    added=workingDaysBetween(from,start,allDays)*measured+workingDaysBetween(start,end,plan.days)*plan.daily+
      workingDaysBetween(end,today,allDays)*measured;
  }else added=workingDaysBetween(from,today,allDays)*measured;
  const projected=Math.round((base+added)*100)/100;
  return metric==='percentage'?Math.min(100,projected):projected;
}
