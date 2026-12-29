import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
 const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
 const output = ts.transpile(source, { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 });
 const module = { exports: {} };
 new Function('require','module','exports', output)(name => dependencies[name] ?? require(name),module,module.exports);
 return module.exports;
}
const tracking = load('lib/budget-tracking.ts');
const reports = load('lib/budget-tracking-report.ts', { './cost-categories': load('lib/cost-categories.ts'), './budget-tracking': tracking, './report-theme': load('lib/report-theme.ts') });
const base = { id:'one', assetId:'tractor', assetTitle:'Tractor', period:'monthly',periodLabel:'September 2026',periodKey:'2026-09',amount:1000,spent:500,remaining:500,overBy:0,percentUsed:50,includeFuelSlipCosts:false,status:'on_track' };
const warning = { ...base, id:'two',assetId:null, assetTitle:'All saved assets',status:'on_track',spent:850,remaining:150,percentUsed:85 };
const over = { ...base,id:'three',period:'annual',status:'over_budget',spent:1250,remaining:0,overBy:250,percentUsed:125 };
test('thresholds are retired and percentage markers do not change the balance', () => {
 assert.equal(tracking.budgetStatusLabel({...base,warningPercent:10}),'Within budget');
 assert.equal(tracking.budgetPosition(base).available,500);
 assert.equal(tracking.budgetAmountLabel(100.01),'R 100,01');
});
test('budget filters combine search, scope, period and limit status without mixing overall budgets', () => {
 assert.deepEqual(tracking.filterTrackedBudgets([base,warning,over],'tractor',{asset:'tractor',period:'annual',status:'over_budget'}),[over]);
 assert.deepEqual(tracking.filterTrackedBudgets([base,warning,over],'',{...tracking.EMPTY_BUDGET_FILTERS,asset:'overall'}),[warning]);
 assert.deepEqual(tracking.filterTrackedBudgets([base,warning,over],'within budget',tracking.EMPTY_BUDGET_FILTERS),[base,warning]);
 assert.deepEqual(tracking.filterTrackedBudgets([base,warning,over],'missing',tracking.EMPTY_BUDGET_FILTERS),[]);
});
test('reaching the limit is distinguished from overspending', () => {
  const filters = {...tracking.EMPTY_BUDGET_FILTERS, status:'over_budget'};
  const reached = {...base, spent:1000};
  assert.deepEqual(tracking.filterTrackedBudgets([base,reached,over], '', filters), [reached,over]);
  assert.equal(tracking.budgetFilterLabel(filters), 'At or over limit · Current period');
 assert.equal(tracking.budgetStatusLabel(base),'Within budget');
 assert.equal(tracking.budgetStatusLabel(warning),'Within budget');
 assert.equal(tracking.budgetStatusLabel(over),'Over budget');
 assert.equal(tracking.budgetStatusLabel({...base,spent:1000,status:'over_budget'}),'Budget reached');
});
test('PDF escapes asset text and preserves amounts beyond 100 percent', () => {
 const html = reports.buildBudgetReportHtml([{...over,assetTitle:'<script>alert(1)</script>'}],'15 September');
 assert.ok(!html.includes('<script>')); assert.ok(html.includes('&lt;script&gt;')); assert.match(html,/125% used/); assert.match(html,/width:100%/); assert.match(html,/250[.,]00/);
});
test('Excel keeps money numeric and percentages correctly scaled', () => {
 const sheet = reports.buildBudgetWorkbook([over],'15 September')[0];
 assert.equal(sheet.rows[4][3].value,1000); assert.equal(sheet.rows[4][6].value,250);
 assert.equal(sheet.rows[4][7].value,1.25); assert.equal(sheet.rows[3].length, sheet.rows[4].length);
 assert.equal(sheet.rows[4][8],false);
});
test('export propagates authorization errors and exports only authorized matching budgets', async () => {
 const {NextResponse} = require('next/server');
 const fleet = {...base, id:'fleet', assetId:null, assetTitle:'Delivery Fleet', groupAssetIds:['tractor','truck'],
  members:[{id:'tractor',title:'Tractor <A>',spent:500},{id:'truck',title:'Truck',spent:0}]};
 let allowed = false, captured;
 const route = load('app/api/my-invoices/budgets/report/route.ts',{
  '../route': {GET: async () => allowed ? NextResponse.json({budgets:[base,warning,fleet]}) : NextResponse.json({error:'Forbidden'},{status:403})},
  '../../../../../lib/budget-tracking':tracking,
  '../../../../../lib/budget-tracking-report':reports,
  '../../../../../lib/simple-xlsx':{createXlsxWorkbook: sheets => {captured=sheets; return Buffer.from('test');}},
  '../../../../../lib/report-pdf':{renderReportHtmlToPdf:async () => Buffer.from('pdf')},
 });
 const request={nextUrl:new URL('https://example.test/api/my-invoices/budgets/report?format=xlsx&asset=overall')};
 assert.equal((await route.GET(request)).status,403); assert.equal(captured,undefined);
 allowed=true; assert.equal((await route.GET(request)).status,200); assert.equal(captured[0].rows.length,5);assert.equal(captured[0].rows[4][0],'All saved assets');
 request.nextUrl.searchParams.set('asset','unauthorized');assert.equal((await route.GET(request)).status,404);
 request.nextUrl.search = '?format=xlsx&budgetId=fleet';
 assert.equal((await route.GET(request)).status,200);
 assert.deepEqual(captured[0].rows.slice(4).map(row => row[0]), ['Delivery Fleet']);
 assert.deepEqual(captured.find(sheet => sheet.name === 'Group assets').rows.slice(1).map(row => [row[2],row[3].value]), [['Tractor <A>',500],['Truck',0]]);
 request.nextUrl.searchParams.set('format','html');
 const html = await (await route.GET(request)).text();
 assert.match(html,/Tractor &lt;A&gt;/);
 assert.doesNotMatch(html,/All saved assets/);
 assert.match(html, /Save PDF \/ Print/);
 assert.match(html, /data-report-pdf href="[^"]*format=pdf&amp;budgetId=fleet"/);
 request.nextUrl.search = '?format=html&period=monthly&status=on_track&recurring=false';
 const filtered = await (await route.GET(request)).text();
 assert.match(filtered, /All saved assets/);
 assert.match(filtered, /Delivery Fleet/);
 assert.doesNotMatch(filtered, /Alert at|Approaching limit/);
 assert.match(filtered, /format=pdf&amp;period=monthly&amp;status=on_track&amp;recurring=false/);
 request.nextUrl.searchParams.set('budgetId','unavailable');
 assert.equal((await route.GET(request)).status,404);
});

