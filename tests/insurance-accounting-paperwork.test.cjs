const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {insuranceCoverOptions,insuranceCoverProfile,toggleCover}=load('lib/asset-insurance-cover.ts');
const {visibleQuestion,paperworkFields,bookFields,validateAnswers,actionFields}=load('lib/register-paperwork.ts');
const {audienceRow,audienceSummary}=load('lib/register-audience-report.ts');
const {recordSummaryRows,partnerSummary}=load('lib/partner-summary.ts');
const {audienceSheet}=load('lib/register-audience-export.ts',{'./report-pdf':{}});
const tractor={kind:'tractor',title:'Farm tractor',specsJson:{insurance_status:'no',insurancePolicyNumber:'OLD-123'},insuredValueExVat:480000};

const {straightLineEstimate,usesStraightLine}=load('lib/straight-line-estimate.ts');
test('straight-line estimates use completed service years and actual days through the reporting date',()=>{
  const asset={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',acquisitionCost:'110000',residual:'10000',residualVat:'No VAT',
    life:'5',start:'2024-01-01',vatBasis:'No VAT'};
  const estimate=(date,changes={})=>straightLineEstimate({...asset,...changes},date);
  assert.deepEqual(estimate('2024-12-31'),{carrying:'90000.00',accumulated:'20000.00',basis:'No VAT'});
  assert.equal(estimate('2024-06-30').accumulated,'9945.36');
  assert.equal(estimate('2023-12-01').accumulated,'0.00');
  assert.equal(estimate('2032-08-01').carrying,'10000.00');
  assert.equal(estimate('2025-02-28',{start:'2024-02-29'}).accumulated,'20000.00');
  assert.equal(estimate('2024-12-31',{life:'2.5'}).accumulated,'40000.00');
  assert.equal(estimate('2024-12-31',{residual:'11500',residualVat:'Including VAT',vatBasis:'Including VAT'}).carrying,'90000.00');
  assert.equal(estimate('2029-01-01',{residual:'0',residualVat:''}).carrying,'0.00');
  assert.match(estimate('2024-12-31',{residual:'120000'}).message,/Residual value/);
  assert.match(estimate('2024-12-31',{residual:''}).message,/residual value/);
  assert.match(estimate('2024-12-31',{residualVat:'Unknown'}).message,/VAT basis/);
  assert.match(estimate('2024-12-31',{life:'0',start:''}).message,/start date, useful life/);
  assert.match(estimate('2024-12-31',{disposition:'Disposed',disposalDate:'2024-07-01'}).message,/disposed/);
  assert.match(estimate('2023-01-01',{acquisitionDate:'2023-12-01'}).message,/acquisition/);
  assert.match(estimate('2024-06-30',{available:'2024-07-01'}).message,/before the asset is available/);
  assert.equal(estimate('2024-12-31',{available:asset.start}).carrying,'90000.00');
  assert.equal(usesStraightLine(asset),true);
  for (const changes of [{method:'Units of production'},{depreciates:'No'},{treatment:'Inventory'}]) assert.equal(usesStraightLine({...asset,...changes}),false);
});

test('manual overrides flag only the remaining auto-filled figure, including VAT-only changes',()=>{
  const {bookEstimate,estimatedCompanion}=load('lib/straight-line-estimate.ts');
  const estimate=bookEstimate({acquisitionCost:'100000',start:'2024-01-01',life:'5',residual:'0',vatBasis:'Excluding VAT'},'2025-12-31');
  const auto={carrying:'60000.00',accumulated:'40000.00',carryingVat:'Excluding VAT',accumulatedVat:'Excluding VAT'};
  const review=(edits,prior={})=>estimatedCompanion(estimate,{...auto,...prior,...edits},prior,edits);
  assert.equal(review({}),undefined);
  assert.equal(review({carrying:'60000'}),undefined);
  assert.equal(review({carrying:'50000'}),'accumulated');
  assert.equal(review({accumulated:'0'}),'carrying');
  assert.equal(review({carryingVat:'Including VAT'}),'accumulated');
  assert.equal(review({accumulatedVat:'No VAT'}),'carrying');
  assert.equal(review({carrying:'50000',accumulated:'50000'}),undefined);
  assert.equal(review({carrying:'50000',accumulated:'40000'}),undefined);
  assert.equal(review({carrying:'50000'},auto),undefined);
  assert.equal(review({carrying:''}),undefined);
  assert.equal(estimatedCompanion({message:'No estimate'},auto,{},{}),undefined);
});

test('estimate setup prompts for missing residual terms without requiring book values',()=>{
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const {paperworkProgress}=load('lib/paperwork-progress.ts');
  for (const method of ['Straight-line','Diminishing balance']) {
    const a={treatment:'Fixed asset',depreciates:'Yes',method,life:'5',depreciationRate:'20'};
    const progress=changes=>paperworkProgress(['Depreciation terms','Value in your accounts'].map(title=>
      accountingTile(title,{...a,...changes},{documents:0,queuedDocuments:0})));
    assert.equal(progress({}).next.field,'residual');
    assert.equal(progress({}).percent,0);
    assert.match(progress({}).next.caption,/R0/);
    assert.equal(progress({residual:'0'}).percent,100);
    assert.equal(progress({residual:'0.00',residualVat:'Unknown'}).next,undefined);
    assert.equal(progress({residual:'1000',residualVat:'Unknown'}).waiting[0].field,'residual');
    assert.equal(progress({residual:'1000',residualVat:'No VAT'}).next,undefined);
    assert.equal(progress({fullyDepreciated:'Yes'}).next,undefined);
  }
});

test('cover follows the actual type and subtype, including legacy catalogue keys',()=>{
  for(const [kind,specs,cover] of [
    ['tractor',{},'Agricultural motor'],['vehicle',{},'Third party only'],['equipment',{basic_family_label:'Centre pivot'},'Irrigation equipment'],
    ['boat',{},'Hull & equipment'],['tools',{},'Tools & equipment'],['property',{property_asset_subtype:'land'},'Landowner liability'],
    ['property',{propertyAssetSubtype:'building_structure'},'Buildings'],['property',{property_asset_subtype:'solar_installation'},'Solar & power equipment'],
    ['stock',{stock_asset_subtype:'livestock'},'Livestock mortality'],['stock',{stockAssetSubtype:'produce'},'Stored produce'],
    ['manual',{general_asset_category:'portable_electronics'},'Portable all risks'],['manual',{generalAssetCategory:'computers_it'},'Electronic equipment'],
    ['other',{},'Accidental damage']]) {
    assert.ok(insuranceCoverOptions(insuranceCoverProfile({kind,specsJson:specs})).includes(cover),kind+' '+cover);
  }
  for (const [equipmentFamilyKey,equipmentFamilyLabel,specsJson,expected] of [
    ['tractors','Tractors',{},'tractor'],['','Tractors',{},'tractor'],['','',{basic_family_key:'compact_tractor'},'tractor'],
    ['mounted_tractor_forage_harvester','Mounted Forage Harvester',{},'equipment'],
    ['diesel_generator_set','',{basic_sector_key:'industrial'},'power'],['generators','',{},'power'],
    ['oxygen_generator','',{},'equipment'],['milk_cooling_tank','',{},'refrigeration'],
    ['','',{basic_catalogue:{familyKey:'blast_chiller_freezer'}},'refrigeration'],
    ['trailers','',{sectorKey:'agricultural'},'farmTrailer'],['farm_flatbed_trailer','',{basic_sector_key:'agricultural'},'farmTrailer'],
    ['trailers','',{basic_usage_profile:{sectorKey:'motor'}},'vehicle'],['refrigerated_truck','',{sector_key:'motor'},'vehicle'],
    ['crop_application_drone','',{},'drone'],['agricultural_drones','',{},'drone'],
    ['centre_pivot_irrigators','Centre Pivot Irrigators',{},'irrigation'],['bakkies_ldvs','Bakkies / LDVs',{},'vehicle'],
    ['heavy_haul_truck','Heavy-haul truck',{sector_key:'motor'},'vehicle'],
  ]) {
    assert.equal(insuranceCoverProfile({kind:'equipment',equipmentFamilyKey,equipmentFamilyLabel,specsJson}),expected);
  }
  assert.deepEqual(toggleCover(['Comprehensive motor','Accessories'],'Third party only'),['Accessories','Third party only']);
  assert.deepEqual(toggleCover(['Livestock theft'],'Livestock mortality'),['Livestock theft','Livestock mortality']);
});

