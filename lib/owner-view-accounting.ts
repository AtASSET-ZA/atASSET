import { accountantCard, accountingRows } from './accountant-card';
import { bookVatLabel } from './accounting-paperwork';
import { savedDetail } from './asset-display-details';
import { licenceDisplayDate } from './licence-summary';
import type { OwnerViewSummary } from './owner-view-types';
import type { ReportRow } from './register-audience-report';

// The report already selects the dated book snapshot and separates unfinished figures.
export function accountingView(row: ReportRow, _today: string): OwnerViewSummary {
  const card = accountantCard(row);
  const rows = accountingRows(row);
  const draft = card.valueLabel === 'Draft carrying amount';
  const amountKey = draft ? 'Draft carrying amount' : 'Carrying amount';
  const bookDate = savedDetail(row[draft ? 'Draft reporting date' : 'Book figure date']);
  const basis = savedDetail(row[amountKey])
    ? bookVatLabel(row[amountKey + ' VAT basis']).replace('Excluding VAT', 'Excl. VAT').replace('Including VAT', 'Incl. VAT')
    : '';
  const label = draft ? 'Draft net book value' : 'Net book value';
  const method = rows.primary.find(f => f.key === 'Depreciation method')?.value;
  const rate = rows.more.find(f => f.key === 'Annual rate (%)')?.value;
  const life = rows.primary.find(f => f.key === 'Useful life in years')?.value;
  const units = savedDetail(row['Expected lifetime units']);
  const term = rate ? rate + ' per year' : life || (units && units + ' ' + (savedDetail(row['Unit of measure']) || 'units'));
  const status = card.status || (row['Fully depreciated?'] === 'Yes' ? 'Fully depreciated' : '');
  const subtitle = [savedDetail(row['Asset class']) || savedDetail(row['Accounting treatment']), method, term || status]
    .filter(Boolean).join(' • ');

  const facts: OwnerViewSummary['facts'] = [];
  function add(label: string, value: string, icon: string) {
    facts.push({ label, value: value || 'Not recorded', icon });
  }
  add('Classification', card.classification, 'cube');
  for (const fact of [...rows.purchase, ...rows.primary]) {
    if (['Acquisition date', 'Acquisition cost excl. VAT', 'Accumulated depreciation'].includes(fact.key))
      add(fact.label, fact.value, fact.icon);
  }
  if (method || term) add('Depreciation', [method, term].filter(Boolean).join(' · '), 'calculator');
  if (status) add('Status', status, 'status');
  add(label, [card.value, basis].filter(Boolean).join(' · '), 'finance');
  if (bookDate) add('Book value as at', licenceDisplayDate(bookDate), 'year');
  for (const fact of rows.draft) add(fact.label, fact.value, fact.icon);

  return {
    subtitle: subtitle || (bookDate ? 'Book value as at ' + licenceDisplayDate(bookDate) : 'Accounting classification not recorded'),
    figure: card.value,
    caption: [label, basis].filter(Boolean).join(' · '),
    facts,
  };
}
