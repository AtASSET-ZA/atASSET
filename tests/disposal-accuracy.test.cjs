const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {disposalDateError, removalError, disposalDayLabel, amountForOutcome} = load('lib/disposal-rules.ts');
const {disposalAmountLabelWithVat,disposalDate} = load('lib/disposal-summary.ts');
const {matchesDisposalFilter,disposalYear} = load('lib/disposal-filters.ts');

test('changing outcome clears the price while reviewing the same outcome preserves it', () => {
  const sale = {reason:'sold',disposalAmountExVat:'100000'};
  for (const method of ['traded_in','scrapped','written_off','stolen','donated','transferred','other','mistake_duplicate']) {
    assert.equal(amountForOutcome(sale,method),'');
  }
  assert.equal(amountForOutcome(sale,'sold'),'100000');
});

test('disposal dates require a valid day up to and including today', () => {
  for (const invalid of ['',null,'2026-02-29','2026-2-1','not a date','2026-12-27']) {
    assert.ok(disposalDateError(invalid,'2026-12-26'));
  }
  assert.equal(disposalDateError('2026-12-26','2026-12-26'),'');
  assert.equal(disposalDateError('2024-02-29','2026-12-26'),'');
  assert.match(removalError('sold','2999-12-31','DELETE'),/future/);
});

test('permanent removal requires an exact confirmation even for older deletion reasons', () => {
  for (const reason of ['mistake_duplicate','created_in_error','test_record','import_error']) {
    for (const typed of [undefined,'delete','RESTORE','DELET']) assert.match(removalError(reason,null,typed),/DELETE/);
    assert.equal(removalError(reason,null,'DELETE'),'');
  }
});

test('dates and VAT labels are consistent and an explicit zero remains recorded', () => {
  assert.equal(disposalDayLabel('2026-08-09'),'9 August 2026');
  assert.equal(disposalDate({reason:'sold',day:'2026-08-09'}),'Sold on 9 August 2026');
  assert.equal(disposalAmountLabelWithVat('100000',true),'R 115 000 incl. VAT');
  assert.equal(disposalAmountLabelWithVat('100000',false),'R 100 000 excl. VAT');
  assert.equal(disposalAmountLabelWithVat('0',false),'R 0 excl. VAT');
  assert.equal(disposalAmountLabelWithVat('',true),'Not recorded');
});

test('disposal filters combine inclusively and use the register-specific year end', () => {
  const row = {day:'2024-02-29',reason:'sold',amount:null,documentCount:0};
  const filters = ['from:2024-02-29','to:2024-02-29','method:sold','missing-amount','missing-evidence','fy:2024'];
  assert.ok(filters.every(key=>matchesDisposalFilter(row,key,'02-end')));
  assert.equal(matchesDisposalFilter({...row,amount:0},'missing-amount'),false);
  assert.equal(matchesDisposalFilter(row,'method:traded_in'),false);
  assert.equal(matchesDisposalFilter(row,'from:2024-03-01'),false);
  assert.equal(matchesDisposalFilter(row,'to:2024-02-28'),false);
  assert.equal(disposalYear('2024-03-01','02-end'),'2025');
  assert.equal(disposalYear('2024-03-01','12-end'),'2024');
  assert.equal(disposalYear('2024-02-29','02-28'),'2025');
});
