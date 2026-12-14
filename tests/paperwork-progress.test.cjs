const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {paperworkProgress} = load('lib/paperwork-progress.ts');
const {insuranceTile} = load('components/insurance-paperwork-overview.ts');
const {licenceTile} = load('components/licence-paperwork-overview.ts');

test('individual insurance moves from policy details to sum insured after save', () => {
  const titles = ['Insurance status','Policy schedule','Policy details','Sum insured','Cover terms','Notes','Documents'];
  const answers = {insuranceStatus:'Insured',listing:'Individually',cover:'Comprehensive motor',insuranceNote:'Saved note'};
  const context = {statusRecorded:true,documents:1,queuedDocuments:0};
  const progress = () => paperworkProgress(titles.map(title=>insuranceTile(title,answers,true,context)));
  assert.equal(progress().percent,50);
  assert.equal(progress().next.title,'Policy details');
  Object.assign(answers,{insuranceInsurerName:'Example',insurancePolicyNumber:'123',insuranceRenewalDate:'2099-01-01'});
  assert.equal(progress().percent,75);
  assert.equal(progress().next.title,'Sum insured');
  Object.assign(answers,{scheduledAmount:'200000',vatBasis:'Including VAT'});
  assert.equal(progress().percent,100);
  assert.equal(progress().next,undefined);
});

test('licence details prompt for a new record and advance once recorded', () => {
  const context = {documents:0,queuedDocuments:0,draft:false};
  const progress = answers=>paperworkProgress(['Licence status','Licence details','Notes','Documents']
    .map(title=>licenceTile(title,'yes',true,answers,context)));
  assert.equal(progress({}).next.title,'Licence details');
  assert.equal(progress({}).percent,50);
  const a={engineNumber:'',registeredOwner:''};
  for (const [key,value] of Object.entries({licenseRegistrationNumber:'CAW 001',licenseRenewalDate:'2099-01-01',engineNumber:'123',registeredOwner:'Farm',titleholder:'Bank',type:'Code 10'})) {
    assert.equal(progress(a).next.field,key);
    a[key]=value;
  }
  assert.equal(progress(a).percent,100);
  const status='deregistered';
  const answers={...a,licenseRenewalDate:'',titleholder:'',titleholderSameAsOwner:'Yes'};
  delete answers.engineNumber;
  assert.equal(licenceTile('Licence details',status,true,answers,context).state,'complete');
  assert.equal(licenceTile('Licence details',status,true,{...answers,type:''},context).field,'type');
  assert.equal(progress({...a,licenseRegistrationNumber:'',licenseRenewalDate:'2000-01-01'}).next.field,'licenseRenewalDate');
});

test('unlicensed paperwork has no registration task or completion penalty',()=>{
  const {licenceHasDetails}=load('lib/licence-share-readiness.ts');
  const {draftGuidance}=load('components/paperworkDraftGuidance.ts');
  assert.equal(licenceHasDetails('no'),false);
  assert.equal(draftGuidance('license',{licenseStatus:'no'}).state,'complete');
  for (const draft of [false,true]) {
    const tiles=['Licence status','Notes','Documents'].map(title=>licenceTile(title,'no',true,{},{documents:0,queuedDocuments:0,draft}));
    assert.equal(paperworkProgress(tiles).percent,100);
    assert.equal(paperworkProgress(tiles).next,undefined);
  }
});

test('empty licence notes and documents use the optional card style', () => {
  const context = {documents:0,queuedDocuments:0,draft:false};
  const note = licenseNote => licenceTile('Notes','yes',true,{licenseNote},context);
  const documents = (count,queued) => licenceTile('Documents','yes',true,{},{...context,documents:count,queuedDocuments:queued});
  assert.equal(note('  ').state,'optional');
  assert.equal(note('Disc checked').state,'complete');
  assert.equal(documents(0,0).state,'optional');
  assert.equal(documents(0,1).state,'partial');
  assert.equal(documents(1,0).state,'complete');
});

