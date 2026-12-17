const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {selectedAssetLinkGrant}=load('lib/asset-link-access.ts');
const {partnerSummary}=load('lib/partner-summary.ts');

const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const date='2099-01-15';
const asset={
  id,title:'Tractor',brandName:'Brand',modelName:'Model',kind:'tractor',yearModel:2024,
  serialNumber:'SERIAL-123',condition:'good',hours:435,isFinanced:true,
  specsJson:{
    insuranceStatus:'yes',insuranceInsurerName:'Private insurer',insurancePolicyNumber:'POL-1',insuranceRenewalDate:'2099-01-20',
    financeStatus:'yes',financeType:'asset_specific',financeOriginalAmountExVat:222000,financeCurrentOutstandingExVat:888.23,
    financeReferenceNumber:'REF-18',financierName:'Private Bank',valuationLastUpdatedAt:'2099-01-10',
    registeredOwner:'Private owner',engineNumber:'ENG-1',licenseStatus:'yes',licenseRenewalDate:'2099-01-27',
  },
  insuredValueExVat:10000,lastKnownLocationText:'Zone 4',isLicensed:true,licenseRegistrationNumber:'REG-1',
  value:222100,replacementPriceExVat:400000,photos:[],
};
const paperwork={
  insurance:{listing:'Individually',scheduledAmount:'10000',vatBasis:'Excluding VAT',cover:'Fire',excess:'10',
    assetPremium:'123.45',assetPremiumPeriod:'Monthly',usualLocation:'Private shed'},
  finance:{agreementStart:'2098-01-01',agreementEnd:'2099-01-30',balanceDate:'2099-01-10',pledged:'Yes',securityHolder:'Private lender'},
  accounting:{treatment:'Fixed asset',assetClass:'Machinery',acquisitionDate:'2098-01-01',acquisitionCost:'150000',
    supplier:'Private supplier',depreciates:'Yes',disposition:'Disposed',disposalDate:'2099-01-12',proceeds:'4321'},
  license:{titleholder:'Private titleholder',type:'Special licence'},
};
const fixtures=new Map();
const db={query:async(sql,args)=>({rows:
  sql.includes('asset_claim_history') ? await fixtures.get(args[0]).claimRows(sql,args) :
  sql.includes('asset_paperwork_revisions') ? Object.entries(fixtures.get(args[0]).answers).map(([section,answers])=>({asset_id:id,section,answers})) :
  sql.includes('insurance_policy_premium_history') ? args[1].map(key=>({key,amount:'1999',period:'Annual'})) :
  sql.includes('insurance_group_limit_history') ? JSON.parse(args[1]).map(scope=>({scope,amount:'54321'})) :
  sql.includes('asset_accounting_value_snapshots') ? [{asset_id:id,amount:'1555',day:date,depreciation:'167',carrying_vat_basis:'Excluding VAT'}] : []})};
const {buildAudienceReport}=load('lib/register-audience-data.ts',{
  './db':{getDb:()=>db},
  './asset-registers':{},
  './asset-register-db':{getAssetRegisterItemsByRefs:async refs=>refs.map(ref=>fixtures.get(ref.userId).item)},
  './accounting-collaboration':{listFinanceAgreements:async owner=>fixtures.get(owner).facilities},
  './register-share-documents':{eligibleShareDocuments:async()=>[{assetId:id,id:'doc',title:'Confidential attachment'}]},
  './asset-maintenance':{dealerServiceFacts:async()=>new Map(),attachUpcomingMaintenanceAlertsToAssets:async(_,assets)=>assets.map(asset=>({...asset,maintenanceAlerts:[]}))},
  './asset-issue-notes':{attachOpenIssueNoteStatusToAssets:async assets=>assets.map(asset=>({...asset,issueNoteStatuses:[]}))},
});
function makeReport(item=asset,answers=paperwork,facilities=[],claimRows) {
  const owner='owner-'+fixtures.size;
  fixtures.set(owner,{item,answers,facilities,claimRows});
  return (audience,view,overrides={})=>buildAudienceReport(owner,[id],audience,date,{
    token:'share',...selectedAssetLinkGrant(audience,'allow-updating',{view,update:[]}),documentIds:['doc'],includeCardDetails:true,
    sharedValues:[{assetId:id,valueExVat:100000,replacementPriceExVat:400000}],...overrides,
  });
}
const report=makeReport();