test('budget downloads inherit each saved switch and can override it without changing spending or settings', () => {
 const forecast = { expected: 300, recurringCosts:[{description:'Tracking <fee>',count:1,nextDue:'2026-09-28',expected:300}] };
 const enabled = {...base,...forecast,includeRecurringCosts:true};
 const disabled = {...base,...forecast,id:'two',includeRecurringCosts:false};
 const budgets = [enabled,disabled];
 const saved = reports.buildBudgetWorkbook(budgets,'Today');
 assert.equal(saved[0].rows[4][12].value,300);
 assert.equal(saved[0].rows[4][13].value,200);
 assert.equal(saved[0].rows[5][12],null);
 assert.equal(saved[1].rows.length,2);
 assert.equal(reports.buildBudgetWorkbook(budgets,'Today',false).length,1);
 assert.equal(reports.buildBudgetWorkbook(budgets,'Today',true)[1].rows.length,3);
 assert.match(reports.buildBudgetReportHtml([disabled],'Today',true),/Tracking &lt;fee&gt;/);
 assert.doesNotMatch(reports.buildBudgetReportHtml([enabled],'Today',false),/Tracking &lt;fee&gt;|Expected recurring costs/);
 assert.equal(enabled.spent,500);
 assert.equal(disabled.includeRecurringCosts,false);
});