const {accountingReview,financeReview,insuranceReview,licenceReview}=load('lib/paperwork-review.ts');
const {straightLineEstimate}=load('lib/straight-line-estimate.ts');
const {validateAnswers,visibleQuestion,paperworkFields,actionFields}=load('lib/register-paperwork.ts');
const day='2026-12-12';
test('review wins over incomplete without changing recorded progress',()=>{
  const tiles=[{title:'Details',state:'partial'},{title:'Terms',state:'complete',review:'Check dates'},
    {title:'Documents',state:'partial'},{title:'Other',state:'optional'}];
  assert.equal(paperworkProgress(tiles).percent,50);
  assert.equal(paperworkProgress(tiles).next.title,'Terms');
  delete tiles[1].review;
  assert.equal(paperworkProgress(tiles).next.title,'Details');
  tiles[0].state='complete';
  assert.equal(paperworkProgress(tiles).next,undefined);
});
test('an earlier depreciation start needs confirmation and an impossible residual suppresses estimates',()=>{
  const a={start:'2025-01-01',acquisitionDate:'2026-01-01',acquisitionCost:'1200000',life:'8',residual:'100000',residualVat:'No VAT',vatBasis:'Excluding VAT'};
  assert.match(straightLineEstimate(a,a.acquisitionDate).message,/before acquisition/);
  Object.assign(a,validateAnswers('accounting',{earlyStartConfirmed:'Confirmed by accountant'}));
  assert.equal(straightLineEstimate(a,a.acquisitionDate).accumulated,'137876.71');
  assert.equal(accountingReview('Depreciation terms',{...a,residual:'1300000',residualVat:'Including VAT'}),undefined);
  assert.equal(accountingReview('Disposal details',{...a,disposition:'Disposed',disposalDate:'2024-01-01'}).field,'disposalDate');
});
test('dated reviews use the supplied day and distinguish overdue release from missing information',()=>{
  assert.equal(financeReview('Security',{pledged:'Yes',released:'2026-12-11'},day).field,'released');
  assert.equal(financeReview('Security',{pledged:'Yes',released:'2027-01-01'},day),undefined);
  assert.equal(financeReview('Agreement terms',{agreementStart:day,agreementEnd:'2025-01-01'}).field,'agreementEnd');
  assert.equal(insuranceReview('Policy details',{insuranceRenewalDate:day,insuranceStartDate:'2027-01-01'},day).field,'insuranceRenewalDate');
  assert.equal(insuranceReview('Group cover',{assetGroupAmount:'100',groupLimit:'90'}).field,'assetGroupAmount');
  assert.equal(licenceReview('Licence details','expired',{licenseRenewalDate:day},day).field,'licenseRenewalDate');
  assert.equal(licenceReview('Licence details','yes',{licenseRenewalDate:'2020-01-01',renewalPending:'Awaiting disc'},day).field,'licenseRenewalDate');
});
test('unregistered and grouped assets can be completed in stages without invented numbers',()=>{
  const ctx={documents:0,queuedDocuments:0};
  assert.equal(licenceTile('Licence status','no',true,{},ctx).state,'complete');
  assert.equal(licenceTile('Licence status','deregistration_pending',true,{},ctx).state,'partial');
  assert.equal(licenceTile('Deregistration details','deregistered',true,{deregistrationDate:'2020-01-01'},ctx).state,'complete');
  assert.throws(()=>validateAnswers('license',{licenseStatus:'Deregistration pending'}),/valid Licence status/);
  assert.throws(()=>validateAnswers('license',{firstApplication:'Yes'}),/Invalid paperwork field/);
  const a={insuranceStatus:'Insured',listing:'Under a group',groupPremium:'10'};
  assert.equal(insuranceTile('Group cover',a,true,ctx).state,'partial');
  Object.assign(a,validateAnswers('insurance',{groupAllocation:'No individual allocation'}));
  assert.equal(insuranceTile('Group cover',a,true,ctx).state,'complete');
  const field=paperworkFields.insurance.flat().find(f=>f.key==='groupAllocation');
  assert.equal(visibleQuestion(field,a),true);
  assert.equal(visibleQuestion(field,{...a,listing:'Individually'}),false);
  assert.ok(actionFields('insurance','cover').includes('groupAllocation'));
  assert.ok(!actionFields('finance','security').includes('groupAllocation'));
  assert.equal(insuranceTile('Policy details',{insuranceInsurerName:'Test',insurancePolicyNumber:'123'},true,ctx).state,'partial');
});

test('inconsistent repayment terms and incomplete balloons suppress projections without blocking drafts',()=>{
  const {estimateBalance,calculatedInstalment,scheduleIssue}=load('lib/finance-repayments.ts');
  const base={original:'12000',start:'2025-12-01',end:'2026-12-01',term:'12',rate:'0',balloon:'',balloonDate:'',
    revolving:false,frequency:'Monthly',instalment:'1000',due:'2026-01-01',dated:[],description:''};
  for (const plan of [{...base,term:'24'},{...base,balloonDate:'2026-12-01'}]) {
    assert.equal(scheduleIssue(plan),'');
    assert.equal(calculatedInstalment(plan),'');
    assert.ok(estimateBalance({plan,statement:{day:'',amount:''},firstDueConfirmed:true},'2026-02-01').issue);
  }
});

