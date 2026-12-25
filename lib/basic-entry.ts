// Accept a grouped whole part and up to two decimal places. Keep invalid
// drafts out of calculations instead of dropping their signs or punctuation.
export function basicNumberText(input: string, money = false): string | null {
  let text = input.trim().replace(/\s+/g, ' ');
  if (money) text = text.replace(/^R\s*/i, '');
  if (!text || !/^\d[\d., ]*$/.test(text)) return null;
  const split = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
  const decimal = split >= 0 && text.length - split <= 3;
  const whole = decimal ? text.slice(0, split) : text;
  const fraction = decimal ? text.slice(split + 1) : '';
  if (decimal && (whole.includes(text[split]) || !/^\d{0,2}$/.test(fraction))) return null;
  // A single dot followed by three digits can be mistaken for a decimal.
  if (!/^\d+$/.test(whole) && !/^[1-9]\d{0,2}([ ,])\d{3}(?:\1\d{3})*$/.test(whole)
    && !(decimal && text[split] === ',' && /^[1-9]\d{0,2}(?:\.\d{3})+$/.test(whole))) return null;
  const digits = whole.replace(/[ ,.]/g, '');
  if (!Number.isSafeInteger(Number(digits + fraction.padEnd(2, '0')))) return null;
  return digits + (decimal ? '.' + fraction : '');
}

export function basicReading(input: string): number | null {
  const text = basicNumberText(input);
  return text === null || text.endsWith('.') ? null : Number(text);
}

export function basicMoneyDraft(input: string, editing = false) {
  const text = basicNumberText(input, true);
  if (text === null) return { display: input, valid: false };
  const [integer, cents] = text.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  // Retain complete groups so the next comma in 2,500,000 is still meaningful.
  if (editing && /^[1-9]\d{0,2}(,\d{3})+$/.test(input)) return { display: input, valid: true };
  const separator = input.trim().lastIndexOf(',') > input.trim().lastIndexOf('.') ? ',' : '.';
  return { display: cents === undefined ? grouped : grouped + separator + cents, valid: cents !== '' };
}

// Give the asset the benefit of the entire manufacturing year up to today,
// including leap days. A lifetime guideline is not a physical limit.
export function impossibleHours(reading: number | null, year: number | null, unit: string, now = Date.now()) {
  if (unit !== 'hours' || reading === null || !year || year < 1950) return false;
  return reading > Math.ceil((now - Date.UTC(year, 0, 1, -2)) / 3_600_000);
}