test('the spending breakdown ranks actual spending without counting reserved costs or mutating the group', () => {
  const members = [{id:'a', title:'A', spent:1}, {id:'b', title:'B', spent:6}, {id:'c', title:'C', spent:3}];
  const fleet = {...base, amount:50000, spent:10, expected:2000, members};
  const {rows} = tracking.budgetMemberBreakdown(fleet);
  assert.deepEqual(rows.map(row => [row.id, row.share]), [['b',60],['c',30],['a',10]]);
  assert.deepEqual(members.map(member => member.id),['a','b','c']);
  assert.equal(tracking.budgetUsageLabel(fleet.spent * 100 / fleet.amount), '0,02% used');
  assert.equal(tracking.budgetAmountLabel(tracking.availableBudget(fleet, true)), 'R 47 990');
  assert.equal(tracking.budgetAmountLabel(tracking.availableBudget(fleet, false)), 'R 49 990');
  assert.equal(tracking.budgetAmountLabel(10.5), 'R 10,50');
  assert.equal(tracking.budgetAmountLabel(-10.25), 'R -10,25');
  assert.equal(tracking.budgetPercentage(0.001), '<0,01%');
});

test('member shares handle empty periods, tied names and signed credits', () => {
  const members = [{title:'Z',spent:0}, {title:'A',spent:0}];
  assert.deepEqual(tracking.budgetMemberBreakdown({spent:0, members}).rows.map(row => [row.title,row.share]), [['A',0],['Z',0]]);
  const credits = tracking.budgetMemberBreakdown({spent:10, members:[{title:'A',spent:-2},{title:'B',spent:12}]});
  assert.equal(credits.hasCredits, true);
  assert.deepEqual(credits.rows.map(row=>[row.spent,row.share]),[[12,null],[-2,null]]);
  assert.deepEqual(tracking.budgetMemberBreakdown(base).rows, []);
});

test('the recurring cost hint shows the last covered day including leap days', () => {
  assert.equal(tracking.budgetThroughDate('2027-01-01'),'31 Dec 2026');
  assert.equal(tracking.budgetThroughDate('2028-03-01'),'29 Feb 2028');
  assert.equal(tracking.budgetThroughDate('2026-03-01'),'28 Feb 2026');
});

test('folded cards show the available balance and reserve the breakdown for expanded cards', () => {
 const { renderToStaticMarkup } = require('react-dom/server');
 const { BudgetSummary } = load('app/budgets/BudgetCostDetails.tsx', {
  '../../lib/budget-tracking': tracking,
  '../../components/DesktopWorkspace': {},
  '../../components/RecurringCostsSwitch': {},
  '../my-invoices/page.module.css': { default: {} },
  './BudgetAssetSpending': {default: () => null, AssetEntries: () => null},
  './BudgetRecurringCosts': {default: () => null},
  './page.module.css': { default: {} },
 });
 const render = (folded, budget = base) => renderToStaticMarkup(require('react').createElement(BudgetSummary, { budget, folded }));
 const compact = render(true);
 const expanded = render(false, { ...base, expected: 200 });
 assert.match(expanded, /Monthly budget.*Spent.*Reserved for payments.*Available to spend.*R 300/);
 assert.doesNotMatch(render(false), /Reserved for payments/);
 assert.match(render(false, { ...base, expected: 600 }), /Projected shortfall.*R 100/);
 assert.match(compact, /R 500.*Available to spend/);
 assert.doesNotMatch(compact, /Spent|Reserved|progressbar|remaining|<dd>/);
 assert.match(render(true, { ...base, expected: 200 }), /R 300.*Available to spend/);
 const projected = {...base,expected:600};
 assert.match(render(true, projected), /R 100.*Projected shortfall/);
 assert.match(render(false, projected), /0% remaining.*R 100 projected shortfall/);
 assert.doesNotMatch(render(false, projected), /Within budget/);
 assert.match(render(true, {...projected,includeRecurringCosts:false}), /R 500.*Before scheduled payments/);
 assert.equal(expanded.match(/<dd>/g)?.length, 4);
 assert.doesNotMatch(expanded, /Alert at|Approaching limit/);
 for (const html of [render(false), expanded]) {
  assert.equal(html.match(/role="progressbar"/g)?.length, 1);
  assert.match(html, /budget remaining/);
 }
 assert.match(render(false), /aria-valuenow="50"/);
 assert.match(expanded, /aria-valuenow="30"/);
 assert.match(expanded, /30% remaining/);
 assert.match(render(false,{...base,spent:10,expected:2000,amount:50000}), /96% remaining/);
 assert.match(render(false,{...base,spent:500,expected:500}), /0% remaining/);
 assert.match(render(false,{...base,spent:999.99}), /&lt;1% remaining/);
 assert.match(render(false,{...base,spent:0,expected:600,includeRecurringCosts:false}), /100% remaining/);
 assert.match(render(false,{...base,spent:1200}), /0% remaining.*R 200 over budget/);
 assert.match(render(false,{...base,recurringCosts:[{count:1,allocationNeeded:true}]}), /before allocation/);
});