test('agricultural motor keeps its section, cover level and per-cover limit basis independent',()=>{
  const {tractorScheduleOptions,liabilityOnly}=load('lib/asset-insurance-cover.ts');
  const {replaceCoverTerm,coverTerms}=load('lib/insurance-cover-terms.ts');
  const field=paperworkFields.insurance.flat().find(f=>f.key==='agriculturalMotorLevel');
  const answers={insuranceStatus:'Insured',cover:'Agricultural motor',listing:'Individually'};
  assert.ok(visibleQuestion(field,answers));
  assert.ok(!visibleQuestion(field,{...answers,insuranceStatus:'Not insured'}));
  assert.ok(!visibleQuestion(field,{...answers,cover:'Machinery damage'}));
  assert.ok(actionFields('insurance','cover').includes(field.key));
  assert.deepEqual(validateAnswers('insurance',{[field.key]:'Comprehensive'}),{[field.key]:'Comprehensive'});
  assert.throws(()=>validateAnswers('insurance',{[field.key]:'First loss'}));
  assert.ok(!tractorScheduleOptions('').includes('Third party only'));
  assert.ok(tractorScheduleOptions('Third party only').includes('Third party only'));
  assert.equal(liabilityOnly({...answers,agriculturalMotorLevel:'Third party only'}),true);
  assert.equal(liabilityOnly({...answers,cover:'Agricultural motor\nMachinery damage',agriculturalMotorLevel:'Third party only'}),false);
  const other={cover:'Theft',scope:'Group',limit:'200000'};
  const agricultural={cover:'Agricultural motor',limit:'0',excess:'1000'};
  const raw=replaceCoverTerm([other,agricultural],{...agricultural,basis:'First loss'});
  assert.deepEqual(coverTerms(raw),[other,{...agricultural,basis:'First loss'}]);
  const insured={...tractor,specsJson:{insuranceStatus:'yes'}};
  const row=audienceRow(insured,'Insurer',{...answers,agriculturalMotorLevel:'Comprehensive',coverTerms:raw});
  assert.equal(row[field.label],'Comprehensive');
  assert.equal(row['Confirmed cover type'],'Agricultural motor (Comprehensive)');
  assert.match(row['Cover terms · Agricultural motor'],/First loss.*R 0/);
  const older=audienceRow(insured,'Insurer',answers);
  assert.notEqual(older[field.label],'Comprehensive');
});

test('insurance status gates confirmed policy facts and omits retired cover requests',()=>{
  const old={listing:'Under a group',group:'Fleet',cover:'Fire',requested:'Machinery damage',excess:'1500',vatBasis:'Excluding VAT'};
  for(const [status,label] of [['no','Not insured'],['unknown','Unknown'],['not_applicable','Not applicable']]) {
    const row=audienceRow({...tractor,specsJson:{...tractor.specsJson,insurance_status:status}},'Insurer',old);
    assert.equal(row.Status,label);
    for(const key of ['Policy','Group reference','Renewal','Confirmed cover type','Individual sum insured excl. VAT']) assert.ok(!(key in row),key);
    assert.ok(!Object.hasOwn(row,'Requested cover'));
    const summary=recordSummaryRows('Insurer',audienceSummary('Insurer',[row],'2026-12-02'),[row]);
    assert.ok(!JSON.stringify(summary).includes('requested cover'));
    const preview=partnerSummary('Insurer',summary);
    assert.ok(!preview.sections.find(s=>s.name==='Asset list').columns.includes('Requested cover'));
    assert.equal(preview.sections.find(s=>s.name==='Asset list').groups[0].rows[0]['Confirmed cover'],'—');
    assert.ok(!JSON.stringify(audienceSheet('Assets','Insurance','2026-12-02',[row])).includes('OLD-123'));
  }
  assert.throws(()=>validateAnswers('insurance',{requested:'Fire'}),/Invalid paperwork field/);
  assert.ok(!actionFields('insurance','cover').includes('requested'));
  const active=audienceRow({...tractor,specsJson:{insuranceStatus:'yes'}},'Insurer',{listing:'Individually',cover:'Third party only',liabilityLimit:'1000000'});
  assert.equal(active['Confirmed cover type'],'Third party only');
  assert.equal(active['Liability limit'],'1000000');
  assert.ok(!Object.hasOwn(active,'Individual sum insured excl. VAT'));
  const groupField=paperworkFields.insurance.flat().find(f=>f.key==='groupLimit');
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Insured',listing:'Under a group'}),false);
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Insured',listing:'Under a group',group:'Fleet'}),true);
  assert.equal(visibleQuestion(groupField,{insuranceStatus:'Not insured',listing:'Under a group'}),false);
});

test('treatment, depreciation and disposal gate book figures in the form and report',()=>{
  const stale={depreciates:'Yes',method:'Straight line',carrying:'0',accumulated:'45000',bookDate:'2026-12-01',disposalDate:'2026-01-01',disposition:'Held'};
  for(const [treatment,books,depreciation] of [['Fixed asset',true,true],['Inventory',true,false],['Expensed',false,false],['Needs review',false,false],['Biological asset',true,true],['Investment property',true,true],['Other',true,true]]) {
    const answers={...stale,treatment};
    const row=audienceRow(tractor,'Accountant',answers);
    assert.equal(visibleQuestion(bookFields[0],answers),books);
    assert.equal(row['Carrying amount'],books?'0':undefined);
    assert.equal(row['Accumulated depreciation'],depreciation?'45000':undefined);
    assert.equal(row['Depreciation method'],depreciation?'Straight line':undefined);
    assert.equal(row['Disposal date'],undefined);
  }
  const old=audienceRow(tractor,'Accountant',{bookDate:'2025-01-01',carrying:'0',disposalDate:'2025-02-01'});
  assert.equal(old['Carrying amount'],'0');
  assert.equal(old['Disposal date'],'2025-02-01');
});

test('custom treatments and VAT bases reach accountant summaries and exports',()=>{
  const {specialistTreatment,treatmentChoices} = load('lib/accounting-paperwork.ts');
  assert.ok(!treatmentChoices(specialistTreatment(tractor),'').includes('Investment property'));
  assert.ok(treatmentChoices(specialistTreatment({kind:'property',specsJson:{propertyAssetSubtype:'building_structure'}}),'').includes('Investment property'));
  assert.ok(treatmentChoices(specialistTreatment({kind:'stock',specsJson:{stock_asset_subtype:'livestock'}}),'').includes('Biological asset'));
  const row=audienceRow(tractor,'Accountant',{treatment:'Other',customTreatment:'Leasehold interest',carrying:'10000',bookDate:'2026-12-02',carryingVat:'Including VAT'});
  const summary = recordSummaryRows('Accountant',[],[row])[0];
  assert.equal(summary.Treatment,'Other · Leasehold interest');
  assert.equal(summary['Carrying amount'],'10000');
  assert.equal(summary['VAT basis'],'Including VAT');
  assert.ok(JSON.stringify(audienceSheet('Assets','Accounting','2026-12-02',[row])).includes('Leasehold interest'));
  assert.ok(!actionFields('accounting','books').includes('customTreatment'));
  assert.ok(actionFields('accounting','books').includes('carryingVat'));
});

test('all four paperwork sections accept partial answers without waiting or review fields',()=>{
  const legacy={waiting:'Waiting for information',waitingField:'Other',waitingFor:'old pending item',waitingFrom:'old contact',reviewOn:'2026-12-03'};
  const actions={finance:['confirmStatus','agreementDetails','agreementTerms','statement','security','settlement','release','editNote'],insurance:['cover'],license:['licence'],accounting:['classify','books','dispose']};
  const audiences={finance:'Financier',insurance:'Insurer',license:'Licence renewal partner',accounting:'Accountant'};
  for (const [section,grants] of Object.entries(actions)) {
    const keys=paperworkFields[section].flat().map(field=>field.key);
    for (const key of Object.keys(legacy)) {
      assert.ok(!keys.includes(key));
      for(const grant of grants) assert.ok(!actionFields(section,grant).includes(key));
    }
    assert.deepEqual(validateAnswers(section,{}),{});
    const row=audienceRow(tractor,audiences[section],legacy);
    assert.ok(!JSON.stringify(row).includes('old pending item'));
    assert.ok(!Object.hasOwn(row,'Follow-up'));
    const summary=audienceSummary(audiences[section],[row],'2026-12-03');
    assert.doesNotMatch(JSON.stringify(summary),/Waiting for|old pending item|old contact/);
    if (section!=='accounting') assert.ok(!summary.some(entry=>entry.Action));
    else assert.deepEqual(summary.filter(entry=>entry.Action).map(entry=>entry.Action),['Add net book value']);
  }
});

