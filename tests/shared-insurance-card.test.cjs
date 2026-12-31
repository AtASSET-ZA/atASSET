const test=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {insuranceCard,insuranceTopic}=load('lib/shared-insurance-card.ts');
const {audienceRow}=load('lib/register-audience-report.ts');
const {sharedFactEditor}=load('lib/shared-fact-editor.ts');
const asset={kind:'tractor',title:'Tractor',specsJson:{insuranceStatus:'yes',insuranceRenewalDate:'2027-12-11'}};
const individual={Status:'Insured','How is it listed?':'Individually','Sum insured as recorded':115000};
test('the display toggle respects the recorded VAT basis and zero',()=>{
  const card=basis=>insuranceCard({...individual,'Scheduled amount VAT basis':basis});
  assert.equal(card('Including VAT').price(false),'R 100 000 · Excl. VAT');
  assert.equal(card('Excluding VAT').price(true),'R 132 250 · Incl. VAT');
  assert.equal(card('Unknown').netAmount,null);
  assert.equal(card('No VAT').price(true),'R 115 000 · No VAT');
  assert.equal(insuranceCard({...individual,'Sum insured as recorded':0,'Scheduled amount VAT basis':'Excluding VAT'}).netAmount,0);
});
test('a group limit is never presented as an individual sum or an allocation',()=>{
  const row=audienceRow(asset,'Insurer',{listing:'Under a group',group:'Farm',groupAllocation:'No individual allocation'});
  const card=insuranceCard({...row,'Group limit':1000000});
  assert.equal(card.renewal,'11 Dec 2027');
  assert.equal(card.price(false),'No individual allocation');
  assert.equal(card.netAmount,null);
  assert.ok(card.topics.some(t=>t.key==='group'));
  assert.ok(!card.topics.some(t=>t.key==='scheduledAmount'));
  const allocated=insuranceCard({...row,'This asset’s share':50000,'Scheduled amount VAT basis':'Excluding VAT'});
  assert.equal(allocated.price(true),'R 57 500 · Incl. VAT');
});
test('inactive, incomplete and liability policies only offer applicable tasks',()=>{
  for(const Status of ['Not insured','Unknown','Not applicable']){
    const card=insuranceCard({...individual,Status});
    assert.deepEqual(card.topics.map(t=>t.key),['insuranceStatus']);
    assert.equal(card.showAmount,false);
  }
  const pending=insuranceCard({Status:'Insured'});
  assert.equal(pending.showAmount,false);
  assert.ok(pending.topics.some(t=>t.key==='listing'));
  const liability=insuranceCard(audienceRow(asset,'Insurer',{listing:'Individually',cover:'Third party only',liabilityLimit:'2000000'}));
  assert.equal(liability.label,'Liability limit');
  assert.equal(liability.price(true),'R 2 000 000');
  assert.equal(liability.netAmount,null);
  assert.ok(!liability.topics.some(t=>t.key==='scheduledAmount'));
});
test('insurance shortcuts respect grants and route to the corresponding section',()=>{
  for(const [label,topic] of [['Policy','Policy details'],['Renewal','Policy details'],['Confirmed cover type','Policy schedule'],
    ['Sum insured as recorded','Sum insured'],['This asset’s share','Group cover'],['Cover terms · Theft','Cover terms'],['Usual location','Usual location']]){
    assert.equal(sharedFactEditor('Insurer',label,['upload'],'abc'),undefined);
    const editor=sharedFactEditor('Insurer',label,['cover'],'abc');
    assert.equal(insuranceTopic(editor.paperworkKey).label,topic);
  }
});
test('only explicit insurance value sharing can add a valuation to a specialist link',async()=>{
  const id='10000000-0000-4000-8000-000000000001';
  const details={audience:'Insurer',roleActions:['cover']};
  const row={asset_ids:[id],user_id:'owner',lead_details:details,created_at:new Date()};
  const {readPublicAssetShare}=load('lib/asset-share-links.ts',{
    './db':{getDb:()=>({query:async()=>({rows:[row]})})},
    './asset-register-db':{getAssetRegisterItemsByRefs:async()=>[{...asset,id}]},
    './asset-groups':{},'./shared-market-assessment':{},
    './asset-share-snapshot':{assetShareSnapshot:()=>({photoUrls:[],valueExVat:831600})},
  });
  const read=async()=> (await readPublicAssetShare('a'.repeat(43))).assets[0].valueExVat;
  assert.equal(await read(),null);
  details.includeInsuranceAssetValue='false';
  assert.equal(await read(),null);
  details.includeInsuranceAssetValue=true;
  assert.equal(await read(),831600);
  row.display_options={valuation:false};
  assert.equal(await read(),null);
  delete row.display_options;
  details.audience='Accountant';
  assert.equal(await read(),null);
});

