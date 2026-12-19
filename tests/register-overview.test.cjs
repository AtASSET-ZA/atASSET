const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {registerOverview, overviewMetricLabel, insuredAmountNote} = load('lib/register-overview.ts');
const {assetCountsTowardRegisterTotal} = load('lib/asset-groups-shared.ts');

const tractor = {
  id:'first', title:'Tractor', kind:'equipment', value:500000, insured:true, cover:400000,
  replacement:550000, selectedMethod:'aim4price', valuationRunId:12,
  specsJson:{licenceStatus:'yes',licenceRenewalDate:'2026-12-16',valuationNeedsUpdate:true},
};
const attachment = {
  id:'second', title:'Tractor', kind:'equipment', value:50000, insured:true, cover:null,
  replacement:90000, selectedMethod:'manual', specsJson:{includeInRegisterTotal:false},
};
function overview(assets) {
  return registerOverview(assets, {
    counted: item => assetCountsTowardRegisterTotal(item,[]),
    replacement: item => item.replacement, insuredValue: item => item.cover,
    insured: item => item.insured, financed: item => item.financed,
    photos: item => Boolean(item.photo), documents: item => Boolean(item.document),
  }, '2026-12-17');
}

test('only actionable stale valuations appear in the register review list', () => {
  const assets = ['pending', 'retrying', 'current', 'failed', 'needs_details'].map(status => ({
    ...tractor, id:status, specsJson:{valuationNeedsUpdate:true, automaticValuationStatus:status},
  }));
  const {sections} = overview([...assets, tractor, {...tractor, id:'manual', selectedMethod:'manual'}]);
  assert.deepEqual(sections.valuation.rows.find(row => row.label === 'Valuation needs updating').assets.map(asset => asset.id),
    ['failed', 'needs_details', 'first']);
});

test('missing insured amounts never become market values, and insured counts remain accurate', () => {
  const {insured, sections} = overview([tractor,attachment,{...attachment,id:'other',insured:false,cover:300000}]);
  assert.equal(insured.assets.length,2);
  assert.equal(insured.amount,400000);
  assert.equal(insured.included,1);
  assert.equal(overviewMetricLabel(insured),'Assets insured (1 of 2 included)');
  assert.deepEqual(sections.status.rows.find(row => row.label === 'Insured amount missing').assets,[attachment]);
  assert.equal(overview([attachment]).insured.amount,null);
  assert.equal(overview([{...attachment,cover:0}]).insured.amount,0);
});

test('the licensed card, status row and licence breakdown use the same expiry date, inclusive of today', () => {
  const current = {...attachment,specsJson:{licenseStatus:'yes',licenseRenewalDate:'2026-12-17'}};
  const {licensed, sections} = overview([tractor,current]);
  assert.deepEqual(licensed.assets,[current]);
  assert.equal(sections.status.rows.find(row=>row.label==='Assets licensed').amount,50000);
  assert.deepEqual(sections.licences.rows.find(row => row.label === 'Expired').assets,[tractor]);
  assert.deepEqual(sections.licences.rows.find(row => row.label === 'Licensed').assets,[current]);
});

test('value, finance and replacement totals respect exclusions while each cover stays independent', () => {
  const assets = [{...tractor,financed:true},{...attachment,cover:45000,financed:true}];
  const {all, replacement, insured, financed, sections} = overview(assets);
  assert.equal(all.amount,500000);
  assert.equal(replacement.amount,550000);
  assert.equal(insured.amount,445000);
  assert.equal(financed.amount,500000);
  assert.equal(sections.values.rows.at(-1).label,'Value of financed assets');
  assert.deepEqual(sections.values.rows.at(-1).assets,assets);
  assert.deepEqual(sections.valuation.rows.at(-1).assets,[assets[0]]);
  assert.equal(overview([assets[1]]).all.included,0);
});

test('matching lists include the exact assets missing locations, photos and documents', () => {
  const good = {...tractor,lastKnownLat:-34,lastKnownLng:22,photo:true};
  const bad = {...attachment,lastKnownLat:null,lastKnownLng:null,document:true};
  const {sections} = overview([good,bad]);
  const matches = label => sections.supporting.rows.find(row=>row.label===label).assets;
  assert.deepEqual(matches('Assets mapped'),[good]);
  assert.deepEqual(matches('Location missing'),[bad]);
  assert.deepEqual(matches('Photos missing'),[bad]);
  assert.deepEqual(matches('Documents missing'),[good]);
  assert.deepEqual(sections.types.rows.find(row=>row.label==='Equipment').assets,[good,bad]);
});