test('changing insurance status preserves history and keeps group limits attached to the right group',async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const {readFileSync}=require('node:fs');
  const db=new PGlite();
  const id='10000000-0000-4000-8000-000000000001';
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,kind text); CREATE TABLE asset_share_links(token text PRIMARY KEY);');
    await db.exec(readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    await db.exec(readFileSync('database/migrations/179-insurance-schedule-members.sql','utf8'));
    await db.exec(readFileSync('database/migrations/177-insurance-group-limit-history.sql','utf8'));
    await db.query("INSERT INTO asset_register_items VALUES($1,'owner','active','tractor')",[id]);
    let live={insuranceStatus:'Insured',insurancePolicyNumber:'First policy',insuredValueExVat:'40000'};
    const client={query:async(sql,args)=>{const r=await db.query(sql,args);return {...r,rowCount:r.rows.length};},release(){}};
    const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},
      './asset-history-schema':{setAssetHistoryActor:async()=>{}},'./register-paperwork-live':{
        livePaperwork:async()=>({...live,coverProfile:'tractor'}),
        applyLivePaperwork:async(db,owner,id,section,previous,next)=>{live=Object.fromEntries(Object.keys(live).map(key=>[key,next[key]]));},
      }});
    const save=(answers,version)=>store.savePaperwork('owner',id,'owner','insurance',answers,version);
    let version=await save({insuranceStatus:'Not insured'},'');
    await db.query("UPDATE asset_paperwork_revisions SET answers=answers || $1::jsonb WHERE id=$2",[JSON.stringify({requested:'Theft',waiting:'Waiting for information',waitingFor:'Archived note',waitingFrom:'Broker',reviewOn:'2026-12-03'}),version]);
    const legacy=await store.readPaperwork('owner',id,'insurance');
    for (const key of ['requested','waiting','waitingFor','waitingFrom','reviewOn']) assert.ok(!Object.hasOwn(legacy.answers,key));
    assert.equal((await db.query('SELECT answers FROM asset_paperwork_revisions WHERE id=$1',[version])).rows[0].answers.waitingFor,'Archived note');
    assert.equal(live.insurancePolicyNumber,'');
    assert.equal(live.insuredValueExVat,'');
    await assert.rejects(save({cover:'Fire'},version),/does not apply/);
    version=await save({insuranceStatus:'Insured',listing:'Under a group',group:'Fleet A',groupLimit:'120000'},version);
    await assert.rejects(save({assetGroupAmount:'120001'},version),/exceeds the group limit/);
    await assert.rejects(store.savePaperwork('owner',id,'partner','insurance',{assetGroupAmount:'120001'},version,undefined,'cover'),/exceeds the group limit/);
    version=await save({insuranceStartDate:'2026-05-01'},version);
    await assert.rejects(save({insuranceRenewalDate:'2026-04-30'},version),/before the policy start/);
    await assert.rejects(store.savePaperwork('owner',id,'partner','insurance',{insuranceRenewalDate:'2026-04-30'},version,undefined,'cover'),/before the policy start/);
    version=await save({insuranceRenewalDate:'2026-05-01'},version);
    await assert.rejects(save({insuranceStartDate:'2026-05-02'},version),/before the policy start/);
    await assert.rejects(save({group:'  '},version),/group reference/);
    version=await save({group:'Fleet B'},version);
    let current=await store.readPaperwork('owner',id,'insurance');
    assert.equal(current.answers.groupLimit,'');
    version=await save({groupLimit:'0'},version);
    current=await store.readPaperwork('owner',id,'insurance');
    assert.equal(Number(current.answers.groupLimit),0);
    version=await save({groupLimit:''},version);
    version=await save({group:''},version);
    await assert.rejects(save({groupLimit:'0'},version),/group reference/);
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.group || '', '');
    version=await save({listing:'Individually',scheduledAmount:'11500',vatBasis:'Including VAT'},version);
    assert.equal(live.insuredValueExVat,'10000');
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.scheduledAmount,'11500');
    await assert.rejects(save({scheduledAmount:'1'},''), /Another user/);
    version=await save({vatBasis:'Unknown'},version);
    assert.equal(live.insuredValueExVat,'');
    const unknown=(await store.readPaperwork('owner',id,'insurance')).answers;
    assert.equal(unknown.scheduledAmount,'11500');
    assert.equal(unknown.vatBasis,'Unknown');
    version=await save({scheduledAmount:'0',vatBasis:'No VAT'},version);
    assert.equal(live.insuredValueExVat,'0');
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.scheduledAmount,'0');
    live.insuredValueExVat='42';
    const editedElsewhere=(await store.readPaperwork('owner',id,'insurance')).answers;
    assert.equal(editedElsewhere.scheduledAmount,'42');
    assert.equal(editedElsewhere.vatBasis,'Excluding VAT');
    version=await save({insuredValueExVat:'115',vatBasis:'Including VAT'},version);
    assert.equal(live.insuredValueExVat,'100');
    const damageTerms=JSON.stringify([{cover:'Agricultural motor',basis:'First loss',limit:'50000',excess:'1000'}]);
    version=await save({cover:'Agricultural motor',agriculturalMotorLevel:'Comprehensive',coverTerms:damageTerms},version);
    version=await save({agriculturalMotorLevel:'Third party only'},version);
    const liability=await store.readPaperwork('owner',id,'insurance');
    assert.deepEqual(JSON.parse(liability.answers.coverTerms).map(({updated,...term})=>term),[{cover:'Agricultural motor',excess:'1000'}]);
    await save({insuranceStatus:'Not insured'},version);
    assert.equal((await store.readPaperwork('owner',id,'insurance')).answers.scheduledAmount,'');
    const limits=await db.query('SELECT DISTINCT ON(scope) scope[3] AS reference,amount FROM insurance_group_limit_history ORDER BY scope,id DESC');
    assert.deepEqual(limits.rows.filter(r=>r.amount!==null).map(r=>r.reference),['fleet a']);
    const history=await db.query('SELECT answers FROM asset_paperwork_revisions ORDER BY id');
    assert.equal(history.rows[0].answers.insurancePolicyNumber,'First policy');
    assert.equal(history.rows[1].answers.requested,'Theft');
    assert.ok(history.rows.slice(2).every(r=>!Object.hasOwn(r.answers,'requested')));
    assert.ok(history.rows.every(r=>!Object.hasOwn(r.answers,'coverProfile')));
  } finally {await db.close();}
});

test('cover terms retain the schedule amount and basis when the register rounds its net value',()=>{
  const {insuranceSchedule, scheduledAmountExVat, scheduleVatLabel}=load('lib/insurance-schedule.ts');
  const saved={listing:'Individually',scheduledAmount:'700000',vatBasis:'Including VAT',insuredValueExVat:scheduledAmountExVat('700000','Including VAT')};
  const gross=insuranceSchedule(saved,608696);
  assert.deepEqual(gross,{scheduledAmount:'700000',vatBasis:'Including VAT'});
  assert.equal(scheduleVatLabel(gross.vatBasis),'incl. VAT');
  const net=insuranceSchedule({...saved,scheduledAmount:'608696',insuredValueExVat:'608696',vatBasis:'Excluding VAT'},608696);
  assert.deepEqual(net,{scheduledAmount:'608696',vatBasis:'Excluding VAT'});
  assert.equal(scheduleVatLabel(net.vatBasis),'excl. VAT');
  assert.deepEqual(insuranceSchedule(saved,650000),{scheduledAmount:'650000',vatBasis:'Excluding VAT'});
  assert.deepEqual(insuranceSchedule(saved,null),{scheduledAmount:'',vatBasis:''});
});

test('fixed excess uses rand grouping while the percentage and policy wording are preserved',()=>{
  const {formatInsuranceExcess}=load('lib/insurance-excess.ts');
  for (const [value, expected] of [['10000','R 10 000'],['R 10 000','R 10 000'],['2500.50','R 2 500.50'],
    ['0','R 0'],['',''],['5%','5%'],['5% of the claim, minimum R 2 500','5% of the claim, minimum R 2 500'],['Nil','Nil']]) {
    assert.equal(formatInsuranceExcess(value),expected);
  }
});

test('individual insurance schedules preserve their basis and contribute only a known exclusive amount',()=>{
  const asset={...tractor,insuredValueExVat:11500,specsJson:{insuranceStatus:'yes'}};
  const legacy={listing:'Individually',vatBasis:'Including VAT',insuredValueExVat:'11500'};
  const row=audienceRow(asset,'Insurer',legacy);
  assert.equal(row['Sum insured as recorded'],'11500');
  assert.equal(row['Individual sum insured excl. VAT'],10000);
  const normalized=audienceRow({...asset,insuredValueExVat:10000},'Insurer',{...legacy,scheduledAmount:'11500',insuredValueExVat:'10000'});
  assert.deepEqual(normalized,row);
  const unknown=audienceRow({...asset,insuredValueExVat:null},'Insurer',{...legacy,vatBasis:'Unknown',scheduledAmount:'775',insuredValueExVat:''});
  assert.equal(unknown['Sum insured as recorded'],'775');
  assert.equal(unknown['Individual sum insured excl. VAT'],'Not available');
  const metrics=audienceSummary('Insurer',[row,unknown],'2026-12-02');
  assert.equal(metrics.find(r=>r.Metric==='Individual sums insured excl. VAT').Count.replace(/\s/g,''),'R10000');
  assert.ok(!metrics.some(r=>r.Metric==='Insured amount missing'));
});