test('settlement can be entered in stages and must fall between agreement start and today inclusive',()=>{
  const {settlementDateIssue}=load('lib/finance-repayments.ts');
  const today='2026-12-13';
  assert.equal(settlementDateIssue('',today,today),'');
  assert.equal(settlementDateIssue(today,undefined,today),'');
  assert.equal(settlementDateIssue(today,today,today),'');
  assert.match(settlementDateIssue('2026-02-30',undefined,today),/valid/);
  assert.match(financeReview('Settlement',{settled:'2026-12-14'},today).review,/future/);
  assert.match(financeReview('Agreement details',{settled:'2026-12-12',agreementStart:today},today).review,/predates/);
});

test('a conflicting finance section cannot count as complete and gets first priority',()=>{
  const ts=require('typescript');
  const source=require('node:fs').readFileSync('components/FinancePaperworkOverview.tsx','utf8');
  const overview={};
  const compilerOptions={module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022};
  new Function('require','exports',ts.transpileModule(source,{compilerOptions}).outputText)(
    name=>name.startsWith('../lib/') ? load(name.slice(3)+'.ts') : {},overview);
  const draft={financeStatus:'paid',financeType:'asset_specific',financierName:'Bank',financeReferenceNumber:'123'};
  function progress(settled,pledged='No') {
    const answers={agreementStart:'2025-01-01',settled,pledged};
    return paperworkProgress(['Finance status','Agreement details','Security'].map(title=>({
      title,...overview.financeSectionSummary(title,draft,'paid',answers,{savedDraft:draft,statusRecorded:true})
    })));
  }
  for (const date of ['2099-01-01','2024-12-31']) {
    assert.equal(progress(date).percent,67);
    assert.equal(progress(date,'').next.field,'settled');
  }
  assert.equal(progress('2025-01-01').percent,100);
});

test('shared finance prioritises visible conflicts, conditional security and alternative term dates',()=>{
  const {sharedFinanceSummary:summary}=load('lib/finance-guidance.ts');
  const {actionFields}=load('lib/register-paperwork.ts');
  const security=actionFields('finance','security');
  const pledge={pledged:'Yes',securityPurpose:'Another loan or facility',securityAmountBasis:'Amount stated'};
  const check=(changes={},keys=security)=>summary('Security',{...pledge,...changes},keys);
  assert.equal(check().field,'securityPurposeOther');
  pledge.securityPurposeOther='Farm loan';
  assert.equal(check().field,'securityAmount');
  assert.equal(check({securityAmountBasis:'Unknown'}).state,'deferred');
  assert.equal(check({securityAmountBasis:'No separate amount stated'}).state,'complete');
  assert.equal(check({securityAmount:'15000'}).state,'complete');
  assert.equal(check({},security.filter(key=>!key.startsWith('securityAmount'))).state,'complete');
  assert.equal(check({released:'2020-01-01'},[...security,'released']).field,'released');
  assert.equal(check({pledged:'No'}).state,'complete');
  const terms=actionFields('finance','agreementTerms');
  const agreement={financeOriginalAmountExVat:'4000',financeInterestRatePercent:'0',agreementStart:'2025-01-01',financeTermMonths:'24'};
  assert.equal(summary('Agreement terms',agreement,terms).state,'complete');
  assert.equal(summary('Agreement terms',{...agreement,agreementStart:''},terms).field,'agreementStart');
  assert.equal(summary('Agreement terms',{...agreement,agreementEnd:'2024-01-01'},terms).field,'agreementEnd');
  assert.equal(summary('Agreement details',{financierName:'Bank'},actionFields('finance','agreementDetails')).state,'complete');
});

test('insurance reviews keep progress below 100% until the issue is resolved',()=>{
  const a={insuranceStatus:'Insured',listing:'Under a group',cover:'Theft',insuranceInsurerName:'Example',insurancePolicyNumber:'123',group:'Fleet',vatBasis:'Including VAT',groupLimit:'5000',assetGroupAmount:'5000',insuranceStartDate:'2027-01-01',insuranceRenewalDate:'2099-01-01'};
  const score=patch=>paperworkProgress(['Insurance status','Policy details','Policy schedule','Group cover'].map(t=>insuranceTile(t,{...a,...patch},true,{})));
  assert.equal(score({}).percent,100);
  for (const patch of [{insuranceRenewalDate:'2026-12-31'},{insuranceStartDate:'2020-01-01',insuranceRenewalDate:'2021-01-01'},{assetGroupAmount:'5001'}]) {
    const progress=score(patch);
    assert.equal(progress.percent,75);
    assert.ok(progress.next.review);
  }
  assert.equal(score({assetGroupAmount:'',groupAllocation:'To confirm'}).percent,75);
  assert.equal(score({assetGroupAmount:'',groupAllocation:'No individual allocation'}).percent,100);
  const {insuranceChangeIssue}=load('lib/insurance-validation.ts');
  const old={...a,assetGroupAmount:'5001',insuranceRenewalDate:'2020-02-02'};
  assert.equal(insuranceChangeIssue(old,{...old,insuranceNote:'Keep for later'}),'');
});