test('claim follow-up counts use only explicitly shared, outstanding claims and never expose claim details',async t=>{
  const {PGlite}=require('@electric-sql/pglite');
  const claimsDb=new PGlite();
  t.after(()=>claimsDb.close());
  await claimsDb.exec('CREATE TABLE asset_claim_history (owner_id text, asset_id uuid, claims jsonb)');
  const histories=['Draft','Submitted','Under assessment','Approved','Settled','Declined','Withdrawn'].map(status=>({
    status,date:'2026-10-01',notes:'Private claim note',description:'Confidential incident',files:[{name:'claim-file.pdf'}],
  }));
  histories.push({status:'Submitted',date:'2099-02-01'});
  let allowed=false;
  const owner='owner-'+fixtures.size;
  const claimant=makeReport(asset,paperwork,[],async (sql,args)=>{
    assert.ok(allowed,'Do not read claims without explicit permission');
    return (await claimsDb.query(sql,args)).rows;
  });
  await claimsDb.query(`INSERT INTO asset_claim_history VALUES ($1,$2,$3),('other-owner',$2,$3),
    ($1,'88888888-8888-8888-8888-888888888888',$3)`,[owner,id,JSON.stringify(histories)]);
  for(const hidden of [
    await claimant('Insurer',['policy','documents'],{includeCardDetails:false}),
    await claimant('Insurer',[],{includeCardDetails:false,permissionSelection:undefined}),
    await claimant('Insurer',['claims'],{includeCardDetails:true}),
  ]){
    assert.doesNotMatch(JSON.stringify(hidden),/Outstanding claims|Claims requiring attention|Review claims|Private claim note|Confidential incident|claim-file\.pdf/);
  }
  allowed=true;
  const summary=async expected=>{
    const result=await claimant('Insurer',['claims'],{includeCardDetails:false});
    assert.equal(result.summary.find(r=>r.Metric==='Claims requiring attention')?.Result,expected);
    assert.equal(result.summary.filter(r=>r.Action==='Review claims').length,expected ? 1 : 0);
    assert.doesNotMatch(JSON.stringify(result),/Draft|Private claim note|Confidential incident|claim-file\.pdf|Private insurer|POL-1/);
  };
  await summary(3);
  await claimsDb.query('UPDATE asset_claim_history SET claims=$3 WHERE owner_id=$1 AND asset_id=$2',
    [owner,id,JSON.stringify([histories[0]])]);
  await summary(0);
});

test('insurance scope applies to premiums, policy identity, insured values, review dates and summaries',async()=>{
  const policy=await report('Insurer',['policy']);
  assert.equal(policy.rows[0].Policy,'POL-1');
  assert.ok(policy.summary.some(r=>r.Action==='Policy renewal'));
  assert.doesNotMatch(JSON.stringify(policy),/123\.45|1999|10000|400000|Zone 4|Private shed|Excess|SERIAL-123|Private owner|Confidential attachment/);
  const insured=await report('Insurer',['insured']);
  assert.equal(insured.rows[0]['Individual sum insured excl. VAT'],10000);
  assert.ok(insured.summary.some(r=>r.Metric==='Individual sums insured excl. VAT'));
  assert.doesNotMatch(JSON.stringify(insured),/Private insurer|POL-1|renewal|2099-01-20|Premium|Asset valuation|Replacement value|400000|123\.45|1999/);
  const valuation=await report('Insurer',['insured'],{includeInsuranceAssetValue:true});
  assert.equal(valuation.rows[0]['Asset valuation excl. VAT'],100000);
  const premium=await report('Insurer',['premiums']);
  assert.equal(premium.rows[0]['Total policy premium'],'1999');
  assert.equal(premium.rows[0]['Premium for this asset'],'123.45');
  assert.ok(premium.summary.some(r=>r.Metric==='Whole policy premium · Tractor'));
  assert.doesNotMatch(JSON.stringify(premium),/Private insurer|POL-1|2099-01-20|Fire|10000|Excess/);
  const legacy=await report('Insurer',['premiums'],{permissionSelection:undefined});
  assert.equal(legacy.rows[0].Policy,'POL-1');
  assert.doesNotMatch(JSON.stringify(legacy),/1999|Whole policy premium/);
});