test('accountant and owner totals keep separately recorded VAT bases and zeroes',()=>{
  const rows=[['11500','Including VAT'],['10000','Excluding VAT'],['0','No VAT'],['300','']].map(([carrying,carryingVat])=>
    audienceRow(tractor,'Accountant',{assetClass:'Tractors',treatment:'Fixed asset',depreciates:'Yes',bookDate:'2026-12-02',carrying,carryingVat,accumulated:carrying,accumulatedVat:carryingVat}));
  const {ownerOverview}=load('lib/register-owner-report.ts');
  const owner=ownerOverview(rows,[{name:'Accounting',rows}],'2026-12-02');
  const accountant=audienceSummary('Accountant',rows,'2026-12-02');
  for (const [basis,amount] of [['Including VAT','R11500'],['Excluding VAT','R10000'],['No VAT','R0'],['VAT basis unknown','R300']]) {
    for(const [metrics,key] of [[owner,'Recorded net book values'],[accountant,'Tractors · Net book value'],[accountant,'Tractors · Accumulated depreciation']]) {
      assert.equal(metrics.find(r=>r.Metric===key+' · '+basis).Count.replace(/\s/g,''),amount);
    }
  }
});

test('identically named insurance groups retain policy limits, history and disclosure permissions', async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const db=new PGlite();
  const sql=name=>require('node:fs').readFileSync('database/migrations/'+name+'.sql','utf8');
  const ids=[1,2,3].map(n=>'10000000-0000-4000-8000-00000000000'+n);
  const live=ids.map((_,i)=>({insuranceStatus:'Insured',insuranceInsurerName:'Farm Insurer',insurancePolicyNumber:i===1?'B':'A'}));
  const terms=JSON.stringify([{cover:'Theft',basis:'First loss',limit:'15000',scope:'This item',period:'Per event',confirmed:'2020-10-01'}]);
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text); CREATE TABLE asset_share_links(token text PRIMARY KEY)');
    await db.exec(sql('170-register-paperwork'));
    await db.exec(sql('179-insurance-schedule-members'));
    await db.exec(sql('188-insurance-policy-premiums'));
    await db.exec(sql('177-insurance-group-limit-history'));
    await db.exec(sql('177-insurance-group-limit-history'));
    const client={release(){},async query(q,args){const r=await db.query(q,args);return {...r,rowCount:r.rows.length};}};
    const pool={getDb:()=>({...client,connect:async()=>client})};
    const store=load('lib/register-paperwork-db.ts',{'./db':pool,'./asset-history-schema':{setAssetHistoryActor:async()=>{}},
      './register-paperwork-live':{livePaperwork:async(_,id)=>live[ids.indexOf(id)],applyLivePaperwork:async()=>{}}});
    const assets=ids.map((id,i)=>({...tractor,id,title:'Test '+i,specsJson:live[i]}));
    const data=load('lib/register-audience-data.ts',{'./db':pool,'./asset-register-db':{getAssetRegisterItemsByRefs:async()=>assets},'./register-share-documents':{eligibleShareDocuments:async()=>[]}});
    const revisions=[];
    for (const [i,id] of ids.entries()) {
      await db.query("INSERT INTO asset_register_items VALUES ($1,'owner','active')",[id]);
      revisions.push(await store.savePaperwork('owner',id,'owner','insurance',{listing:'Under a group',group:'Fleet',cover:'Theft',coverTerms:terms,
        ...(i<2?{groupLimit:i===0?'150000':'450000'}:{})},''));
    }
    for (const [i,id] of ids.entries()) assert.equal(Number((await store.readPaperwork('owner',id,'insurance')).answers.groupLimit),i===1?450000:150000);
    await assert.rejects(store.savePaperwork('owner',ids[2],'owner','insurance',{groupLimit:'900000'},revisions[2],undefined,undefined,undefined,undefined,'123'),/Another user/);
    await db.exec("UPDATE asset_paperwork_revisions SET recorded_at='2020-10-01'; UPDATE insurance_group_limit_history SET recorded_at='2020-10-01'");
    await store.savePaperwork('owner',ids[0],'owner','insurance',{cover:'Fire',groupLimit:'300000'},revisions[0]);
    const past=await data.buildAudienceReport('owner',ids,'Insurer','2020-10-15');
    assert.equal(past.rows[0]['Confirmed cover type'],'Theft');
    assert.match(past.rows[0]['Cover terms · Theft'],/First loss/);
    assert.deepEqual(past.rows.map(r=>Number(r['Group limit']) || null),[150000,450000,null]);
    assert.equal(past.summary.filter(r=>String(r.Metric).startsWith('Group limit ·')).length,2);
    const privateReport=await data.buildAudienceReport('owner',ids,'Insurer','2020-10-15',{token:'sample'});
    assert.ok(!JSON.stringify(privateReport).includes('450000'));
    const before=await data.buildAudienceReport('owner',ids,'Insurer','2019-12-31');
    assert.equal(before.rows[0].Status,'Unknown');
    assert.ok(!('Group limit' in before.rows[0]));
  } finally {await db.close();}
});

test('owners can reopen grouped assets without exposing membership or overwriting a newer selection',async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const db=new PGlite();
  const ids=[1,2,3,4].map(n=>'10000000-0000-4000-8000-00000000000'+n);
  const client={release(){},async query(q,args){const result=await db.query(q,args);return {...result,rowCount:result.rows.length};}};
  const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},
    './asset-history-schema':{setAssetHistoryActor:async()=>{}},
    './register-paperwork-live':{livePaperwork:async()=>({insuranceStatus:'Insured'}),applyLivePaperwork:async()=>{}}});
  const save=(id,answers,version,membership)=>store.savePaperwork('owner',id,'owner','insurance',answers,version,undefined,undefined,undefined,undefined,undefined,membership);
  const read=id=>store.readOwnerPaperwork('owner',id,'insurance');
  try {
    await db.exec('CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text); CREATE TABLE asset_share_links(token text PRIMARY KEY)');
    for (const file of ['170-register-paperwork','179-insurance-schedule-members'])
      await db.exec(require('node:fs').readFileSync('database/migrations/'+file+'.sql','utf8'));
    for (const [i,id] of ids.entries()) await db.query("INSERT INTO asset_register_items VALUES ($1,$2,'active')",[id,i===3?'other':'owner']);
    const initial={ids:ids.slice(0,2),expected:''};
    const version=await save(ids[0],{listing:'Under a group'},'',initial);
    assert.equal((await read(ids[1])).answers.groupAssetIds,initial.ids.join(','));
    assert.equal((await store.readPaperwork('owner',ids[0],'insurance')).answers.groupAssetIds,undefined);
    await assert.rejects(save(ids[0],{},version,{ids:[ids[0],ids[3]],expected:initial.ids.join(',')}),/Choose active assets/);
    const all=ids.slice(0,3);
    const secondVersion=await save(ids[0],{},version,{ids:all,expected:initial.ids.join(',')});
    await assert.rejects(save(ids[0],{},secondVersion,{ids:initial.ids,expected:initial.ids.join(',')}),/Another user/);
    assert.equal((await read(ids[0])).answers.groupAssetIds,all.join(','));
    await save(ids[0],{listing:'Individually'},secondVersion);
    assert.equal((await read(ids[0])).answers.groupAssetIds,'');
    assert.equal((await read(ids[1])).answers.groupAssetIds,all.slice(1).join(','));
    assert.ok(!(await db.query("SELECT answers FROM asset_paperwork_revisions")).rows.some(row=>'groupAssetIds' in row.answers));
  } finally {await db.close();}
});

test('partial answers use the selected depreciation method, licence subtype and cover',()=>{
  const {assetLicenceStatus}=load('lib/licence-share-readiness.ts');
  const pivot={kind:'equipment',specsJson:{familyKey:'centre_pivot_irrigator'}};
  assert.equal(assetLicenceStatus(pivot),'not_applicable');
  assert.equal(assetLicenceStatus({...pivot,specsJson:{...pivot.specsJson,licenseStatus:'yes'}}),'yes');
  const fields=paperworkFields.accounting.flat();
  const visible=(method,key)=>visibleQuestion(fields.find(f=>f.key===key),{treatment:'Fixed asset',depreciates:'Yes',method});
  assert.equal(visible('Units of production','unitName'),true);
  assert.equal(visible('Units of production','life'),false);
  assert.equal(visible('Straight-line','depreciationRate'),false);
  assert.equal(visible('Diminishing balance','depreciationRate'),true);
  assert.equal(visible('Other','methodOther'),true);
  const liability=paperworkFields.insurance.flat().find(f=>f.key==='liabilityLimit');
  assert.equal(visibleQuestion(liability,{insuranceStatus:'Insured',cover:'Comprehensive motor'}),true);
  assert.ok(!actionFields('finance','agreementDetails').includes('financeStatus'));
  assert.deepEqual(actionFields('finance','confirmStatus'),['financeStatus','financeUseReason']);
});