test('accounting reviews dates and refuses zero rates or usage while allowing a partial record',()=>{
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const a={treatment:'Fixed asset',depreciates:'Yes',start:'2026-01-08',available:'2025-01-01',acquisitionDate:'2026-01-08'};
  assert.equal(accountingReview('Depreciation setup',a).field,'available');
  for (const depreciates of ['No','Unknown','Not started yet']) {
    assert.equal(accountingReview('Depreciation setup',{...a,depreciates}),undefined);
  }
  for(const [method,key] of [['Diminishing balance','depreciationRate'],['Units of production','estimatedUnits']]) {
    assert.throws(()=>validateAnswers('accounting',{[key]:'0.00'}),/greater than zero/);
    assert.equal(validateAnswers('accounting',{[key]:''})[key],'');
    assert.equal(accountingTile('Depreciation terms',{...a,method,[key]:'0',unitName:'hours'},{}).state,'partial');
  }
});

test('diminishing balance compounds by service year, prorates and respects the residual floor',()=>{
  const {bookEstimate}=load('lib/straight-line-estimate.ts');
  const a={acquisitionCost:'100000',vatBasis:'No VAT',method:'Diminishing balance',depreciationRate:'20',start:'2024-01-01',residual:'60000',residualVat:'No VAT'};
  assert.equal(bookEstimate(a,'2024-07-01').carrying,'90000.00');
  assert.equal(bookEstimate(a,'2025-12-31').carrying,'64000.00');
  assert.equal(bookEstimate(a,'2026-12-31').accumulated,'40000.00');
  assert.match(bookEstimate({...a,depreciationRate:'0'},'2026-12-31').message,/annual rate/);
});

test('replacement gaps match between owner and shared insurance without assuming undisclosed values',()=>{
  const {insuranceCard}=load('lib/shared-insurance-card.ts');
  const a={insuranceStatus:'Insured',listing:'Individually',basis:'Replacement value',scheduledAmount:'115000',vatBasis:'Including VAT'};
  const tile=insuranceTile('Sum insured',a,true,{replacementPriceExVat:130000});
  assert.match(tile.review,/30\s000 below/);
  assert.equal(insuranceTile('Sum insured',a,true,{}).review,undefined);
  const row={Status:'Insured','How is it listed?':a.listing,'Valuation basis':a.basis,'Scheduled amount VAT basis':a.vatBasis,'Individual sum insured excl. VAT':100000,'Replacement value excl. VAT':130000};
  assert.ok(insuranceCard(row).prompts.some(p=>p.label===tile.review));
  assert.ok(!insuranceCard({...row,'Cover terms · Fire':'Specific limit'}).prompts.some(p=>p.label===tile.review));
});

test('licence alerts advance only at the next reminder stage after dismissal',()=>{
  const {buildAssetLicenseRenewalAlert:alert}=load('lib/asset-license-renewal.ts',{'./db':{},'./asset-registers':{}});
  const expiry='2026-11-01',asset={id:'a',kind:'vehicle',isLicensed:true,specsJson:{licenseRenewalDate:expiry}};
  const before=n=>new Date(Date.parse(expiry)-n*86400000).toISOString().slice(0,10);
  assert.equal(alert(asset,null,before(61)),null);
  const ids=new Set();
  for(const n of [60,30,14,7,0]) {
    ids.add(alert(asset,expiry,before(n),before(n+1)).id);
    assert.equal(alert(asset,expiry,before(n-1),before(n)),null);
  }
  assert.equal(ids.size,5);
  const {licenceDuplicates}=load('lib/licence-share-readiness.ts');
  assert.deepEqual(licenceDuplicates([{registration:'CA 12-3'},{registration:'ca123',serial:'a-12'},{serial:'A12'},{}]),
    ['registration number','registration number and serial / VIN','serial / VIN','']);
});

test('finance separates accrued interest and counts only future scheduled instalments',()=>{
  const {remainingInstalments,estimateBalance,projectionIssue}=load('lib/finance-repayments.ts');
  const plan={start:'2026-01-01',due:'2026-02-01',frequency:'Monthly',term:'12',end:'',balloon:'0',balloonDate:'',dated:[],rate:'10',original:'36500',instalment:'3200',description:'',revolving:false};
  const data={plan,statement:{day:'',amount:''},firstDueConfirmed:true};
  assert.deepEqual(estimateBalance(data,'2026-01-11',true).split,{capital:'36500.00',interest:'100.00'});
  assert.equal(remainingInstalments(plan,'2026-02-01'),11);
  assert.equal(estimateBalance({...data,statement:{day:'2026-01-02',amount:'30000'}},'2026-01-11',true).split,undefined);
  assert.match(projectionIssue({...plan,balloon:'100',balloonDate:'2027-02-01'}),/balloon/);
});
