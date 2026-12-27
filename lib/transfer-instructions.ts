import type { AssetTransferReceipt } from './asset-transfers';

export function transferInstructions(reason: 'sold' | 'traded_in') {
  const path = reason === 'traded_in'
    ? 'Dealer or Supplier inventory → Claim or send asset → Receive an asset'
    : 'Account → Claim or send an asset → Receive an asset';
  return `Sign in to atASSET, open ${path} and enter the identifier and code.`;
}

export function transferDate(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat('en-GB', {dateStyle:'long',timeZone:'Africa/Johannesburg'}).format(date);
}

export function transferMessage(receipt: AssetTransferReceipt) {
  return [
    'atASSET asset transfer: ' + receipt.assetTitle,
    receipt.assetIdentifierLabel + ': ' + receipt.assetIdentifier,
    'Transfer code: ' + receipt.transferCode,
    'Single use. Expires ' + transferDate(receipt.expiresAtIso) + '.',
    transferInstructions(receipt.transferReason),
  ].join('\n');
}
