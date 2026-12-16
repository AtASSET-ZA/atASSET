const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');
test('group finance reopens from every member, records one balance and rolls back failed edits', async () => {
  const pg = new PGlite();
  const ids = [1,2,3,4].map(i => '10000000-0000-4000-8000-00000000000'+i);
  const query=(sql,params)=>pg.query(sql,params);
  const db = {query,connect:async()=>({query,release(){}})};
  let fail = false;
  const {saveFinanceFacility,readFinanceFacility} = load('lib/register-finance-facility.ts',{
    './db':{getDb:()=>db}, './asset-register-db':{updateAssetRegisterItemStatusDetails: async (owner,input,client)=>{
      if (fail && input.assetId===ids[1]) throw Error('asset write failed');
      await client.query('UPDATE asset_register_items SET specs_json=specs_json || $3::jsonb WHERE user_id=$1 AND id=$2',[owner,input.assetId,input.specsJson]);
      return {id:input.assetId};
    }},
  });
  try {
    await pg.exec("CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,title text,lifecycle_state text DEFAULT 'active',specs_json jsonb DEFAULT '{}')");
    await pg.exec("CREATE TABLE asset_share_links(token text PRIMARY KEY)");
    await pg.exec(fs.readFileSync('database/migrations/170-register-paperwork.sql','utf8'));
    const schema = fs.readFileSync('database/migrations/66-accounting-collaboration-foundation.sql','utf8');
    await pg.exec(schema.slice(schema.indexOf('create table if not exists public.asset_finance_agreements'),schema.indexOf('create table if not exists public.asset_accounting_value_snapshots')));
    await pg.exec(fs.readFileSync('database/migrations/182-finance-balloon-basis.sql','utf8'));
    for (const [i,id] of ids.entries()) await pg.query('INSERT INTO asset_register_items(id,user_id,title) VALUES($1,$2,$3)',[id,i===3?'other':'owner','Tractor '+i]);
    const input = {assetId:ids[0],specsJson:{financeReferenceNumber:'F123',financierName:'Bank'}};
    const selection = {members:ids.slice(0,3),balance:'500000',day:'2026-12-01',version:''};
    await assert.rejects(saveFinanceFacility('owner',input,{...selection,members:[ids[0],ids[3]]}),/unavailable/);
    for (const id of ids) await pg.query('UPDATE asset_register_items SET specs_json=$2 WHERE id=$1',
      [id,{financeStatus:'yes',financeType:'bulk_group',financeReferenceNumber:'F123',financierName:'Bank'}]);
    const legacy = await readFinanceFacility('owner',ids[1]);
    assert.deepEqual(legacy.members,selection.members);
    assert.equal(legacy.balance,'');
    await pg.query("INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,actor_id,answers) VALUES('owner',$1,'finance','owner',$2)",[ids[0],{agreementStart:'2026-01-01',agreementEnd:'2029-01-01'}]);
    await pg.query("UPDATE asset_register_items SET specs_json=specs_json || $2::jsonb WHERE id=$1",[ids[1],{financeNote:'Tractor only',financeBoughtForExVat:42000}]);
    await saveFinanceFacility('owner',input,{...selection,version:legacy.version});
    const first = await readFinanceFacility('owner',ids[1]);
    assert.deepEqual(first.members,selection.members);
    assert.equal(Number(first.balance),500000);
    assert.equal((await pg.query('SELECT * FROM asset_finance_agreement_snapshots')).rows.length,1);
    await assert.rejects(saveFinanceFacility('owner',input,{...selection,balance:'0'}),/changed/);
    fail=true;
    await assert.rejects(saveFinanceFacility('owner',input,{...selection,version:first.version,members:ids.slice(0,2),balance:'0'}),/asset write failed/);
    assert.deepEqual(await readFinanceFacility('owner',ids[0]),first);
    fail=false;
    await saveFinanceFacility('owner',input,{...selection,version:first.version,members:ids.slice(0,2),balance:'0'});
    const second=await readFinanceFacility('owner',ids[1]);
    assert.deepEqual(second.details,{financierName:'Bank',financeReferenceNumber:'F123',agreementStart:'2026-01-01',agreementEnd:'2029-01-01'});
    await saveFinanceFacility('owner',{assetId:ids[1],specsJson:{financierName:'ABSA',financeReferenceNumber:'ABSA001'}},
      {...selection,members:second.members,version:second.version,balance:'0.00'});
    assert.equal((await readFinanceFacility('owner',ids[0])).details.financeReferenceNumber,'ABSA001');
    const figures=(await pg.query('SELECT specs_json FROM asset_register_items WHERE id=$1',[ids[1]])).rows[0].specs_json;
    assert.equal(figures.financeNote,'Tractor only');
    assert.equal(figures.financeBoughtForExVat,42000);
    assert.equal((await pg.query('SELECT * FROM asset_finance_agreement_snapshots')).rows.length,2);
    const edited=await readFinanceFacility('owner',ids[0]);
    await saveFinanceFacility('owner',input,{members:edited.members,version:edited.version,terms:{original:'750000',rate:'9.75',balloon:'200000',basis:{purchasePrice:'1000000',percent:'20'}}});
    const fromPeer=await readFinanceFacility('owner',ids[1]);
    assert.deepEqual(fromPeer.terms,{original:'750000.00',rate:'9.7500',balloon:'200000.00',basis:{purchasePrice:'1000000',percent:'20'}});
    assert.equal(Number(fromPeer.balance),0);
    assert.equal(fromPeer.day,edited.day);
    assert.equal((await pg.query('SELECT * FROM asset_finance_agreement_snapshots')).rows.length,2);
    await assert.rejects(saveFinanceFacility('owner',input,{members:edited.members,version:edited.version,terms:{original:'100',rate:'0'}}),/changed/);
    await saveFinanceFacility('owner',input,{members:fromPeer.members,version:fromPeer.version,terms:{...fromPeer.terms,balloon:'0',basis:null}});
    assert.equal(Number((await readFinanceFacility('owner',ids[1])).terms.balloon),0);
    assert.equal(second.id,first.id);
    assert.deepEqual(second.members,ids.slice(0,2));
    assert.equal(Number(second.balance),0);
    assert.equal((await readFinanceFacility('owner',ids[2])).id,'');
    assert.equal((await pg.query('SELECT * FROM asset_finance_agreements')).rows.length,1);
    await pg.query("UPDATE asset_register_items SET specs_json=specs_json || '{\"financeStatus\":\"paid\"}'::jsonb WHERE id=$1",[ids[1]]);
    const afterSettlement = await readFinanceFacility('owner',ids[0]);
    assert.deepEqual(afterSettlement.members,[ids[0]]);
    await saveFinanceFacility('owner',input,{...selection,version:afterSettlement.version,members:[ids[0],ids[2]]});
    assert.equal((await pg.query("SELECT specs_json->>'financeStatus' AS status FROM asset_register_items WHERE id=$1",[ids[1]])).rows[0].status,'paid');
  } finally { await pg.close(); }
});