test('group budgets retain asset spending when scheduled payments are excluded', () => {
 const { renderToStaticMarkup } = require('react-dom/server');
 const { default: Details } = load('app/budgets/BudgetCostDetails.tsx', {
  '../../lib/budget-tracking': tracking,
  '../../components/DesktopWorkspace': { useDesktopControls: () => ({ can: () => true }) },
  '../../components/RecurringCostsSwitch': { default: ({ hint }) => hint },
  '../my-invoices/page.module.css': { default: {} },
  './BudgetAssetSpending': {default: () => null, AssetEntries: () => null},
  './BudgetRecurringCosts': {default: () => null},
  './page.module.css': { default: {} },
 });
 const render = options => renderToStaticMarkup(require('react').createElement(Details, {
  budget: { ...base, periodEnd: '2026-10-01', ...options },
 }));
 const members = [{ assetId: 'tractor', spent: 500 }];
 const recurringCosts = [
  { count: 1, paused: true, nextDue: '2026-09-02' },
  { count: 2, paused: false, nextDue: '2026-09-15' },
  { count: 1, paused: false, nextDue: '2026-09-22' },
 ];
 assert.match(render({}), /Recorded costs.*R 500/);
 assert.equal(render({assetId:null}), '');
 const single = render({ recurringCosts });
 assert.match(single, /Upcoming payments.*3 payments · Next 15 Sept? 2026/);
 assert.doesNotMatch(single, /Spending by asset|Include recurring costs|Set aside payments/);
 assert.match(render({ members, recurringCosts }), /Spending by asset.*Upcoming payments/);
 const excluded = render({ members, recurringCosts, includeRecurringCosts: false });
 assert.match(excluded, /Spending by asset/);
 assert.doesNotMatch(excluded, /Upcoming payments/);
});

