export const limitValue = (text: string) => Number(text.replace(/\s/g, '').replace(',', '.'));
export const validLimit = (amount: number) =>
  Number.isFinite(amount) && amount >= 1 && amount <= 999_999_999_999.99;

// Count in cents and exclude incomplete entries from the preview. A typed zero
// is invalid but isn't a blank that the bulk action can overwrite.
export function summariseLimits(ids: string[], textFor: (id: string) => string) {
  let cents = 0;
  let outstanding = 0;
  let firstInvalid: string | undefined;
  const empty: string[] = [];
  for (const id of ids) {
    const text = textFor(id);
    const amount = limitValue(text);
    if (!validLimit(amount)) {
      firstInvalid ??= id;
      outstanding++;
      if (!text.trim()) empty.push(id);
    } else {
      cents += Math.round(amount * 100);
    }
  }
  return { total: cents / 100, outstanding, firstInvalid, empty };
}

export function sameSelection(current: readonly string[], initial: readonly string[]) {
  if (current.length !== initial.length) return false;
  const before = new Set(initial);
  return current.every(id => before.has(id));
}
