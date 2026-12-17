const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
// The test loader isolates module state by default. Share the same server-side
// book checks between the projection and the combined report, as in the app.
const accounting={'./accounting-summary':load('lib/accounting-summary.ts')};
const {combineAudienceReports}=load('lib/combine-audience-reports.ts',accounting);
const {projectSharedRows}=load('lib/scoped-audience-report.ts',accounting);
const {summaryOptions}=load('lib/shared-summary-scope.ts');
const {rowTarget,markFacility}=load('lib/summary-target.ts');
const date='2026-12-31';
const part=(audience,id,view,row,extras=[])=>({ids:[id],selection:{view,update:[]},showIndividualFigures:true,
  extras:new Map(extras),report:{audience,date,rows:[{Asset:'Tractor',...row}],summary:[],businessName:'Farm'}});
const money=(rows,metric)=>Number(rows.find(row=>row.Metric===metric).Result.replace(/\s|R/g,'').replace(',','.'));

test('filter before grouping by role and computing download permission, including an empty set',()=>{
  const a={token:'a',ids:['x','y'],audience:'Insurer',label:'Tractor',canDownload:true};
  const b={...a,token:'b',ids:['z'],canDownload:false};
  const c={...a,token:'c',ids:['f'],audience:'Financier'};
  const [all,first,second,finance]=summaryOptions([a,b,c],new Set(['z','x','f']));
  assert.deepEqual(all.sources,[{token:'a',ids:['x']},{token:'b',ids:['z']}]);
  assert.equal(all.totalAssets,3);
  assert.deepEqual(all.ids,['x','z']);
  assert.equal(all.canDownload,false);
  assert.equal(first.canDownload,true);
  assert.equal(second.canDownload,false);
  assert.equal(finance.canDownload,false);
  const [filtered]=summaryOptions([a,b],new Set(['y']));
  assert.equal(filtered.canDownload,true);
  assert.deepEqual(filtered.ids,['y']);
  assert.equal(filtered.sources,undefined);
  const [empty]=summaryOptions([a,b],new Set());
  assert.equal(empty.canDownload,false);
  assert.deepEqual(empty.ids,[]);
});

test('policy and group scopes are counted once without confusing two identical asset titles',()=>{
  const extras=[['premium:private-id',{Metric:'Whole policy premium · Tractor',Count:'R 100 monthly'}],
    ['group:private-key',{Metric:'Group limit · Tractor',Count:'R 300'}]];
  const a=part('Insurer','a',['insured','premiums'],{'Sum insured as recorded':'Group cover'},extras);
  const b=part('Insurer','b',['insured','premiums'],{'Sum insured as recorded':'Group cover'},extras);
  const c=part('Insurer','c',['policy'],{Status:'Insured',Policy:'P456',Renewal:'2027-02-01',Insurer:'Insurer A'});
  const d=part('Insurer','d',['policy'],{Status:'Not insured'});
  const {summary}=combineAudienceReports([a,b,c,d]);
  for (const [,extra] of extras) assert.equal(summary.filter(r=>r.Metric===extra.Metric).length,1);
  const list=summary.filter(r=>r.Section==='Asset list');
  assert.equal(list.length,4);
  assert.ok(!Object.hasOwn(list[0],'Policy'));
  assert.ok(!Object.hasOwn(list[2],'Insured amount'));
  assert.equal(rowTarget(list[3]).metric,'Not insured');
  assert.equal(rowTarget(summary.find(r=>r.Action==='Policy renewal')).index,2);
  assert.doesNotMatch(JSON.stringify(summary),/private-id|private-key/);
  assert.throws(()=>combineAudienceReports([a,a]),/Duplicate/);
  assert.throws(()=>combineAudienceReports([a,part('Financier','y',[],{})]));
  assert.throws(()=>combineAudienceReports([a,{...b,report:{...b.report,date:'2027-01-01'}}]));
});

