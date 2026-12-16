const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {allowedPaperworkField,editorQuestionVisible,paperworkPermission,sharedRepaymentFields}=load('lib/paperwork-permissions.ts');
const {paperworkFields,bookFields}=load('lib/register-paperwork.ts');
const root='../../../../../../../lib/';
const path='app/api/asset-share-links/[token]/assets/[assetId]/';
const grant=(...keys)=>({view:keys,update:keys});

test('every specialist field has a permission and unrecognised fields are hidden',()=>{
  for (const [section,groups] of Object.entries(paperworkFields)) {
    for (const {key} of [...groups.flat(),...(section==='accounting' ? bookFields : [])]) {
      const category=paperworkPermission(section,key);
      assert.ok(category,section+' '+key);
      assert.equal(allowedPaperworkField({view:[category],update:[]},section,key),false);
      assert.equal(allowedPaperworkField(grant(),section,key,'view'),false);
      assert.equal(allowedPaperworkField(undefined,section,key),true);
    }
    assert.equal(allowedPaperworkField(grant('policy','balance','purchase'),section,'newField','view'),false);
  }
  assert.equal(allowedPaperworkField(grant('policy'),'insurance','coverTerms','view'),false);
  assert.equal(allowedPaperworkField(grant('insured'),'insurance','coverTerms','view'),false);
  assert.equal(allowedPaperworkField(grant('policy','insured'),'insurance','coverTerms'),true);
});

function editor(section,action,answers,selection,roleActions=[action]) {
  const details={assetLinkAccess:'allow-updating',roleActions,permissionSelection:selection};
  let saved;
  const handler=load(path+'role-paperwork/route.ts',{
    [root+'register-share-access']:{registerShareAccess:async()=>({owner:'owner',user:{id:'reader'},section,lead:{details}})},
    [root+'register-paperwork-db']:{
      readPaperwork:async()=>({answers,version:'1'}),
      savePaperwork:async(...args)=>{saved=args;return '2';},
    },
    [root+'external-lead-access']:{ExternalLeadAccessError:class extends Error{}},
    [root+'business-network-api']:{requireBusinessOrigin(){}},
  });
  async function request(patch) {
    const req=new Request('https://example.test/paperwork?action='+action,patch ?
      {method:'PUT',body:JSON.stringify({version:'1',answers:patch})} : {});
    req.nextUrl=new URL(req.url);
    return handler[req.method](req,{params:{assetId:'asset',token:'link'}});
  }
  return {read:async()=> (await request()).json(),request, saved:()=>saved};
}

test('insurance editing projects only the granted fields, even for a shared cover action',async()=>{
  const answers={insuranceStatus:'Insured',listing:'Individually',cover:'Fire',insurancePolicyNumber:'Private',
    scheduledAmount:'95000',vatBasis:'Including VAT',assetPremium:'25',assetPremiumPeriod:'Annual',usualLocation:'Farm',
    assetSite:'Home',siteProfile:'site',coverProfile:'vehicle',scheduleEntryId:'secret'};
  for (const [category,key,value] of [['premiums','assetPremium','30'],['insured','scheduledAmount','80000'],['location','usualLocation','Depot']]) {
    const selection=grant(category);
    const api=editor('insurance','cover',answers,selection);
    const record=await api.read();
    assert.equal(record.answers[key],answers[key]);
    assert.equal(record.linkedSchedule,undefined);
    for (const field of Object.keys(record.answers)) assert.equal(paperworkPermission('insurance',field),category);
    const question=paperworkFields.insurance.flat().find(f=>f.key===key);
    assert.ok(editorQuestionVisible('insurance',question,record.answers,record.allowedFields));
    assert.equal((await api.request({insurancePolicyNumber:'overwrite'})).status,403);
    assert.equal(api.saved(),undefined);
    assert.equal((await api.request({[key]:value,...(key==='assetPremium' ? {assetPremiumPeriod:'Annual'} : {})})).status,200);
    assert.deepEqual(api.saved().at(-1),selection);
  }
  const policy=editor('insurance','cover',answers,{view:['policy','insured'],update:['policy']});
  assert.equal((await policy.request({scheduledAmount:'250'})).status,403);
  assert.equal((await policy.read()).answers.assetPremium,undefined);
  const claims=editor('insurance','cover',answers,grant('claims'));
  assert.equal((await claims.request()).status,403);
});

test('accounting and licence editors handle a private controlling field without leaking its value',async()=>{
  const accounting=editor('accounting','accountingPaperwork',{treatment:'Fixed asset',acquisitionCost:'12345',
    supplier:'Supplier',depreciates:'Yes',method:'Straight-line',life:'10',carrying:'11000',disposition:'Held'},
    grant('books'),['depreciation','bookFigures']);
  const record=await accounting.read();
  assert.deepEqual(record.answers,{depreciates:'Yes',method:'Straight-line',life:'10',carrying:'11000'});
  assert.ok(editorQuestionVisible('accounting',paperworkFields.accounting.flat().find(f=>f.key==='method'),record.answers,record.allowedFields));
  assert.equal((await accounting.request({acquisitionCost:'999'})).status,403);
  const purchase=editor('accounting','accountingPaperwork',{treatment:'Fixed asset',acquisitionCost:'100',supplier:'Seed'},
    grant('purchase'),['accountingDetails']);
  assert.deepEqual((await purchase.read()).answers,{acquisitionCost:'100',supplier:'Seed'});
  assert.equal((await purchase.request({treatment:'Other'})).status,403);
  const registration=editor('license','licence',{licenseStatus:'Licensed',licenseRenewalDate:'2027-11-01',
    registeredOwner:'Owner',engineNumber:'ENGINE',licenseRegistrationNumber:'REG'},grant('registration'));
  const licence=await registration.read();
  assert.deepEqual(licence.answers,{engineNumber:'ENGINE',licenseRegistrationNumber:'REG'});
  assert.ok(editorQuestionVisible('license',paperworkFields.license.flat().find(f=>f.key==='engineNumber'),licence.answers,licence.allowedFields));
  assert.equal((await registration.request({registeredOwner:'Another'})).status,403);
});

