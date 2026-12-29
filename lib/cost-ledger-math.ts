export type AmountField = 'subtotalExVat' | 'vatAmount' | 'totalIncVat';

function cents(raw: string) {
  const normalized = raw.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) return NaN;
  return Math.round(Number(normalized) * 100);
}

export function completeAmounts(fields: Record<AmountField, string>, changed: AmountField, derived: AmountField | null) {
  const keys: AmountField[] = ['subtotalExVat', 'vatAmount', 'totalIncVat'];
  const target = derived === changed ? null : derived ?? keys.find(key => key !== changed && !fields[key]) ?? null;
  if (!target) return { target, value: '' };
  const others = keys.filter(key => key !== target);
  const [a,b] = others.map(key => cents(fields[key]));
  const result = target === 'totalIncVat' ? a + b : b - a;
  if (!Number.isSafeInteger(result) || result < 0) return { target: derived, value: '' };
  return { target, value: (result / 100).toFixed(2) };
}