const {estimateBalance,localFinanceDay}=load('lib/finance-repayments.ts');

const plan={original:'12000',start:'2024-01-01',end:'',rate:'0',term:'',frequency:'Monthly',instalment:'1000',
  due:'2024-01-31',dated:[],description:'',revolving:false,balloon:'',balloonDate:''};
const empty={amount:'',day:''};
function estimate(day,changes={},statement=empty,confirmed=true) {
  return estimateBalance({plan:{...plan,...changes},statement,firstDueConfirmed:confirmed},day);
}
test('next repayments respect explicit and term-based maturity and ignore invalid dates',()=>{
  const {nextScheduledDay}=load('lib/finance-repayments.ts');
  const loan={...plan,start:'2024-01-31',term:'1',due:'2024-02-29'};
  assert.equal(nextScheduledDay(loan,'2024-02-29'),'2024-02-29');
  assert.equal(nextScheduledDay(loan,'2024-03-01'),'');
  assert.equal(nextScheduledDay({...loan,due:'invalid'},'2024-02-01'),'');
  const custom={...loan,frequency:'Other',dated:[{day:'2024-03-05'},{day:'2024-02-11'},{day:'2024-01-02'}]};
  assert.equal(nextScheduledDay(custom,'2024-01-01'),'2024-02-11');
  assert.equal(nextScheduledDay(custom,'2024-02-12'),'');
  assert.equal(nextScheduledDay({...custom,term:'',end:'2024-02-10'},'2024-02-01'),'');
});
test('repayments fall on their actual calendar dates including leap days',()=>{
  assert.equal(estimate('2024-02-28').amount,'11000.00');
  assert.equal(estimate('2024-02-29').amount,'10000.00');
  assert.equal(estimate('2024-03-30').amount,'10000.00');
  assert.equal(estimate('2024-03-31').amount,'9000.00');
  const schedules=[['Weekly','2024-02-07'],['Quarterly','2024-04-30'],['Twice yearly','2024-07-31'],['Annually','2025-01-31']];
  for(const [frequency,day] of schedules) assert.equal(estimate(day,{frequency}).amount,'10000.00',frequency);
  assert.equal(localFinanceDay(new Date('2026-12-06T22:01:00Z')),'2026-12-07');
});
test('John Deere terms estimate with partial, complete and zero statements',()=>{
  const {repaymentTermsEstimate}=load('lib/finance-repayments.ts');
  const day='2026-12-12';
  const terms={...plan,original:'1000000',start:'2026-12-08',end:'2031-12-08',term:'60',rate:'11',due:'',frequency:'',instalment:''};
  const preview=amount=>repaymentTermsEstimate({plan:terms,statement:{day,amount},firstDueConfirmed:false},day);
  assert.equal(preview('').balance.amount,'1001205.48');
  for (const amount of ['1000904.11','0.00']) {
    const {balance,scheduled}=preview(amount);
    assert.equal(balance.amount,amount);
    assert.equal(scheduled.amount,'1001205.48');
  }
});
test('dated statements reset the calculation and payments cover interest first',()=>{
  assert.equal(estimate('2024-01-11',{rate:'36.5',due:'2024-01-11'}).amount,'11120.00');
  assert.equal(estimate('2024-03-31',{}, {amount:'5000',day:'2024-02-29'}).amount,'4000.00');
  assert.equal(estimate('2024-03-31',{rate:''},{amount:'0',day:'2024-02-29'}).amount,'0.00');
  assert.match(estimate('2024-03-31',{rate:''}).issue,/interest rate/);
  assert.match(estimate('2024-02-12',{due:'2024-08-31'},empty,false).issue,/first payment/);
  for(const partial of [{amount:'5000',day:''},{amount:'',day:'2024-02-01'}])
    assert.deepEqual(estimate('2024-02-12',{},partial),estimate('2024-02-12'));
  assert.match(estimate('2024-02-12',{revolving:true}).issue,/revolving/);
});
test('seasonal payments and balloons are applied once, with a floor of zero',()=>{
  const seasonal={frequency:'Seasonal',dated:[{day:'2024-06-01',amount:'4000'},{day:'2024-12-01',amount:'13000'}]};
  assert.equal(estimate('2024-07-15',seasonal).amount,'8000.00');
  assert.equal(estimate('2024-12-01',seasonal).amount,'0.00');
  assert.match(estimate('2025-01-15',seasonal).issue,/dated repayments/);
  assert.match(estimate('2024-02-12',{balloon:'2000'}).issue,/balloon/);
  assert.equal(estimate('2024-03-31',{balloon:'5000',end:'2024-03-31'}).amount,'4000.00');
  assert.match(estimate('2024-04-01',{end:'2024-03-31'}).issue,/end date/);
});

