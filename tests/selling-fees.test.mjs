import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import loadTs from './helpers/load-ts.cjs';

const { estimate, bands, formatAmount, rand, bandLabel } = loadTs('app/selling-fees/fees.ts');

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
  assert.equal(bandLabel(0), 'Up to R 50 000');
  assert.equal(bandLabel(3), 'Over R 300 000 to R 500 000');
  assert.equal(bandLabel(4), 'Over R 500 000 to R 1 million');
  assert.equal(bandLabel(8), 'Over R 10 million');
});

test('handles pasted rand amounts and preserves cents', () => {
  for (const value of ['R500,000', '500 000', '500000.00', '500 000,00']) {
    assert.equal(rand(estimate(value).proceeds), 'R 475 000');
  }
  assert.equal(rand(estimate('R 500,000.01').proceeds), 'R 465 000.01');
  assert.equal(rand(estimate('2000').proceeds), '−R 500');
});

test('the grouped price shown on blur preserves every fee boundary and negotiated quote', () => {
  assert.equal(formatAmount(500_000), '500 000');
  for (const { limit } of bands.filter(band => Number.isFinite(band.limit))) {
    for (const price of [limit - .01, limit, limit + .01]) {
      const original = estimate(String(price));
      assert.deepEqual(estimate(formatAmount(original.price)), original);
      assert.deepEqual(estimate(rand(original.price)), original);
    }
  }
});

test('clears invalid estimates', () => {
  for (const value of ['', 'R', '0', '-20', '1e6', '1,2,3', '500000.001', '1.2.3', 'text']) {
    assert.equal(estimate(value), null);
  }
});

test('keeps the original header and contact destination, accessible results, fee terms and row highlight', () => {
  const source = file => readFileSync(new URL('../app/selling-fees/' + file, import.meta.url), 'utf8');
  const page = source('page.tsx');
  const guide = source('FeeGuide.tsx');
  assert.match(page, /<AppHeader active="none"/);
  assert.match(page, /<details[\s\S]*?Payment &amp; additional costs/);
  assert.match(page, /The buyer pays you directly/);
  assert.match(page, /need your approval before costs are incurred/);
  assert.match(guide, /aria-describedby="fee-result fee-note"/);
  assert.match(guide, /id="fee-result"[^>]*role="status"[\s\S]*?Estimated proceeds[\s\S]*?href="\/contact-us"[\s\S]*?<table/);
  assert.match(guide, /aria-current=\{band === result\?\.band/);
  assert.match(guide, /Guide fees exclude VAT where applicable/);
});