test('explicitly confirming the default insurance answer records it on the asset and preserves owner notes',async()=>{
  let patch;
  const {applyLivePaperwork}=load('lib/register-paperwork-live.ts',{
    './asset-register-db':{updateAssetRegisterItemStatusDetails:async(_owner,item)=>{patch=item;}},
    './asset-site-db':{},'./db':{},'./asset-lifecycle':{},
  });
  const current={insuranceStatus:'Not insured',insuranceNote:'Revisit in March'};
  await applyLivePaperwork({},'owner','asset','insurance',current,{...current},true);
  assert.equal(patch.specsJson.insuranceStatus,'no');
  assert.equal(patch.isInsured,false);
  assert.equal(Object.hasOwn(patch.specsJson,'insuranceNote'),false);
  const note=paperworkFields.insurance.flat().find(field=>field.key==='insuranceNote');
  assert.equal(visibleQuestion(note,current,true),true);
  assert.equal(visibleQuestion(note,current),false);
});

test('paperwork overviews preserve the purchase basis and distinguish deferred, optional and missing details',()=>{
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const {insuranceTile,insuredAmountCaption}=load('components/insurance-paperwork-overview.ts');
  const context={documents:0,queuedDocuments:0,statusRecorded:true};
  for (const [amount,basis,label] of [
    ['700000','Including VAT','R 700 000 incl. VAT'], ['608696','Excluding VAT','R 608 696 excl. VAT'],
    ['0','No VAT','R 0 no VAT'], ['1234.56','Unknown','R 1 234.56 VAT basis to confirm'],
  ]) {
    assert.equal(insuredAmountCaption(amount,basis),'Insured for '+label);
    assert.equal(insuranceTile('Sum insured',{scheduledAmount:amount,vatBasis:basis},true,context).state,basis==='Unknown'?'deferred':'complete');
  }
  const emptyGroup=insuranceTile('Group cover',{groupAssetIds:'1,2'},true,context);
  assert.equal(emptyGroup.state,'partial');
  assert.match(emptyGroup.caption,/This asset’s share · Not recorded/);
  assert.match(emptyGroup.caption,/Group limit · Not recorded/);
  const grouped=insuranceTile('Group cover',{assetGroupAmount:'50000',vatBasis:'Including VAT',group:'Farm',groupLimit:'200000'},true,context);
  assert.match(grouped.caption,/This asset’s share · R 50 000 incl. VAT/);
  assert.match(grouped.caption,/Group limit · R 200 000/);
  const acquisition={acquisitionCost:'100000',acquisitionGross:'115000',acquisitionDate:'2026-12-01'};
  for(const [vatBasis, caption] of [['Including VAT','R 115 000 incl. VAT'],['Excluding VAT','R 100 000 excl. VAT'],['No VAT','R 100 000 no VAT']]) {
    assert.ok(accountingTile('Acquisition details',{...acquisition,vatBasis},context).caption.replace(/\s/g,' ').endsWith(caption));
  }
  assert.equal(accountingTile('Accounting treatment',{treatment:'Needs review'},context).state,'deferred');
  assert.equal(insuranceTile('Notes',{},true,context).state,'optional');
  const a={cover:'Agricultural motor',agriculturalMotorLevel:'Comprehensive'};
  for (const [terms,state] of [[{basis:'First loss'},'partial'],[{basis:'First loss',percent:'25'},'complete'],[{basis:'To confirm'},'deferred']]) {
    assert.equal(insuranceTile('Cover terms',{...a,coverTerms:JSON.stringify([{cover:a.cover,...terms}])},true,context).state,state);
  }
});

test('premium summaries keep the scope, full amount and billing period distinct',()=>{
  const {insuranceTile}=load('components/insurance-paperwork-overview.ts');
  const caption=(title,answers)=>insuranceTile(title,answers,true,{statusRecorded:true}).caption;
  const individual={basis:'Agreed value',excess:'10000',assetPremium:'300.00',assetPremiumPeriod:'Monthly'};
  assert.equal(caption('Valuation, excess & premium',individual),'Agreed value · Excess R 10 000 · Asset premium R 300/month');
  assert.equal(caption('Valuation, excess & premium',{assetPremium:'0'}),'Asset premium R 0 · Confirm frequency');
  assert.match(caption('Policy details',{insuranceInsurerName:'Insurer',insurancePolicyNumber:'123',insuranceRenewalDate:'2099-12-31',
    policyPremium:'4000.55',policyPremiumPeriod:'Annual'}),/Policy premium R 4 000\.55\/year$/);
  assert.match(caption('Group cover',{group:'A',groupLimit:'10000',groupPremium:'450.50',groupPremiumPeriod:'Monthly'}),
    /Group premium · R 450\.50\/month$/);
});

test('dates on owner and shared paperwork summaries use the same calendar day without changing the saved record',()=>{
  const {paperworkDate}=load('lib/paperwork-date.ts');
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const {licenceTile}=load('components/licence-paperwork-overview.ts');
  const {securitySummary}=load('lib/finance-guidance.ts');
  const {describeCoverTerm}=load('lib/insurance-cover-terms.ts');
  const {claimCaption}=load('lib/insurance-claims.ts');
  const day='2026-01-08';
  assert.equal(paperworkDate(day),'08 Jan 2026');
  assert.equal(paperworkDate('2024-02-29'),'29 Feb 2024');
  assert.equal(paperworkDate('2026-02-29'),'Not available');
  assert.equal(paperworkDate(''),'Not available');
  assert.equal(licenceTile('Deregistration details','deregistered',true,{deregistrationDate:day},{}).caption,'Confirmed 08 Jan 2026');
  assert.equal(securitySummary({pledged:'No',released:day}).caption,'Released · 08 Jan 2026');
  assert.equal(describeCoverTerm({cover:'Theft',effective:day,confirmed:day}),'Effective 08 Jan 2026 · Confirmed 08 Jan 2026');
  assert.equal(claimCaption({claims:[],confirmed:day}),'No previous claims · 08 Jan 2026');
  const accounting={acquisitionDate:day,acquisitionCost:'100',vatBasis:'No VAT',bookDate:day,carrying:'0',carryingVat:'No VAT',disposalDate:day};
  for (const title of ['Acquisition details','Value in your accounts','Disposal details'])
    assert.match(accountingTile(title,accounting,{}).caption,/08 Jan 2026/);
  const policy={Asset:'Tractor',Renewal:day};
  const [review,insurance]=recordSummaryRows('Insurer',[{Asset:policy.Asset,Action:'Policy renewal',Date:day}],[policy]);
  assert.equal(insurance.Renewal,'08 Jan 2026');
  assert.equal(review.Date,insurance.Renewal);
  assert.equal(policy.Renewal,day);
  const [asset]=recordSummaryRows('Accountant',[],[{Asset:'Tractor','Book figure date':day}]);
  assert.equal(asset['Book date'],'08 Jan 2026');
  assert.equal(asset['Disposal date'],'—');
});

test('depreciation setup and method-specific terms report progress independently',()=>{
  const {accountingTile}=load('components/accounting-paperwork-overview.ts');
  const base={depreciates:'Yes',method:'Straight-line',start:'2025-01-01'};
  const tile=(topic,answers)=>accountingTile(topic,{...base,...answers},{documents:0,queuedDocuments:0});
  assert.equal(tile('Depreciation setup',{}).caption,'Straight-line · From 01 Jan 2025');
  assert.equal(tile('Depreciation terms',{residual:'0'}).state,'partial');
  assert.equal(tile('Depreciation setup',{available:'2025-01-02'}).state,'partial');
  for (const life of ['0','0.00']) {
    assert.equal(tile('Depreciation terms',{life}).state,'partial');
    assert.throws(()=>validateAnswers('accounting',{life}),/useful life greater than zero/);
  }
  assert.deepEqual(validateAnswers('accounting',{life:'0.25',residual:'0'}),{life:'0.25',residual:'0'});
  assert.equal(tile('Depreciation terms',{life:'8'}).caption,'Useful life · 8 years');
  assert.equal(tile('Depreciation terms',{method:'Diminishing balance',depreciationRate:'20'}).caption,'Annual rate · 20%');
  assert.equal(tile('Depreciation terms',{method:'Units of production',estimatedUnits:'8000'}).state,'partial');
  assert.match(tile('Depreciation terms',{method:'Units of production',estimatedUnits:'8000',unitName:'hours'}).caption,/hours$/);
  assert.equal(tile('Depreciation terms',{method:'Other',residual:'0'}).caption,'Residual value · R 0');
});

