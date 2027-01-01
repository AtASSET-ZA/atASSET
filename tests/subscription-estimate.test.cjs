const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const { readEstimate, estimateCode } = load('lib/subscription-estimate.ts');

test('Owner signup and trial can both restore the chosen range, billing period and support', () => {
  const key = 'owner-band-2-annual';
  const code = estimateCode(key, 'visit', '2', false);
  const estimate = readEstimate(code, key);
  assert.equal(estimate.band, 1);
  assert.equal(estimate.yearly, true);
  assert.equal(estimate.monthlyAdminCents, 39900);
  assert.deepEqual(readEstimate(code, 'free'), estimate);
  const link = new URL(estimate.editHref, 'https://test.invalid');
  assert.deepEqual(readEstimate(link.searchParams.get('resume')), estimate);
  assert.equal(readEstimate(code, 'owner-band-1-annual'), null);
  assert.equal(readEstimate(code, 'owner-band-2-monthly'), null);
});

test('Paid Business keeps hosting rates separate from the subscription and monthly admin', () => {
  const key = 'business-standard-annual';
  const code = estimateCode(key, 'assisted', '5', true);
  const estimate = readEstimate(code, key);
  assert.equal(estimate.monthlyAdminCents, 89900);
  assert.deepEqual(estimate.services.map(item => item.price), ['R899/month', 'Separate quote', 'R250/hour']);
  assert.equal(readEstimate(code, 'free'), null);
  assert.deepEqual(readEstimate('business-standard-monthly.self.self.none').services, []);
});

test('Combined hosting ranges round-trip without setting a fee or changing a retainer', () => {
  const key = 'business-standard-monthly';
  for (const [index, range] of ['1–25', '26–100', '101–300', '301+'].entries()) {
    const code = estimateCode(key, 'custom', '2', true, index + 1);
    const estimate = readEstimate(code, key);
    assert.equal(estimate.host, true);
    assert.equal(estimate.hostRange, index + 1);
    assert.equal(estimate.monthlyAdminCents, 39900);
    assert.deepEqual(estimate.services[1], { label: 'Client hosting · ' + range + ' assets', price: 'Separate quote' });
    assert.equal(estimate.editHref, '/pricing?resume=' + code);
    assert.equal(readEstimate(code.replace(key, 'owner-band-1-monthly').replace('custom', 'self')), null);
  }
  assert.equal(estimateCode(key, 'self', 'self', false, 1), key + '.self.self.none');
  for (const suffix of ['host-0', 'host-5', 'host-01', 'host--1', 'host-1.0', 'none-1']) {
    assert.equal(readEstimate(key + '.self.self.' + suffix), null);
  }
});

test('Malformed estimates, cross-account extras and injected prices cannot create offers', () => {
  for (const code of [null, undefined, '', 'owner-band-4-annual.self.self.none',
    'business-standard-annual.visit.10.host', 'owner-band-1-monthly.self.2.host',
    'owner-band-2-annual.self.2.none.0', 'owner-enterprise.custom.2.none',
    'business-standard-monthly.self.0.none', 'business-standard-monthly.self.5.none?price=0']) {
    assert.equal(readEstimate(code), null);
  }
});
