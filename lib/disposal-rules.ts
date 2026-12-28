const localDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Africa/Johannesburg'});
export const disposalToday = () => localDay.format();

export function disposalDateError(day: unknown, today = disposalToday()) {
  if (!day) return 'Choose the date this happened.';
  const invalid = 'Enter a valid disposal date.';
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return invalid;
  const date = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== day) return invalid;
  return day > today ? 'The disposal date cannot be in the future. Choose today or an earlier date.' : '';
}

export function removalError(reason:string, day:unknown, confirmation:unknown) {
  if (['mistake_duplicate','created_in_error','import_error','test_record'].includes(reason)) {
    return confirmation === 'DELETE' ? '' : 'Type DELETE to confirm permanent removal.';
  }
  return disposalDateError(day);
}

export function amountForOutcome(draft: {reason:string; disposalAmountExVat:string}, next:string) {
  return draft.reason === next ? draft.disposalAmountExVat : '';
}

const longDate = new Intl.DateTimeFormat('en-GB', {dateStyle:'long', timeZone:'UTC'});
export function disposalDayLabel(day:string) {
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(+date) ? longDate.format(date) : day;
}

export function requiresDisposalFeedback(reason: string): boolean {
  return reason === 'sold' || reason === 'traded_in' || reason === 'scrapped';
}
