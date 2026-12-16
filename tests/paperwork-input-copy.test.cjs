const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {paperworkPlaceholder} = load('components/paperwork-input-copy.ts');
const {securitySummary} = load('lib/finance-guidance.ts');
const {insuranceTile} = load('components/insurance-paperwork-overview.ts');
const {licenceTile} = load('components/licence-paperwork-overview.ts');
const {accountingTile} = load('components/accounting-paperwork-overview.ts');
const required = 'Required to complete';
const context = {documents:0, queuedDocuments:0, draft:false, statusRecorded:true};

test('the pledge prompts follow the active security choices, including release', () => {
  const answers = {pledged:'Yes', securityPurpose:'Another loan or facility', securityAmountBasis:'Amount stated'};
  for (const [key,value] of [['securityPurposeOther','Loan A'],['securityAmount','15000']]) {
    assert.equal(securitySummary(answers).field,key);
    assert.equal(paperworkPlaceholder(key,answers),required);
    answers[key]=value;
  }
  assert.equal(securitySummary(answers).state,'complete');
  assert.equal(paperworkPlaceholder('facility',answers),'Optional');
  assert.equal(paperworkPlaceholder('securityAmount',{...answers,securityAmountBasis:'No separate amount stated'}),'Optional');
  assert.equal(paperworkPlaceholder('securityAmount',{...answers,pledged:'No'}),'Optional');
});

test('insurance prompts distinguish liability-only cover from mixed cover', () => {
  for (const cover of ['Third party only','Agricultural motor','Comprehensive motor','Machinery damage\nThird-party liability']) {
    const answers = {insuranceStatus:'Insured',cover,agriculturalMotorLevel:'Third party only'};
    const tile = insuranceTile('Valuation, excess & premium',answers,true,context);
    assert.equal(paperworkPlaceholder('liabilityLimit',answers),tile.state==='partial' ? required : 'Optional',cover);
  }
  assert.equal(paperworkPlaceholder('scheduledAmount'),'Optional'); // Asset valuation, outside paperwork.
  assert.equal(paperworkPlaceholder('scheduledAmount',{insuranceStatus:'Insured'}),required);
  for (const key of ['insuranceInsurerName','insurancePolicyNumber','insuredValueExVat'])
    assert.equal(paperworkPlaceholder(key),required,key);
  for (const key of ['assetGroupAmount','groupLimit','insuranceNote'])
    assert.equal(paperworkPlaceholder(key),'Optional',key);
});

test('licence details and accounting amounts follow their completion rules', () => {
  const answers = {engineNumber:'',registeredOwner:'',licenseRenewalDate:'2099-12-31'};
  for (const key of ['licenseRegistrationNumber','engineNumber','registeredOwner','titleholder','type']) {
    assert.equal(licenceTile('Licence details','yes',true,answers,context).field,key);
    assert.equal(paperworkPlaceholder(key,answers),required,key);
    answers[key]='Recorded';
  }
  assert.equal(paperworkPlaceholder('acquisitionCost'),required);
  for (const entry of [{},{bookDate:'2026-12-01'},{accumulated:'0'}]) {
    const tile=accountingTile('Value in your accounts',entry,context);
    assert.equal(paperworkPlaceholder('carrying',entry),tile.state==='partial' ? required : 'Optional');
  }
  assert.equal(paperworkPlaceholder('accumulated',{bookDate:'2026-12-01'}),'Optional');
  assert.equal(paperworkPlaceholder('supplier'),'Optional');
});