test('insurance reviews use the report date, compare like bases and respect group exceptions',()=>{
  const row={...individual,'Scheduled amount VAT basis':'Including VAT','Individual sum insured excl. VAT':100000,
    'Replacement value excl. VAT':130000,'Valuation basis':'Replacement value',Renewal:'2026-12-11'};
  const card=insuranceCard(row,'2026-12-13');
  assert.equal(card.status,'Insured');
  assert.equal(card.renewalLabel,'Confirm renewal · 11 Dec 2026');
  assert.deepEqual(card.prompts.find(p=>p.field==='scheduledAmount')?.comparison,
    {insuredExVat:100000,insuredInclVat:115000,replacementExVat:130000,noVat:false});
  for(const view of [['insured'],['policy','valuation']]){
    const restricted=insuranceCard(row,'2026-12-13',{view,update:[]});
    assert.ok(!restricted.prompts.some(p=>p.comparison),'Both policy and insured amount must be shared');
  }
  assert.equal(insuranceCard(row,'2026-12-10').renewalLabel,'Renewal due in 1 day');
  for(const patch of [{'Cover terms · Theft':'First loss'},{'Valuation basis':'Agreed value'},{'Replacement value excl. VAT':100000},
    {'How is it listed?':'Under a group'},{'Confirmed cover type':'Third party only'}])
    assert.ok(!insuranceCard({...row,...patch}).prompts.some(p=>p.field==='scheduledAmount'));
  const incomplete=insuranceCard({Status:'Insured'});
  assert.ok(incomplete.prompts.some(p=>p.field==='listing'));
  const grouped=insuranceCard({Status:'Insured','How is it listed?':'Under a group','Individual allocation':'No individual allocation'});
  assert.ok(!grouped.prompts.some(p=>p.field==='assetGroupAmount'));
});

test('insurance cards and summaries use the same 60 calendar days, separating overdue renewals',()=>{
  const {audienceSummary}=load('lib/register-audience-report.ts');
  const date='2026-12-31';
  const rows=['2026-12-30','2026-12-31','2027-03-01','2027-03-02','2027-02-29','Not available'].map((Renewal,i)=>({...individual,Asset:String(i),Renewal}));
  assert.deepEqual(rows.map(row=>insuranceCard(row,date).urgent),[true,true,true,false,false,false]);
  const report=audienceSummary('Insurer',rows,date);
  assert.equal(report.find(r=>r.Metric==='Upcoming renewals').Count,2);
  assert.deepEqual(report.filter(r=>r.Action==='Policy renewal').map(r=>r.Asset),['1','2']);
  assert.deepEqual(report.filter(r=>r.Action==='Confirm renewed policy').map(r=>r.Asset),['0']);
});

test('summary keeps liability and group allocations apart from individual cover and links identical names by row',()=>{
  const {recordSummaryRows,partnerSummary}=load('lib/partner-summary.ts');
  const {audienceSummary}=load('lib/register-audience-report.ts');
  const {rowTarget}=load('lib/summary-target.ts');
  const asset={Asset:'Tractor',Status:'Insured',Insurer:'Broker A',Policy:'123',Renewal:'2026-12-25','Scheduled amount VAT basis':'Excluding VAT'};
  const rows=[
    {...asset,...individual,'Individual sum insured excl. VAT':115000},
    {...asset,'Sum insured as recorded':'Group cover','This asset’s share':2000,'Group limit':900000},
    {...asset,'Sum insured as recorded':'Group cover'},
    {...asset,'Liability limit':300000},
    {...asset,Insurer:'Not available',Policy:'Not available',Renewal:'Not available'},
    {Asset:'Tractor',Status:'Not insured'},
  ];
  const summary=recordSummaryRows('Insurer',audienceSummary('Insurer',rows,'2026-12-17'),rows);
  assert.equal(summary.find(r=>r.Metric==='Individual sums insured excl. VAT').Result.replace(/\s/g,''),'R115000');
  assert.equal(summary.find(r=>r.Metric==='Not insured').Result,1);
  const assets=partnerSummary('Insurer',summary).sections.find(s=>s.name==='Asset list').groups[0].rows;
  assert.equal(assets[0].Insurer,'Broker A');
  assert.equal(assets[0].Policy,'123');
  assert.deepEqual(assets.map(r=>r['Insured amount']),['R 115 000 · Excl. VAT','Allocation · R 2 000 · Excl. VAT','Group cover','Liability limit · R 300 000','—','—']);
  assert.deepEqual(summary.filter(r=>r.Action?.startsWith('Add ')).map(rowTarget),[
    {index:4,field:'Insurer',metric:'Missing insurer'},{index:4,field:'Policy',metric:'Missing policy number'},{index:4,field:'Renewal',metric:'Missing renewal date'}]);
  assert.doesNotMatch(JSON.stringify(summary),/900000|"index"|"field"/);
});
