const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {selectedAssetLinkGrant}=load('lib/asset-link-access.ts');
const {scopedMaintenanceRecord,scopedOperationalFields}=load('lib/shared-operational-fields.ts');

class Denied extends Error { constructor(message,status) {super(message);this.status=status;} }
const api={
  businessJson:(data,status=200)=>({data,status}),businessBody:async request=>request.body,
  requireBusinessOrigin:()=>{},businessError:error=>{throw error;},
};
const leadFor=(audience,view,update)=>({
  ownerId:'owner',share:{assets:[{assetId:'asset'}]},
  details:{audience,...selectedAssetLinkGrant(audience,update.length?'allow-updating':'view-only',{view,update})},
});
function lookup(lead, access='active') {
  const live=load('lib/live-shared-asset-access.ts',{
    './asset-share-links':{shareLifecycleSql:()=>'true'},
    './register-paperwork':{unsharedBusinessDetails:()=>false},
    './guest-leads':{readLeadPage:async()=>lead},
    './external-lead-access':{
      leadAllows:(page,permission)=>page.details.permissions[permission]===true,
      externalLeadAccess:async()=>({access,user:{id:access==='owner'?'owner':'recipient'}}),
      ExternalLeadAccessError:Denied,
    },
  });
  return (action,write=false,report)=>live.requireLiveSharedAsset('token','asset',action,write,report);
}

test('viewing maintenance enables reading problems without enabling edits or unrelated exports',async()=>{
  const lead=leadFor('Dealer',['maintenance','parts'],[]);
  for(const access of ['active','read-only','owner']) {
    const request=lookup(lead,access);
    for (const permission of ['loggedProblems','maintenanceReports','viewParts']) await request(permission);
    for (const action of ['loggedProblems','addMaintenance','maintenanceSchedules','addParts','addCosts','updateDetails']) {
      await assert.rejects(request(action,true),{status:403});
    }
    for (const permission of ['allReports','costOfOwnership','history']) await assert.rejects(request(permission),{status:403});
  }
});

test('the selected category and update mode both limit writes, even with a stale action flag',async()=>{
  const lead=leadFor('Dealer',['identity','maintenance','usage'],['identity']);
  const request=lookup(lead);
  await request('serialNumber',true);
  lead.details.permissions.usage=true;
  await assert.rejects(request('usage',true),{status:403});
  lead.details.assetLinkAccess='view-only';
  await assert.rejects(request('serialNumber',true),{status:403});
});

test('the legacy finance report allowance cannot override individual sharing choices',async()=>{
  const lead=leadFor('Financier',['agreement'],['agreement']);
  await assert.rejects(lookup(lead)('allReports',false,'valuation'),{status:403});
  delete lead.details.permissionSelection;
  await lookup(lead)('allReports',false,'valuation');
});

test('secondary cost, service and parts fields are omitted without changing the source record',()=>{
  const row={
    id:'shared',title:'Service',condition:'private',meta:'private',assetMeta:'private',
    usageReading:901,assetUsageReading:901,hours:901,serialNumber:'private',assetValue:901,currentValue:901,
    sourceLatitude:901,sourceLongitude:901,sourceLocationText:'private',photoUrls:['private'],sourcePhotoUrls:['private'],
    completedNotes:'Filter changed\nFilter — Parts: private',completedUsage:901,dueUsage:901,document:{id:'private'},maintenanceWork:[{items:[{label:'Filter',parts:[{name:'private'}]}]}],
  };
  const selection={view:['maintenance'],update:[]};
  const safe=scopedMaintenanceRecord(row,selection);
  assert.doesNotMatch(JSON.stringify(safe),/private|901/);
  assert.equal(safe.completedNotes,'Filter changed');
  assert.equal(safe.maintenanceWork[0].items[0].label,'Filter');
  assert.equal(row.maintenanceWork[0].items[0].parts[0].name,'private');
  const allowed=scopedOperationalFields(row,{view:['usage','values','identity'],update:[]});
  assert.equal(allowed.assetUsageReading,901);
  assert.equal(allowed.currentValue,901);
  assert.equal(allowed.serialNumber,'private');
  assert.equal(allowed.document,null);
  assert.deepEqual(allowed.photoUrls,[]);
  assert.equal(scopedMaintenanceRecord(row,undefined),row);
});

