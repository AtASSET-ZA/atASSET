export type AmountField = 'subtotalExVat' | 'vatAmount' | 'totalIncVat';
export type SplitMode = 'unallocated' | 'equal' | 'individual';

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

// Return payment shares in integer cents, in the same order as the linked assets.
export function paymentShares(ids: string[], amount: number, mode: unknown, amounts: unknown) {
  if (mode === undefined || mode === 'unallocated' || ids.length < 2) return null;
  const total = Math.round(amount * 100);
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error('Enter a positive payment amount.');
  if (mode === 'equal') {
    return ids.map((_, index) => Math.floor(total / ids.length) + Number(index < total % ids.length));
  }
  if (mode !== 'individual' || !amounts || typeof amounts !== 'object' || Array.isArray(amounts)) {
    throw new Error('Choose how to allocate this payment.');
  }
  const shares = ids.map(id => {
    const raw = (amounts as Record<string, unknown>)[id];
    return typeof raw === 'string' ? cents(raw) : NaN;
  });
  if (!shares.every(Number.isSafeInteger)) throw new Error('Enter an amount for each asset.');
  if (shares.reduce((a,b) => a + b, 0) !== total) throw new Error('Asset shares must add up to the total per payment.');
  return shares;
}
