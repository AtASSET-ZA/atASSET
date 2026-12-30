// Completion evidence (checked items, findings, parts and attribution) remains
// intact. A correction can add a concise description or correct the provider.
export type CompletionEdit = {
  date: string;
  usage: string;
  workshop: string;
  technician: string;
  summary: string;
  note: string;
};

type Original = {
  completedAtIso: string | null; completedUsage: number | null; completedNotes: string;
  completedBy: string; assetUsageMetric: string; capturedViaScan?: boolean;
};

export function completionEdit(record: Original): CompletionEdit {
  const field = (label: string) => record.completedNotes.split(/\r?\n/)
    .find(line => line.startsWith(label + ':'))?.slice(label.length + 1).trim() || '';
  return {
    date: record.completedAtIso ? new Date(record.completedAtIso).toLocaleDateString('sv-SE',{timeZone:'Africa/Johannesburg'}) : '',
    usage: String(record.completedUsage ?? ''),
    workshop: field('Company'),
    technician: field('Mechanic') || record.completedBy.split(' · Dealer or Supplier entry by ')[0],
    summary: field('Work summary'),
    note: field('Owner note'),
  };
}

export function validatedCorrection(record: Original, edit: CompletionEdit, today: string) {
  const original = completionEdit(record);
  if(typeof edit.date!=='string' || typeof edit.usage!=='string') throw Error('Check the completion date and reading.');
  const date = edit.date;
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date > today || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10) !== date) throw Error('Choose a valid completion date up to today.');
  const usage = edit.usage === '' ? null : Number(edit.usage);
  if (usage !== null && (!/^\d{1,12}(?:\.\d{1,2})?$/.test(edit.usage) ||
      (record.assetUsageMetric === 'percentage' && usage > 100))) throw Error('Enter a valid completion reading.');
  if (record.capturedViaScan && (date !== original.date || usage !== record.completedUsage))
    throw Error('The original scan date and reading must be preserved.');
  const lines = record.completedNotes.split(/\r?\n/);
  const labels = {workshop:'Company', technician:'Mechanic', summary:'Work summary', note:'Owner note'};
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    if (typeof edit[key] !== 'string' || /[\r\n]/.test(edit[key])) throw Error('Invalid completion details.');
    const value = edit[key].trim();
    if (value === original[key]) continue;
    if (value.length > (key === 'note' ? 1000 : 180)) throw Error('Shorten the completion details.');
    if (!value && key === 'workshop' && original.workshop) throw Error('Enter the workshop name.');
    if (!value && key === 'technician' && original.technician) throw Error('Enter the technician’s name.');
    const prefix = labels[key] + ':';
    const at = lines.findIndex(line => line.startsWith(prefix));
    if (at >= 0) lines.splice(at, 1);
    if (value) lines.push(prefix + ' ' + value);
  }
  const notes = lines.join('\n').trim();
  if (notes.length > 5000) throw Error('Shorten the completion details.');
  const attribution = record.completedBy.match(/ · Dealer or Supplier entry by .+$/)?.[0] ?? '';
  const completedBy = edit.technician.trim() === original.technician || record.completedBy !== original.technician + attribution
    ? record.completedBy : edit.technician.trim() + attribution;
  return {date: date===original.date ? record.completedAtIso : date+'T00:00:00Z', usage, notes, completedBy};
}