test('confirming a dated estimate records the statement for the individual asset or shared facility',async()=>{
  const pg=new PGlite();
  const client={release(){},async query(sql,params){const r=await pg.query(sql,params);return {...r,rowCount:r.rows.length};}};
  const db={getDb:()=>({...client,connect:async()=>client})};
  const ids=[1,2,3].map(i=>'10000000-0000-4000-8000-00000000000'+i);
  const sql=name=>fs.readFileSync('database/migrations/'+name+'.sql','utf8');
  // Exercise normal finance revision writes; the fixture replaces only the external register and history services.
  const overrides={'./db':db,'./asset-history-schema':{setAssetHistoryActor:async()=>{}},
    './asset-register-db':{
      async getAssetRegisterItemById(owner,id){const {rows}=await client.query('SELECT specs_json FROM asset_register_items WHERE id=$1 AND user_id=$2',[id,owner]);return rows[0] && {specsJson:rows[0].specs_json,isFinanced:true};},
      async updateAssetRegisterItemStatusDetails(owner,input){await client.query('UPDATE asset_register_items SET specs_json=specs_json || $3::jsonb WHERE user_id=$1 AND id=$2',[owner,input.assetId,input.specsJson]);},
    }};
  const paperwork=load('lib/register-paperwork-db.ts',overrides);
  const store=load('lib/finance-repayments-db.ts',{...overrides,'./register-paperwork-db':paperwork});
  const read=async id=>store.ownerRepayments('owner',id,(await paperwork.readPaperwork('owner',id,'finance')).answers);
  try {
    await pg.exec("CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,title text,lifecycle_state text DEFAULT 'active', specs_json jsonb DEFAULT '{}'); CREATE TABLE asset_share_links(token text PRIMARY KEY)");
    await pg.exec(sql('170-register-paperwork'));
    const schema=sql('66-accounting-collaboration-foundation');
    await pg.exec(schema.slice(schema.indexOf('create table if not exists public.asset_finance_agreements'),schema.indexOf('create table if not exists public.asset_accounting_value_snapshots')));
    await pg.exec(fs.readFileSync('database/migrations/182-finance-balloon-basis.sql','utf8'));
    await pg.exec(sql('181-finance-repayments'));
    await pg.exec(sql('181-finance-repayments'));
    for (const [i,id] of ids.entries()) await client.query('INSERT INTO asset_register_items(id,user_id,title,specs_json) VALUES($1,$2,$3,$4)',[id,'owner','Tractor '+i,
      {financeStatus:'yes',financeType:i===0?'asset_specific':'bulk_group',financeMonthlyPaymentExVat:1000,financeOriginalAmountExVat:12000,financeInterestRatePercent:0}]);
    // A partner can classify the shared asset without editing the other assets.
    const changeCover=(type,version,expected,full=true)=>paperwork.savePaperwork('owner',ids[0],'partner','finance',
      {financeType:type},version,undefined,'agreementDetails',{financeType:expected},undefined,undefined,undefined,undefined,full);
    await assert.rejects(changeCover('bulk_group','','asset_specific',false),/cover is unavailable/);
    let revision='',previous='asset_specific';
    for(const type of ['bulk_group','unknown','asset_specific']){
      revision=await changeCover(type,revision,previous);
      const {answers}=await paperwork.readPaperwork('owner',ids[0],'finance',client);
      assert.equal(answers.financeType,type);
      assert.equal(answers.sharedFacility,type==='bulk_group'?'Yes':'No');
      previous=type;
    }
    assert.equal((await client.query('SELECT count(*) FROM asset_paperwork_revisions WHERE asset_id<>$1',[ids[0]])).rows[0].count,0);
    const facilities=load('lib/register-finance-facility.ts',overrides);
    const input={assetId:ids[1],specsJson:{financierName:'Fleet lender'}};
    const initial={members:[ids[1]],version:''};
    await assert.rejects(facilities.saveFinanceFacility('owner',input,initial),/two assets/);
    await facilities.saveFinanceFacility('owner',input,{...initial,agreementOnly:true});
    assert.equal((await read(ids[0])).plan.frequency,'Monthly');
    for(const id of ids.slice(0,2)){
      const before=await read(id);
      await store.saveRepayment('owner',id,before.version,{kind:'schedule',plan:{...plan,frequency:'Annually',term:'36'}});
      const saved=await read(id);
      assert.equal(saved.plan.frequency,'Annually');
      const figure=estimateBalance(saved,'2024-05-01');
      assert.equal(figure.amount,'11000.00');
      await assert.rejects(store.saveRepayment('owner',id,saved.version,{kind:'agree',day:'2024-05-01',amount:'42.00'}),/recalculated/);
      await store.saveRepayment('owner',id,saved.version,{kind:'agree',day:'2024-05-01',amount:figure.amount});
      const agreed=await read(id);
      assert.deepEqual(agreed.agreed,{day:'2024-05-01',amount:'11000.00'});
      assert.equal(Number(agreed.statement.amount),11000);
      assert.equal(agreed.statement.day,'2024-05-01');
      await store.saveRepayment('owner',id,agreed.version,{kind:'agree',...agreed.agreed});
      assert.deepEqual(await read(id),agreed,'Repeated confirmation preserves the same statement and revision');
      await assert.rejects(store.saveRepayment('owner',id,agreed.version,{kind:'clearAgreement',day:'2024-05-01',amount:'42.00'}),/latest balance confirmation/);
      await store.saveRepayment('owner',id,agreed.version,{kind:'clearAgreement',...agreed.agreed});
      const cleared=await read(id);
      assert.equal(cleared.agreed,null);
      assert.deepEqual(cleared.statement,agreed.statement);
      await assert.rejects(store.saveRepayment('owner',id,saved.version,{kind:'statement',statement:{day:'2024-05-02',amount:'8500'}}),/Another user/);
      await store.saveRepayment('owner',id,cleared.version,{kind:'statement',statement:{day:'2024-05-02',amount:'8500'}});
      const latest=await read(id);
      assert.equal(Number(latest.statement.amount),8500);
      assert.equal(estimateBalance(latest,'2025-01-31').amount,'7500.00');
      if (id===ids[1]) {
        const facility=await facilities.readFinanceFacility('owner',id);
        assert.deepEqual(facility.members,[id]);
        await facilities.saveFinanceFacility('owner',input,{members:ids.slice(1),version:facility.version});
        const linked=await facilities.readFinanceFacility('owner',ids[2]);
        assert.equal(linked.id,facility.id);
        await assert.rejects(facilities.saveFinanceFacility('owner',input,{members:[id],version:linked.version,agreementOnly:true}),/Shared facility/);
        const peer=await read(ids[2]);
        assert.equal(peer.plan.term,'36');
        assert.deepEqual(peer,await read(id));
        assert.deepEqual(peer.plan,latest.plan);
        assert.deepEqual(peer.statement,latest.statement);
        assert.equal((await client.query('SELECT count(*)::int AS n FROM asset_finance_agreement_snapshots')).rows[0].n,2);
      }
    }
    // Reproduce old future-dated records without going through current validation.
    const future='2099-12-12';
    await client.query("UPDATE asset_paperwork_revisions SET answers=jsonb_set(answers,'{balanceDate}',to_jsonb($2::text)) WHERE asset_id=$1 AND section='finance'",[ids[0],future]);
    const facility=await facilities.readFinanceFacility('owner',ids[1]);
    await client.query('UPDATE asset_finance_agreement_snapshots SET outstanding_balance_date=$2 WHERE finance_agreement_id=$1',[facility.id,future]);
    for (const id of [ids[0],ids[2]]) {
      const broken=await read(id);
      assert.equal(broken.statement.day,future);
      const save=(version,amount,day)=>store.saveRepayment('owner',id,version,{kind:'statement',statement:{amount,day}});
      await assert.rejects(save(broken.version,'0',future),/up to today/);
      await assert.rejects(save(broken.version,'','2024-06-01'),/valid statement balance/);
      const revision=await save(broken.version,'0','2024-06-01');
      const fixed=await read(id);
      assert.equal(Number(fixed.statement.amount),0);
      assert.equal(fixed.statement.day,'2024-06-01');
      await assert.rejects(save(broken.version,'123','2024-06-02'),/Another user/);
      await assert.rejects(save(fixed.version,'99','2024-05-01'),/on or after/);
      await save(fixed.version,'0.00','2024-06-01');
      assert.deepEqual(await read(id),fixed);
      if (id===ids[2]) {
        assert.deepEqual((await read(ids[1])).statement,fixed.statement);
        const current=await facilities.readFinanceFacility('owner',ids[1]);
        assert.equal(current.version,revision.after);
        assert.notEqual(revision.before,revision.after);
        assert.equal((await client.query('SELECT count(*)::int AS n FROM asset_finance_agreement_snapshots')).rows[0].n,3);
        await assert.rejects(facilities.saveFinanceFacility('owner',input,{members:current.members,version:current.version,balance:'12',day:future}),/up to today/);
      }
    }
    const access={actor:'financier',lock:async()=>{}};
    const sharedRead=()=>store.readSharedRepayments('owner',ids[0],access);
    const sharedSave=(version,edits,grant=access)=>store.saveRepayment('owner',ids[0],version,{kind:'editSchedule',edits},grant);
    const partner=await sharedRead();
    assert.equal(partner.version,(await read(ids[0])).version);
    await assert.rejects(store.readSharedRepayments('owner',ids[1],access),/individual financed asset/);
    await assert.rejects(sharedSave(partner.version,{original:'90000'}),/repayment fields/);
    await assert.rejects(sharedSave(partner.version,{instalment:'2000'},{...access,lock:async()=>{throw Error('Access revoked');}}),/revoked/);
    await sharedSave(partner.version,{frequency:'Quarterly',instalment:'2000'});
    const ownerRecord=await read(ids[0]);
    assert.equal(ownerRecord.plan.frequency,'Quarterly');
    assert.equal(ownerRecord.plan.instalment,'2000');
    assert.equal(ownerRecord.plan.original,partner.plan.original);
    assert.equal((await sharedRead()).version,ownerRecord.version);
    assert.equal((await client.query("SELECT actor_id FROM asset_paperwork_revisions WHERE asset_id=$1 ORDER BY id DESC LIMIT 1",[ids[0]])).rows[0].actor_id,'financier');
    await assert.rejects(sharedSave(partner.version,{instalment:'3000'}),/Another user/);
    await assert.rejects(store.saveRepayment('other',ids[0],'',{kind:'schedule',plan}),/unavailable/);
  } finally {await pg.close();}
});

