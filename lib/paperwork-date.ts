// Paperwork dates are calendar days. Keep ISO values for editing, sorting and
// calculations and format them in UTC so the displayed day never shifts.
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day:'2-digit', month:'short', year:'numeric', timeZone:'UTC',
});

export function reportDay(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value ? time : null;
}

export function paperworkDate(value: unknown) {
  const day = reportDay(value);
  return day === null ? 'Not available' : dateFormat.format(day);
}