test('payment manager separates instalments from period totals and respects workspace access', () => {
 const { renderToStaticMarkup } = require('react-dom/server');
 const desktop = { workspace: null, can: () => true };
 const { default: Costs } = load('app/budgets/BudgetRecurringCosts.tsx', {
  '../../components/AdminSelect': require('./helpers/load-admin-select.cjs')(load),
  '../../lib/budget-tracking': tracking,
  '../../components/DesktopWorkspace': { useDesktopControls: () => desktop },
  '../../components/asset-register/AssetAccessSettingsDialog': {},
  '../../components/asset-register/DeleteAllHistoryDialog': {},
  '../../components/asset-register/AssetLocationHistoryDialog.module.css': {},
  '../../lib/cost-categories': load('lib/cost-categories.ts'),
  '../my-invoices/RecurringFieldIcon': load('app/my-invoices/RecurringFieldIcon.tsx'),
  '../my-invoices/LedgerIcons': { ManageCostIcon: () => null },
  '../my-invoices/page.module.css': { default: {} },
  './page.module.css': { default: {} },
 });
 const diesel = { id: 'fuel', category: 'fuel', frequency: 'monthly', description: 'Diesel', count: 2,
  nextDue: '2026-11-27', editableAmount: 2000, instalment: 2000, expected: 4000 };
 const budget = { ...base, period: 'annual', expected: 4000, recurringCosts: [
  diesel, { ...diesel, id: 'cover', description: 'Insurance', paused: true, expected: 0 },
 ] };
 const render = controls => renderToStaticMarkup(require('react').createElement(Costs, { budget, controls, onReview: () => {} }));
 const manager = render({});
 assert.match(manager, /Due this year.*R 4 000/);
 assert.match(manager, /Diesel.*27 Nov 2026.*R 2 000.*Manage Diesel/);
 assert.match(manager, /Insurance.*Paused/);
 assert.match(manager, /Add recurring cost/);
 assert.doesNotMatch(render(), /Insurance|Manage Diesel|Add recurring cost/);
 diesel.overdueCount = 1;
 diesel.payments = [{date:'2026-11-27',state:'overdue'}, {date:'2026-12-27',state:'upcoming'}];
 assert.doesNotMatch(render({overdueOnly:true}), /Insurance|Add recurring cost/);
 assert.match(render(), /Overdue since 27 Nov.*R 4 000.*Review payment for Diesel/);
 assert.doesNotMatch(render(), /Manage recurring costs|Review payment for Insurance/);
 diesel.editableAmount = null;
 assert.doesNotMatch(render(), /Review payment/);
 diesel.editableAmount = 2000;
 const editor = render({activeCost:'fuel', overdueOnly:true});
 assert.match(editor, /Overdue.*Already in Cost Ledger.*Skip this payment/);
 assert.match(editor, /Edit amount.*Pause.*Delete/);
 assert.doesNotMatch(editor, /Upcoming|Insurance/);
 assert.match(render({activeCost:'fuel'}), /Upcoming/);
 desktop.workspace = {};
 desktop.can = () => false;
 assert.doesNotMatch(render(), /Review payment/);
 assert.doesNotMatch(render({}), /Manage Diesel|Add recurring cost/);
 assert.doesNotMatch(render({activeCost:'fuel'}), /Skip this payment|Edit amount|Pause<|Delete/);
});

test('projected balances agree across list, filters, workbook and HTML', () => {
 const fleet = {...base,amount:50000,spent:38000,percentUsed:76,remaining:12000,expected:15000};
 const alerts = {...tracking.EMPTY_BUDGET_FILTERS,status:'over_budget'};
 assert.deepEqual(tracking.filterTrackedBudgets([fleet],'',alerts),[fleet]);
 assert.deepEqual(tracking.filterTrackedBudgets([fleet],'',alerts,false),[]);
 assert.equal(tracking.budgetPosition(fleet).available,-3000);
 assert.equal(tracking.budgetStatusLabel(fleet),'Projected shortfall');
 assert.equal(tracking.budgetStatusLabel({...fleet,expected:12000}),'Fully committed');
 assert.equal(tracking.budgetStatusLabel({...fleet,expected:2000}),'Within budget');
 assert.equal(tracking.budgetStatusLabel({...fleet,expected:1999.99}),'Within budget');
 assert.equal(tracking.budgetStatusLabel({...fleet,expected:100,recurringCosts:[{count:1,overdueCount:1}]}),'Payment overdue');
 assert.equal(tracking.budgetStatusLabel({...fleet,expected:0,recurringCosts:[{count:1,allocationNeeded:true}]}),'Allocation needed');
 assert.match(reports.buildBudgetReportHtml([fleet],'Today'), /Projected shortfall/);
 assert.doesNotMatch(reports.buildBudgetReportHtml([fleet],'Today',false), /Projected shortfall/);
 assert.equal(reports.buildBudgetWorkbook([fleet],'Today')[0].rows[4][9],'Projected shortfall');
});

