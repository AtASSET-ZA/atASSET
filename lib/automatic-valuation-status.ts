export function automaticValuationPending(specs: Record<string, unknown>) {
  return specs.automaticValuationStatus === 'pending' || specs.automaticValuationStatus === 'retrying';
}
// Called only for stale calculated values. Older estimates without a job still need a manual refresh.
export function staleValuationNeedsAction(specs: Record<string, unknown>) {
  const status = specs.automaticValuationStatus;
  return !status || status === 'needs_details' || status === 'failed';
}

export function automaticValuationLabel(specs: Record<string, unknown>) {
  if (specs.automaticValuationStatus === 'needs_details') return 'Check asset details';
  if (specs.automaticValuationStatus === 'pending') return 'Value update queued';
  if (specs.automaticValuationStatus === 'retrying') return 'Value update retrying';
  return 'Value needs updating';
}
export const AUTOMATIC_VALUATION_NOTICE = 'Your details are saved. The previous value is shown until the update succeeds.';
