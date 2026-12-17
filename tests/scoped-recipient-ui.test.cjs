const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const load = require('./helpers/load-ts.cjs');
const {insuranceCard} = load('lib/shared-insurance-card.ts');
const {sharedFactEditor,sharedReviewEditor} = load('lib/shared-fact-editor.ts');
const {selectedAssetLinkGrant} = load('lib/asset-link-access.ts');

// Exercise the card menus without mounting any of the dialogs they launch.
const libraries = new Map();
function component(file) {
  const output = ts.transpileModule(fs.readFileSync('components/'+file+'.tsx','utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},
  }).outputText;
  const exports = {};
  new Function('require','exports',output)(name=>{
    if(name==='next/navigation') return {useRouter:()=>({})};
    if(!name.startsWith('.')) return require(name);
    if(name.endsWith('.css')) return {default:{}};
    if(name.endsWith('/ManageActionGrid')) return {default:({children})=>children};
    if(name.endsWith('/AccountantAssetFacts')) return {DisclosureHeading:()=>null};
    if(name.includes('/lib/')) {
      const path='lib/'+name.split('/lib/')[1]+'.ts';
      if(!libraries.has(path)) libraries.set(path,load(path));
      return libraries.get(path);
    }
    return {default:()=>null};
  },exports);
  return exports.default;
}
const Register = component('SharedAudienceRegister');
const Actions = component('RoleAssetActions');
const InsuranceFacts = component('leads/InsuranceAssetFacts');
const DealerFacts = component('leads/SharedAssetFacts');
function specialist(audience,row,view,update=[]) {
  const {roleActions,permissionSelection} = selectedAssetLinkGrant(audience,update.length?'allow-updating':'view-only',{view,update});
  const cards = Register({report:{audience,rows:[{Asset:'Tractor',...row}]},ids:['1'],photos:[['private.jpg']],actions:roleActions,
    readOnly:!update.length,permissionSelection,canDownload:true});
  const card=cards.props.audienceCards[0];
  const menu=renderToStaticMarkup(React.createElement(Actions,{audience,actions:card.actions,permissionSelection,insurance:card.insurance,
    licenceStatus:row.Status,accountingRow:card.accounting?.row}));
  return {menu,card,asset:cards.props.share.assets[0],permissionSelection};
}

test('legacy insurance cover actions never introduce a claim control',()=>{
  const cards=Register({report:{audience:'Insurer',rows:[{Asset:'Tractor',Status:'Insured'}]},
    ids:['1'],photos:[[]],actions:['cover'],canDownload:true});
  const card=cards.props.audienceCards[0];
  assert.ok(card.actions.includes('cover'));
  assert.ok(!card.actions.includes('claims'));
});

test('viewing insurance amounts alone does not create policy prompts or claim actions',()=>{
  const row={'Sum insured as recorded':115000,'Scheduled amount VAT basis':'Including VAT'};
  const {card,menu,permissionSelection,asset}=specialist('Insurer',row,['insured']);
  assert.deepEqual(asset.photoUrls,[]);
  assert.deepEqual(card.actions,[]);
  assert.equal(card.insurance.status,'');
  assert.equal(card.insurance.price(false),'R 100 000 · Excl. VAT');
  assert.equal(card.insurance.prompts.length,0);
  const html=renderToStaticMarkup(React.createElement(InsuranceFacts,{model:card.insurance,values:row,permissionSelection}));
  assert.match(html,/Sum insured/);
  assert.doesNotMatch(html+menu,/Not recorded|Policy number|Renewal|Insurer|Claims history|<button/);
  const group=insuranceCard({'Sum insured as recorded':'Group cover','This asset’s share':1500},'',permissionSelection);
  assert.equal(group.grouped,true);
  assert.equal(group.label,'Asset allocation');
});

