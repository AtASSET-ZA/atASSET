const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const component = fs.readFileSync('components/AssetFilterDialog.tsx', 'utf8');
const helper = component.slice(component.indexOf('export function replaceFilterGroup'), component.indexOf('export default function'));
const compiled = ts.transpile(helper, { module: ts.ModuleKind.CommonJS });
const exportsObject = {};
new Function('exports', compiled)(exportsObject);
const { replaceFilterGroup } = exportsObject;
const insurance = [{ value: 'insured' }, { value: 'not-insured' }];
const finance = [{ value: 'financed' }, { value: 'not-financed' }];

test('group selections combine, replace only their own group, and clear independently', () => {
  const initial = ['mapped'];
  const selected = replaceFilterGroup(replaceFilterGroup(initial, insurance, 'insured'), finance, 'financed');
  assert.deepEqual(selected, ['mapped', 'insured', 'financed']);
  const changed = replaceFilterGroup(selected, insurance, 'not-insured');
  assert.deepEqual(changed, ['mapped', 'financed', 'not-insured']);
  assert.deepEqual(replaceFilterGroup(changed, finance, ''), ['mapped', 'not-insured']);
  assert.deepEqual(initial, ['mapped']);
});

const client = fs.readFileSync('app/asset-register/asset-register-client.tsx', 'utf8');
const typeSource = client.slice(client.indexOf('function registerTypeLabel('), client.indexOf('const ASSET_SORT_OPTIONS:'));
const filterSource = typeSource + client.slice(client.indexOf('function filterAssetsByRegisterFilter('), client.indexOf('function readBooleanFromSpecs('));
const filterJs = ts.transpile(filterSource, { target: ts.ScriptTarget.ES2020 });
const dependencies = {
  cleanReportText: text => text.trim(),
  assetFamilyLabel: asset => asset.family,
  withoutActiveFinance: require('./helpers/load-ts.cjs')('lib/asset-finance-status.ts').withoutActiveFinance,
  readInsuranceStatusChoice: (asset) => asset.insurance,
  readFinanceStatusChoice: (asset) => asset.finance,
  readLicenseStatusChoice: (asset) => asset.license,
  reportedLicenceStatus: require('./helpers/load-ts.cjs')('lib/licence-share-readiness.ts').reportedLicenceStatus,
  hasAssetMapCoordinates: (asset) => asset.mapped,
  isAim4priceValuedAsset: (asset) => asset.selectedMethod === 'aim4price',
  isLiveOnMarketplace: (asset) => asset.listed,
};
const filter = new Function(...Object.keys(dependencies), `${filterJs}; return filterAssetsByRegisterFilter;`)(...Object.values(dependencies));

test('combined predicates narrow the same list and keep unknown insurance separate from not insured', () => {
  const assets = [
    { id: 'a', insurance: 'yes', finance: 'yes', license: 'not_applicable' },
    { id: 'b', insurance: 'yes', finance: 'no', license: 'yes' },
    { id: 'c', insurance: 'no', finance: 'yes', license: 'no' },
    { id: 'd', insurance: '', finance: 'yes', license: '' },
  ];
  assert.deepEqual(['insured', 'financed'].reduce(filter, assets).map((asset) => asset.id), ['a']);
  assert.deepEqual(filter(assets, 'not-insured').map((asset) => asset.id), ['c']);
  assert.deepEqual(filter(assets, 'license-not-applicable').map((asset) => asset.id), ['a']);
  assert.equal(assets.length, 4);
});

test('assets without active finance include outright purchases and settled agreements', () => {
  const assets = ['yes','no','outright','paid','unknown','not_applicable'].map(finance => ({finance}));
  assert.deepEqual(filter(assets, 'not-financed').map(asset => asset.finance), ['no','outright','paid']);
});

test('register types and property subtypes are unique and limited to this register', () => {
  const group = new Function(...Object.keys(dependencies), `${filterJs}; return registerTypeGroup;`)(...Object.values(dependencies));
  const assets = [
    {family:'Tractor', insurance:'no'}, {family:' Tractor ', insurance:'yes'},
    {kind:'property',family:'Farm'}, {kind:'property',family:'Building'},
  ];
  assert.deepEqual(group(assets,false).options.map(option=>option.label), ['Property','Tractor']);
  assert.deepEqual(group(assets,true).options.map(option=>option.label), ['Building','Farm']);
  assert.deepEqual(['type:tractor','not-insured'].reduce(filter,assets), [assets[0]]);
  assert.deepEqual(['type:property','property:farm'].reduce(filter,assets), [assets[2]]);
  assert.deepEqual(group([],true).options, []);
});

test('the six status groups and all existing value sort orders remain available', () => {
  const controls = client.slice(client.indexOf('const ASSET_FILTER_GROUPS:'), client.indexOf('const LEAFLET_SCRIPT_ID'));
  for (const key of ['insured','not-insured','financed','not-financed','licensed','expired','license-not-applicable',
    'valued','not-valued','mapped','not-mapped','marketplace','not-listed',
    'all','highest-value','lowest-value','highest-replacement-price','lowest-replacement-price']) {
    assert.ok(controls.includes(`'${key}'`), `Missing option: ${key}`);
  }
});

test('manual values count and unlisted assets can be isolated', () => {
  const assets = [{value:35000,listed:false},{value:0,listed:true}];
  assert.deepEqual(['valued','not-listed'].reduce(filter,assets),[assets[0]]);
  assert.deepEqual(filter(assets,'not-valued'),[assets[1]]);
});

test('the licensed register filter excludes expired discs while keeping undated licensed assets', () => {
  const first = {kind:'vehicle', isLicensed:true, specsJson:{licenseRenewalDate:'2020-01-01'}};
  const second = {kind:'vehicle', isLicensed:true};
  assert.deepEqual(filter([first,second], 'licensed'),[second]);
  assert.deepEqual(filter([first,second], 'expired'),[first]);
});
