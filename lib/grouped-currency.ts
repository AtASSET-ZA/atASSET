// Empty and partially typed decimals are valid edits. A null result means
// the caller must reject the edit and leave the previous amount intact.
export function normalizeCurrencyInput(value: string): string | null {
  const text = value.trim().replace(/^(?:ZAR|R)[ \u00a0\u202f]*/i, '');
  if (!text) return value === '' ? '' : null;
  if (/^\d*(?:[.,]\d{0,2})?$/.test(text)) return text.replace(',', '.');
  if (/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{0,2})?$/.test(text))
    return text.replace(/\s/g, '').replace(',', '.');
  if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{0,2})?$/.test(text))
    return text.replace(/,/g, '');
  // Keep a dot as a decimal point during typing. A third decimal digit
  // must never turn 1.23 into 1 234.
  if (/^[1-9]\d{0,2}(?:\.\d{3})+,\d{1,2}$/.test(text))
    return text.replace(/\./g, '').replace(',', '.');
  return null;
}

export function formatCurrencyInput(value: string | number | null | undefined): string {
  const normalized = normalizeCurrencyInput(String(value ?? ''));
  if (normalized === null) return String(value);
  if (!normalized) return '';

  const hasDecimal = normalized.includes('.');
  const [wholeValue, decimal = ''] = normalized.split('.');
  const whole = wholeValue.replace(/^0+(?=\d)/, '') || '0';
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  return hasDecimal ? `${groupedWhole}.${decimal}` : groupedWhole;
}

export function parseCurrencyInput(value: string): number | null {
  const normalized = normalizeCurrencyInput(value);
  if (!normalized || normalized === '.') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