test('premiums save and clear as amount-period pairs, and excess wording survives a round trip',()=>{
  const {validateAnswers,includeInsurancePremiumPeriods}=load('lib/register-paperwork.ts');
  for (const key of ['assetPremium','groupPremium','policyPremium']) {
    const period=key+'Period';
    for (const [amount,frequency] of [['100.05','Monthly'],['0','Annual'],['','']]) {
      const patch={[period]:frequency};
      includeInsurancePremiumPeriods(patch,{[key]:amount,[period]:frequency});
      assert.deepEqual(validateAnswers('insurance',patch),{[key]:amount,[period]:frequency});
    }
    for (const patch of [{[key]:'35'},{[period]:'Annual'},{[key]:'35',[period]:''},{[key]:'-2',[period]:'Annual'},{[key]:'',[period]:'Annual'}]) {
      assert.throws(()=>validateAnswers('insurance',patch));
    }
  }
  const {replaceCoverTerm,coverTerms,describeCoverTerm}=load('lib/insurance-cover-terms.ts');
  const specific={cover:'Theft',basis:'Specific limit',limit:'100000',period:'Per event',excess:'5% of claim',excessMode:'Additional'};
  const [term]=coverTerms(replaceCoverTerm([],specific));
  assert.deepEqual(term,specific);
  assert.match(describeCoverTerm(term),/Additional excess 5% of claim/);
  assert.throws(()=>replaceCoverTerm([],{...term,excess:''}));
  assert.deepEqual(coverTerms('[{"cover":"Theft","excess":"5%"}]'),[{cover:'Theft',excess:'5%'}]);
});

