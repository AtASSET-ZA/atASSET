const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const { browseListings } = load('lib/marketplace-browse.ts');
const { aliasesForTypes } = load('lib/discovery-search.ts');
const aliases = aliasesForTypes(['tractors', 'excavators']);
const listings = [
  ['a', 'New Holland', 'T6050 Plus', 'tractors', 425000, '2026-12-10'],
  ['b', 'New Holland', 'T6050', 'tractors', 90000, '2026-12-09'],
  ['c', 'Volvo', 'EC 240', 'excavators', 90000, '2026-12-11'],
].map(([id, brandName, modelName, familyKey, askingPriceExVat, publishedAtIso]) =>
  ({ id, brandName, modelName, familyKey, askingPriceExVat, publishedAtIso }));
function ids(query, order = 'default') {
  return browseListings(listings, query, aliases, order,
    row => [row.brandName, row.modelName, row.familyKey]).map(row => row.id);
}
test('Discovery aliases, abbreviations, reordered terms and exact model priority', () => {
  assert.deepEqual(ids('trekker'), ids('tractor'));
  assert.deepEqual(ids('T-6050 NH trekker'), ['b','a']);
  assert.deepEqual(ids('graafmasjien vol'), ['c']);
  assert.deepEqual(ids('trekker volvo'), []);
});
test('price ordering overrides relevance, breaks ties by date and keeps original listings intact', () => {
  assert.deepEqual(ids(''), ['c','a','b']);
  assert.deepEqual(ids('', 'oldest'), ['b','a','c']);
  assert.deepEqual(ids('', 'asc'), ['c','b','a']);
  assert.deepEqual(ids('T6050', 'desc'), ['a','b']);
  assert.deepEqual(listings.map(row => row.id), ['a','b','c']);
});
