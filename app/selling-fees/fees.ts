export const bands = [
  { limit: 50_000, fee: 2_500 },
  { limit: 100_000, fee: 5_000 },
  { limit: 300_000, fee: 15_000 },
  { limit: 500_000, fee: 25_000 },
  { limit: 1_000_000, fee: 35_000 },
  { limit: 2_000_000, fee: 50_000 },
  { limit: 5_000_000, fee: 75_000 },
  { limit: 10_000_000, fee: 100_000 },
  { limit: Infinity, fee: null },
];

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function formatAmount(amount: number) {
  return money.format(amount).replace(/,/g, ' ');
}

export function rand(amount: number) {
  return (amount < 0 ? '−R ' : 'R ') + formatAmount(Math.abs(amount));
}

function boundary(value: number) {
  return value >= 1_000_000 ? 'R ' + value / 1_000_000 + ' million' : rand(value);
}

export function bandLabel(index: number) {
  const upper = bands[index].limit;
  if (!index) return 'Up to ' + boundary(upper);
  return 'Over ' + boundary(bands[index - 1].limit) + (isFinite(upper) ? ' to ' + boundary(upper) : '');
}

export function estimate(input: string) {
  const raw = input.trim().replace(/^R\s*/i, '');
  // Accept grouped rand amounts and either decimal separator, without rounding across a band.
  const normalized = raw.includes(',') && raw.indexOf(',') === raw.lastIndexOf(',') && !raw.includes('.')
    ? raw.replace(/,(\d{1,2})$/, '.$1')
    : raw;
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\s\d{3})+)(?:\.\d{0,2})?$/.test(normalized)) return null;
  const price = Number(normalized.replace(/[,\s]/g, ''));
  if (price <= 0 || !Number.isSafeInteger(Math.round(price * 100))) return null;
  const band = bands.find(item => price <= item.limit)!;
  return { price, band, proceeds: band.fee === null ? null : (Math.round(price * 100) - band.fee * 100) / 100 };
}