test('linked insurance edits follow the selected schedule, preserve asset details and stop on removal',async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const db=new PGlite();
  const ids=[1,2,3,4].map(i=>'20000000-0000-4000-8000-00000000000'+i);
  const [hilux,tractor,van,truck]=ids;
  const client={release(){},async query(sql,args){const r=await db.query(sql,args);return {...r,rowCount:r.rows.length};}};
  const liveKeys=['insuranceStatus','insuranceInsurerName','insurancePolicyNumber','insuredValueExVat','insuranceRenewalDate','insuranceNote'];
  const store=load('lib/register-paperwork-db.ts',{'./db':{getDb:()=>({...client,connect:async()=>client})},
    './asset-history-schema':{setAssetHistoryActor:async()=>{}},
    './register-paperwork-live':{
      livePaperwork:async(_,id)=>(await db.query('SELECT live FROM asset_register_items WHERE id=$1',[id])).rows[0].live,
      applyLivePaperwork:async(_db,_owner,id,_section,_prev,next)=>db.query('UPDATE asset_register_items SET live=$2 WHERE id=$1',
        [id,Object.fromEntries(liveKeys.filter(k=>k in next).map(k=>[k,next[k]]))]),
    }});
  const read=id=>store.readOwnerPaperwork('owner',id,'insurance');
  async function edit(id,patch,members) {
    const old=await read(id);
    return store.savePaperwork('owner',id,'owner','insurance',patch,old.version,undefined,undefined,undefined,undefined,undefined,
      members && {ids:members,expected:old.answers.groupAssetIds});
  }
  const groupTerm={cover:'Theft',scope:'Group',basis:'First loss',limit:'200000',wording:'Hilux condition',excess:'R 750'};
  try {
    await db.exec("CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,lifecycle_state text,live jsonb); CREATE TABLE asset_share_links(token text PRIMARY KEY)");
    await db.exec(require('node:fs').readFileSync('database/migrations/191-insurance-claims.sql','utf8'));
    for (const name of ['170-register-paperwork','177-insurance-group-limit-history','179-insurance-schedule-members','188-insurance-policy-premiums'])
      await db.exec(require('node:fs').readFileSync('database/migrations/'+name+'.sql','utf8'));
    for (const id of ids) await db.query("INSERT INTO asset_register_items VALUES ($1,'owner','active',$2)",[id,{insuranceStatus:'Insured'}]);
    await edit(tractor,{cover:'Theft',listing:'Individually',scheduledAmount:'23000',vatBasis:'Including VAT',excess:'R 500',assetPremium:'210.50',assetPremiumPeriod:'Monthly',insuranceNote:'Tractor note',
      coverTerms:JSON.stringify([{cover:'Theft',wording:'Tractor condition',excess:'5%'}])});
    await edit(hilux,{listing:'Under a group',insuranceInsurerName:'Santam',insurancePolicyNumber:'P1',insuranceStartDate:'2026-02-01',
      insuranceRenewalDate:'2027-02-01',section:'Item 1',cover:'Theft',coverTerms:JSON.stringify([groupTerm]),group:'Fleet',groupPremium:'7200',groupPremiumPeriod:'Annual',groupLimit:'300000',assetGroupAmount:'35000',excess:'R 10 000'},[hilux,tractor]);
    let a=(await read(tractor)).answers;
    assert.equal(a.listing,'Under a group');
    assert.equal(a.insurancePolicyNumber,'P1');
    assert.equal(a.insuranceInsurerName,'Santam');
    assert.equal(a.section,'Item 1');
    assert.equal(a.insuranceStartDate,'2026-02-01');
    assert.equal(Number(a.groupLimit),300000);
    assert.equal(a.assetGroupAmount,'23000');
    assert.equal(a.groupPremium,'7200');
    assert.equal(a.groupPremiumPeriod,'Annual');
    assert.equal(a.assetPremium,'210.50');
    assert.equal(a.assetPremiumPeriod,'Monthly');
    const staleVersion=(await read(hilux)).version;
    await edit(tractor,{groupPremium:'650',groupPremiumPeriod:'Monthly'});
    assert.equal((await read(hilux)).answers.groupPremium,'650');
    assert.equal((await read(hilux)).answers.groupPremiumPeriod,'Monthly');
    assert.equal((await read(hilux)).answers.assetPremium,undefined);
    const assets=[hilux,tractor].map(id=>({kind:'tractor',id,title:id,specsJson:{insuranceStatus:'Insured'}}));
    const reports=load('lib/register-audience-data.ts',{
      './db':{getDb:()=>client},'./asset-register-db':{getAssetRegisterItemsByRefs:async()=>assets},
      './register-share-documents':{eligibleShareDocuments:async()=>[]},
    });
    const date=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
    const claims=['Draft','Submitted','Under assessment','Settled'].map(status=>({status,date,notes:'Private incident detail'}));
    await db.query("INSERT INTO asset_claim_history(owner_id,asset_id,claims) VALUES ('owner',$1,$2)",[tractor,JSON.stringify(claims)]);
    const report=await reports.buildAudienceReport('owner',[hilux,tractor],'Insurer',date);
    assert.equal(report.summary.find(s=>s.Metric==='Claims requiring attention').Result,2);
    assert.equal(report.summary.find(s=>s.Metric==='Claims requiring attention').Coverage,'Across 1 asset');
    assert.equal(report.summary.filter(s=>s.Action==='Review claims').length,1);
    assert.equal(report.summary.find(s=>s.Section==='Asset list' && s.Asset===tractor)['Outstanding claims'],2);
    assert.doesNotMatch(JSON.stringify(report),/Private incident detail/);
    assert.deepEqual(report.rows.map(row=>row['Shared group premium']),['650',undefined]);
    assert.equal(report.rows[1]['Premium for this asset'],'210.50');
    const cards=await reports.buildAudienceReport('owner',[hilux,tractor],'Insurer',date,{includeGroupFigures:true,includeCardDetails:true,token:'test'});
    assert.deepEqual(cards.rows.map(row=>row['Shared group premium']),['650','650']);
    assert.deepEqual(cards.rows.map(row=>Number(row['Group limit'])),[300000,300000]);
    assert.equal(cards.summary.filter(row=>row.Metric?.startsWith('Group limit · ')).length,1);
    const restricted=await reports.buildAudienceReport('owner',[hilux,tractor],'Insurer',date,{includeGroupFigures:false,token:'test',actorId:'agent'});
    assert.ok(restricted.rows.every(row=>!('Shared group premium' in row)));
    // An individual entry and a group on the same policy share a single premium.
    const identity={insuranceInsurerName:'SANTAM',insurancePolicyNumber:'p1'};
    await edit(van,{...identity,listing:'Individually',assetPremium:'150',assetPremiumPeriod:'Monthly'});
    async function savePremium(id,snapshot,amount,period,actor='owner',extra={}) {
      const patch={policyPremium:amount,policyPremiumPeriod:period,...extra};
      const expected=Object.fromEntries([...Object.keys(patch),'insuranceInsurerName','insurancePolicyNumber']
        .map(key=>[key,snapshot.answers[key] || '']));
      return store.savePaperwork('owner',id,actor,'insurance',patch,snapshot.version,undefined,undefined,expected);
    }
    await assert.rejects(savePremium(truck,await read(truck),'100','Monthly'),/insurer and policy number/);
    const before=await read(van);
    await savePremium(tractor,await read(tractor),'3000.75','Monthly');
    assert.equal((await read(van)).answers.policyPremium,'3000.75');
    assert.equal((await read(hilux)).answers.policyPremiumPeriod,'Monthly');
    assert.equal((await read(tractor)).answers.assetPremium,'210.50');
    assert.equal((await read(hilux)).answers.groupPremium,'650');
    assert.equal((await store.readPaperwork('owner',van,'insurance',client)).answers.policyPremium,undefined);
    await assert.rejects(savePremium(van,before,'2500','Monthly'),/Another user updated/);
    await assert.rejects(savePremium(van,await read(van),'2500','Monthly','agent'),/Only the owner/);
    const previousKey=await read(truck);
    await assert.rejects(savePremium(truck,previousKey,'99','Monthly','owner',identity),/already has a premium/);
    await edit(truck,{...identity,insuranceInsurerName:'Another insurer'});
    assert.equal((await read(truck)).answers.policyPremium,undefined);
    for (const id of [hilux,tractor,van]) {
      const specsJson=(await db.query('SELECT live FROM asset_register_items WHERE id=$1',[id])).rows[0].live;
      const item=assets.find(asset=>asset.id===id);
      if (item) item.specsJson=specsJson;
      else assets.push({id,title:id,kind:'tractor',specsJson});
    }
    const reportIds=[hilux,tractor,van];
    const policyReport=await reports.buildAudienceReport('owner',reportIds,'Insurer',date);
    const premiums=label=>policyReport.summary.find(s=>s.Metric===label+' premiums · monthly equivalent');
    const cents=money=>Number(money.replace(/\D/g,''));
    assert.equal(cents(premiums('Policy').Result),300075);
    assert.equal(cents(premiums('Group').Result),65000);
    assert.equal(cents(premiums('Asset').Result),36050);
    assert.match(premiums('Policy').Coverage.replace(/\s/g,''),/36009[.,]00peryear/);
    const totals=policyReport.summary.filter(row=>row.Metric?.startsWith('Whole policy premium'));
    assert.equal(totals.length,1);
    assert.match(totals[0].Result.replace(/\s/g,''),/3000[.,]75monthly/);
    assert.equal(policyReport.rows[0]['Shared group premium'],'650');
    assert.equal(policyReport.rows[2]['Premium for this asset'],'150');
    assert.ok(policyReport.rows.every(row=>!Object.hasOwn(row,'Whole policy premium')));
    const sharedReport=await reports.buildAudienceReport('owner',reportIds,'Insurer',date,{includeGroupFigures:true,token:'test'});
    assert.ok(sharedReport.summary.every(row=>!row.Metric?.startsWith('Whole policy premium')));
    assets.pop();
    await savePremium(van,await read(van),'36000','Annual');
    assert.equal((await read(hilux)).answers.policyPremiumPeriod,'Annual');
    await edit(van,{insurancePolicyNumber:'P-2'});
    assert.equal((await read(van)).answers.policyPremium,undefined);
    assert.equal((await read(tractor)).answers.policyPremium,'36000.00');
    const {readPolicyPremiums}=load('lib/insurance-policy-premiums.ts');
    const policyKey=JSON.stringify(['santam','p1']);
    assert.equal((await readPolicyPremiums(client,'another-owner',[policyKey])).size,0);
    assert.equal((await readPolicyPremiums(client,'owner',[policyKey],'2000-01-01')).size,0);
    await db.query("UPDATE insurance_policy_premium_history SET recorded_at='2020-02-01' WHERE amount=3000.75");
    assert.equal((await readPolicyPremiums(client,'owner',[policyKey],'2020-02-02')).get(policyKey).policyPremium,'3000.75');
    await savePremium(hilux,await read(hilux),'','');
    assert.equal((await read(tractor)).answers.policyPremium,undefined);
    await assert.rejects(store.savePaperwork('owner',hilux,'owner','insurance',{groupPremium:'9000',groupPremiumPeriod:'Annual'},staleVersion),/Another user updated/);
    assert.equal(a.scheduledAmount,'23000');
    assert.equal(a.vatBasis,'Including VAT');
    assert.equal(a.excess,'R 500');
    assert.equal(a.insuranceNote,'Tractor note');
    const theft=JSON.parse(a.coverTerms)[0];
    assert.equal(theft.limit,'200000');
    assert.equal(theft.wording,'Tractor condition');
    assert.equal(theft.excess,'5%');
    // A register edit changes this asset's share and preserves the exact VAT-inclusive entry.
    await db.query('UPDATE asset_register_items SET live=live || $2::jsonb WHERE id=$1',
      [tractor,{insuredScheduleAmount:'700000',insuredScheduleVatBasis:'Including VAT',insuredValueExVat:'608696'}]);
    const revised=(await read(tractor)).answers;
    assert.equal(revised.assetGroupAmount,'700000');
    assert.equal(revised.vatBasis,'Including VAT');
    assert.equal((await read(hilux)).answers.assetGroupAmount,'35000');
    const stale=(await read(hilux)).version;
    await edit(tractor,{insurancePolicyNumber:'P2',insuranceRenewalDate:'2028-02-01',section:'Item 2',group:'Vehicles',
      groupLimit:'400000',assetGroupAmount:'19000',coverTerms:JSON.stringify([{...theft,limit:'250000'}])});
    const tractorLive=(await db.query('SELECT live FROM asset_register_items WHERE id=$1',[tractor])).rows[0].live;
    assert.equal(tractorLive.insuredValueExVat,'16521.74');
    assert.equal((await read(tractor)).answers.scheduledAmount,'19000');
    a=(await read(hilux)).answers;
    assert.equal(a.insurancePolicyNumber,'P2');
    assert.equal(a.insuranceRenewalDate,'2028-02-01');
    assert.equal(a.section,'Item 2');
    assert.equal(a.group,'Vehicles');
    assert.equal(Number(a.groupLimit),400000);
    assert.equal(a.assetGroupAmount,'35000');
    assert.equal(a.excess,'R 10 000');
    assert.equal(JSON.parse(a.coverTerms)[0].limit,'250000');
    assert.equal(JSON.parse(a.coverTerms)[0].excess,'R 750');
    await assert.rejects(store.savePaperwork('owner',hilux,'owner','insurance',{section:'stale'},stale),/Another user/);
    await assert.rejects(store.savePaperwork('owner',hilux,'partner','insurance',{section:'out of scope'},(await read(hilux)).version),/Permission/);
    const itemLimit={cover:'Theft',scope:'This item',limit:'4500'};
    await edit(van,{cover:'Theft',coverTerms:JSON.stringify([itemLimit])});
    await edit(hilux,{},[hilux,tractor,van]);
    assert.equal(JSON.parse((await read(van)).answers.coverTerms)[0].limit,'4500');
    assert.equal(JSON.parse((await read(van)).answers.scheduleCoverLimits)[0].limit,'250000');
    await edit(hilux,{},[hilux,van]);
    await edit(van,{insurancePolicyNumber:'P3'});
    assert.equal((await read(hilux)).answers.insurancePolicyNumber,'P3');
    await db.exec('BEGIN');
    await store.syncLinkedStatus(client,'owner','owner','insurance',van,{insuranceStatus:'yes',insurancePolicyNumber:'P4'});
    await db.exec('COMMIT');
    assert.equal((await read(hilux)).answers.insurancePolicyNumber,'P4');
    const detached=(await read(tractor)).answers;
    assert.equal(detached.groupAssetIds,'');
    assert.equal(detached.insurancePolicyNumber,'P2');
    assert.equal(detached.excess,'R 500');
    assert.equal(detached.groupPremium || '','');
    assert.equal(detached.groupPremiumPeriod || '','');
    assert.equal(detached.assetPremium,'210.50');
    await edit(van,{groupPremium:'',groupPremiumPeriod:''});
    assert.equal((await read(hilux)).answers.groupPremium,'');
    assert.equal(JSON.parse(detached.coverTerms)[0].limit,undefined);
    await assert.rejects(edit(truck,{listing:'Under a group',group:'Vehicles',insuranceInsurerName:'Santam',insurancePolicyNumber:'P4',groupLimit:'1234'},[truck,tractor]),/exceeds the group limit/);
    assert.equal((await read(tractor)).answers.groupAssetIds,'');
    await edit(truck,{listing:'Under a group',group:'Vehicles',insuranceInsurerName:'Santam',insurancePolicyNumber:'P4',groupLimit:'123400'},[truck,tractor]);
    assert.equal(Number((await read(tractor)).answers.groupLimit),123400);
    assert.equal(Number((await read(hilux)).answers.groupLimit),400000);
  } finally {await db.close();}
});

