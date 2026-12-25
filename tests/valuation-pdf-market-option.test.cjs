const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const source=fs.readFileSync('app/api/valuation/report/route.ts','utf8');
const compiled=ts.transpileModule(source+'\nexport { renderValuationReportHtml, normalizePayload };',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
function loadReportModule(js, imports = {}) {
 const module = {exports:{}};
 new Function('require','module','exports',js)(name => imports[name] ?? {REPORT_THEME_CSS:''}, module, module.exports);
 return module;
}
function loadLibrary(name, imports) {
 const file = fs.readFileSync('lib/'+name+'.ts','utf8');
 return loadReportModule(ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,imports).exports;
}
const vat = loadLibrary('pricing-vat');
const mod = loadReportModule(compiled, {'../../../../lib/pricing-vat':vat});
const {appendEstimateBreakdownHtml} = loadLibrary('estimate-breakdown-report', {'./pricing-vat':vat});
const base={heroTitle:'Test tractor',fileName:'estimate.pdf',logoUrl:'',generatedLabel:'25 October 2026',assetBadge:'Tractor',heroMeta:'2021',selectedValue:'R 180 000',assetDetailRows:[{label:'Replacement Value',value:'R 350 000'}],clientRows:[],recordRows:[],saleabilityRows:[{label:'Realistic Market Value',value:'R 150 000'}]};
test('opting out removes the entire market section and explanation but keeps base values',()=>{
 const html=mod.exports.renderValuationReportHtml({...base,includeMarketValue:false});
 assert.doesNotMatch(html,/<h2>Realistic Market Value<\/h2>|Neither value guarantees a sale|Market value not calculated/);
 assert.match(html,/R 180 000/);assert.match(html,/R 350 000/);
});
test('opting in includes the assessed amount and selling circumstances explanation',()=>{
 const html=mod.exports.renderValuationReportHtml({...base,includeMarketValue:true});
 assert.match(html,/<h2>Realistic Market Value<\/h2>/);assert.match(html,/R 150 000/);assert.match(html,/Neither value guarantees a sale/);
});
test('normalization preserves explicit omission and older report requests remain compatible',()=>{
 const request={selectedValueExVat:180000,saleabilityRows:base.saleabilityRows};
 assert.equal(mod.exports.normalizePayload({...request,includeMarketValue:false},'').includeMarketValue,false);
 assert.equal(mod.exports.normalizePayload({...request,includeMarketValue:true},'').includeMarketValue,true);
 assert.equal(mod.exports.normalizePayload(request,'').includeMarketValue,true);
});
const client=fs.readFileSync('app/valuation/valuation-client.tsx','utf8');
const download=client.slice(client.indexOf('  async function downloadValuationPdf('),client.indexOf('  function buildDefaultMarketplaceDraft()'));
test('download refuses an outdated market assessment before preparing a PDF',async()=>{
 const resultState={};let message='';
 const js=ts.transpileModule(download,{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
 const run=new Function('resultState','completedMarketAssessment','headlineValue','setPdfError',js+';return downloadValuationPdf;')(resultState,{result:{},value:180000},180000,value=>message=value);
 await run(true);assert.match(message,/Update the market value/);
});

test('Basic VAT selection changes printed amounts without changing the verified calculation', () => {
 const request = {machineTitle:'Ford Ranger', selectedValueExVat:384000, replacementPriceExVat:600000};
 const report = {title:request.machineTitle, total:384000, notes:['Extra: R 1000.00 replacement'],
   rows:[{label:'Depreciation', percent:-36, change:-216000, value:384000}]};
 const original = JSON.stringify(report);
 for (const included of [true, false]) {
   const payload = mod.exports.normalizePayload({...request, vatIncluded:included}, '');
   const html = appendEstimateBreakdownHtml(mod.exports.renderValuationReportHtml(payload), report, true, payload.vatIncluded);
   const compact = html.replace(/\s/g,'');
   for (const amount of included ? ['441600','690000','-R248400','R1150'] : ['384000','600000','-R216000','R1000']) {
     assert.ok(compact.includes(amount), amount);
   }
   assert.ok(html.includes(included ? 'VAT included' : 'VAT excluded'));
   assert.ok(html.includes(included ? 'All amounts include VAT' : 'All amounts exclude VAT'));
   assert.equal(JSON.stringify(report), original);
 }
});
