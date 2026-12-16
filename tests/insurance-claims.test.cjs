const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const { blankClaim, claimIssue, claimSummary, claimCaption, claimStatuses, statuses } = load('lib/insurance-claims.ts');
const { paperworkProgress } = load('lib/paperwork-progress.ts');

test('claim records and no-claims declarations never affect insurance completeness', () => {
  const tiles = [
    { title: 'Policy details', state: 'partial' },
    { title: 'Insurance status', state: 'complete' },
  ];
  for (const state of ['optional', 'complete'])
    assert.deepEqual(paperworkProgress([...tiles, { title: 'Claims history', state }]), paperworkProgress(tiles));
  assert.match(claimCaption({ confirmed: '2025-03-04', claims: [] }), /No previous claims/);
  assert.doesNotMatch(claimCaption({ confirmed: null, claims: [] }), /No previous claims/);
});
test('drafts permit missing details but settled claims require a dated loss and payout', () => {
  assert.equal(claimIssue(blankClaim), undefined);
  const settled = { ...blankClaim, status: 'Settled', date: '2024-02-29', loss: 'Fire', settlement: '0' };
  assert.equal(claimIssue(settled), undefined);
  for (const patch of [
    { settlement: '' },
    { loss: ' ' },
    { date: '2023-02-29' },
    { date: '2999-12-31' },
    { amount: '-3' },
    { excess: '1.111' },
    { status: 'Bad' },
  ])
    assert.ok(claimIssue({ ...settled, ...patch }));
});
test('only unrecorded claims can be saved as drafts, and other corrections remain available', () => {
  assert.deepEqual(claimStatuses(), statuses);
  assert.deepEqual(claimStatuses('Draft'), statuses);
  for (const status of statuses.filter((s) => s !== 'Draft')) {
    assert.equal(claimStatuses(status).includes('Draft'), false);
    assert.match(claimIssue(blankClaim, status), /cannot return to Draft/);
    assert.doesNotMatch(claimIssue({ ...blankClaim, status }, status), /select Draft/);
    assert.equal(claimIssue({ ...blankClaim, date: '2025-04-05', loss: 'Fire', status: 'Withdrawn' }, status), undefined);
  }
});
test('only settled payments count, including cents, with outstanding and closed claims separate', () => {
  const claims = ['Draft', 'Submitted', 'Under assessment', 'Approved', 'Withdrawn', 'Declined'].map((status) => ({
    ...blankClaim,
    status,
    settlement: '999',
  }));
  claims.push({ status: 'Settled', settlement: '100.10' }, { status: 'Settled', settlement: '20.20' });
  assert.deepEqual(claimSummary(claims), { total: 7, outstanding: 3, settled: 2, paid: 120.3 });
  assert.equal(claimCaption({ claims }), '7 claims · 3 outstanding · 2 settled · 1 draft');
});