test('comparison values and discrepancies on scoped insurance cards and exports require the same explicit choice',async()=>{
  const compare=makeReport(asset,{insurance:{...paperwork.insurance,basis:'Replacement value'}});
  for(const includeCardDetails of [true,false]) {
    const get=overrides=>compare('Insurer',['policy','insured'],{includeCardDetails,...overrides});
    const hidden=await get({});
    assert.doesNotMatch(JSON.stringify(hidden),/400000|100000|Review scheduled amount|differs from replacement/);
    const shown=await get({includeInsuranceAssetValue:true,sharedValues:[{assetId:id,valueExVat:75600,replacementPriceExVat:83150}]});
    assert.equal(shown.rows[0]['Asset valuation excl. VAT'],75600);
    assert.equal(shown.rows[0]['Replacement value excl. VAT'],83150);
    assert.ok(shown.summary.some(row=>row.Action==='Review scheduled amount'));
    const restricted=await get({includeInsuranceAssetValue:true,sharedValues:[{assetId:id,valueExVat:75600}]});
    assert.equal(restricted.rows[0]['Asset valuation excl. VAT'],75600);
    assert.equal(restricted.rows[0]['Replacement value excl. VAT'],undefined);
    assert.ok(!restricted.summary.some(row=>row.Action==='Review scheduled amount'));
  }
});

test('a scoped insurance link forwards only comparison values allowed for display',async()=>{
  const details={audience:'Insurer',permissionSelection:{view:['insured'],update:[]}};
  const row={asset_ids:[id],user_id:'owner',lead_details:details,created_at:new Date()};
  const {readPublicAssetShare}=load('lib/asset-share-links.ts',{
    './db':{getDb:()=>({query:async()=>({rows:[row]})})},
    './asset-register-db':{getAssetRegisterItemsByRefs:async()=>[asset]},
    './asset-groups':{},'./shared-market-assessment':{},
  });
  const read=async()=>{
    const {valueExVat,replacementPriceExVat}=(await readPublicAssetShare('a'.repeat(43))).assets[0];
    return [valueExVat,replacementPriceExVat];
  };
  assert.deepEqual(await read(),[null,null]);
  details.includeInsuranceAssetValue=true;
  assert.deepEqual(await read(),[asset.value,asset.replacementPriceExVat]);
  row.display_options={replacementPrice:false};
  assert.deepEqual(await read(),[asset.value,null]);
  row.display_options={valuation:false};
  assert.deepEqual(await read(),[null,null]);
});

test('group limits and group premiums omit withheld policy references from summary labels',async()=>{
  const grouped=makeReport(asset,{insurance:{...paperwork.insurance,listing:'Under a group',group:'Private group',groupPremium:'2345',groupPremiumPeriod:'Annual'}});
  const insured=await grouped('Insurer',['insured']);
  assert.equal(insured.rows[0]['Group limit'],'54321');
  assert.ok(insured.summary.some(r=>r.Metric==='Group limit · Tractor'));
  assert.doesNotMatch(JSON.stringify(insured),/Private group|Private insurer|POL-1|2345|1999/);
  const premium=await grouped('Insurer',['premiums']);
  assert.equal(premium.rows[0]['Shared group premium'],'2345');
  assert.doesNotMatch(JSON.stringify(premium),/Private group|Private insurer|POL-1|54321/);
});

