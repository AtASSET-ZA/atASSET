const { test } = require('node:test');
const assert = require('node:assert/strict');
const { limitValue, validLimit, summariseLimits, sameSelection } =
  require('./helpers/load-ts.cjs')('lib/budget-limits.ts');

test('budget limits accept rand and cent formatting and enforce the saved limit range', () => {
  assert.equal(limitValue('1 234,05'), 1234.05);
  assert.equal(limitValue('1\u00a0234.05'), 1234.05);
  for (const text of ['', '0', '0,99', 'NaN', 'Infinity', '1 000 000 000 000']) {
    assert.equal(validLimit(limitValue(text)), false, text);
  }
  assert.equal(validLimit(1), true);
  assert.equal(validLimit(999_999_999_999.99), true);
});

test('only blanks are filled and the first invalid limit follows display order', () => {
  const fields = { manual: '800,50', invalid: '0', next: '', suggested: '2 300,04', last: '' };
  const summary = () => summariseLimits(Object.keys(fields), id => fields[id]);
  assert.deepEqual(summary(), {
    total: 3100.54, firstInvalid: 'invalid', outstanding: 3, empty: ['next', 'last'],
  });
  for (const id of summary().empty) fields[id] = '250,05';
  assert.deepEqual(summary(), { total: 3600.64, firstInvalid: 'invalid', outstanding: 1, empty: [] });
  fields.invalid = '1,36';
  assert.deepEqual(summary(), { total: 3602, firstInvalid: undefined, outstanding: 0, empty: [] });
});

test('a uniform limit totals only the assets currently selected, in cents', () => {
  const ids = Array.from({ length: 500 }, (_, i) => String(i));
  assert.equal(summariseLimits(ids, () => '1,11').total, 555);
  assert.equal(summariseLimits(ids.slice(1), () => '1,11').total, 553.89);
});

test('reordering assets or categories alone does not mark an existing budget as changed', () => {
  assert.equal(sameSelection(['a', 'b'], ['b', 'a']), true);
  assert.equal(sameSelection(['a', 'b'], ['a']), false);
  assert.equal(sameSelection(['a', 'b'], ['b', 'c']), false);
});
