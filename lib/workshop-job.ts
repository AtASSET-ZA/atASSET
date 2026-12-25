import {usageToday, validUsageDate} from './average-usage-math';

export type Brief = {instructions:string; checklist:boolean};
export type WorkshopJob = {
  version:string;
  status:'Scheduled'|'Accepted'|'Declined'|'Booked';
  date?:string;
  problem?:string;
  decision?:'Approved'|'Declined';
  changed?:string;
};

export function jobBrief(input:unknown):Brief {
  const value=input as Partial<Brief>|null;
  const instructions=typeof value?.instructions==='string'?value.instructions.trim():'';
  if(instructions.length>1000) throw Error('Keep workshop instructions under 1 000 characters.');
  return {instructions,checklist:value?.checklist===true};
}

export function respond(job:WorkshopJob, body:Record<string,unknown>, owner:boolean, today=usageToday()):WorkshopJob|null {
  if(job.version!==body.version)return null;
  if(owner){
    if(!job.problem || job.decision || (body.reply!=='approve' && body.reply!=='reject'))return null;
    return {...job,decision:body.reply==='approve'?'Approved':'Declined'};
  }
  if(body.reply==='accept' && ['Scheduled','Declined'].includes(job.status))return {...job,status:'Accepted'};
  if(body.reply==='decline' && job.status!=='Declined' && (!job.problem||job.decision))
    return {...job,status:'Declined',date:undefined};
  if(job.status!=='Accepted' && job.status!=='Booked')return null;
  if(body.reply==='book' && validUsageDate(body.date,'9999-12-31') && body.date>=today)
    return {...job,status:'Booked',date:body.date};
  if(body.reply==='problem' && !job.problem && typeof body.problem==='string' && body.problem.trim() && body.problem.length<=500)
    return {...job,problem:body.problem.trim()};
  return null;
}

type Timing={dueDate?:string|null;estimatedDueDate?:string|null;job?:WorkshopJob};
export function plannedDay(record?:Timing|null) {
  if(record?.job?.date)return record.job.date;
  return [record?.dueDate,record?.estimatedDueDate].filter((s):s is string=>!!s).sort()[0];
}
export function weekRange(offset:number,today=usageToday()){
  const monday=Date.parse(today)+86400000*(offset*7-(new Date(today).getUTCDay()+6)%7);
  return [monday,monday+6*86400000].map(ms=>new Date(ms).toISOString().slice(0,10));
}