test('selected and grouped owner PDFs keep independent cover and explicitly mark unavailable or partial amounts', () => {
  const money = amount => 'R ' + amount;
  const covered = {...attachment,cover:20000};
  assert.equal(insuredAmountNote(overview([tractor,covered]).insured,money),'R 420000 excl. VAT');
  assert.equal(insuredAmountNote(overview([tractor,attachment]).insured,money),'R 400000 excl. VAT · 1 of 2 included');
  assert.equal(insuredAmountNote(overview([attachment]).insured,money),'No insured amount recorded');
});

test('owner information pairs partition the selected assets and preserve duplicate titles',()=>{
  const {informationRows}=load('lib/register-overview.ts');
  const items=[{...tractor,serialNumber:'123',photo:true,document:true},attachment];
  const rows=informationRows(items,overview(items).sections.supporting.rows,a=>a.id==='second');
  assert.equal(rows.length,10);
  for(let i=0;i<rows.length;i+=2)assert.deepEqual([...rows[i].assets,...rows[i+1].assets].map(a=>a.id).sort(),['first','second']);
  assert.equal(rows.find(r=>r.label==='With usage').assets[0].id,'second');
  assert.equal(rows.find(r=>r.label==='With serial numbers').assets[0].id,'first');
});

test('paperwork status counts accept explicit N/A but do not infer answers from flags',()=>{
  const {coverageRows}=load('lib/owner-status-coverage.ts');
  const asset={...tractor,specsJson:{...tractor.specsJson,financeStatus:'paid',insuranceStatus:'not_applicable'}};
  const rows=coverageRows([asset,{...asset,id:'b'},{...tractor,id:'c',isFinanced:false,isInsured:false}],new Set([asset.id,'c']));
  assert.deepEqual(rows.slice(-2).map(r=>r.assets.map(item=>item.id)),[[asset.id],['b','c']]);
  assert.equal(coverageRows([asset]).length,2);
});

test('owner types reconcile with counted values while preserving excluded assets and partial prices',()=>{
  const {typeTable}=load('lib/asset-type-values.ts');
  const property={...tractor,id:'farm',kind:'property',value:1500000,replacement:null};
  const {typeValues,all,replacement}=overview([tractor,attachment,property]);
  assert.deepEqual(typeValues.rows.map(row=>[row.label,row.count,row.current,row.replacement,row.share]),
    [['Property',1,1500000,null,.75],['Equipment',2,500000,550000,.25]]);
  assert.equal(typeValues.total.current,all.amount);
  assert.equal(typeValues.total.replacement,replacement.amount);
  assert.equal(typeValues.total.count,3);
  const excl=typeTable(typeValues,false),incl=typeTable(typeValues,true);
  assert.equal(excl.total.current.coverage,'2 of 3 included');
  assert.equal(excl.total.replacement.coverage,'1 of 3 included');
  assert.equal(excl.rows[0].replacement.text,'—');
  assert.equal(excl.rows[0].share,incl.rows[0].share);
  assert.equal(incl.total.current.text.replace(/\D/g,''),'2300000');
  assert.equal(incl.rows[1].replacement.text.replace(/\D/g,''),'632500');
  const filtered=typeTable(overview([property]).typeValues,false);
  assert.equal(filtered.rows.length,1);
  assert.equal(filtered.rows[0].share.replace(/\s/g,''),'100%');
});

test('zero register value has no percentage, and zero amounts remain distinguishable from missing values',()=>{
  const {typeTable}=load('lib/asset-type-values.ts');
  const zero=typeTable(overview([{...tractor,value:0,replacement:0}]).typeValues,true);
  assert.equal(zero.total.share,'—');
  assert.equal(zero.total.current.text.replace(/\D/g,''),'0');
  assert.equal(zero.total.replacement.text.replace(/\D/g,''),'0');
  assert.equal(typeTable(overview([attachment]).typeValues,true).total.current.text,'—');
});
