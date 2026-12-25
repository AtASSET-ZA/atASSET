const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const { marketplaceDealComparison } = load('lib/selling-price.ts');
const { calculateMarketplaceDealRating } = load('lib/marketplace.ts');

for (const basis of ['realistic', 'ideal']) {
  test(`${basis} ratings use the exact agreed boundaries`, () => {
    const benchmark = basis === 'realistic'
      ? { realisticSellingPriceExVat: 100000, aim4priceValueExVat: 200000 }
      : { aim4priceValueExVat: 100000 };
    for (const [price, rating, label] of [
      [79999, 'low', 'Low price'], [80000, 'great', 'Good value'],
      [94999, 'great', 'Good value'], [95000, 'fair', 'Fair value'],
      [100000, 'fair', 'Fair value'], [105000, 'fair', 'Fair value'],
      [105001, 'high', 'Above estimate'],
    ]) {
      const input = { ...benchmark, askingPriceExVat: price };
      const comparison = marketplaceDealComparison(input);
      assert.equal(comparison.basis, basis);
      assert.equal(comparison.rating, rating);
      assert.equal(comparison.label, label);
      assert.match(comparison.difference, new RegExp(`${basis} selling price`));
      assert.equal(calculateMarketplaceDealRating(input).rating, rating);
    }
  });
}
test('current realistic price wins; stale, invalid or missing realistic price falls back to ideal', () => {
  const input = { askingPriceExVat: 90000, realisticSellingPriceExVat: 100000, aim4priceValueExVat: 120000 };
  assert.equal(marketplaceDealComparison(input).difference, '10% below realistic selling price');
  for (const value of [null, undefined, NaN, Infinity, 0, -1]) {
    const comparison = marketplaceDealComparison({ ...input, realisticSellingPriceExVat: value });
    assert.equal(comparison.rating, 'low');
    assert.equal(comparison.difference, '25% below ideal selling price');
  }
  assert.equal(marketplaceDealComparison({ ...input, sellingPriceNeedsReview: true }).basis, 'ideal');
  assert.equal(marketplaceDealComparison({ ...input, sellingPriceNeedsReview: true, aim4priceValueExVat: null }), null);
});
test('invalid asking prices or absent benchmarks never receive a rating', () => {
  for (const value of [NaN, Infinity, 0, -1]) {
    assert.equal(marketplaceDealComparison({ askingPriceExVat: value, aim4priceValueExVat: 100000 }), null);
  }
  assert.deepEqual(calculateMarketplaceDealRating({ askingPriceExVat: 100000 }), { rating: 'none', percentDiff: null });
});
test('percentage bands are independent of currency magnitude and manual entry', () => {
  for (const scale of [1, 1.15, 1000]) {
    assert.equal(calculateMarketplaceDealRating({ askingPriceExVat: 90000 * scale, aim4priceValueExVat: 100000 * scale, isManualEquipment: true }).rating, 'great');
  }
});

test('visible badges and filter ratings agree; hidden ratings stay unclassified', () => {
  const fs = require('node:fs'), ts = require('typescript');
  const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
  const source = fs.readFileSync('app/marketplace/marketplace-client.tsx', 'utf8');
  const ast = ts.createSourceFile('client.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set(['getListingDealRating', 'getDealRatingToneClass', 'getDealRatingLabel', 'getDealRatingOption', 'DealRatingBadge', 'RatingExplanation', 'IconClose']);
  const functions = ast.statements.filter(n => (ts.isFunctionDeclaration(n) && names.has(n.name?.text))
    || (ts.isVariableStatement(n) && ['DEAL_RATING_OPTIONS', 'ratingBands'].includes(n.declarationList.declarations[0].name.getText(ast)))).map(n => n.getText(ast)).join('\n');
  const code = ts.transpileModule(functions, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  const styles = new Proxy({}, { get: (_, key) => key });
  const ui = new Function('React', 'styles', 'marketplaceDealComparison', 'calculateMarketplaceDealRating', 'isManualMarketplaceListing', `const { useRef, useEffect, useState } = React; const money = String; ${code}; return { RatingExplanation, DealRatingBadge, getListingDealRating };`)(React, styles, marketplaceDealComparison, calculateMarketplaceDealRating, () => false);
  const render = listing => renderToStaticMarkup(React.createElement(ui.DealRatingBadge, { listing }));
  for (const [price, rating, label, tone] of [[70000, 'low', 'Low price', 'Low'], [90000, 'great', 'Good value', 'Great'], [100000, 'fair', 'Fair value', 'Fair'], [110000, 'high', 'Above estimate', 'High']]) {
    const listing = { askingPriceExVat: price, aim4priceValueExVat: 100000, dealRating: 'none' };
    const html = render(listing);
    const explain = canManage => renderToStaticMarkup(React.createElement(ui.RatingExplanation, { listing: { ...listing, canManage } }));
    const guide = explain(false);
    assert.match(guide, /Why this rating\?/);
    assert.match(guide, /View all ratings/);
    assert.match(guide, /aria-hidden="true"><p>Asking price compared/);
    assert.doesNotMatch(guide, /<details/);
    assert.equal(guide.match(/<dt>/g).length, 5);
    assert.equal(guide.match(/aria-current="true"/g).length, 1);
    assert.ok(guide.includes('aria-current="true"><dt>' + label + '</dt>'));
    assert.doesNotMatch(guide, /100000/);
    assert.match(explain(true), /ideal selling price 100000/);
    assert.equal(ui.getListingDealRating(listing), rating);
    assert.match(html, new RegExp(`dealRatingBadge dealRatingBadge${tone}`));
    assert.match(html, new RegExp(`<strong class="dealRatingTitle">${label}</strong>`));
    assert.match(html, /ideal selling price/);
    assert.equal(render({ ...listing, showDealRating: false }), '');
    assert.equal(ui.getListingDealRating({ ...listing, showDealRating: false }), 'none');
  }
  const guest = { askingPriceExVat: 100000, dealRating: 'great' };
  assert.equal(ui.getListingDealRating(guest), 'great');
  assert.match(render(guest), /Good value/);
  assert.doesNotMatch(render(guest), /%/);
  assert.match(render({ askingPriceExVat: 100000 }), /No rating/);
});

test('extreme asking prices use concise copy while retaining the actual percentage', () => {
  const benchmark = { aim4priceValueExVat: 100000 };
  const compare = askingPriceExVat => marketplaceDealComparison({ ...benchmark, askingPriceExVat });
  assert.equal(compare(200000).difference, '100% above ideal selling price');
  assert.equal(compare(200001).difference, 'More than double the ideal selling price');
  const extreme = marketplaceDealComparison({ askingPriceExVat: 82956000, realisticSellingPriceExVat: 100000 });
  assert.equal(extreme.rating, 'high');
  assert.equal(extreme.percent, 82856);
  assert.equal(extreme.difference, 'More than double the realistic selling price');
});