test('backfill restores each existing asset share, respects later register edits and is repeatable',async()=>{
  const {PGlite}=require('@electric-sql/pglite');
  const migration=require('node:fs').readFileSync('database/migrations/180-insured-schedule-values.sql','utf8');
  const db=new PGlite();
  try {
    await db.exec('CREATE TABLE asset_register_items(id integer PRIMARY KEY,user_id text,specs_json jsonb); CREATE TABLE asset_paperwork_revisions(id serial,owner_id text,asset_id integer,section text,answers jsonb)');
    for(const [id,live] of [[1,null],[2,1234],[3,null],[4,608696]]) {
      await db.query("INSERT INTO asset_register_items VALUES($1,'owner',$2)",[id,{insuredValueExVat:live}]);
      await db.query("INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers) VALUES('owner',$1,'insurance',$2)",
        [id,{insuranceStatus:'Insured',listing:'Under a group',insuredValueExVat:id===4?'608695.65':'',
          assetGroupAmount:id===4?'700000':'500000',vatBasis:id===4?'Including VAT':id===3?'Unknown':'Excluding VAT',groupLimit:'9000000'}]);
    }
    await db.exec(migration);
    async function specs(id){return (await db.query('SELECT specs_json FROM asset_register_items WHERE id=$1',[id])).rows[0].specs_json;}
    assert.equal((await specs(1)).insuredValueExVat,500000);
    assert.equal((await specs(2)).insuredValueExVat,1234);
    assert.equal((await specs(2)).insuredScheduleAmount,undefined);
    assert.equal((await specs(3)).insuredValueExVat,null);
    assert.equal((await specs(3)).insuredScheduleAmount,'500000');
    assert.equal((await specs(4)).insuredValueExVat,608696);
    assert.equal((await specs(4)).insuredScheduleAmount,'700000');
    await db.exec("ALTER TABLE asset_register_items ADD COLUMN insured_value_ex_vat numeric; UPDATE asset_register_items SET specs_json='{}' WHERE id=1");
    await db.exec(migration);
    assert.equal(Number((await db.query('SELECT insured_value_ex_vat FROM asset_register_items WHERE id=1')).rows[0].insured_value_ex_vat),500000);
    await db.exec("UPDATE asset_register_items SET insured_value_ex_vat=NULL,specs_json=jsonb_build_object('insuredScheduleAmount','') WHERE id=1");
    await db.exec(migration);
    assert.equal((await specs(1)).insuredScheduleAmount,'');
  } finally {await db.close();}
});

test('accounting uses only the allowed identifier on each asset and its review items',()=>{
  const {targetRow,rowTarget}=load('lib/summary-target.ts');
  const date='2026-12-31';
  const rows=Array.from({length:4},(_,i)=>({Asset:'Tractor','Accounting reference':'GL-'+i,'Serial / VIN':'VIN-'+i,
    'Carrying amount':'0','Book figure date':date,'Carrying amount VAT basis':'No VAT','Accumulated depreciation':'15500','Depreciation VAT basis':'Excluding VAT'}));
  const scopes=[['books','purchase'],['books','identity'],['books'],['identity']].map(view=>({view,update:[]}));
  const actions=rows.map((r,index)=>targetRow({Asset:r.Asset,Action:'Check asset',Date:date},{index}));
  const summary=recordSummaryRows('Accountant',actions,rows,undefined,date,scopes);
  const tables=partnerSummary('Accountant',summary).sections;
  for (const name of ['Asset list','Items to review']) {
    const table=tables.find(t=>t.name===name);
    assert.ok(table.columns.includes('Reference'));
    const entries=table.groups[0].rows;
    assert.deepEqual(entries.map(r=>r.Reference),['GL-0','VIN-1',undefined,'VIN-3']);
    assert.deepEqual(entries.map(r=>rowTarget(r).index),[0,1,2,3]);
  }
  const assets=tables.find(t=>t.name==='Asset list').groups[0].rows;
  assert.equal(assets[2]['Book status'],'Confirmed');
  assert.equal(assets[2]['Carrying amount'],'0');
  assert.match(assets[2].Depreciation,/15 500 · Excluding VAT/);
  assert.doesNotMatch(JSON.stringify(assets[3]),/Book|value|depreciation|VAT|Confirmed|Missing/i);
});

test('accounting statuses preserve confirmed zero alongside drafts and keep unconfirmed amounts out of totals',()=>{
  const {rowTarget}=load('lib/summary-target.ts');
  const date='2026-12-31';
  const draft={bookDraft:'Yes',provisionalBookStatus:'Draft',provisionalDate:date,provisionalCarrying:'98765'};
  const current={bookDate:date,carrying:'0',carryingVat:'No VAT',accumulated:'3000',accumulatedVat:'Excluding VAT'};
  const older={bookDate:'2026-11-30',carrying:'1700',carryingVat:'Excluding VAT',accumulated:'350',accumulatedVat:'Including VAT'};
  const rows=[{...current,...draft},{...older,...draft},draft,{},{carrying:'34000',accumulated:'12000'},
    {treatment:'Expensed'},{...current,disposition:'Disposed',disposalDate:'2026-12-01'},
    {acquisitionDate:'2027-02-01',acquisitionCost:'100000'}].map(answers=>
      audienceRow(tractor,'Accountant',{treatment:'Fixed asset',depreciates:'Yes',...answers},date));
  rows.push({Asset:'Books hidden'});
  const metrics=audienceSummary('Accountant',rows,date);
  const summary=recordSummaryRows('Accountant',metrics,rows,undefined,date);
  const entries=summary.filter(r=>r.Section==='Asset list');
  assert.deepEqual(entries.map(e=>e['Book status']),['Confirmed · Draft available','Earlier · Draft available',
    'Draft','Missing','Date to confirm','Not applicable','Disposed','After reporting date',undefined]);
  assert.equal(entries[0]['Carrying amount'],'0');
  assert.doesNotMatch(JSON.stringify(summary),/98765|100000/);
  const read=metric=>String(metrics.find(row=>row.Metric===metric)?.Count).replace(/\s/g,'');
  assert.equal(read('Confirmed book values'),'1');
  assert.equal(read('Earlier book values'),'1');
  assert.equal(read('Draft book values'),'3');
  assert.equal(read('Net book value missing'),'1');
  assert.equal(read('Book dates to confirm'),'1');
  assert.equal(read('Net book value · No VAT'),'R0');
  assert.equal(read('Net book value · Excluding VAT'),'R1700');
  assert.equal(read('Accumulated depreciation · Excluding VAT'),'R3000');
  assert.equal(read('Accumulated depreciation · Including VAT'),'R350');
  assert.doesNotMatch(JSON.stringify(metrics),/34000|12000|98765|100000/);
  const targets=summary.filter(r=>r.Section==='Items to review').map(rowTarget);
  assert.deepEqual(targets.filter(t=>t.metric==='Draft book values').map(t=>t.index),[0,1,2]);
  assert.ok(targets.some(t=>t.index===4 && t.field==='Book figure date'));
  assert.ok(targets.every(t=>t.index<7 && metrics.some(row=>row.Metric===t.metric)));
});

test('accounting estimates use only visible purchase and depreciation inputs and stay separate from confirmed values',()=>{
  const {projectSharedRows}=load('lib/scoped-audience-report.ts');
  const date='2026-12-31';
  const terms={treatment:'Fixed asset',acquisitionDate:'2026-01-01',acquisitionCost:'100000',vatBasis:'No VAT',
    depreciates:'Yes',start:'2026-01-01',life:'5',residual:'0',method:'Straight-line'};
  const row=overrides=>audienceRow(tractor,'Accountant',{...terms,...overrides},date);
  const rows=[row(),row({method:'Diminishing balance',depreciationRate:'30'}),row({method:'Units of production'})];
  const metrics=audienceSummary('Accountant',rows,date);
  const entries=recordSummaryRows('Accountant',metrics,rows,undefined,date).filter(r=>r.Section==='Asset list');
  assert.deepEqual(entries.map(e=>[e['Book status'],e['Carrying amount'],e['VAT basis']]),
    [['Estimated','80000.00','No VAT'],['Estimated','70000.00','No VAT'],['Missing','—','—']]);
  assert.equal(metrics.find(r=>r.Metric==='Estimated book values').Count,2);
  assert.ok(!metrics.some(r=>/Net book value · |Accumulated depreciation · /.test(r.Metric)));
  for(const view of [['books'],['books','classification'],['purchase','classification'],['books','purchase']]){
    const scope={view,update:[]};
    const permitted=projectSharedRows(rows,'Accountant','accounting',scope);
    const shared=recordSummaryRows('Accountant',audienceSummary('Accountant',permitted,date),permitted,scope,date);
    assert.doesNotMatch(JSON.stringify(shared),/Estimated|80000|70000/);
  }
});

test('accounting movement links respect each register’s financial period and the exact selected date',()=>{
  const {rowTarget}=load('lib/summary-target.ts');
  const date='2026-12-31';
  const entries=['2026-02-28','2026-03-01','2026-12-31','2027-01-01'].map(day=>({
    Asset:'Tractor','Acquisition date':day,'Disposal date':day,'Financial period start':'2026-03-01'}));
  const rows=audienceSummary('Accountant',entries,date);
  for(const [metric,field] of [['Additions year to date','Acquisition date'],['Disposals year to date','Disposal date']]) {
    assert.equal(rows.find(row=>row.Metric===metric).Count,2);
    assert.deepEqual(rows.map(rowTarget).filter(target=>target?.metric===metric),[{index:1,field,metric},{index:2,field,metric}]);
  }
});
