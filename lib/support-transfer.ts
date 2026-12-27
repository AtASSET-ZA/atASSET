// Only the supported account is sent to the browser. Actor identity always
// comes from the authenticated server session.
export type SupportTarget = { id: string; email: string };
export type TransferAction = 'send' | 'claim' | 'regenerate' | 'cancel' | 'dispose';

const labels: Record<TransferAction, string> = {
  send: 'Create a one-time transfer code',
  claim: 'Claim this asset into the selected register',
  regenerate: 'Replace the code and invalidate the existing code',
  cancel: 'Cancel this transfer and invalidate its code',
  dispose: 'Record the disposal and create a one-time transfer code',
};

export function confirmSupportTransfer(target: SupportTarget | undefined, action: TransferAction, details: string) {
  if (!target) return true;
  return window.confirm(`Admin support · ${target.email}\n\n${labels[action]}?\n${details}\n\nThis action will be recorded under your admin account.`);
}

export function supportTransferHeaders(target: SupportTarget | undefined, action: TransferAction) {
  const headers: Record<string, string> = {};
  if (target) headers['X-Support-Transfer'] = action + '/' + encodeURIComponent(target.id);
  return headers;
}

export function matchesTransferContext(headers: Headers, targetId: string | undefined, action: string) {
  const confirmation = headers.get('X-Support-Transfer');
  if (!targetId) return confirmation === null;
  return Object.hasOwn(labels, action) && confirmation === action + '/' + encodeURIComponent(targetId);
}

// A support session can end while the underlying Admin login remains valid.
// Sending that admin through /auth would silently take them away from the transfer.
export function checkTransferSession(status: number, target?: SupportTarget) {
  if (status === 401 && target) {
    throw new Error('Support access ended. Reopen this account from Admin and check the transfer before trying again.');
  }
}