test('calculated instalments clear the loan on its actual calendar with an additional balloon',()=>{
  const {calculatedInstalment,suggestedFirstDue}=load('lib/finance-repayments.ts');
  const inputs={...plan,due:'2024-02-01',term:'12',instalment:'',balloon:'2400'};
  assert.equal(calculatedInstalment(inputs),'800.00');
  assert.equal(suggestedFirstDue('2024-01-31','Monthly'),'2024-02-29');
  assert.equal(suggestedFirstDue('2024-01-31','Weekly'),'2024-02-07');
  for(const frequency of ['Monthly','Weekly','Quarterly','Twice yearly','Annually']){
    const loan={...inputs,frequency,rate:'12',due:suggestedFirstDue(inputs.start,frequency)};
    const instalment=calculatedInstalment(loan);
    assert.ok(Number(instalment)>0);
    assert.equal(estimate('2025-01-01',{...loan,instalment}).amount,'0.00');
    assert.ok(Number(estimate('2025-01-01',{...loan,instalment:(Number(instalment)-0.01).toFixed(2)}).amount)>0);
  }
  for(const changes of [{revolving:true},{rate:''},{frequency:'Seasonal'},{term:''}])
    assert.equal(calculatedInstalment({...inputs,...changes}),'');
});

test('agreement terms preview carries the same monthly instalment and first date into repayments',()=>{
  const {monthlyInstalmentProposal,calculatedInstalment,agreementEndFromTerm}=load('lib/finance-repayments.ts');
  const terms={...plan,frequency:'',instalment:'',due:'',start:'2024-12-05',original:'1200000',rate:'11',term:'60'};
  const preview=monthlyInstalmentProposal(terms);
  assert.equal(preview.due,'2025-01-05');
  assert.equal(preview.frequency,'Monthly');
  assert.equal(preview.instalment,calculatedInstalment(preview));
  assert.equal(estimateBalance({plan:preview,statement:empty,firstDueConfirmed:true},'2029-12-05').amount,'0.00');
  assert.equal(agreementEndFromTerm(terms.start,terms.term),'2029-12-05');
  assert.ok(Number(monthlyInstalmentProposal({...terms,term:'36'}).instalment)>Number(preview.instalment));
  assert.ok(Number(monthlyInstalmentProposal({...terms,balloon:'100000'}).instalment)<Number(preview.instalment));
  assert.equal(monthlyInstalmentProposal({...preview,due:'2025-01-15'}).due,'2025-01-15');
  assert.equal(monthlyInstalmentProposal({...terms,rate:''}),null);
  assert.equal(monthlyInstalmentProposal({...terms,revolving:true}),null);
});