test('the insurer can edit a premium without policy, claims or value controls',()=>{
  const {menu,card,permissionSelection}=specialist('Insurer',{'Premium for this asset':25},['premiums','claims'],['premiums']);
  assert.match(menu,/Asset premium/);
  assert.match(menu,/View insurance claims/);
  assert.doesNotMatch(menu,/View and update claims|Policy details|Insurance status|Sum insured|Update serial|Owner/);
  const edit=label=>sharedFactEditor('Insurer',label,card.actions,'',permissionSelection);
  assert.equal(edit('Premium for this asset').paperworkKey,'assetPremium');
  assert.equal(edit('Policy'),undefined);
  assert.equal(edit('Sum insured as recorded'),undefined);
  assert.equal(edit('Owner'),undefined);
  assert.match(specialist('Insurer',{},['claims'],['claims']).menu,/View and update claims/);
});

test('balance-only and registration-only links omit withheld status and retain permitted editors',()=>{
  const finance=specialist('Financier',{'Outstanding balance excl. VAT':0},['balance'],['balance']);
  assert.equal(finance.card.finance.headline,'Outstanding balance excl. VAT');
  assert.equal(finance.card.finance.status,'');
  assert.equal(finance.card.gap,undefined);
  assert.match(finance.menu,/Outstanding balance/);
  assert.doesNotMatch(finance.menu,/Reports|Agreement|Finance status|Security/);
  const licence=specialist('Licence renewal partner',{Registration:'CA123'},['registration'],['registration']);
  assert.equal(licence.card.summary,'CA123');
  assert.match(licence.menu,/Licence details/);
  assert.doesNotMatch(licence.menu,/Owner|Licence status|Expiry|Notes/);
  const edit=label=>sharedFactEditor('Licence renewal partner',label,licence.card.actions,'',licence.permissionSelection);
  assert.equal(edit('Owner'),undefined);
  assert.equal(edit('Expiry'),undefined);
  assert.equal(edit('Engine number').action,'engineNumber');
  assert.equal(edit('Registration').paperworkKey,'licenseRegistrationNumber');
});

test('purchase and classification share an API action but display different editing choices',()=>{
  const {menu,card,permissionSelection}=specialist('Accountant',{},['classification','purchase'],['purchase']);
  assert.match(menu,/Acquisition details/);
  assert.doesNotMatch(menu,/Asset status|Notes|Owner|Depreciation setup/);
  assert.equal(sharedFactEditor('Accountant','Accounting treatment',card.actions,'',permissionSelection),undefined);
  assert.equal(sharedFactEditor('Accountant','Acquisition date',card.actions,'',permissionSelection).action,'accountingDetails');
});

test('dealer usage alone displays no serial, location or price placeholders',()=>{
  const html=renderToStaticMarkup(React.createElement(DealerFacts,{
    dealer:{facts:{}},assetTitle:'Tractor',usage:'120 hours',condition:'Good',serial:'',replacementPrice:null,
    endpoint:'/api/asset-share-links/token/assets/1',statuses:{location:'No'},permissionSelection:{view:['usage'],update:[]},
  }));
  assert.match(html,/120 hours/);
  assert.match(html,/Good/);
  assert.doesNotMatch(html,/Serial|Not saved|Mapped|Replacement|Edit /);
});

test('accountants see an optional blank value and a reminder only for shared drafts',()=>{
  const blank={'Carrying amount':'Not available'};
  const draft={...blank,'Book figure status':'Draft','Draft carrying amount':'360'};
  for(const update of [[],['books']]){
    const {card}=specialist('Accountant',blank,['books'],update);
    assert.equal(card.value,'Not added');
    assert.equal(card.valueLabel,'Net book value · Optional');
    assert.equal(card.accounting.bookReminder,undefined);
    assert.equal(card.actions.includes('bookFigures'),update.length>0);
    const pending=specialist('Accountant',draft,['books'],update).card;
    assert.equal(pending.valueLabel,'Draft net book value');
    assert.equal(pending.accounting.bookReminder,'Draft available');
    const confirmed=specialist('Accountant',{'Carrying amount':0},['books'],update).card;
    assert.equal(confirmed.value,'R 0');
    assert.equal(confirmed.accounting.bookReminder,undefined);
  }
  for(const [row,view] of [
    [{},['classification']],
    [{'Accounting treatment':'Expensed'},['classification','books']],
    [{...draft,'Disposal status':'Disposed'},['disposal','books']],
  ]) assert.equal(specialist('Accountant',row,view).card.accounting.bookReminder,undefined);
});