test('the identity editor rejects unselected owner and registration fields on a licence share',async()=>{
  const audience='Licence renewal partner';
  const lead=leadFor(audience,['identity','ownership'],['identity']);
  const scope={lead,audience,owner:'owner',lock:async()=>{}};
  const base='../../../../../../../lib/';
  const route=load('app/api/asset-share-links/[token]/assets/[assetId]/identity/route.ts',Object.fromEntries(Object.entries({
    'business-network-api':api,'external-lead-access':{ExternalLeadAccessError:Denied},
    'register-share-access':{registerShareAccess:async()=>scope,specialistIdentityAccess:async()=>scope},
    'shared-ownership':{assetOwnership:()=>({registeredOwner:'private',engineNumber:'private'}),ownershipGrant:()=>'licence'},
    'asset-register-db':{withAssetInputTransaction:run=>run({query:async()=>{}}),getAssetRegisterItemById:async()=>({serialNumber:'VIN'})},
    'asset-field-rules':{assetFieldRules:()=>({serial:true})},'asset-history-schema':{},
    'shared-asset-activity':{ensureSharedAssetActivity:async()=>{}},'sharing-foundation':{ensureSharingFoundation:async()=>{}},
  }).map(([key,value])=>[base+key,value])));
  const context={params:{token:'token',assetId:'asset'}};
  const url='https://example.test/identity?scope=assetIdentity';
  const {data}=await route.GET({url,method:'GET'},context);
  assert.equal(data.fields.serialNumber,'VIN');
  assert.equal(data.fields.engineNumber,undefined);
  assert.equal(data.fields.registeredOwner,undefined);
  const patch=await route.PATCH({url,method:'PATCH',body:{version:data.version,patch:{registeredOwner:'other'}}},context);
  assert.equal(patch.status,403);
  const single=field=>route.GET({url:'https://example.test/identity?grant=licence&scope='+field,method:'GET'},context);
  assert.equal((await single('registeredOwner')).status,403);
  assert.equal((await single('engineNumber')).status,403);
  lead.details.permissionSelection.update.push('ownership');
  assert.equal((await single('registeredOwner')).data.fields.registeredOwner,'private');
  assert.equal((await single('engineNumber')).status,403);
});

const {NextRequest}=require('next/server');
const reportMocks=overrides=>Object.fromEntries(Object.entries({
  'business-report-response':{meteredReport:async response=>response},
  'owner-app-access':{getOwnerAppAccess:async()=>null},
  'account-profile':{getAccountProfile:async()=>({businessName:'Owner'})},
  'asset-registers':{getAssetRegisterReportLogoUrl:async()=>''},
  'report-logo':{resolveReportLogoUrlForHtml:async()=>''},
  'report-pdf':{},'asset-groups':{},'dealer-maintenance-tracker':{},
  'simple-xlsx':{createXlsxWorkbook:sheets=>Buffer.from(JSON.stringify(sheets))},
  ...overrides,
}).map(([name,value])=>['../../../../lib/'+name,value]));

test('maintenance HTML and workbook omit withheld asset, event and paperwork data',async()=>{
  const lead=leadFor('Dealer',['maintenance'],[]);
  const asset={
    id:'asset',title:'Tractor',kind:'vehicle',hours:987654,lifeWorkedPercent:98,serialNumber:'private',
    publicAssetCode:'private',lastKnownLocationText:'private',lastKnownLat:-32.9123,lastKnownLng:23.9189,
    condition:'private',replacementPriceExVat:987654,licenseRegistrationNumber:'private',specsJson:{registrationNumber:'private'},
  };
  const record={
    createdAtIso:'2026-10-12T00:00:00.000Z',note:'Serviced\nWork done: Oil change\nLifetime worked updated to 98%',
    locationText:'private',latitude:-32.9123,longitude:23.9189,photoUrls:['https://example.test/private'],
    assetUsageReading:987654,assetUsageMetric:'hours',hours:987654,
  };
  const route=load('app/api/asset-register/scan-report/route.ts',reportMocks({
    'auth-session':{getServerSession:async()=>({user:{id:'recipient'}})},
    'live-shared-asset-access':{requireLiveSharedAsset:async(_,__,permission)=>lookup(lead)(permission)},
    'my-invoices':{},'asset-depreciation-timeline':{},'team-access-policy':{},'desktop-workspace':{},
    'asset-register-db':{getAssetRegisterItemById:async()=>asset},
    'scan-assets':{listScanEventsForAsset:async()=>[record]},
  }));
  for(const format of ['html','xlsx']) {
    const response=await route.GET(new NextRequest('https://example.test/report?assetId=asset&shareToken=token&report=maintenance&format='+format));
    assert.equal(response.status,200);
    const output=await response.text();
    assert.match(output,/Oil change/);
    assert.doesNotMatch(output,/private|987.?.?654|98% worked|32\.9123|23\.9189|Financed|Insured/);
  }
});

