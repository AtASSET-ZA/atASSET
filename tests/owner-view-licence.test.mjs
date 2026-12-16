import assert from 'node:assert/strict';
import test from 'node:test';
import loadTs from './helpers/load-ts.cjs';

const { licenceView } = loadTs('lib/owner-view-licence.ts');
const { licenceReportRow } = loadTs('lib/licence-report.ts');
const today = '2026-12-16';
const tractor = {
  title: '2022 John Deere 6135B', kind: 'tractor', serialNumber: 'JD123',
  isLicensed: true, licenseRegistrationNumber: 'CA 123 456',
  specsJson: { licence_renewal_date: '2027-01-31', registered_owner: 'Farm' },
};

test('owner licence view uses the same live records and paperwork as Shared Assets', () => {
  const report = licenceReportRow(tractor, { type: 'Tractor', titleholderSameAsOwner: 'Yes' }, today);
  const card = licenceView(report, today);
  assert.equal(card.subtitle, 'CA 123 456 • Valid • 46 days remaining');
  assert.equal(card.caption, 'Disc expiry');
  assert.equal(card.figure, '31 Jan 2027');
  assert.deepEqual(Object.fromEntries(card.facts.map(f => [f.label, f.value])), {
    Registration: 'CA 123 456', 'Licence status': 'Valid', 'Disc expiry': '31 Jan 2027',
    Renewal: '46 days remaining', 'Registered owner': 'Farm', Titleholder: 'Farm',
    'Required type': 'Tractor', 'Serial / VIN': 'JD123',
  });
});

test('the disc expires after its last valid calendar day, including leap days', () => {
  const disc = { Status: 'Licensed', Expiry: '2028-02-29' };
  assert.equal(licenceView(disc, '2028-02-28').subtitle, 'Valid • 1 day remaining');
  assert.equal(licenceView(disc, '2028-02-29').subtitle, 'Valid • Due today');
  assert.equal(licenceView(disc, '2028-03-01').subtitle, 'Expired • 1 day overdue');
  assert.equal(licenceView(disc, '2028-03-10').subtitle, 'Expired • 10 days overdue');
  const explicit = licenceView({ ...disc, Status: 'Expired' }, today);
  assert.equal(explicit.subtitle, 'Expired');
  assert.ok(!explicit.facts.some(f => f.label === 'Renewal'));
});

test('absent or invalid dates never imply validity or a made-up countdown', () => {
  for (const Expiry of [undefined, 'Not available', '2027-02-29', '2026-11-31']) {
    const card = licenceView({ Status: 'Licensed', Registration: 'Not available', Expiry }, today);
    assert.equal(card.figure, 'Not recorded');
    assert.equal(card.subtitle, 'Licensed • Expiry date to confirm');
  }
  assert.equal(licenceView({}, today).figure, 'Not recorded');
  assert.equal(licenceView({}, today).subtitle, 'Licence status not recorded');
});

test('non-renewable records never reuse stale expiry dates or hide deregistration', () => {
  const property = licenceReportRow({ ...tractor, kind: 'property' }, {}, today);
  const card = licenceView(property, today);
  assert.equal(card.figure, 'Not applicable');
  assert.equal(card.subtitle, 'Not applicable');
  assert.deepEqual(card.facts.map(f => f.label), ['Licence status']);
  for (const Status of ['Unlicensed', 'Deregistration pending', 'Deregistered']) {
    const result = licenceView({
      Status, Registration: tractor.licenseRegistrationNumber, Expiry: '2027-01-31',
      'Confirmed deregistration date': '2026-02-10',
    }, today);
    assert.equal(result.figure, 'Not applicable');
    assert.equal(result.subtitle, 'CA 123 456 • ' + Status);
    assert.ok(!result.facts.some(f => f.label === 'Disc expiry' || f.label === 'Renewal'));
    assert.equal(result.facts.some(f => f.value === '10 Feb 2026'), Status === 'Deregistered');
  }
});
