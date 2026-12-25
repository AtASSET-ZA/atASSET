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