test('shared facilities count once across independent balance and agreement scopes',()=>{
  const facility={id:'facility-id',name:'Shared facility 1',balance:250000,date};
  const a=part('Financier','a',['balance'],{'Outstanding balance excl. VAT':'Shared facility'});
  const b=part('Financier','b',['agreement','balance'],{Status:'Financed','Finance type':'Shared facility',Agreement:'F12','Agreement end date':'2027-02-15'});
  const c=part('Financier','c',['agreement'],{Status:'Financed','Finance type':'Shared facility','Agreement end date':'2027-02-15'});
  a.report.facilitiesByAsset={a:[facility]};
  b.report.facilitiesByAsset={b:[{...facility,name:'F12'}]};
  for (const source of [a,b,c]) markFacility(source.report.rows[0],facility.id);
  const result=combineAudienceReports([a,b,c]);
  assert.equal(money(result.summary,'Total recorded debt excl. VAT'),250000);
  assert.equal(result.summary.filter(r=>r.Action==='Agreement end approaching').length,1);
  assert.equal(result.summary.find(r=>r.Metric==='Shared facilities').Result,1);
  const list=result.summary.filter(r=>r.Section==='Asset list');
  assert.ok(!Object.hasOwn(list[0],'Agreement'));
  assert.ok(!Object.hasOwn(list[2],'Balance excl. VAT'));
  assert.doesNotMatch(JSON.stringify(result),/facility-id/);
});

test('insurer totals show partial cover, deduplicate policy costs and keep references scoped',()=>{
  const {premiumMetric}=load('lib/insurance-summary.ts');
  const extra=[['premium:private-key',premiumMetric('policy','Farm','12000','Annual',false)]];
  const a=part('Insurer','a',['policy','insured','identity','premiums'],{Status:'Insured',Renewal:'2027-01-30',
    Registration:'REG-1','Individual sum insured excl. VAT':100000,'Sum insured as recorded':100000,
    'How is it listed?':'Individually','Scheduled amount VAT basis':'Excluding VAT','Valuation basis':'Replacement',
    'Replacement value excl. VAT':125000},extra);
  const b=part('Insurer','b',['policy','premiums'],{Status:'Insured',Renewal:'2027-01-31'},extra);
  const {summary}=combineAudienceReports([a,b]);
  const metric=label=>summary.find(row=>row.Metric===label);
  assert.equal(metric('Individual sums insured excl. VAT').Coverage,'1 of 2 assets included');
  assert.equal(metric('Upcoming renewals').Coverage,'1 within 30 days · 1 in 31–60 days');
  assert.equal(metric('Scheduled amount differs from replacement value').Coverage,'1 below · 0 above');
  assert.equal(money(summary,'Policy premiums · monthly equivalent'),1000);
  assert.doesNotMatch(JSON.stringify(summary),/private-key/);
  assert.deepEqual(summary.filter(r=>r.Action==='Policy renewal').map(r=>r.Reference),['REG-1',undefined]);
});

test('finance totals distinguish stale money and only prompt for visible unknown statuses',()=>{
  const {partnerSummary}=load('lib/partner-summary.ts');
  const loan=part('Financier','a',['balance','agreement'],{Status:'Financed','Outstanding balance excl. VAT':12500,
    'Balance as at':'2026-01-01','Next payment due':'2027-01-01'});
  const hidden=part('Financier','b',['agreement'],{Status:'Financed'});
  const undecided=part('Financier','c',['agreement','identity'],{Status:'Unknown','Serial / VIN':'ASSET-3'});
  const privateStatus=part('Financier','d',['identity'],{});
  const {summary}=combineAudienceReports([loan,hidden,undecided,privateStatus]);
  const total=summary.find(r=>r.Metric==='Total recorded debt excl. VAT');
  assert.match(total.Coverage,/1 of 4 assets included/);
  assert.match(total.Coverage.replace(/\s/g,''),/12500[.,]00earlierorundated/);
  assert.equal(summary.find(r=>r.Metric==='Unknown').Result,1);
  const highlights=partnerSummary('Financier',summary).highlights;
  assert.equal(highlights.find(h=>h.label==='Payments in 30 days').count,1);
  assert.equal(highlights.find(h=>h.label==='Check balances').count,1);
  const reviews=summary.filter(r=>r.Action==='Confirm finance status');
  assert.equal(reviews.length,1);
  assert.equal(reviews[0].Reference,'ASSET-3');
  assert.deepEqual(rowTarget(reviews[0]),{index:2,field:'Status',metric:'Unknown'});
});