test('cost reports scope rows by asset and withhold other sections from both exports',async()=>{
  const lead=leadFor('Dealer',['costs'],[]);
  const row={assetId:'asset',usageReading:987654,assetValue:987654,supplierName:'Shared vendor',document:{title:'private'}};
  const data={
    assets:[{id:'asset',title:'Tractor',value:987654,usageReading:987654,serialNumber:'private',meta:'private'}],
    invoices:[row,{...row,assetId:'other',supplierName:'private'}],
  };
  const route=load('app/api/my-invoices/report/route.ts',reportMocks({
    'dealer-cost-request':{},'dealer-costs':{},
    'live-shared-asset-access':{requireLiveSharedAsset:async(_,__,permission)=>lookup(lead)(permission)},
    'owner-workspace-access':{filterCostLedgerForWorkspace:async(_,data)=>data},
    'my-invoices':{listMyInvoicesData:async()=>data,calculateMyInvoiceSummary:rows=>({count:rows.length})},
    'my-invoices-report':{buildMyInvoicesOwnerDetails:()=>({}),buildMyInvoicesWorkbook:o=>o,buildMyInvoicesReportHtml:o=>JSON.stringify(o)},
    'cost-budgets':{listCostBudgetHistory:async()=>[]},
  }));
  for(const format of ['html','xlsx']) {
    const response=await route.GET(new NextRequest('https://example.test/report?assetId=asset&shareToken=token&format='+format));
    assert.equal(response.status,200);
    const output=await response.text();
    assert.match(output,/Shared vendor/);
    assert.doesNotMatch(output,/private|987654/);
    assert.equal(JSON.parse(output).hideValues,true);
  }
});

