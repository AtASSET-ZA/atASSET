import test from 'node:test';
import assert from 'node:assert/strict';
import loadTs from './helpers/load-ts.cjs';

const { estimate, bands, rand, bandLabel } = loadTs('app/selling-fees/fees.ts');

test('each guide fee includes the upper limit and the next cent moves to the next row', () => {
  const prices = [50000, 100000, 300000, 500000, 1000000, 2000000, 5000000, 10000000];
  const fees = [2500, 5000, 15000, 25000, 35000, 50000, 75000, 100000];
  prices.forEach((price, i) => {
    const result = estimate(String(price));
    assert.equal(result.band, bands[i]);
    assert.equal(result.band.fee, fees[i]);
    assert.equal(result.proceeds, price - fees[i]);
    assert.equal(estimate(price + '.01').band, bands[i + 1]);
  });
  assert.equal(estimate('10000000.01').proceeds, null);
  assert.equal(bandLabel(8), 'Over R10 million');
});

test('handles pasted rand amounts and preserves cents', () => {
  for (const value of ['R500,000', '500 000', '500000.00', '500 000,00']) {
    assert.equal(rand(estimate(value).proceeds), 'R475,000');
  }
  assert.equal(rand(estimate('R 500,000.01').proceeds), 'R465,000.01');
  assert.equal(rand(estimate('2000').proceeds), '−R500');
});

test('clears invalid estimates', () => {
  for (const value of ['', 'R', '0', '-20', '1e6', '1,2,3', '500000.001', '1.2.3', 'text']) {
    assert.equal(estimate(value), null);
  }
});