test('finance scope prevents hidden balances, agreement terms and collateral leaking through counts or ratios',async()=>{
  const agreement=await report('Financier',['agreement']);
  assert.equal(agreement.rows[0].Agreement,'REF-18');
  assert.doesNotMatch(JSON.stringify(agreement),/888\.23|loan-to-value|Private lender|REG-1|100000|400000|Insured for/);
  const balance=await report('Financier',['balance']);
  assert.equal(balance.rows[0]['Outstanding balance excl. VAT'],888.23);
  assert.doesNotMatch(JSON.stringify(balance),/Private Bank|REF-18|2099-01-30|Financed|loan-to-value|100000|Private lender/);
  const collateral=await report('Financier',['collateral']);
  assert.equal(collateral.rows[0]['Asset valuation excl. VAT'],100000);
  assert.equal(collateral.rows[0]['Insurance status'],'Insured');
  assert.doesNotMatch(JSON.stringify(collateral),/loan-to-value|888\.23|Private Bank|Private lender|POL-1/);
  assert.equal((await report('Financier',['balance','collateral'])).rows[0]['Indicative loan-to-value %'],0.9);
  const security=await report('Financier',['security']);
  assert.equal(security.rows[0]['Security holder'],'Private lender');
  assert.doesNotMatch(JSON.stringify(security),/888\.23|REG-1|100000|400000|Private Bank/);
});

test('facility balances do not disclose agreement names without agreement access',async()=>{
  const grouped=makeReport({...asset,specsJson:{...asset.specsJson,financeType:'bulk_group'}},paperwork,[
    {id:'f',agreementStatus:'active',agreementName:'Private facility',outstandingBalance:24680,latestBalanceDate:date,links:[{assetId:id}]},
  ]);
  const balance=await grouped('Financier',['balance']);
  assert.equal(balance.facilitiesByAsset[id][0].balance,24680);
  assert.doesNotMatch(JSON.stringify(balance),/Private facility|Private Bank|REF-18/);
  assert.doesNotMatch(JSON.stringify(await grouped('Financier',['agreement'])),/24680/);
});

test('accounting totals and book values are independent of classification, purchase and disposal',async()=>{
  const books=await report('Accountant',['books']);
  assert.equal(books.rows[0]['Carrying amount'],'1555');
  assert.doesNotMatch(JSON.stringify(books),/Machinery|Private supplier|150000|4321|Disposed|2099-01-12|undefined/);
  // The grant permits the original book snapshot, but the underlying disposal
  // keeps the asset out of current balances without exposing why.
  assert.doesNotMatch(JSON.stringify(books.summary),/1555|Accumulated depreciation|Disposals year to date|Disposal date/);
  const purchase=await report('Accountant',['purchase']);
  assert.equal(purchase.rows[0].Supplier,'Private supplier');
  assert.ok(purchase.summary.some(r=>r.Metric==='Acquisition cost excl. VAT'));
  assert.doesNotMatch(JSON.stringify(purchase),/Machinery|1555|4321|Disposed|2099-01-12/);
  const disposal=await report('Accountant',['disposal']);
  assert.equal(disposal.rows[0]['Disposal proceeds'],'4321');
  assert.doesNotMatch(JSON.stringify(disposal),/Private supplier|1555|Machinery/);
  assert.equal(disposal.summary.find(r=>r.Metric==='Disposals year to date').Result,1);
});

test('licence ownership, serial, registration and renewal are separate on cards and in exports',async()=>{
  const role='Licence renewal partner';
  const registration=await report(role,['registration']);
  assert.equal(registration.rows[0].Registration,'REG-1');
  assert.equal(registration.rows[0]['Engine number'],'ENG-1');
  assert.doesNotMatch(JSON.stringify(registration),/Private owner|Private titleholder|2099-01-27|Special licence|SERIAL-123/);
  assert.deepEqual(partnerSummary(role,registration.summary).highlights,[{label:'Assets',count:1}]);
  const owner=await report(role,['ownership']);
  assert.equal(owner.ownership[id].registeredOwner,'Private owner');
  assert.equal(owner.rows[0].Titleholder,'Private titleholder');
  assert.doesNotMatch(JSON.stringify(owner),/REG-1|ENG-1|2099-01-27|Special licence|SERIAL-123/);
  const renewal=await report(role,['licence']);
  assert.ok(renewal.summary.some(r=>r.Section==='Renewals'));
  assert.doesNotMatch(JSON.stringify(renewal),/Private owner|Private titleholder|REG-1|ENG-1|SERIAL-123/);
});