test('specialist inline edits check live grants, stale values and linked records before writing one field',async()=>{
  const base='../../../../../../../lib/';
  let lead,access='active',revoked=false,linked=false,premium=false;
  const writes=[],activity=[],usage=[],actors=[];
  const asset={kind:'tractor',equipmentFamilyKey:'tractors',serialNumber:'VIN',specsJson:{registeredOwner:'Owner',engineNumber:'ENG'}};
  const records={
    insurance:{insuranceStatus:'Insured',listing:'Individually',insurancePolicyNumber:'POL',insuranceInsurerName:'Insurer'},
    finance:{financeStatus:'Financed',financeReferenceNumber:'REF',financierName:'Bank'},
    license:{licenseStatus:'Licensed',licenseRegistrationNumber:'CA 1',titleholder:'Owner'},
  };
  const db={query:async(sql,args)=>{
    if(sql.includes('FROM asset_finance_agreement_assets')) return {rowCount:linked?1:0};
    if(sql.includes('SELECT kind FROM asset_register_items')) return {rowCount:1,rows:[asset]};
    if(sql.includes('FROM asset_register_items a')) return {rowCount:revoked?0:1};
    if(sql.includes('SELECT token,umbrella_id')) return {rowCount:1,rows:[{lead_details:lead.details}]};
    if(sql.includes('INSERT INTO asset_paperwork_revisions')) return writes.push({section:args[2],record:JSON.parse(args[3]),actor:args[4]});
    throw Error(sql);
  }};
  const mocks={
    'business-network-api':api,
    'asset-share-links':{shareLifecycleSql:()=>'true'},
    'guest-leads':{readLeadPage:async()=>lead},
    'external-lead-access':{externalLeadAccess:async()=>({access,user:{id:'partner',name:'Partner'}}),ExternalLeadAccessError:Denied},
    'received-grants':{currentSourceAssets:async()=>['asset']},
    'asset-register-db':{withAssetInputTransaction:run=>run(db),getAssetRegisterItemById:async()=>asset,
      prepareAssetRegisterRevaluation:async()=>{},updateSharedAssetDetails:async(_,owner,id,patch)=>writes.push({owner,id,patch})},
    'asset-history-schema':{setAssetHistoryActor:async(_,actor)=>actors.push(actor)},
    'shared-asset-activity':{ensureSharedAssetActivity:async()=>{},recordSharedAssetActivity:async(_,record)=>activity.push(record)},
    'sharing-foundation':{ensureSharingFoundation:async()=>{},recordSharingUsage:async entry=>usage.push(entry)},
    'register-paperwork-db':{lockLinkedPaperwork:async()=>{},readPaperwork:async(_,id,section)=>({answers:records[section]})},
    'insurance-schedule-members':{scheduleMembers:async()=>({entryId:linked?'group':null})},
    'insurance-policy-premiums':{readPolicyPremiums:async()=>new Map(premium?[['policy',100]]:[])},
    'register-paperwork-live':{applyLivePaperwork:async()=>{}},
  };
  const route=load('app/api/asset-share-links/[token]/assets/[assetId]/inline/route.ts',
    Object.fromEntries(Object.entries(mocks).flatMap(([name,value])=>[[base+name,value],['./'+name,value]])));
  const save=(field,expected,value='New',assetId='asset')=>route.POST({body:{field,value,expected}},{params:{assetId,token:'token'}});
  for(const role of ['Insurer','Financier','Accountant','Licence renewal partner']) {
    lead=leadFor(role,['identity'],['identity']);
    assert.equal((await save('serialNumber','VIN','New','other')).status,404);
    assert.equal((await save('serialNumber','old')).status,409);
    assert.equal((await save('serialNumber','VIN','')).status,400);
    assert.deepEqual((await save('serialNumber','VIN')).data,{ok:true});
    assert.deepEqual(writes.at(-1),{owner:'owner',id:'asset',patch:{serialNumber:'New'}});
    assert.equal((await save('registeredOwner','Owner')).status,role==='Licence renewal partner'?403:200);
    assert.equal((await save('engineNumber','ENG')).status,role==='Licence renewal partner'?403:200);
    assert.equal((await save('insurancePolicyNumber','POL')).status,403);
  }
  assert.equal(activity.length,10);
  assert.equal(usage.length,10);
  assert.ok(activity.every(entry=>entry.actorId==='partner' && Object.keys(entry.after).length===1));
  assert.ok(actors.every(actor=>actor==='partner'));
  for(const [role,category,section,field,expected] of [
    ['Insurer','policy','insurance','insurancePolicyNumber','POL'],
    ['Insurer','policy','insurance','insuranceInsurerName','Insurer'],
    ['Financier','agreement','finance','financierName','Bank'],
    ['Financier','agreement','finance','financeReferenceNumber','REF'],
    ['Licence renewal partner','registration','license','licenseRegistrationNumber','CA 1'],
    ['Licence renewal partner','ownership','license','titleholder','Owner'],
  ]) {
    lead=leadFor(role,[category],[]);
    const count=writes.length;
    assert.equal((await save(field,expected)).status,403);
    lead=leadFor(role,[category],[category]);
    access='read-only';
    assert.equal((await save(field,expected)).status,403);
    access='active';revoked=true;
    assert.equal((await save(field,expected)).status,403);
    revoked=false;
    assert.equal((await save(field,'stale')).status,409);
    if (section!=='license') {
      linked=true;
      assert.equal((await save(field,expected)).status,409);
      linked=false;
    }
    if (section==='insurance') {
      premium=true;
      assert.equal((await save(field,expected)).status,409);
      premium=false;
    }
    assert.equal(writes.length,count);
    assert.deepEqual((await save(field,expected)).data,{ok:true});
    assert.deepEqual(writes.at(-1),{section,record:{...records[section],[field]:field==='licenseRegistrationNumber'?'NEW':'New'},actor:'partner'});
  }
  records.license.titleholderSameAsOwner='Yes';
  assert.equal((await save('titleholder','Owner')).status,409);
  assert.equal((await save('licenseRegistrationNumber','CA 1')).status,403);
  lead=leadFor('Insurer',['policy','insured'],['insured']);
  assert.equal((await save('insuranceInsurerName','Insurer')).status,403);
  lead=leadFor('Dealer',['identity'],['identity']);
  assert.equal((await save('serialNumber','VIN')).status,403);
});
