import { disposalDayLabel } from './disposal-rules';
import { VAT_RATE } from './pricing-vat';
import type { DisposalGroupDetails } from './disposal-groups';

export type DisposalSummary = {
  eventId: string;
  documentCount?: number;
  savedValue?:number|null;
  savedUsage?:import('./asset-usage').ResolvedAssetUsage|null;
  snapshotType?: string;
  groupDetails?: DisposalGroupDetails | null;
  groupName?: string | null;
  version?: string;
  influence?: 'yes'|'no'|'unsure'|null;
  transferExpiry?: string|null;
  transferStatus?: string|null;
  reason: string;
  day: string;
  amount: number | null;
  idealValueExVat?: number | null;
  note: string;
  documentId: string;
  pendingTransfer: boolean;
};

export function outcomeLabel(reason: string) {
  if (reason === 'transferred') return 'Transferred ownership';
  const label = reason.replace(/_/g, ' ');
  return label[0]?.toUpperCase() + label.slice(1);
}

const disposalAmountPrefixes: Record<string, string> = {
  sold: 'Sold for',
  traded_in: 'Traded In for',
  scrapped: 'Scrapped for',
  stolen: 'Recovered',
  written_off: 'Recovered',
};

export function disposalShowsAmount({ reason, amount }: DisposalSummary) {
  return amount !== null && !(reason === 'written_off' && amount === 0);
}

export function disposalMoney(amount: number, included: boolean) {
  // Start each conversion from the saved cents. Round the tax once, to the nearest cent.
  const cents = Math.round(amount * 100);
  const taxCents = included ? Math.round(cents * Math.round(VAT_RATE * 100) / 100) : 0;
  const displayed = (cents + taxCents) / 100;
  return 'R ' + new Intl.NumberFormat('en-GB', { minimumFractionDigits: displayed % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(displayed).replace(/,/g, ' ');
}

export function disposalValue({ reason, amount }: DisposalSummary, included = false) {
  if (amount === null) return reason === 'sold' ? 'Sale price not recorded' : outcomeLabel(reason);
  if (reason === 'written_off' && amount === 0) return 'No recovery';
  const label = disposalAmountPrefixes[reason] ?? 'Proceeds';
  return label + ' ' + disposalMoney(amount, included);
}

export function disposalDate(details: DisposalSummary, label = outcomeLabel(details.reason)) {
  return label + ' on ' + disposalDayLabel(details.day);
}

export function disposalAmountLabelWithVat(amount:string, included = false) {
  if (amount === '') return 'Not recorded';
  return disposalMoney(Number(amount), included) + (included ? ' incl. VAT' : ' excl. VAT');
}
