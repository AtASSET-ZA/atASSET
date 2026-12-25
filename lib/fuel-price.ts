type Purchase = {
  id: string; fuelType: string; documentDate: string; documentTime: string;
  litres: number | null; totalAmount: number | null; pricePerLitre: number | null;
  reviewRequired?: boolean; extractionStatus?: string; recordStatus?: string;
};

export function fuelPriceWarning(current: Purchase, history: Purchase[]) {
  const grade = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
  const price = (s: Purchase) => s.totalAmount && s.litres && s.litres > 0
    ? s.totalAmount / s.litres : s.pricePerLitre ?? 0;
  const usable = (s: Purchase) => !s.reviewRequired && s.extractionStatus !== 'needs_review'
    && s.recordStatus !== 'voided' && price(s) > 0 && Number.isFinite(price(s));
  const fuel = grade(current.fuelType);
  const day = Date.parse(current.documentDate);
  if (!fuel || !usable(current) || !Number.isFinite(day)) return null;
  // Ignore undated purchases and same-day slips whose order is unknown.
  const past = history.filter(s => s.id !== current.id && usable(s) && grade(s.fuelType) === fuel
    && Date.parse(s.documentDate) >= day - 90 * 86400000
    && (s.documentDate < current.documentDate || (s.documentDate === current.documentDate &&
      s.documentTime && current.documentTime && s.documentTime.slice(0,5) < current.documentTime.slice(0,5))))
    .sort((a,b) => b.documentDate.localeCompare(a.documentDate) || b.documentTime.localeCompare(a.documentTime))
    .slice(0,10).map(price).sort((a,b) => a-b);
  if (past.length < 3) return null;
  const mid = Math.floor(past.length / 2);
  const median = past.length % 2 ? past[mid] : (past[mid-1] + past[mid]) / 2;
  const change = (price(current) / median - 1) * 100;
  if (change < 15 - 1e-8) return null;
  return `Price is ${Math.round(change)}% above the median of R${median.toFixed(2)}/L for the previous ${past.length} ${current.fuelType} purchases within 90 days.`;
}
