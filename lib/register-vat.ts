// Apply VAT once to the unrounded amount. Multiply before dividing to keep half-rand ties exact.
export function summaryValueInclVat(valueExVat: number): number {
  return Math.round(valueExVat * 115 / 100);
}