test('financiers can maintain only the statement or security, and schedules can omit saved balances',async()=>{
  const answers={financeStatus:'Financed',sharedFacility:'No',agreementStart:'2025-01-01',financeCurrentOutstandingExVat:'85',
    balanceDate:'2025-04-15',pledged:'Yes',securityHolder:'Lender',securityAmountBasis:'Amount stated',securityAmount:'100'};
  const balance=await editor('finance','statement',answers,grant('balance')).read();
  assert.deepEqual(balance.answers,{financeCurrentOutstandingExVat:'85',balanceDate:'2025-04-15'});
  const security=await editor('finance','security',answers,grant('security')).read();
  assert.deepEqual(security.answers,{pledged:'Yes',securityHolder:'Lender',securityAmountBasis:'Amount stated',securityAmount:'100'});
  const data={agreed:{day:'2025-04-15',amount:'85'},statement:{day:'2025-04-15',amount:'85'},plan:{original:'100'}};
  assert.deepEqual(sharedRepaymentFields(data,grant('agreement')),{plan:data.plan,agreed:null,statement:{day:'',amount:''},balanceAccess:'hidden'});
  assert.equal(sharedRepaymentFields(data,{view:['agreement','balance'],update:['agreement']}).balanceAccess,'view');
  assert.equal(sharedRepaymentFields(data),data);
});

test('a scoped save preserves private values and rejects indirect erasure by changing status',async()=>{
  let revision={insuranceStatus:'Insured',listing:'Individually',scheduledAmount:'90000',insuredValueExVat:'90000',
    insurancePolicyNumber:'Private policy',vatBasis:'Excluding VAT',assetPremium:'50',assetPremiumPeriod:'Monthly'};
  const db={async query(sql,args){
    if (sql.includes('SELECT r.id::text AS version')) return {rows:[{answers:revision,version:'1'}]};
    if (sql.includes('INSERT INTO asset_paperwork_revisions')) {
      revision=JSON.parse(args[3]);
      return {rows:[{id:'2'}]};
    }
    return {rowCount:1,rows:[{kind:'tractor'}]};
  }};
  const store=load('lib/register-paperwork-db.ts',{
    './db':{},'./asset-history-schema':{setAssetHistoryActor:async()=>{}},
    './insurance-schedule-members':{scheduleMembers:async()=>({ids:[]})},
    './register-paperwork-live':{livePaperwork:async()=>({insuredValueExVat:'90000'}),applyLivePaperwork:async()=>{}},
  });
  const save=(answers,selection)=>store.writePaperwork(db,'owner','id','reader','insurance',answers,'1',{action:'cover',selection});
  await save({assetPremium:'75'},grant('premiums'));
  assert.equal(revision.assetPremium,'75');
  assert.equal(revision.insurancePolicyNumber,'Private policy');
  assert.equal(revision.scheduledAmount,'90000');
  await assert.rejects(save({insuranceStatus:'Not insured'},grant('policy')),/outside your update permissions/);
  await assert.rejects(save({assetPremium:'0'},grant('policy')),/not shared/);
  assert.equal(revision.insuranceStatus,'Insured');
  assert.equal(revision.assetPremium,'75');
});

test('the separate repayment endpoint cannot read or change a withheld statement',async()=>{
  class ExternalLeadAccessError extends Error {
    constructor(message,status) { super(message); this.status=status; }
  }
  const details={permissionSelection:grant('agreement')};
  const writes=[];
  const handler=load(path+'repayments/route.ts',{
    [root+'external-lead-access']:{ExternalLeadAccessError},
    [root+'business-network-api']:{
      requireBusinessOrigin(){}, businessBody:req=>req.json(),
      businessJson:(data,status=200)=>Response.json(data,{status}),
    },
    [root+'register-share-access']:{registerShareAccess:async()=>({
      lead:{details},owner:'owner',user:{id:'reader'},audience:'Financier',lock:async()=>{},
    })},
    [root+'finance-repayments-db']:{
      readSharedRepayments:async()=>({version:'1',plan:{original:'100'},statement:{amount:'85',day:'2025-04-15'},agreed:null}),
      saveRepayment:async(owner,id,version,action)=>writes.push(action.kind),
    },
  });
  const call=action=>{
    const req=new Request('https://example.test/repayments',action ? {method:'PUT',body:JSON.stringify({version:'1',action})} : {});
    return handler[req.method](req,{params:{assetId:'asset',token:'link'}});
  };
  assert.equal((await (await call()).json()).statement.amount,'');
  assert.equal((await call({kind:'editSchedule',edits:{due:'2026-12-31'}})).status,200);
  details.permissionSelection={view:['agreement','balance'],update:['agreement']};
  assert.equal((await (await call()).json()).statement.amount,'85');
  for (const kind of ['statement','agree','clearAgreement']) {
    assert.equal((await call({kind,amount:'80',day:'2025-04-16'})).status,403);
  }
  assert.deepEqual(writes,['editSchedule']);
  details.permissionSelection=grant('agreement','balance');
  assert.equal((await call({kind:'statement',amount:'80',day:'2025-04-16'})).status,200);
  assert.deepEqual(writes,['editSchedule','statement']);
});
