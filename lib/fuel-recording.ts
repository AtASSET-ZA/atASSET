export type LevelKey = 'assetFuelPercentBefore' | 'assetFuelPercentAfter';
export type FuelLevels = Record<LevelKey, string>;

export function fuelPercent(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return /^\d{1,3}$/.test(text) && Number(text) <= 100 ? Number(text) : null;
}

export function levelErrors(levels: FuelLevels): Partial<Record<LevelKey, string>> {
  const before = fuelPercent(levels.assetFuelPercentBefore);
  const after = fuelPercent(levels.assetFuelPercentAfter);
  const errors: Partial<Record<LevelKey, string>> = {};
  if (before === null) errors.assetFuelPercentBefore = 'Enter a whole percentage from 0 to 100.';
  if (after === null) errors.assetFuelPercentAfter = 'Enter a whole percentage from 0 to 100.';
  else if (before !== null && after < before) errors.assetFuelPercentAfter = 'The level after filling cannot be lower than before.';
  return errors;
}

export type TankPurchase = {
  targetType: string; storageId: string; documentDate: string; documentTime: string;
  reviewRequired: boolean; extractionStatus: string; litres: number | null;
  pricePerLitre: number | null; totalAmount: number | null;
};

// An estimate for the confirmation screen only. The purchase already records the expense.
export function tankIssueRate(slips: TankPurchase[], storageId: string, date: string, time: string) {
  const purchase = slips.filter(s => s.targetType === 'storage_tank' && s.storageId === storageId &&
    !s.reviewRequired && s.extractionStatus !== 'needs_review' && s.documentDate &&
    (s.documentDate < date || (s.documentDate === date && time && s.documentTime && s.documentTime <= time)))
    .sort((a,b) => (b.documentDate + b.documentTime).localeCompare(a.documentDate + a.documentTime))[0];
  if (!purchase) return null;
  return purchase.pricePerLitre ?? (purchase.litres && purchase.totalAmount !== null
    ? purchase.totalAmount / purchase.litres : null);
}
