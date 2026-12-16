import assert from 'node:assert/strict';
import test from 'node:test';
import load from './helpers/load-ts.cjs';

const { insuranceView } = load('lib/owner-view-insurance.ts');
const { audienceRow } = load('lib/register-audience-report.ts');
const today = '2026-12-16';
const asset = {
  title: '2022 John Deere 6135B', kind: 'tractor', value: 831600, insuredValueExVat: 900000,
  specsJson: { insuranceStatus: 'yes', insuranceInsurerName: 'Santam', insuranceRenewalDate: '2027-06-01' },
};
const fact = (summary, label) => summary.facts.find(f => f.label === label)?.value;

test('insurance keeps the cover level, schedule VAT basis and premium period', () => {
  const row = audienceRow(asset, 'Insurer', {
    listing: 'Individually', cover: 'Agricultural motor', agriculturalMotorLevel: 'Comprehensive',
    scheduledAmount: '1035000', vatBasis: 'Including VAT', assetPremium: '850', assetPremiumPeriod: 'Monthly',
  });
  const card = insuranceView(row, today);
  assert.equal(card.subtitle, 'Santam • Comprehensive • Insured');
  assert.equal(card.figure, 'R 1 035 000');
  assert.equal(card.caption, 'Sum insured · Incl. VAT');
  assert.equal(fact(card, 'Sum insured'), 'R 1 035 000 · Incl. VAT');
  assert.equal(fact(card, 'Renewal date'), '01 Jun 2027');
  assert.equal(fact(card, 'Asset premium'), 'R 850 · Monthly');
});

test('a shared group limit is distinct from any individual allocation', () => {
  const row = audienceRow({ ...asset, insuredValueExVat: null }, 'Insurer', {
    listing: 'Under a group', groupAllocation: 'No individual allocation', group: 'Tractors',
  });
  row['Group limit'] = 2000000;
  const card = insuranceView(row, today);
  assert.equal(card.figure, 'Group cover');
  assert.equal(card.caption, 'No individual allocation');
  assert.equal(fact(card, 'Group limit'), 'R 2 000 000');
  const allocated = insuranceView({ ...row, 'This asset’s share': 250000, 'Scheduled amount VAT basis': 'No VAT' }, today);
  assert.equal(allocated.figure, 'R 250 000');
  assert.equal(allocated.caption, 'Asset allocation · No VAT');
});

test('liability cover does not present a replacement or insured amount', () => {
  const card = insuranceView(audienceRow(asset, 'Insurer', {
    listing: 'Individually', cover: 'Third party only', liabilityLimit: '5000000',
  }), today);
  assert.equal(card.figure, 'R 5 000 000');
  assert.equal(card.caption, 'Liability limit');
  assert.equal(fact(card, 'Sum insured'), undefined);
});

test('direct insurance amounts, explicit zero, missing values and inactive policies remain distinct', () => {
  const row = audienceRow(asset, 'Insurer', {});
  assert.equal(insuranceView(row, today).figure, 'R 900 000');
  assert.equal(insuranceView({ ...row, 'Sum insured as recorded': 0 }, today).figure, 'R 0');
  assert.equal(insuranceView({ Status: 'Insured', 'Asset valuation excl. VAT': 831600 }, today).figure, 'Not recorded');
  const inactive = insuranceView({ ...row, Status: 'Not insured' }, today);
  assert.equal(inactive.subtitle, 'Not insured');
  assert.equal(inactive.figure, 'Not applicable');
  assert.doesNotMatch(JSON.stringify(inactive), /900 000|Santam/);
  assert.equal(insuranceView({ ...row, Status: 'Unknown' }, today).figure, 'Not recorded');
});
