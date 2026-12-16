import test from 'node:test';
import assert from 'node:assert/strict';
import load from './helpers/load-ts.cjs';

const { audienceRow } = load('lib/register-audience-report.ts');
const { accountingView } = load('lib/owner-view-accounting.ts');
const asset = { title: 'Tractor', kind: 'tractor', specsJson: {}, value: 831600 };
const today = '2026-12-16';
const view = answers => accountingView(audienceRow(asset, 'Accountant', answers, today), today);
const fact = (card, label) => card.facts.find(f => f.label === label)?.value;
const machinery = { treatment: 'Fixed asset', assetClass: 'Machinery', depreciates: 'Yes' };

test('owner accounting view shows the recorded carrying amount, purchase basis and depreciation terms', () => {
  const card = view({
    ...machinery, method: 'Straight-line', life: '5', acquisitionDate: '2022-01-01',
    acquisitionCost: '1000000', vatBasis: 'Including VAT', accumulated: '350000',
    accumulatedVat: 'Excluding VAT', carrying: '650000', carryingVat: 'Excluding VAT', bookDate: '2026-11-30',
  });
  assert.equal(card.subtitle, 'Machinery • Straight-line • 5 years');
  assert.equal(card.figure, 'R 650 000');
  assert.equal(card.caption, 'Net book value · Excl. VAT');
  assert.equal(fact(card, 'Book value as at'), '30 Nov 2026');
  assert.equal(fact(card, 'Acquisition cost'), 'R 1 150 000 · Incl. VAT');
  assert.equal(fact(card, 'Accumulated depreciation'), 'R 350 000 · Excl. VAT');
  assert.equal(fact(card, 'Acquired'), '1 Jan 2022');
});

test('a confirmed zero outranks a draft and each keeps its own date and VAT basis', () => {
  const draft = {
    ...machinery, method: 'Diminishing balance', depreciationRate: '20', bookDraft: 'Yes',
    provisionalBookStatus: 'Draft', provisionalDate: today, provisionalCarrying: '100.25',
    provisionalCarryingVat: 'Including VAT',
  };
  const provisional = view(draft);
  assert.equal(provisional.subtitle, 'Machinery • Diminishing balance • 20% per year');
  assert.equal(provisional.figure, 'R 100.25');
  assert.equal(provisional.caption, 'Draft net book value · Incl. VAT');
  assert.equal(fact(provisional, 'Book value as at'), '16 Dec 2026');
  const confirmed = view({ ...draft, carrying: '0', bookDate: '2026-11-30', carryingVat: 'No VAT' });
  assert.equal(confirmed.figure, 'R 0');
  assert.equal(confirmed.caption, 'Net book value · No VAT');
  assert.equal(fact(confirmed, 'Book value as at'), '30 Nov 2026');
  assert.equal(fact(confirmed, 'Draft carrying amount'), 'R 100.25 · Incl. VAT');
  assert.equal(fact(confirmed, 'Draft reporting date'), '16 Dec 2026');
});

test('unrecorded or inapplicable book figures never fall back to market or purchase values', () => {
  assert.equal(view({ carrying: '650000', bookDate: '2026-11-30' }).subtitle, 'Book value as at 30 Nov 2026');
  const missing = view({ acquisitionCost: '4000', treatment: 'Inventory' });
  assert.equal(missing.figure, 'Not recorded');
  assert.equal(missing.caption, 'Net book value');
  const expensed = view({ treatment: 'Expensed', carrying: '50', method: 'Straight-line', life: '5' });
  assert.equal(expensed.figure, 'Not applicable');
  assert.equal(expensed.subtitle, 'Expensed');
  assert.equal(fact(expensed, 'Depreciation'), undefined);
  assert.equal(view({ bookDraft: 'Yes', provisionalBookStatus: 'Draft' }).figure, 'Draft · Amount missing');
  assert.equal(view({ carrying: '0' }).caption, 'Net book value · VAT basis unknown');
});
