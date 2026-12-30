// Only tidy catalogue qualifiers in generated lists. Never infer a repair or
// replacement from a legacy part name, or change stored notes and snapshots.
export function completionText(notes: string) {
  return notes.replace(/^Work done:[^\r\n]*/gim, line =>
    line.replace(/,? where (?:fitted|applicable)(?=,|;|$| \()/gi, ''));
}

export function availableLimits(
  jobs: { date?: string | null; metric?: string | null; remaining?: number | null }[],
  values: { days: string; hours: string; km: string },
) {
  const days = jobs.some(job => !!job.date);
  const hours = jobs.some(job => job.metric === 'hours' && job.remaining != null);
  const km = jobs.some(job => job.metric === 'km' && job.remaining != null);
  return { days, hours, km, values: {
    days: days ? values.days : '', hours: hours ? values.hours : '', km: km ? values.km : '',
  }};
}

type JobDetails={
  problemRepair?:boolean;
  maintenanceType:string; title:string; status:string; assignedName:string;
  completedBy:string; completedNotes:string;
};
export function workKind(job:JobDetails){
  if(job.problemRepair)return 'repair';
  if(job.maintenanceType==='checkup')return 'checkup';
  if(job.status!=='done')return 'service';
  const marker=(job.completedNotes||'').trim().split(/\r?\n/)[0];
  if(/^serviced$/i.test(marker))return 'service';
  return /^repaired$/i.test(marker)||/^repair details:/im.test(job.completedNotes)||/\brepair(ed)?\b/i.test(job.title)
    ? 'repair' : 'service';
}
export function technician(job:JobDetails){
  const name=job.status==='done' ? job.completedNotes?.match(/^Mechanic:[ \t]*(.+)$/im)?.[1] || job.completedBy : job.assignedName;
  return name?.split(' · Dealer or Supplier entry by ')[0].trim() || '';
}
export function completionFields(notes:string){
  const labels:Record<string,string>={
    'work summary':'Work summary','owner note':'Owner note','checked items':'Checks performed','work done':'Work completed','company':'Workshop',
    'mechanic':'Technician','repair details':'Repair details','notes/problems':'Notes and problems'
  };
  const rows:{label:string;value:string}[]=[];
  for(const line of completionText(notes).split(/\r?\n/).map(v=>v.trim()).filter(Boolean)){
    const match=line.match(/^([^:]+):\s*(.+)$/);
    const key=match?.[1].toLowerCase();
    if(key && match && Object.hasOwn(labels,key)) {
      const issue=match[2].startsWith('Problem found — ');
      rows.push({label:issue?'Problem identified':labels[key],value:issue?match[2].slice(16):match[2]});
    } else if(line.startsWith('Problem found — '))rows.push({label:'Problem identified',value:line.slice(16)});
    else if(!/^(Serviced|Checked|Repaired)$/i.test(line))rows.push({label:'Notes',value:line});
  }
  return rows.length?rows:notes.trim()?[{label:'Work',value:notes}]:[];
}

export function workSummary(record: Pick<JobDetails,'completedNotes'>) {
  const fields = completionFields(record.completedNotes || '');
  for (const label of ['Work summary','Problem identified','Repair details','Work completed','Checks performed','Owner note','Notes']) {
    const value = fields.find(field=>field.label===label)?.value;
    if (value) return value.length>110 ? value.slice(0,107)+'…' : value;
  }
  return '';
}

// Use the already formatted, permission-scoped values from each register.
export function cardUnits(text: string) {
  return text.replace(/\bmachine (hours?)\b/g, '$1');
}

export function cardTarget(
  record: { triggerType: string; dueUsage: number | null; dueDate: string | null; calendarLimit?: object | null },
  formatted: string,
  interval: string,
) {
  const usage = record.triggerType === 'usage' && record.dueUsage != null;
  const date = !!record.dueDate && (record.triggerType === 'date' || !!record.calendarLimit);
  if (!usage && !date) return { value: formatted, caption: '' };
  const value = (usage ? 'Due at ' : 'Due on ') + cardUnits(formatted);
  return { value, caption: usage && date ? 'Whichever comes first' : cardUnits(interval) };
}

export function cardWork(record: JobDetails) {
  const kind = workKind(record);
  const label = kind === 'repair' ? 'Repair' : kind === 'checkup' ? 'Checkup' : 'Service';
  const summary = record.status === 'done' ? workSummary(record) : '';
  return { label, summary: summary.toLowerCase() === kind ? '' : summary };
}