test('overdue payments can be filtered independently of shortfall', () => {
 const payment = {count:1, overdueCount:1};
 const withOverdue = b => ({...b, recurringCosts:[payment]});
 const ok = withOverdue(base), near = withOverdue(warning), short = withOverdue(over);
 const budgets = [ok, near, short, {...base,recurringCosts:[{...payment,paused:true}]}, {...ok,includeRecurringCosts:false}];
 const filter = status => tracking.filterTrackedBudgets(budgets, '', {...tracking.EMPTY_BUDGET_FILTERS, status});
 assert.deepEqual(filter('overdue'), [ok,near,short]);
 assert.deepEqual(filter('warning'), []);
 assert.deepEqual(filter('over_budget'), [short]);
 assert.deepEqual(filter('attention'), []);
 assert.equal(tracking.budgetPosition(short).balanceLabel, 'Over budget');
 assert.equal(tracking.budgetPosition(ok).balanceLabel, 'Available to spend');
 assert.equal(tracking.budgetFilterLabel({...tracking.EMPTY_BUDGET_FILTERS,status:'overdue'}),'Overdue payments · Current period');
});

test('asset budgets missing from this picker retain their reporting scope', () => {
  const assets = [{id: 'truck'}];
  assert.equal(tracking.budgetAssetUnavailable(base, assets), true);
  assert.equal(tracking.budgetAssetUnavailable(base, [...assets, {id: 'tractor'}]), false);
  assert.equal(tracking.budgetAssetUnavailable(warning, assets), false);
  assert.equal(tracking.budgetAssetUnavailable({...warning, groupAssetIds: ['tractor', 'truck']}, assets), false);
  assert.deepEqual(tracking.filterTrackedBudgets([base], '', tracking.EMPTY_BUDGET_FILTERS), [base]);
  assert.deepEqual(tracking.filterTrackedBudgets([base], '', {...tracking.EMPTY_BUDGET_FILTERS, asset:'overall'}), []);
});

test('short asset references take precedence over generated codes without losing search data', () => {
  const code = '1a'.repeat(16);
  const identifiers = [code, 'A4P-000123', 'CA 12345'];
  assert.equal(tracking.budgetAssetReference({identifiers}), 'A4P-000123 · CA 12345');
  assert.equal(identifiers[0], code);
  assert.equal(tracking.budgetAssetReference({identifiers: [code]}), code);
  assert.equal(tracking.budgetAssetReference({}), '');
});

test('asset rows offer cost details only for accessible entries, including offsetting credits', () => {
 const {renderToStaticMarkup} = require('react-dom/server');
 const desktop = {can: () => true};
 const {default: Spending} = load('app/budgets/BudgetAssetSpending.tsx', {
  '../../components/ListPagination': {default: () => null},
  '../../components/DesktopWorkspace': {useDesktopControls: () => desktop},
  '../../lib/budget-tracking': tracking,
  './page.module.css': {default: {}},
 });
 const budget = {...base, members: [
  {id:'a', title:'Tractor', spent:500, hasEntries:true},
  {id:'b', title:'Trailer', spent:0, hasEntries:false},
  {id:'c', title:'Truck', spent:0, hasEntries:true},
 ]};
 const render = () => renderToStaticMarkup(require('react').createElement(Spending, {budget}));
 const html = render();
 assert.match(html, /Costs for Tractor/);
 assert.match(html, /Costs for Truck/);
 assert.match(html, /Trailer/);
 assert.doesNotMatch(html, /Costs for Trailer|Total spent/);
 desktop.can = permission => permission !== 'viewCosts';
 assert.doesNotMatch(render(), /Costs for/);
});
