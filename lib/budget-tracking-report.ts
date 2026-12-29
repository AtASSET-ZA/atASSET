import { categorySummary } from './cost-categories';
import { budgetPosition, budgetStatusLabel, budgetUsageLabel, type TrackedBudget } from './budget-tracking';
import { REPORT_THEME_CSS, REPORT_TOOLBAR_CSS } from './report-theme';
import type { XlsxSheet } from './simple-xlsx';
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const money = (value: number) => `R ${value.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Fuel slips must pass both the category and source conditions in invoiceMatch.
function includesFuelSlips(budget: TrackedBudget) {
  return budget.includeFuelSlipCosts && (!budget.categories?.length || budget.categories.includes('fuel'));
}
function budgetSection(b: TrackedBudget) {
  const position = budgetPosition(b);
  const members = b.members ?? [];
  const metadata = [b.period === 'monthly' ? 'Monthly' : 'Annual', b.periodLabel, b.closedPeriod ? 'Closed period' : 'Current period',
    b.includeVat === false ? 'Excl. VAT' : 'Incl. VAT', categorySummary(b.categories)].join(' · ');
  return `<article class="assetReportSection">
    <header class="budgetHeading"><h2>${escape(b.assetTitle)}</h2><strong>${escape(position.label)}</strong></header>
    <p>${escape(metadata)}</p>
    <dl><div><dt>Recorded spending</dt><dd>${money(b.spent)}</dd></div><div><dt>Budget</dt><dd>${money(b.amount)}</dd></div>
    <div><dt>${position.balanceLabel}</dt><dd>${money(Math.abs(position.available))}</dd></div></dl>
    <div class="track"><div class="fill ${escape(position.status)}" style="width:${Math.max(0, Math.min(100, b.percentUsed))}%"></div></div>
    <p>${escape(budgetUsageLabel(b.percentUsed))} · Fuel slips ${includesFuelSlips(b) ? 'included' : 'excluded'}</p>
    ${members.length ? `<section><h3>Group assets</h3><table class="assetReportTable"><thead><tr><th>Asset</th><th>Recorded spending</th></tr></thead><tbody>
      ${members.map(member => `<tr><td>${escape(member.title)}</td><td>${money(member.spent)}</td></tr>`).join('')}
      </tbody></table></section>` : ''}
    ${b.byCategory?.length ? `<section><h3>Spending by category</h3><table class="assetReportTable"><tbody>${b.byCategory.map(c=>`<tr><td>${escape(c.title)}</td><td>${money(c.spent)}</td></tr>`).join('')}</tbody></table></section>` : ''}${b.entries?.length ? `<section><h3>Recorded costs</h3><table class="assetReportTable"><thead><tr><th>Date</th><th>Asset and supplier</th><th>Cost</th><th>Amount</th></tr></thead><tbody>${b.entries.map(e=>`<tr><td>${escape(e.date)}</td><td>${escape([e.asset,e.supplier,e.invoiceNumber].filter(Boolean).join(' · '))}</td><td>${escape([e.category,e.source,e.description].filter(Boolean).join(' · '))}</td><td>${money(e.amount)}</td></tr>`).join('')}</tbody></table></section>` : ''}</article>`;
}

export function buildBudgetReportHtml(budgets: TrackedBudget[], generated: string, pdfUrl?: string, filterLabel = '') {
  const title = 'Budget Tracking Report';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title><style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 13px/1.45 "Montserrat","Segoe UI",Arial,sans-serif; }
  .assetReportPage { width: min(100%, 210mm); margin: 18px auto; padding: 11mm; background: white; }
  .assetReportHeader,.budgetHeading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .assetReportHeader { padding-bottom: 12px; border-bottom: 2px solid var(--brand); }
  .assetReportHeader span,p,dt { color: var(--muted); }
  .assetReportOverview { padding: 18px; margin: 16px 0; background: var(--brand-soft); }
  h1,h2,h3,p,dl { margin: 0; }
  h1 { font-size: 24px; } h2 { font-size: 18px; } h3 { font-size: 14px; margin: 14px 0 5px; }
  .assetReportSection { border: 1px solid var(--line-strong); padding: 15px; margin: 12px 0; overflow-wrap: anywhere; }
  .budgetHeading strong { color: var(--brand); } p { margin: 5px 0; }
  dl { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 10px; margin: 12px 0; background: var(--brand-wash); padding: 10px; }
  dd { margin: 3px 0 0; font-size: 17px; font-weight: 700; }
  .track { height: 7px; background: var(--line); border-radius: 6px; overflow: hidden; }
  .fill { height: 100%; background: var(--brand-secondary); } .approaching { background: #ad5500; } .reached, .over_budget { background: #b44242; }
  table { width: 100%; border-collapse: collapse; } th,td { padding: 5px 8px; text-align: left; border-bottom: 1px solid var(--line); }
  th:last-child,td:last-child { text-align: right; } li { break-inside: avoid; }
  h2,h3,dl,.budgetHeading { break-inside: avoid; } h3,.budgetHeading { break-after: avoid; }
  footer { border-top: 1px solid var(--line); font-size: 11px; color: var(--muted); }
  @media screen and (max-width: 600px) { .assetReportPage { padding: 16px; } dl { grid-template-columns: 1fr; } }
  ${REPORT_TOOLBAR_CSS}
  ${REPORT_THEME_CSS}
  </style></head><body>
  <nav class="assetReportScreenBar" aria-label="Report actions"><strong class="assetReportScreenText">${title}</strong>
    <div class="assetReportScreenActions"><button type="button" class="assetReportButton" onclick="window.close()">Close</button>
    <button type="button" class="assetReportButton" onclick="window.print()">Save PDF / Print</button>
    ${pdfUrl ? `<a class="assetReportButton assetReportButtonPrimary" data-report-pdf href="${escape(pdfUrl)}">Download PDF</a>` : ''}</div></nav>
  <main class="assetReportPage"><header class="assetReportHeader"><strong>atASSET</strong><span>Generated ${escape(generated)}</span></header>
  <section class="assetReportOverview"><h1 class="assetReportTitle">${title}</h1><p>${budgets.length} ${budgets.length === 1 ? 'budget' : 'budgets'}</p><p>${escape(filterLabel)}</p></section>
  ${budgets.map(b => budgetSection(b)).join('')}
  <footer class="assetReportFooter">Actual spending comes from Cost Ledger records dated within each budget period. Budgets may overlap.</footer></main></body></html>`;
}
export function buildBudgetWorkbook(budgets: TrackedBudget[], generated: string, filterLabel = 'Selected budget periods'): XlsxSheet[] {
  const sheets: XlsxSheet[] = [{ name: 'Budgets', orientation: 'landscape', freezeRow: 4, columns: [42,16,24,20,20,20,20,18,18,26,26,18,20], rows: [
    [{ value: 'Budget Tracking Report', style: 'title' }],
    [{ value: `Generated ${generated} · ${filterLabel}`, style: 'subtitle' }],
    [{ value: 'Budgets may overlap. Do not add their totals together.', style: 'note' }],
    ['Asset scope','Period','Budget period','Budget','Recorded spending','Budget remaining','Over budget','Used','Fuel slips included','Status','Categories','VAT basis','Period status'].map(value => ({ value, style: 'tableHeader' })),
    ...budgets.map(b => [b.assetTitle,b.period,b.periodLabel,...[b.amount,b.spent,b.remaining,b.overBy].map(value => ({ value, style: 'currency' as const })),{ value: b.percentUsed / 100, style: 'percent' as const },includesFuelSlips(b),budgetStatusLabel(b),categorySummary(b.categories),b.includeVat === false ? 'Excl. VAT' : 'Incl. VAT',b.closedPeriod ? 'Closed period' : 'Current period']),
  ] }];
  const memberRows = budgets.flatMap(budget => (budget.members ?? []).map(member => [
    budget.assetTitle, budget.periodLabel, member.title, {value: member.spent, style: 'currency' as const},
  ]));
  if (memberRows.length) sheets.push({
    name: 'Group assets', orientation: 'landscape', freezeRow: 1, columns: [36,22,42,22],
    rows: [
      ['Budget','Period','Asset','Recorded spending'].map(value => ({value,style:'tableHeader'})),
      ...memberRows,
    ],
  });
  const categories = budgets.flatMap(b => (b.byCategory ?? []).map(c=>[b.assetTitle,b.periodLabel,c.title,{value:c.spent,style:'currency' as const}]));
  if(categories.length) sheets.push({name:'Categories', columns:[36,22,36,22], freezeRow:1, rows:[['Budget','Period','Category','Recorded spending'],...categories]});
  const entries=budgets.flatMap(b=>(b.entries??[]).map(e=>[b.assetTitle,b.periodLabel,e.date,e.asset,e.supplier,e.invoiceNumber,e.category,e.source,e.description,{value:e.amount,style:'currency' as const}]));
  if(entries.length) sheets.push({name:'Recorded costs',orientation:'landscape',columns:[30,20,15,28,25,18,24,16,36,18],freezeRow:1,rows:[['Budget','Period','Date','Asset','Supplier','Invoice','Category','Source','Description','Amount'],...entries]});
  return sheets;
}