test('review shortcuts respect current insurance grants, listing and claim visibility',()=>{
  const resolve=(row,label,view,update=[])=>{
    const {card,permissionSelection}=specialist('Insurer',row,view,update);
    return sharedReviewEditor('Insurer',label,card,permissionSelection,!update.length);
  };
  const row={Status:'Insured','How is it listed?':'Individually'};
  assert.equal(resolve(row,'Renewal',['policy']),undefined);
  assert.equal(resolve(row,'Policy',['policy','insured'],['insured']),undefined);
  assert.equal(resolve(row,'Renewal',['policy'],['policy']).paperworkKey,'insuranceRenewalDate');
  assert.equal(resolve(row,'Sum insured as recorded',['policy','insured'],['insured']).paperworkKey,'scheduledAmount');
  assert.equal(resolve({...row,'How is it listed?':'Under a group'},'Sum insured as recorded',['policy','insured'],['insured']),undefined);
  assert.equal(resolve(row,'Claims history',['policy'],['policy']),undefined);
  for(const update of [[],['claims']])assert.deepEqual(resolve(row,'Claims history',['claims'],update),{action:'claims'});
});

test('review shortcuts keep individual payments and statements separate from shared facilities',()=>{
  const resolve=(row,label)=>{
    const grants=['agreement','balance'];
    const {card,permissionSelection}=specialist('Financier',row,grants,grants);
    return sharedReviewEditor('Financier',label,card,permissionSelection);
  };
  const row={Status:'Financed','Outstanding balance excl. VAT':5000};
  assert.equal(resolve(row,'Next payment due').paperworkKey,'nextPayment');
  assert.equal(resolve(row,'Balance as at').action,'statement');
  assert.equal(resolve(row,'Settlement quote expiry'),undefined);
  const grouped={...row,'Finance type':'Shared facility'};
  for(const label of ['Next payment due','Balloon excl. VAT','Balance as at'])assert.equal(resolve(grouped,label),undefined);
  assert.equal(resolve(grouped,'Agreement end date').paperworkKey,'agreementEnd');
});

test('accounting review shortcuts open a single permitted topic and leave other categories read-only',()=>{
  const row={'Carrying amount':'Not available','Still in use?':'Yes'};
  const grants=['purchase','books','classification','disposal'];
  const resolve=(label,update=grants,details=row)=>{
    const {card,permissionSelection}=specialist('Accountant',details,grants,update);
    return sharedReviewEditor('Accountant',label,card,permissionSelection);
  };
  for(const [label,accountingTopic] of Object.entries({'Carrying amount':'Value in your accounts','Book figure date':'Value in your accounts',
    'Acquisition date':'Acquisition details','Still in use?':'Asset status'})){
    const paperworkKey={'Carrying amount':'carrying','Book figure date':'bookDate','Acquisition date':'acquisitionDate','Still in use?':'inUse'}[label];
    assert.deepEqual(resolve(label),{action:'accountingPaperwork',accountingTopic,paperworkKey,fromSummary:true});
  }
  assert.equal(resolve('Disposal date'),undefined);
  for (const details of [{'Disposal status':'Disposed'},{'Disposal date':'2026-03-14'}]) {
    assert.equal(resolve('Disposal date',['disposal'],details).accountingTopic,'Disposal details');
  }
  assert.equal(resolve('Acquisition date',['books']),undefined);
  assert.equal(resolve('Carrying amount',['purchase']),undefined);
});
