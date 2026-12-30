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
 assert.deepEqual(tracking.filterTrackedBudgets([base,warning,over],'within budget',tracking.EMPTY_BUDGET_FILTERS),[base]);
 assert.deepEqual(tracking.filterTrackedBudgets([base,warning,over],'missing',tracking.EMPTY_BUDGET_FILTERS),[]);
});
test('report confirmation spells out unrestricted filters and selected dates', () => {
  assert.equal(tracking.budgetFilterLabel(tracking.EMPTY_BUDGET_FILTERS, '', true),
    'Monthly and annual · All statuses · Current period');
  assert.equal(tracking.budgetFilterLabel({asset:'all',period:'monthly',status:'reached',month:'9',year:'2026'}, 'Fleet', true),
    'Monthly · Budget reached · September 2026 · Search “Fleet”');
});
test('reaching the limit is distinguished from overspending', () => {
  const filters = {...tracking.EMPTY_BUDGET_FILTERS, status:'over_budget'};
  const reached = {...base, spent:1000};
  assert.deepEqual(tracking.filterTrackedBudgets([base,reached,over], '', filters), [over]);
  assert.equal(tracking.budgetFilterLabel(filters), 'Over budget · Current period');
 assert.equal(tracking.budgetStatusLabel(base),'Within budget');
 assert.equal(tracking.budgetStatusLabel(warning),'Approaching limit');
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
 request.nextUrl.search = '?format=html&period=monthly&status=on_track';
 const filtered = await (await route.GET(request)).text();
 assert.doesNotMatch(filtered, /All saved assets/);
 assert.match(filtered, /Delivery Fleet/);
 assert.doesNotMatch(filtered, /Alert at|Approaching limit/);
 assert.match(filtered, /format=pdf&amp;period=monthly&amp;status=on_track/);
 request.nextUrl.searchParams.set('budgetId','unavailable');
 assert.equal((await route.GET(request)).status,404);
});

test('the spending breakdown ranks actual spending without counting reserved costs or mutating the group', () => {
  const members = [{id:'a', title:'A', spent:1}, {id:'b', title:'B', spent:6}, {id:'c', title:'C', spent:3}];
  const fleet = {...base, amount:50000, spent:10, expected:2000, members};
  const {rows} = tracking.budgetMemberBreakdown(fleet);
  assert.deepEqual(rows.map(row => [row.id, row.share]), [['b',60],['c',30],['a',10]]);
  assert.deepEqual(members.map(member => member.id),['a','b','c']);
  assert.equal(tracking.budgetUsageLabel(fleet.spent * 100 / fleet.amount), '0,02% used');
  assert.equal(tracking.budgetAmountLabel(tracking.availableBudget(fleet, true)), 'R 49 990');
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
  '../my-invoices/page.module.css': { default: {} },
  './BudgetAssetSpending': {default: () => null, AssetEntries: () => null},
  './page.module.css': { default: {} },
 });
 const render = (folded, budget = base) => renderToStaticMarkup(require('react').createElement(BudgetSummary, { budget, folded }));
 const compact = render(true);
 const expanded = render(false, { ...base, expected: 200 });
 assert.match(compact,/R 500.*Budget remaining/);
 const exceeded = { ...base, amount: 50000, spent: 52500, percentUsed: 105 };
 assert.match(render(true, exceeded), /R 2 500.*Over budget/);
 assert.match(render(false, exceeded), /Over budget.*R 2 500.*aria-valuenow="100".*105% used/);
 assert.match(expanded,/Monthly budget.*Spent.*Budget remaining.*R 500/);
 assert.doesNotMatch(expanded,/Reserved for payments|Scheduled/);
});
test('signed credits, exact limits and archived schedules agree across views',()=>{
 for(const [spent,status] of [[-125,'on_track'],[799.99,'on_track'],[800,'approaching'],[999.99,'approaching'],[1000,'reached'],[1000.01,'over_budget']]){
   const item={...base,spent,expected:5000,byCategory:[{title:'Fuel',spent}]};
   assert.equal(tracking.budgetPosition(item).status,status);
   assert.equal(tracking.availableBudget(item),Math.round((1000-spent)*100)/100);
   assert.equal(reports.buildBudgetWorkbook([item],'today').at(-1).rows[1][3].value,spent);
   assert.match(reports.buildBudgetReportHtml([item],'today'),/Spending by category/);
 }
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
  '../../components/asset-register/AssetDetailIcon': load('components/asset-register/AssetDetailIcon.tsx', {'./AssetCardDetails.module.css':{default:{}}}),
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
 const render = () => renderToStaticMarkup(require('react').createElement(Spending, {budget, photos:new Map([['a','/photo.jpg']])}));
 const html = render();
 assert.match(html, /src="\/photo.jpg"/);
 assert.equal(html.match(/data-detail-icon="cube"/g)?.length,2);
 assert.doesNotMatch(html,/Tractor\.png/);
 assert.match(html, /Costs for Tractor/);
 assert.match(html, /Costs for Truck/);
 assert.match(html, /Trailer/);
 assert.doesNotMatch(html, /Costs for Trailer|Total spent/);
 desktop.can = permission => permission !== 'viewCosts';
 assert.doesNotMatch(render(), /Costs for/);
});