test('combined accounting keeps each fiscal period and book basis, with no prompts for withheld books',()=>{
  const period=['period:private-id',{Metric:'Reporting period · Farm',Count:'January – December'}];
  const row={'Book figure date':date,'Carrying amount':'15000','Carrying amount VAT basis':'Including VAT'};
  const a=part('Accountant','a',['books'],row,[period]);
  const b=part('Accountant','b',['books'],{...row,'Carrying amount VAT basis':'No VAT'},[period]);
  const c=part('Accountant','c',['purchase'],{'Acquisition date':'2026-04-01','Acquisition cost excl. VAT':'1000','Financial period start':'2026-07-01'},[period]);
  const d=part('Accountant','d',['purchase'],{'Acquisition date':'2026-04-01','Acquisition cost excl. VAT':'2000','Financial period start':'2026-01-01'});
  const {summary}=combineAudienceReports([a,b,c,d]);
  assert.equal(summary.filter(r=>r.Metric===period[1].Metric).length,1);
  assert.equal(money(summary,'Net book value · Including VAT'),15000);
  assert.equal(money(summary,'Net book value · No VAT'),15000);
  assert.equal(money(summary,'Acquisition cost excl. VAT'),3000);
  assert.equal(rowTarget(summary.find(r=>r.Action==='Review addition')).index,3);
  assert.ok(!summary.some(r=>r.Metric==='Net book value missing'));
});

test('a private purchase date still disqualifies an earlier snapshot from book and depreciation totals',()=>{
  const source={Asset:'Tractor','Acquisition date':'2026-10-01','Book figure date':'2026-08-01',
    'Carrying amount':'100000','Carrying amount VAT basis':'No VAT',
    'Accumulated depreciation':'15000','Depreciation VAT basis':'No VAT'};
  const valid=part('Accountant','a',['books'],{...source,'Book figure date':date,'Carrying amount':'5000','Accumulated depreciation':'1000'});
  valid.report.rows=projectSharedRows(valid.report.rows,'Accountant','accounting',valid.selection);
  for(const view of [['books'],['books','purchase']]){
    const earlier=part('Accountant','b',view,source);
    earlier.report.rows=projectSharedRows(earlier.report.rows,'Accountant','accounting',earlier.selection);
    const report=combineAudienceReports([valid,earlier]);
    assert.equal(money(report.summary,'Net book value · No VAT'),5000);
    assert.equal(money(report.summary,'Accumulated depreciation · No VAT'),1000);
    assert.equal(rowTarget(report.summary.find(r=>r.Action==='Check reporting date')).index,1);
    if(!view.includes('purchase')) assert.doesNotMatch(JSON.stringify(report),/2026-10-01|Oct|Acquisition|addition/i);
  }
});