test('monthly preview replaces a first payment outside the current agreement dates',()=>{
  const {monthlyInstalmentProposal,monthlyInstalmentToReview}=load('lib/finance-repayments.ts');
  const terms={...plan,frequency:'Monthly',original:'1000000',rate:'11',start:'2026-12-08',
    term:'60',end:'2031-12-08',balloon:'0',due:'2025-01-05',instalment:'21745.70'};
  for (const changed of [terms,{...terms,due:'2031-12-09'},{...terms,end:'',due:'2031-12-09'}]) {
    const proposal=monthlyInstalmentProposal(changed);
    assert.equal(proposal.due,'2027-01-08');
    assert.equal(proposal.instalment,'21745.70');
    assert.equal(monthlyInstalmentToReview({plan:changed,firstDueConfirmed:true}).due,proposal.due);
  }
  assert.equal(monthlyInstalmentProposal({...terms,start:'2028-01-31'}).due,'2028-02-29');
  for (const due of [terms.start,terms.end,'2027-01-15']) {
    assert.equal(monthlyInstalmentProposal({...terms,due}).due,due);
  }
});

test('agreement and repayment views use the same balloon and maturity for the John Deere example',()=>{
  const {monthlyInstalmentProposal,balloonSummary}=load('lib/finance-repayments.ts');
  const terms={...plan,original:'1200000',start:'2024-12-05',end:'2029-12-05',rate:'11',due:'',frequency:''};
  const withBalloon=monthlyInstalmentProposal({...terms,balloon:'200000'});
  assert.equal(withBalloon.instalment,'23577.16');
  assert.equal(balloonSummary(withBalloon),'R 200 000 · Due 05 Dec 2029');
  assert.equal(balloonSummary({...withBalloon,balloonDate:'2029-11-30'}),'R 200 000 · Due 30 Nov 2029');
  const without=monthlyInstalmentProposal({...terms,balloon:'0'});
  assert.equal(without.instalment,'26091.64');
  assert.equal(balloonSummary(without),'No balloon');
  assert.equal(balloonSummary(terms),'Assumes no balloon');
});