test('percentage rounding preserves the side of every alert threshold',()=>{
  assert.equal(tracking.budgetPercentage(99.99998),'<100%');
  assert.equal(tracking.budgetPercentage(100),'100%');
  assert.equal(tracking.budgetPercentage(100.00002),'>100%');
  assert.equal(tracking.budgetPercentage(79.99998),'<80%');
  assert.equal(tracking.budgetPercentage(89.99998),'<90%');
});

test('review distinguishes one asset, shared spending and separate limits', () => {
 const {renderToStaticMarkup} = require('react-dom/server');
 const Review = load('components/BudgetReview.tsx', {
  './BudgetReview.module.css':{default:{}},
  './asset-register/AssetDetailIcon':load('components/asset-register/AssetDetailIcon.tsx',{'./AssetCardDetails.module.css':{default:{}}}),
  '../lib/budget-tracking':tracking,
 }).default;
 const assets = [
  {id:'a', title:'John Deere 6135B', identifiers:['A4P-001036']},
  {id:'b', title:'New Holland TT4.90', serialNumber:'TEST-002'},
  {id:'c', title:'Massey Ferguson 4708', meta:'Usage: 3200 hours'},
  {id:'d', title:'Toyota Hilux'},
  {id:'e', title:'Claas Rollant 340'},
 ];
 const references = /A4P-|Serial|VIN|TEST-002|Usage:/;
 const render = props => renderToStaticMarkup(require('react').createElement(Review,{
  assets:assets.slice(0,1),period:'Monthly',total:300,vat:true,costs:'Fuel',fuel:false,...props
 }));
 const single = render({});
 assert.match(single,/John Deere 6135B/);
 assert.doesNotMatch(single,references);
 assert.match(single,/VAT included/);
 assert.match(single,/Fuel slips excluded/);
 assert.match(single,/1st of every month/);
 assert.doesNotMatch(single,/<details|See \d+ more|Shared|Combined/);
 const register = render({assets:[],scope:'All saved assets',shared:true});
 assert.match(register,/All saved assets/);
 assert.doesNotMatch(register,/<details|See \d+ more/);
 const shared = render({assets:assets.slice(0,3),shared:true,period:'Annual',vat:false});
 assert.match(shared,/One spending limit shared across 3 assets/);
 assert.match(shared,/1 January each year/);
 assert.match(shared,/VAT excluded/);
 assert.doesNotMatch(shared,references);
 assert.doesNotMatch(shared,/<details[^>]*\bopen\b/);
 assert.match(shared,/<summary[^>]*>[\s\S]*John Deere 6135B[\s\S]*See 2 more[\s\S]*<\/summary>/);
 assert.equal(shared.match(/John Deere 6135B/g)?.length,1);
 assert.match(shared,/<li\b[\s\S]*New Holland TT4\.90[\s\S]*Massey Ferguson 4708/);
 assert.doesNotMatch(shared,/Next assets/);
 const fullPage = render({assets:assets.slice(0,4),shared:true});
 assert.match(fullPage,/See 3 more/);
 assert.match(fullPage,/Toyota Hilux/);
 assert.doesNotMatch(fullPage,/Next assets/);
 const limits = {a:25,b:50,c:75,d:100,e:50};
 const separate = render({assets,perAsset:id=>limits[id]});
 assert.match(separate,/Separate limits for 5 assets/);
 assert.match(separate,/R 300/);
 assert.match(separate,/<summary[^>]*>[\s\S]*R 25[\s\S]*<\/summary>/);
 assert.match(separate,/See 4 more/);
 assert.match(separate,/R 75/);
 assert.match(separate,/Toyota Hilux/);
 assert.doesNotMatch(separate,/Claas Rollant 340/);
 assert.doesNotMatch(separate,references);
 assert.match(separate,/Next assets/);
});

test('collapsed cards distinguish scope, categories and computed spending warnings', () => {
  const {renderToStaticMarkup} = require('react-dom/server');
  const Pills = load('app/budgets/BudgetPills.tsx', {
    './page.module.css': {default: {pills: 'pills'}},
    '../../lib/cost-categories': load('lib/cost-categories.ts'),
    '../my-invoices/LedgerIcons': load('app/my-invoices/LedgerIcons.tsx'),
    '../../components/asset-register/AssetDetailIcon': load('components/asset-register/AssetDetailIcon.tsx', {
      './AssetCardDetails.module.css': {default: {}},
    }),
  }).default;
  const render = (spent, categories, assetCount = 0) => renderToStaticMarkup(require('react').createElement(Pills, {
    assetCount, categories, position: tracking.budgetPosition({...base, spent}),
  }));
  const shared = render(799.99, [], 3);
  assert.match(shared, /data-detail-icon="cube".*3 assets.*Shared budget/);
  assert.doesNotMatch(shared, /Within budget|Approaching limit|All categories|<button/);
  assert.match(render(800, ['service']), /Services.*Approaching limit/);
  assert.match(render(1000, ['insurance','repair']), /Insurance, Repairs.*Budget reached/);
  assert.match(render(1000.01, ['fuel']), /Fuel.*Over budget/);
  assert.match(render(1200, [], 4), /4 assets.*Shared budget.*Over budget/);
  assert.match(render(0, []), /All categories/);
});
