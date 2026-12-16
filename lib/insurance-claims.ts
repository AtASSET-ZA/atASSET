export const statuses = [
  'Draft',
  'Submitted',
  'Under assessment',
  'Approved',
  'Settled',
  'Declined',
  'Withdrawn',
] as const;
export type ClaimStatus = (typeof statuses)[number];
export const blankClaim = {
  date: '',
  location: '',
  loss: '',
  insurer: '',
  policy: '',
  reference: '',
  description: '',
  amount: '',
  excess: '',
  settlement: '',
  notes: '',
  status: 'Draft' as ClaimStatus,
};
export type ClaimDetails = typeof blankClaim;
export type Claim = ClaimDetails & { id: string; files: { id: string; name: string }[] };
export type ClaimHistory = { revision: number; confirmed: string | null; claims: Claim[] };
export const maxBytes = 10 * 1024 * 1024;
export function todayZA() {
  return new Date(Date.now() + 7200000).toISOString().slice(0, 10);
}
export function claimStatuses(saved?: ClaimStatus) {
  return saved && saved !== 'Draft' ? statuses.filter((option) => option !== 'Draft') : statuses;
}
export function claimIssue(c: ClaimDetails, saved?: ClaimStatus) {
  if (!statuses.includes(c.status)) return 'Choose a claim status.';
  if (saved && saved !== 'Draft' && c.status === 'Draft')
    return 'A recorded claim cannot return to Draft. Correct the details or choose another status.';
  if (
    c.date &&
    (!/^\d{4}-\d\d-\d\d$/.test(c.date) ||
      isNaN(Date.parse(c.date)) ||
      new Date(c.date).toISOString().slice(0, 10) !== c.date ||
      c.date > todayZA())
  )
    return 'Enter a valid incident date up to today.';
  if ([c.amount, c.excess, c.settlement].some((x) => x && !/^\d{1,12}(\.\d{1,2})?$/.test(x)))
    return 'Enter positive rand amounts or zero, with up to two decimal places.';
  if (c.status !== 'Draft' && (!c.date || !c.loss.trim()))
    return saved && saved !== 'Draft'
      ? 'Add the incident date and type of loss.'
      : 'Add the incident date and type of loss, or select Draft.';
  if (c.status === 'Settled' && !c.settlement)
    return 'Record the settlement paid out, including zero if applicable.';
}
export function claimSummary(claims: ClaimDetails[]) {
  const settled = claims.filter((c) => c.status === 'Settled');
  return {
    total: claims.filter((c) => c.status !== 'Draft').length,
    outstanding: claims.filter((c) => ['Submitted', 'Under assessment', 'Approved'].includes(c.status)).length,
    settled: settled.length,
    paid: settled.reduce((sum, c) => sum + Math.round(Number(c.settlement) * 100), 0) / 100,
  };
}
export function claimCaption(history?: ClaimHistory) {
  if (!history) return 'Record or review claims';
  if (history.confirmed) return 'No previous claims · ' + displayDate(history.confirmed);
  const { total, outstanding, settled } = claimSummary(history.claims);
  const drafts = history.claims.length - total;
  return (
    [
      total && total + ' claim' + (total === 1 ? '' : 's'),
      outstanding && outstanding + ' outstanding',
      settled && settled + ' settled',
      drafts && drafts + ' draft' + (drafts === 1 ? '' : 's'),
    ]
      .filter(Boolean)
      .join(' · ') || 'Record or review claims'
  );
}
export function displayDate(date: string) {
  return date
    ? new Date(date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'Date pending';
}