test('status counts open searchable title lists without matching on the machine name',()=>{
  const {readFileSync}=require('node:fs'),ts=require('typescript'),React=require('react');
  const {renderToStaticMarkup}=require('react-dom/server');
  const {statusSummary}=load('lib/status-summary.ts');
  const output=ts.transpileModule(readFileSync('components/PartnerSummary.tsx','utf8'), {
    compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  const component={};
  new Function('require','exports',output)(name=>{
    if(name.endsWith('.css')) return {default:{}};
    if(name.endsWith('/useDialogPageSize')) return {useDialogPageSize:()=>({size:2,ref:()=>{}})};
    if(name.includes('/lib/')) return load('lib/'+name.split('/lib/')[1]+'.ts');
    return require(name);
  },component);
  const reviews=[
    {Section:'Items to review',Asset:'Tractor',Action:'Policy renewal',Date:'01 Jan 2027'},
    {Section:'Items to review',Asset:'Tractor',Action:'Review claims',Date:'—'},
  ];
  const assets=[{Section:'Asset list',Asset:'Tractor',Status:'Not insured'},{Section:'Asset list',Asset:'Tractor',Status:'Insured'}];
  const overview=['Upcoming renewals','Not insured'].map(Metric=>({Section:'Overview',Metric,Result:1}));
  const targets=new Map([
    [reviews[0],{assetId:'a',field:'Renewal',metric:'Upcoming renewals'}],
    [reviews[1],{assetId:'b',field:'Claims history',metric:'Claims requiring attention'}],
    [assets[0],{assetId:'b',metric:'Not insured'}],[assets[1],{assetId:'a'}],
  ]);
  const render=(section,filter='',remaining=reviews,shared=true)=>renderToStaticMarkup(React.createElement(component.default,{
    ...statusSummary('Insurer',[...overview,...remaining,...assets]),initialView:{section,filter,firstRow:0,scrollTop:0},
    targets:shared ? targets : undefined,onJump:shared ? ()=>{} : undefined,
  }));
  assert.match(render(''),/Not insured, 1 asset/);
  assert.doesNotMatch(render(''),/review|renewals|Policy|Tractor/i);
  assert.equal((render('All assets').match(/title="Tractor"/g)||[]).length,2);
  assert.equal((render('Insured').match(/title="Tractor"/g)||[]).length,1);
  assert.match(render('Insured','combine'),/No matching assets/);
  assert.doesNotMatch(render('Insured'),/Policy renewal|Review claims/);

});

test('the compact asset list keeps only the shared columns and formats zero and stored amounts',()=>{
  const {summaryDisplayColumns,summaryDisplayLines}=load('lib/summary-display.ts');
  const columns=summaryDisplayColumns('Accounting summary','Asset list',['Asset','Carrying amount','VAT basis']);
  assert.deepEqual(columns.map(c=>c.label),['Asset','Net book value']);
  const value=amount=>summaryDisplayLines({'Carrying amount':amount,'VAT basis':'No VAT'},columns[1].fields);
  assert.match(value('15500')[0].replace(/\s/g,''),/^R15500/);
  assert.match(value(0)[0],/^R\s*0/);
  assert.deepEqual(summaryDisplayLines({},columns[1].fields),['—']);
  const claims=summaryDisplayColumns('Insurance summary','Asset list',['Asset','Outstanding claims']);
  assert.deepEqual(claims.map(c=>c.label),['Asset','Outstanding claims']);
  assert.deepEqual(summaryDisplayLines({'Outstanding claims':0},claims[1].fields),['0']);
});

test('statuses distinguish unknown from private and never infer a write-off from zero',()=>{
  const {statusSummary}=load('lib/status-summary.ts');
  const {recordSummaryRows}=load('lib/partner-summary.ts');
  const row={Asset:'Tractor','Does depreciation apply?':'Yes','Fully depreciated?':'Yes','Carrying amount':0};
  const rows=recordSummaryRows('Accountant',[],[row,{...row,'Fully depreciated?':'No'},row],undefined,date,
    [{view:['books']},{view:['books']},{view:['identity']}]);
  const {groups}=statusSummary('Accountant',rows);
  const count=label=>groups.find(g=>g.label===label)?.rows.length ?? 0;
  assert.equal(count('Fully depreciated'),1);
  assert.equal(count('Being depreciated'),1);
  assert.equal(groups.some(g=>g.label==='Written off'),false);
  assert.equal(count('Unknown'),0);
  assert.equal(count('All assets'),3);
  const privateRows=[{Section:'Asset list',Asset:'Tractor'}];
  for(const audience of ['Insurer','Financier','Dealer','Accountant','Licence renewal partner']){
    assert.deepEqual(statusSummary(audience,privateRows).groups.map(g=>g.label),['All assets']);
  }
});

test('status amounts keep overlapping premiums separate and preserve recorded zero',()=>{
  const {statusSummary}=load('lib/status-summary.ts');
  const {groupLimitMetric,premiumMetric,premiumTotals}=load('lib/insurance-summary.ts');
  const rows=premiumTotals([groupLimitMetric({},90000),premiumMetric('policy','Farm','1200','Annual',false),
    premiumMetric('group','Fleet','75','Monthly',false)],[],()=>true);
  const {totals}=statusSummary('Insurer',rows);
  assert.deepEqual(totals.map(t=>t.value.replace(/\s|R/g,'').replace(',','.')).map(Number),[90000,100,75]);
  assert.equal(totals[1].note,'1 whole policy');
  const debt={Section:'Overview',Metric:'Total recorded debt excl. VAT',Result:'R 0'};
  assert.deepEqual(statusSummary('Financier',[...rows,debt]).totals.map(t=>t.value),['R 0']);
  assert.deepEqual(statusSummary('Financier',[{...debt,Result:'Not available'}]).totals,[]);
});