test('percentage balloons use the purchase price, round once and preserve a matching basis',()=>{
  const {percentageBalloon,matchingBalloonBasis,balloonSummary,monthlyInstalmentProposal}=load('lib/finance-repayments.ts');
  const basis={percent:'5',purchasePrice:'1200000'};
  assert.equal(percentageBalloon(basis),'60000.00');
  assert.equal(percentageBalloon({percent:'5',purchasePrice:'100.10'}),'5.01');
  for (const percent of ['','0','101','-5','3.123']) assert.equal(percentageBalloon({...basis,percent}),'');
  assert.equal(percentageBalloon({...basis,purchasePrice:''}),'');
  assert.equal(matchingBalloonBasis(basis,'60001'),undefined);
  const p={...plan,original:'1000000',rate:'11',start:'2024-12-05',end:'2029-12-05',due:'2025-01-05',
    balloonBasis:basis,balloon:percentageBalloon(basis)};
  assert.match(balloonSummary(p),/R 60 000 · 5% of R 1 200 000 excl. VAT · Due 05 Dec 2029/);
  assert.equal(monthlyInstalmentProposal(p).instalment,monthlyInstalmentProposal({...p,balloonBasis:undefined,balloon:'60000'}).instalment);
});

test('not-applicable finance preserves each use reason and clears it when status changes', () => {
  const {buildFinanceSpecsUpdate} = load('lib/shared-asset-status-input.ts');
  const {financeUseReasons,financePaperworkLabel} = load('lib/asset-finance-status.ts');
  for (const {value,summary} of financeUseReasons) {
    const specs = buildFinanceSpecsUpdate({financeUseReason:value},'not_applicable');
    assert.equal(financePaperworkLabel(specs.financeStatus,specs.financeUseReason),summary);
  }
  assert.equal(buildFinanceSpecsUpdate({financeUseReason:'rented'},'paid').financeUseReason,null);
  assert.equal(Object.hasOwn(buildFinanceSpecsUpdate({},'not_applicable'),'financeUseReason'),false);
  assert.throws(()=>buildFinanceSpecsUpdate({financeUseReason:'invalid'},'not_applicable'),/valid choice/);
  assert.equal(financePaperworkLabel('no'),'Not financed');
});

test('agreement payments follow the frequency and preserve a recorded instalment until Use estimate', () => {
  const {resolvePayments} = load('lib/finance-repayments.ts');
  const plan={frequency:'Monthly',original:'12000',rate:'0',start:'2026-01-01',end:'2027-01-01',term:'12',
    instalment:'',due:'2024-01-01',dated:[],description:'',revolving:false,balloon:'',balloonDate:''};
  const monthly=resolvePayments({plan},{});
  assert.equal(monthly.plan.due,'2026-02-01');
  assert.equal(monthly.plan.instalment,'1000.00');
  const manual=resolvePayments({plan},{frequency:'Quarterly',due:'',instalment:'3500'});
  assert.equal(manual.plan.due,'2026-04-01');
  assert.equal(manual.plan.instalment,'3500');
  assert.equal(manual.automatic,false);
  assert.equal(resolvePayments({plan:manual.plan},{}).plan.instalment,'3500');
  assert.equal(resolvePayments({plan:manual.plan},{instalment:''}).plan.instalment,'3000.00');
  assert.equal(resolvePayments({plan:{...monthly.plan,original:'24000'},automaticInstalment:true},{}).plan.instalment,'2000.00');
});
