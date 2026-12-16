import assert from 'node:assert/strict';
import test from 'node:test';
import loadTs from './helpers/load-ts.cjs';

const { financeView } = loadTs('lib/owner-view-finance.ts');
const { audienceRow } = loadTs('lib/register-audience-report.ts');
const today = '2026-12-16';
const asset = {
  title: 'John Deere', value: 831600, kind: 'tractor',
  specsJson: { financeStatus: 'yes', financierName: 'WesBank', financeType: 'asset_specific',
    financeCurrentOutstandingExVat: 420000, financeTermMonths: 60 },
};
const statement = audienceRow(asset, 'Financier', { agreementStart: '2023-12-16', balanceDate: '2026-12-14' });
const facility = { name: 'Equipment', balance: 550000, date: '2026-12-10' };
const fact = (view, label) => view.facts.find(f => f.label === label)?.value;

test('owner finance uses the statement amount, basis and date, and calculates the remaining term', () => {
  const view = financeView({ ...statement, 'Estimated balance excl. VAT': 416000 }, today);
  assert.equal(view.subtitle, 'WesBank • Asset-specific finance • 24 months remaining');
  assert.equal(view.figure, 'R 420 000');
  assert.equal(view.caption, 'Outstanding balance · Excl. VAT');
  assert.equal(fact(view, 'Balance as at'), '14 Dec 2026');
  assert.equal(fact(view, 'Term remaining'), '24 months');
  assert.equal(fact(view, 'Outstanding balance'), 'R 420 000 · Excl. VAT');
});

test('zero beats estimates, and missing figures never fall back to the asset valuation', () => {
  const absent = { ...statement, 'Outstanding balance excl. VAT': 'Not available', 'Agreement start date': '' };
  const estimated = { ...absent, 'Estimated balance excl. VAT': '1234.56', 'Estimate as at': today };
  const view = financeView(estimated, today);
  assert.equal(view.caption, 'Estimated balance · Excl. VAT');
  assert.equal(view.figure, 'R 1 234.56');
  assert.equal(fact(view, 'Estimate as at'), '16 Dec 2026');
  assert.equal(fact(view, 'Balance as at'), undefined);
  assert.doesNotMatch(view.subtitle, /remaining/);
  assert.equal(financeView({ ...estimated, 'Outstanding balance excl. VAT': 0 }, today).figure, 'R 0');
  assert.equal(financeView(absent, today).figure, 'Not recorded');
});

test('shared debt stays on the facility, never on an individual asset', () => {
  const group = { ...statement, 'Finance type': 'Shared facility', 'Estimated balance excl. VAT': 500 };
  const view = financeView(group, today, [facility]);
  assert.equal(view.figure, 'R 550 000');
  assert.equal(view.caption, 'Shared facility balance · Excl. VAT');
  assert.equal(fact(view, 'Balance as at'), '10 Dec 2026');
  assert.equal(financeView(group, today).figure, 'Not recorded');
  const multiple = financeView(group, today, [facility, { name: 'Vehicles', balance: 30000, date: null }]);
  assert.equal(multiple.figure, '2');
  assert.equal(multiple.caption, 'Shared facilities');
  assert.equal(fact(multiple, 'Vehicles'), 'R 30 000 · Excl. VAT');
  assert.equal(financeView(statement, today, [facility]).figure, 'R 420 000');
});

test('maturity is separate from settlement, and collateral does not imply an outstanding loan', () => {
  const expired = financeView({ ...statement, 'Agreement end date': '2026-12-15' }, today);
  assert.equal(expired.figure, 'R 420 000');
  assert.equal(fact(expired, 'Agreement end'), '15 Dec 2026');
  for (const Status of ['Paid off', 'Bought outright', 'Not financed', 'Not applicable']) {
    const view = financeView({ ...statement, Status, 'Pledged as security?': 'Yes' }, today, [facility]);
    assert.equal(view.figure, Status);
    assert.equal(view.caption, 'Finance status');
    assert.doesNotMatch(JSON.stringify(view), /R 420 000|R 550 000/);
    assert.match(fact(view, 'Security'), /Pledged/);
  }
});
