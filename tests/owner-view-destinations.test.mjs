import assert from 'node:assert/strict';
import test from 'node:test';
import load from './helpers/load-ts.cjs';

const { ownerViewDestination, availableOwnerTopic, resolveInsuredAmount } = load('lib/owner-view-destinations.ts');
const { insuranceView } = load('lib/owner-view-insurance.ts');
const { financeView } = load('lib/owner-view-finance.ts');
const { accountingView } = load('lib/owner-view-accounting.ts');
const { licenceView } = load('lib/owner-view-licence.ts');
const today = '2026-12-16';

function destinations(view, card) {
  return Object.fromEntries(card.facts.map(fact => {
    const destination = ownerViewDestination(view, fact);
    if (fact.destination !== 'serial') assert.ok(destination, fact.label);
    return [fact.label, destination];
  }));
}

test('insurer and policy number land on different fields even if both values are absent', () => {
  const insurance = row => destinations('insurance', insuranceView({ Status: 'Insured', ...row }, today));
  const card = insurance({});
  assert.deepEqual(card.Insurer, { section: 'insurance', topic: 'Policy details', field: 'insuranceInsurerName' });
  assert.equal(card['Policy number'].field, 'insurancePolicyNumber');
  assert.equal(card['Renewal date'].field, 'insuranceRenewalDate');
  assert.equal(card.Cover.topic, 'Policy schedule');
  assert.equal(card['Sum insured'].topic, 'Sum insured');
  const group = insurance({ 'How is it listed?': 'Under a group', 'Group limit': 600000, 'Shared group premium': 1800 });
  assert.equal(group['Asset allocation'].field, 'assetGroupAmount');
  assert.equal(group['Group limit'].topic, 'Group cover');
  assert.equal(group['Group premium'].topic, 'Group cover');
  const liability = insurance({ 'Liability limit': 50000 });
  assert.equal(liability['Liability limit'].topic, 'Valuation, excess & premium');
});

test('dynamic finance captions cannot be mistaken for field names', () => {
  const row = { Status: 'Financed', 'Finance type': 'Shared facility' };
  const multiple = financeView(row, today, [{ name: 'Financier', balance: 500 }, { name: 'Insurer', balance: 200 }]);
  const matches = multiple.facts.filter(f => f.label === 'Financier').map(f => ownerViewDestination('finance', f));
  assert.deepEqual(matches.map(d => d.topic), ['Agreement details', 'Shared facility']);
  const personal = { Status: 'Financed', 'Balance as at': today, 'Outstanding balance excl. VAT': 80000 };
  const statement = destinations('finance', financeView(personal, today));
  assert.equal(statement['Outstanding balance'].field, 'financeCurrentOutstandingExVat');
  assert.equal(statement['Balance as at'].field, 'balanceDate');
  const estimate = destinations('finance', financeView({ Status: 'Financed', 'Estimated balance excl. VAT': 70000 }, today));
  assert.equal(estimate['Estimated balance'].field, 'monthlyEstimate');
});

test('the renewal countdown leads to the expiry date and the VIN stays in the main asset form', () => {
  const disc = destinations('licence', licenceView({ Status: 'Licensed', Expiry: '2027-01-01', 'Serial / VIN': '123' }, today));
  assert.deepEqual(disc.Renewal, { section: 'license', topic: 'Licence details', field: 'licenseRenewalDate' });
  assert.deepEqual(disc.Renewal, disc['Disc expiry']);
  assert.equal(disc['Serial / VIN'], undefined);
  const old = destinations('licence', licenceView({ Status: 'Deregistered', 'Reason for deregistration': 'Sold' }, today));
  assert.equal(old.Reason.topic, 'Deregistration details');
});

test('classification, acquisition and dated figures open their respective accounting editors', () => {
  const row = { 'Accounting treatment': 'Fixed asset', 'Acquisition date': '2021-01-15',
    'Carrying amount': 0, 'Book figure date': '2026-11-30', 'Draft reporting date': today, 'Draft carrying amount': 100 };
  const card = destinations('accounting', accountingView(row, today));
  assert.equal(card.Classification.topic, 'Accounting treatment');
  assert.equal(card.Acquired.topic, 'Acquisition details');
  assert.equal(card['Net book value'].topic, 'Value in your accounts');
  assert.equal(card['Reporting date'].field, 'bookDate');
  assert.equal(card['Draft reporting date'].field, 'bookDate');
  assert.equal(card['Draft net book value'].field, 'carrying');
});

test('unrecognised or cross-view fields are ignored and changed statuses route to available prerequisites', () => {
  for (const destination of [undefined, 'missing', 'constructor', 'toString', 'financierName', ['insuranceInsurerName']]) {
    assert.equal(ownerViewDestination('insurance', { label: 'Insurer', destination }), undefined);
  }
  const amount = ownerViewDestination('insurance', { destination: 'scheduledAmount' });
  assert.equal(availableOwnerTopic(amount, ['Insurance status', 'Policy schedule', 'Sum insured']), 'Sum insured');
  assert.equal(availableOwnerTopic(amount, ['Insurance status', 'Policy schedule']), 'Policy schedule');
  assert.equal(availableOwnerTopic(amount, ['Insurance status', 'Notes']), 'Insurance status');
  assert.equal(availableOwnerTopic(amount, []), undefined);
  const terms = ownerViewDestination('finance', { destination: 'agreementEnd' });
  assert.equal(availableOwnerTopic(terms, ['Finance status', 'Agreement details']), 'Agreement details');
});

test('Insured for opens the live policy amount, including grouped and liability-only policies', () => {
  const entry = ownerViewDestination('insurance', { destination: 'scheduledAmount' });
  const group = resolveInsuredAmount(entry, { listing: 'Under a group' });
  assert.deepEqual(group, { section: 'insurance', topic: 'Group cover', field: 'assetGroupAmount' });
  assert.deepEqual(resolveInsuredAmount(group, { listing: 'Individually' }), entry);
  assert.equal(resolveInsuredAmount(group, { listing: 'Under a group', cover: 'Third party only' }).field, 'liabilityLimit');
  const insurer = ownerViewDestination('insurance', { destination: 'insuranceInsurerName' });
  assert.deepEqual(resolveInsuredAmount(insurer, { listing: 'Under a group' }), insurer);
});