test('supporting details are withheld across every audience even with selected file IDs and values',async()=>{
  for(const audience of ['Accountant','Insurer','Financier','Licence renewal partner','Dealer']) {
    const hidden=await report(audience,['photos']);
    assert.doesNotMatch(JSON.stringify(hidden),/SERIAL-123|Private owner|ENG-1|REG-1|Zone 4|Private shed|Confidential attachment|100000|400000/);
    const visible=await report(audience,['identity','location','documents']);
    assert.equal(visible.rows[0]['Serial / VIN'],'SERIAL-123');
    assert.equal(visible.rows[0][audience==='Insurer'?'Last known location':'Location'],'Zone 4');
    assert.equal(visible.documents[0].title,'Confidential attachment');
    assert.equal(visible.photoCategories,undefined);
    if (['Accountant','Insurer','Financier'].includes(audience)) {
      assert.equal(visible.ownership[id].registeredOwner,'Private owner');
      assert.equal(visible.rows[0].Registration,'REG-1');
    } else assert.equal(visible.rows[0].Registration,undefined);
  }
});

test('a summary generated during a permission change is discarded before it is returned',async()=>{
  const path='../../../../../lib/';
  let view=['policy'];
  const {POST}=load('app/api/asset-share-links/[token]/audience-report/route.ts',{
    [path+'guest-leads']:{readLeadPage:async()=>({
      ownerId:'owner',share:{assets:[{assetId:id}]},details:{audience:'Insurer',permissionSelection:{view,update:[]}},
    })},
    [path+'external-lead-access']:{externalLeadAccess:async()=>({access:'read-only'})},
    [path+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
    [path+'register-audience-data']:{buildAudienceReport:async(owner,ids,role,date,scope)=>{
      assert.deepEqual(scope.permissionSelection.view,['policy']);
      view=['photos'];
      return {summary:[{Renewal:'2099-01-20'}]};
    }},
    [path+'register-audience-export']:{},
  });
  const result=await POST({headers:new Headers(),nextUrl:new URL('https://example.test'),json:async()=>({date})},{params:{token:'test'}});
  assert.equal(result.status,403);
  assert.equal(await result.text(),'');
});

test('specialist previews honour business type, and recheck legacy links when the owner adds a scope',async()=>{
  const path='../../../../../lib/';
  let accountSubtype='finance-services', selection;
  const lead=async()=>({ownerId:'owner',share:{assets:[{assetId:id}]},
    details:{audience:'Insurer',roleActions:['cover'],permissionSelection:selection,downloadReports:true}});
  const viewer=async()=>({access:'active',user:{id:'reader'},recipientProfile:{accountType:'business',accountSubtype}});
  const {POST}=load('app/api/asset-share-links/[token]/audience-report/route.ts',{
    [path+'guest-leads']:{readLeadPage:lead},
    [path+'external-lead-access']:{externalLeadAccess:viewer},
    [path+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
    [path+'register-audience-data']:{buildAudienceReport:async()=>{
      selection={view:['policy'],update:[]};
      return {summary:[{Result:'Withheld premium'}]};
    }},
    [path+'register-audience-export']:{audienceExport:()=>assert.fail('Wrong business must never reach export')},
  });
  const {registerShareAccess}=load('lib/register-share-access.ts',{
    './guest-leads':{readLeadPage:lead},
    './asset-share-links':{},
    './external-lead-access':{externalLeadAccess:viewer,ExternalLeadAccessError:Error},
  });
  const read=format=>POST({headers:new Headers(),nextUrl:new URL('https://example.test'),json:async()=>({date,format})},{params:{token:'test'}});
  for(const format of [undefined,'pdf','xlsx']) assert.equal((await read(format)).status,403);
  assert.equal(selection,undefined);
  await assert.rejects(registerShareAccess('test',id,'cover',true),/not shared/);
  await assert.rejects(registerShareAccess('test',id,'files'),/not shared/);
  accountSubtype='insurance-services';
  assert.equal((await registerShareAccess('test',id,'cover',true)).section,'insurance');
  const stale=await read();
  assert.ok(selection);
  assert.equal(stale.status,403);
  assert.equal(await stale.text(),'');
});

test('a group preview never includes unselected photos, and a change invalidates the previous PDF preview',async()=>{
  const path='../../../lib/';
  const token='a'.repeat(43);
  let view=['licence'];
  const audience='Licence renewal partner';
  const {groupReport}=load('app/api/received-register/group-report.ts',{
    [path+'db']:{},
    [path+'guest-leads']:{readLeadPage:async()=>({
      ownerId:'owner',details:{audience,downloadReports:true,permissionSelection:{view,update:[]}},
      share:{umbrellaName:'Tractors',assets:[{assetId:id,photoUrls:['/confidential-photo']}]},
    })},
    [path+'external-lead-access']:{externalLeadAccess:async()=>({access:'active',user:{id:'recipient'}})},
    [path+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
    [path+'register-audience-data']:{buildAudienceReport:async(owner,ids,role,date,scope)=>{
      assert.deepEqual(scope.permissionSelection.view,view);
      return {rows:[{Asset:'Tractor'}]};
    }},
    [path+'register-audience-export']:{audienceExport:async()=>{view=['licence'];return new Response('PDF');}},
  });
  const call=(action,version)=>groupReport({headers:new Headers(),nextUrl:new URL('https://example.test'),
    json:async()=>({action,version,key:token,members:[{id,token}]})},audience);
  const hidden=await (await call('preview')).json();
  assert.deepEqual(hidden.entries[0].photos,[]);
  view=['licence','photos'];
  const shown=await (await call('preview')).json();
  assert.deepEqual(shown.entries[0].photos,['/confidential-photo']);
  assert.equal((await call('check',hidden.version)).status,409);
  assert.equal((await call('pdf',shown.version)).status,409);
});

test('only documents selected by the owner or uploaded by this recipient can appear on scoped reports',async()=>{
  const noFiles=await report('Financier',['documents'],{documentIds:undefined,roleActions:['viewDocuments']});
  assert.deepEqual(noFiles.documents,[]);
  assert.doesNotMatch(JSON.stringify(noFiles),/Confidential attachment/);
  const dealer=await report('Dealer',['usage']);
  assert.equal(dealer.rows[0].Condition,'good');
  assert.doesNotMatch(JSON.stringify(dealer),/400000|222100|Private owner|Maintenance due/);
});

test('dynamic cover terms require both grants and future report columns stay private',()=>{
  const {projectSharedRows}=load('lib/scoped-audience-report.ts');
  const rows=[{Asset:'Tractor','Cover terms · Fire':'First loss','Group limit · Fire':'9999','Unclassified detail':'Private'}];
  const project=view=>projectSharedRows(rows,'Insurer','insurance',{view,update:[]})[0];
  assert.deepEqual(project(['policy']),{Asset:'Tractor'});
  assert.deepEqual(project(['insured']),{Asset:'Tractor'});
  assert.deepEqual(project(['policy','insured']),{Asset:'Tractor','Cover terms · Fire':'First loss','Group limit · Fire':'9999'});
});

test('scoped schedules use one direct member and keep balance, terms and collateral separate',async()=>{
  const {facilityId}=load('lib/summary-target.ts');
  const ids=['tractor','trailer','pledge'];
  const grouped={...asset,specsJson:{...asset.specsJson,financeType:'bulk_group'}};
  const facility={id:'private-id',agreementStatus:'active',agreementName:'Other machine',
    startDate:'2098-01-01',maturityDate:'2099-03-15',instalmentFrequency:'monthly',instalment:3478,
    balloon:53000,balloonDate:'2099-02-09',settlementDate:'2099-02-12',outstandingBalance:97531,latestBalanceDate:'2099-01-07',
    links:[{assetId:'other',assetTitle:'Other machine'},{assetId:'pledge',linkRole:'collateral_only'},
      {assetId:'tractor',linkRole:'directly_financed'},{assetId:'trailer',linkRole:'directly_financed'}]};
  let reads=0;
  const {buildAudienceReport}=load('lib/register-audience-data.ts',{
    './db':{getDb:()=>({query:async(sql,params)=>{
      assert.equal(params[0],'owner');
      if(sql.includes('asset_paperwork_revisions')) return {rows:ids.map(asset_id=>({asset_id,section:'finance',answers:{pledged:'Yes'}}))};
      if(sql.includes('asset_finance_repayment_history')) {
        reads++;
        assert.deepEqual(params[1],[facility.id]);
        return {rows:[{facility_id:facility.id,details:{confirmedDue:'2098-02-28'}}]};
      }
      return {rows:[]};
    }})},
    './asset-register-db':{getAssetRegisterItemsByRefs:async refs=>refs.map(({assetId})=>({...grouped,id:assetId,title:assetId}))},
    './accounting-collaboration':{listFinanceAgreements:async()=>[facility]},
  });
  const report=(ids,view,override={})=>buildAudienceReport('owner',ids,'Financier',date,
    {token:'token',...selectedAssetLinkGrant('Financier','view-only',{view,update:[]}),...override});
  const balance=await report(ids,['balance']);
  assert.equal(balance.rows[0]['Settlement quote expiry'],'2099-02-12');
  assert.equal(balance.rows[0]['Facility balance date · Shared facility 1'],'2099-01-07');
  assert.doesNotMatch(JSON.stringify(balance),/Other machine|53000|3478|2099-03-15|Next payment due/);
  const collateral=await report(['pledge'],['agreement','security','balance']);
  assert.doesNotMatch(JSON.stringify(collateral),/Other machine|53000|3478|2099-03-15|Next payment due|2099-02-12/);
  assert.equal(reads,0);
  const terms=await report(ids,['agreement']);
  assert.equal(reads,1);
  assert.doesNotMatch(JSON.stringify(terms),/97531|2099-02-12|2099-01-07|private-id/);
  assert.deepEqual(terms.rows.map(facilityId),['private-id','private-id',undefined]);
  assert.deepEqual(terms.rows.map(r=>r['Monthly instalment excl. VAT']),[3478,undefined,undefined]);
  assert.equal(terms.rows[0]['Balloon date'],'2099-02-09');
  assert.equal(terms.rows[0]['Next payment due'],'2099-01-28');
  const filtered=await report(['trailer'],['agreement','balance']);
  assert.equal(filtered.rows[0]['Next payment due'],'2099-01-28');
  assert.equal(filtered.rows[0]['Facility · Shared facility 1'],97531);
  assert.doesNotMatch(JSON.stringify(filtered),/Other machine/);
  facility.outstandingBalance=null;
  const missing=await report(ids,['balance']);
  assert.deepEqual(missing.rows.map(r=>r['Facility balance']),['Not available',undefined,undefined]);
  assert.equal(missing.summary.filter(r=>r.Action==='Confirm facility balance').length,1);
  const legacy=await report(ids,['agreement','balance'],{permissionSelection:undefined});
  assert.doesNotMatch(JSON.stringify(legacy),/53000|3478|2099-03-15|2099-02-12/);
});

test('combined reports recheck every link, retain scoped rows and navigate duplicate names by asset ID',async()=>{
  const path='../../../../../lib/';
  const other='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const lead=(token,assetId,view)=>({token,ownerId:'owner',share:{assets:[{assetId}]},
    details:{audience:'Insurer',permissionSelection:{view,update:[]},downloadReports:true}});
  const links={policy:lead('policy',id,['policy']),amount:lead('amount',other,['insured'])};
  const built=[],exported=[];
  let changeDuringPreview,changeDuringExport;
  const {audienceExport}=load('lib/register-audience-export.ts',{
    './report-logo':{getFallbackReportLogoUrl:async()=>''},
    './maintenance-report-style':{MAINTENANCE_REPORT_FONT_CSS:''},
    './report-pdf':{renderReportHtmlToPdf:async html=>Buffer.from(html)},
  });
  const {POST}=load('app/api/asset-share-links/[token]/audience-report/route.ts',{
    [path+'guest-leads']:{readLeadPage:async token=>structuredClone(links[token])},
    [path+'external-lead-access']:{externalLeadAccess:async link=>({access:link.access || 'active',user:{id:link.viewer || 'reader'}})},
    [path+'trusted-request-origin']:{isTrustedRequestOrigin:()=>true},
    [path+'register-audience-data']:{buildAudienceReport:async(owner,ids,audience,date,scope)=>{
      built.push({ids,token:scope.token,view:scope.permissionSelection.view});
      const row=scope.token==='policy' ? {Asset:'Tractor',Status:'Insured',Insurer:'Farm cover',Policy:'P-01',Renewal:'2099-01-20'}
        : {Asset:'Tractor','Individual sum insured excl. VAT':20000,'Sum insured as recorded':20000,'Scheduled amount VAT basis':'Excluding VAT'};
      if(changeDuringPreview) changeDuringPreview();
      return {rows:[row],audience,date,summary:[]};
    }},
    [path+'register-audience-export']:{audienceExport:async(report,format,summary,name,base)=>{
      assert.equal(base,undefined);
      assert.equal(summary,true);
      exported.push({rows:report.summary,format});
      const file=await audienceExport(report,format,summary);
      if(changeDuringExport) changeDuringExport();
      return file;
    }},
  });
  const sources=[{token:'policy',ids:[id]},{token:'amount',ids:[other]}];
  const call=async(patch={})=>POST({
    headers:new Headers({origin:'https://example.test'}),nextUrl:new URL('https://example.test'),
    json:async()=>({ids:[other,id],sources,audience:'Insurer',date,...patch}),
  },{params:{token:'policy'}});
  const response=await call();
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const {summary,targets}=await response.json();
  assert.deepEqual(built,[{ids:[id],token:'policy',view:['policy']},{ids:[other],token:'amount',view:['insured']}]);
  assert.equal(targets.length,summary.length);
  const assets=summary.flatMap((r,index)=>r.Section==='Asset list' ? [{...r,id:targets[index].assetId}] : []);
  assert.deepEqual(assets.map(r=>r.id),[id,other]);
  assert.equal(assets[0].Policy,'P-01');
  assert.equal(assets[0]['Insured amount'],undefined);
  assert.equal(assets[1].Policy,undefined);
  assert.match(assets[1]['Insured amount'],/20 000/);
  assert.deepEqual(targets[summary.findIndex(r=>r.Action==='Policy renewal')],{assetId:id,field:'Renewal',metric:'Upcoming renewals'});
  const download={format:'pdf',summary:true,expectedSummary:summary};
  assert.equal((await call({...download,expectedSummary:[]})).status,409);
  assert.equal((await call({...download,summary:false})).status,403);
  assert.equal(exported.length,0);
  for(const format of ['pdf','xlsx']) {
    const file=await call({...download,format});
    assert.equal(file.status,200);
    assert.match(file.headers.get('cache-control'),/no-store/);
    assert.deepEqual(exported.at(-1),{rows:summary,format});
    if (format==='pdf') {
      const html=await file.text();
      assert.match(html,/Insurance summary/);
      assert.match(html,/P-01/);
      assert.match(html,/20 000/);
      assert.doesNotMatch(html,/asset-share-links|assetId|permissionSelection/);
    }
  }
  const original=structuredClone(links.amount);
  const builtCount=built.length;
  for(const patch of [
    {ids:[id]}, {ids:[other,id,id]}, {sources:[]}, {sources:null},
    {sources:[sources[1],sources[0]]}, {sources:[sources[0],sources[0]]},
    {sources:[sources[0],{token:'amount',ids:[other,id]}]},
    {sources:[{token:'policy',ids:[other]},{token:'amount',ids:[id]}]},
  ]) assert.equal((await call(patch)).status,403);
  for(const wrong of [
    undefined, {...original,ownerId:'different'}, {...original,viewer:'another'},
    {...original,access:'wrong-recipient'}, {...original,share:{assets:[]}},
    {...original,details:{...original.details,audience:'Accountant'}},
  ]) {
    links.amount=wrong;
    assert.equal((await call()).status,403);
  }
  links.amount=structuredClone(original);
  links.amount.details.downloadReports=false;
  assert.equal((await call(download)).status,403);
  assert.equal(built.length,builtCount);
  assert.equal((await call()).status,200);
  links.amount=structuredClone(original);
  changeDuringPreview=()=>{links.amount.details.permissionSelection.view=['photos'];};
  assert.equal((await call()).status,403);
  changeDuringPreview=null;
  links.amount=structuredClone(original);
  for (const token of ['policy','amount']) {
    const saved=links[token];
    changeDuringExport=()=>{delete links[token];};
    const denied=await call(download);
    assert.equal(denied.status,403);
    assert.equal(await denied.text(),'');
    links[token]=saved;
  }
  for(const source of Object.values(links))source.details.audience='Financier';
  assert.equal((await call({...download,audience:'Financier'})).status,403);
});
