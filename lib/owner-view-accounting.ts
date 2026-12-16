import { accountantCard, accountingRows } from './accountant-card';
import { bookVatLabel } from './accounting-paperwork';
import { savedDetail } from './asset-display-details';
import { licenceDisplayDate } from './licence-summary';
import type { OwnerViewFact, OwnerViewSummary } from './owner-view-types';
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
  function add(label: string, value: string, icon: string, destination: OwnerViewFact['destination']) {
    facts.push({ label, value: value || 'Not recorded', icon, destination });
  }
  add('Classification', card.classification, 'cube', 'treatment');
  const fields: Record<string, OwnerViewFact['destination']> = {
    'Acquisition date': 'acquisitionDate', 'Acquisition cost excl. VAT': 'acquisitionCost',
    'Accumulated depreciation': 'accumulated', 'Draft accumulated depreciation': 'accumulated',
    'Draft reporting date': 'bookDate', 'Draft carrying amount': 'carrying',
  };
  for (const fact of [...rows.purchase, ...rows.primary]) {
    if (fields[fact.key]) add(fact.label, fact.value, fact.icon, fields[fact.key]);
  }
  if (method || term) add('Depreciation', [method, term].filter(Boolean).join(' · '), 'calculator', 'method');
  if (status) add('Status', status, 'status', status === 'Disposed' ? 'disposition'
    : row['Still in use?'] === 'Yes' || row['Still in use?'] === 'No' ? 'inUse'
    : row['Fully depreciated?'] === 'Yes' ? 'depreciates' : 'disposition');
  add(label, [card.value, basis].filter(Boolean).join(' · '), 'finance', 'carrying');
  if (bookDate) add('Book value as at', licenceDisplayDate(bookDate), 'year', 'bookDate');
  for (const fact of rows.draft) add(fact.label, fact.value, fact.icon, fields[fact.key]);

  return {
    subtitle: subtitle || (bookDate ? 'Book value as at ' + licenceDisplayDate(bookDate) : 'Accounting classification not recorded'),
    figure: card.value,
    caption: [label, basis].filter(Boolean).join(' · '),
    facts,
  };
}
