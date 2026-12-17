const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');

const { statementDateIssue, statementDateMinimum, estimateBalance } = load('lib/finance-repayments.ts');
const { individualNextPayment } = load('lib/finance-repayments-db.ts');
const start = '2024-07-01';
const early = '2024-06-01';
const today = '2024-12-16';
const id = '10000000-0000-4000-8000-000000000001';
const peer = '10000000-0000-4000-8000-000000000002';

test('the agreement and last valid statement both constrain the statement date', () => {
  assert.equal(statementDateMinimum('', start, today), start);
  assert.equal(statementDateMinimum('2025-01-01', start, today), start);
  assert.match(statementDateIssue(early, '', today, start), /agreement start/);
  assert.equal(statementDateIssue(start, '', today, start), '');
  assert.match(statementDateIssue(start, today, today, start), /16 Dec 2024/);
  assert.equal(statementDateIssue(today, today, today, start), '');
  assert.equal(statementDateIssue(early, '', today, ''), '');
  const plan = { start, end: '', term: '12', original: '120000', rate: '0', balloon: '24000', balloonDate: '',
    revolving: false, frequency: 'Monthly', due: '2024-08-01', dated: [], description: '', instalment: '8000' };
  const estimate = statement => estimateBalance({ plan, statement, firstDueConfirmed: true }, today);
  assert.match(estimate({ day: early, amount: '10000' }).issue, /predates/);
  assert.equal(estimate({ day: '', amount: '' }).amount, '80000.00');
});

test('owner and shared statement writes reject dates before the agreement without changing the balance', async () => {
  const pg = new PGlite();
  const client = { release(){}, async query(sql, params) {
    const result = await pg.query(sql, params);
    return { ...result, rowCount: result.rows.length };
  }};
  const overrides = {
    './db': { getDb: () => ({ ...client, connect: async () => client }) },
    './asset-history-schema': { setAssetHistoryActor: async () => {} },
    './asset-register-db': {
      async getAssetRegisterItemById(owner, assetId) {
        const { rows } = await pg.query('SELECT specs_json FROM asset_register_items WHERE user_id=$1 AND id=$2', [owner, assetId]);
        return { specsJson: rows[0].specs_json, isFinanced: true };
      },
      async updateAssetRegisterItemStatusDetails(owner, input) {
        await pg.query('UPDATE asset_register_items SET specs_json=specs_json || $3::jsonb WHERE user_id=$1 AND id=$2', [owner, input.assetId, input.specsJson]);
      },
    },
  };
  const paperwork = load('lib/register-paperwork-db.ts', overrides);
  const store = load('lib/finance-repayments-db.ts', { ...overrides, './register-paperwork-db': paperwork });
  const { saveFinanceFacility, readFinanceFacility } = load('lib/register-finance-facility.ts', overrides);
  const migration = name => fs.readFileSync('database/migrations/' + name + '.sql', 'utf8');
  try {
    await pg.exec("CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text,title text,lifecycle_state text DEFAULT 'active',specs_json jsonb DEFAULT '{}'); CREATE TABLE asset_share_links(token text PRIMARY KEY)");
    await pg.exec(migration('170-register-paperwork'));
    const schema = migration('66-accounting-collaboration-foundation');
    await pg.exec(schema.slice(schema.indexOf('create table if not exists public.asset_finance_agreements'), schema.indexOf('create table if not exists public.asset_accounting_value_snapshots')));
    await pg.exec(migration('182-finance-balloon-basis'));
    await pg.exec(migration('181-finance-repayments'));
    for (const assetId of [id, peer]) {
      await pg.query("INSERT INTO asset_register_items(id,user_id,title,specs_json) VALUES($1,'owner','Tractor',$2)", [assetId, { financeStatus: 'yes', financeType: 'asset_specific' }]);
    }
    const version = await paperwork.savePaperwork('owner', id, 'owner', 'finance', { agreementStart: start }, '');
    const read = async () => store.ownerRepayments('owner', id, (await paperwork.readOwnerPaperwork('owner', id, 'finance')).answers);
    const before = await read();
    const bad = { kind: 'statement', statement: { day: early, amount: '10000' } };
    for (const access of [undefined, { actor: 'partner', lock: async () => {} }]) {
      await assert.rejects(store.saveRepayment('owner', id, before.version, bad, access), /agreement start/);
    }
    const patch = { financeCurrentOutstandingExVat: '10000', balanceDate: early };
    await assert.rejects(paperwork.savePaperwork('owner', id, 'partner', 'finance', patch, version, undefined, 'statement'), /agreement start/);
    await assert.rejects(paperwork.savePaperwork('owner', id, 'owner', 'finance', patch, version), /agreement start/);
    assert.deepEqual(await read(), before);
    const input = { assetId: id, specsJson: { financierName: 'Fleet' } };
    const selection = { members: [id, peer], balance: '10000', day: early, version: '' };
    await assert.rejects(saveFinanceFacility('owner', input, selection), /agreement start/);
    assert.equal((await readFinanceFacility('owner', id)).id, '');
    await saveFinanceFacility('owner', input, { ...selection, day: '', balance: '' });
    const group = await read();
    await assert.rejects(store.saveRepayment('owner', id, group.version, bad), /agreement start/);
    await store.saveRepayment('owner', id, group.version, { kind: 'statement', statement: { day: start, amount: '0' } });
    assert.equal((await readFinanceFacility('owner', peer)).day, start);
    const linked = await paperwork.readPaperwork('owner',id,'finance');
    const edit = authorize => paperwork.savePaperwork('owner',id,'partner','finance',
      {financierName:'New lender'},linked.version,undefined,'agreementDetails',undefined,undefined,undefined,undefined,authorize,true,
      {view:['agreement'],update:['agreement']});
    await assert.rejects(edit(),/every asset/);
    await assert.rejects(edit(async (_db,ids) => {
      assert.deepEqual(ids,[id,peer]);
      throw Error('Access denied');
    }),/Access denied/);
    assert.equal((await readFinanceFacility('owner', peer)).details.financierName,'Fleet');
    await edit(async (_db,ids) => assert.deepEqual(ids,[id,peer]));
    assert.equal((await readFinanceFacility('owner', peer)).details.financierName,'New lender');
    assert.equal((await readFinanceFacility('owner', peer)).day,start);
  } finally {
    await pg.close();
  }
});

test('the shared statement dialog receives the start date as read-only context', async () => {
  const root = '../../../../../../../lib/';
  const handler = load('app/api/asset-share-links/[token]/assets/[assetId]/role-paperwork/route.ts', {
    [root + 'register-share-access']: { registerShareAccess: async () => ({
      owner: 'owner', user: { id: 'partner' }, section: 'finance',
      lead: { details: { includeFinanceFigures: true, roleActions: ['statement'] } },
    }) },
    [root + 'register-paperwork-db']: { readPaperwork: async () => ({ version: '1', answers: {
      financeStatus: 'Financed', sharedFacility: 'No', agreementStart: start, financeNote: 'Unshared note',
    } }) },
    [root + 'business-network-api']: { requireBusinessOrigin() {} },
    [root + 'external-lead-access']: { ExternalLeadAccessError: class extends Error {} },
  });
  const nextUrl = new URL('https://example.test/role-paperwork?action=statement');
  const context = { params: { token: 'share', assetId: id } };
  const record = await (await handler.GET({ method: 'GET', nextUrl }, context)).json();
  assert.equal(record.answers.agreementStart, start);
  assert.equal(record.answers.financeNote, undefined);
  assert.deepEqual(record.allowedFields, ['financeCurrentOutstandingExVat', 'balanceDate']);
  const request = { method: 'PUT', nextUrl, json: async () => ({ version: '1', answers: { agreementStart: early } }) };
  assert.equal((await handler.PUT(request, context)).status, 403);
});

test('scheduled dates roll forward, including leap years, while explicit arrears and custom dates are preserved', () => {
  const answers = { paymentFrequency: 'Monthly', nextPayment: '2024-01-31', agreementEnd: '2024-03-31' };
  const schedule = { confirmedDue: '2024-01-31', scheduleNext: '2024-01-31' };
  assert.equal(individualNextPayment(answers, schedule, '2024-01-31'), '2024-01-31');
  assert.equal(individualNextPayment(answers, schedule, '2024-02-01'), '2024-02-29');
  assert.equal(individualNextPayment(answers, schedule, '2024-03-01'), '2024-03-31');
  assert.equal(individualNextPayment(answers, schedule, '2024-04-01'), '');
  assert.equal(individualNextPayment(answers, {}, today), '2024-01-31');
  assert.equal(individualNextPayment({ ...answers, nextPayment: early }, schedule, today), early);
  const dated = { scheduleNext: '2024-01-31', dated: [{ day: '2024-01-31', amount: '10' }, { day: '2024-03-04', amount: '20' }] };
  assert.equal(individualNextPayment({ ...answers, paymentFrequency: 'Other' }, dated, '2024-02-01'), '2024-03-04');
});

test('owner register and financier share use the report date for the next instalment without moving the loan anchor', async () => {
  const answers = { nextPayment: '2099-01-01', paymentFrequency: 'Monthly', agreementStart: '2098-07-01', agreementEnd: '2099-07-01' };
  const details = { confirmedDue: '2098-08-01', scheduleNext: '2099-01-01' };
  const asset = { id, title: 'Tractor', kind: 'tractor', specsJson: { financeStatus: 'yes', financeType: 'asset_specific',
    financeOriginalAmountExVat: 120000, financeInterestRatePercent: 0, financeMonthlyPaymentExVat: 8000, financeBalloonPaymentExVat: 24000 } };
  const { buildAudienceReport } = load('lib/register-audience-data.ts', {
    './db': { getDb: () => ({ query: async sql => ({ rows:
      sql.includes('asset_paperwork_revisions') ? [{ asset_id: id, section: 'finance', answers }] :
      sql.includes('asset_finance_repayment_history') ? [{ asset_id: id, details }] : [] }) }) },
    './asset-register-db': { getAssetRegisterItemsByRefs: async () => [asset] },
    './accounting-collaboration': { listFinanceAgreements: async () => [] },
    './register-share-documents': { eligibleShareDocuments: async () => [] },
  });
  for (const scope of [undefined, { token: 'share', includeFinanceFigures: true }, { token: 'share', includeFinanceFigures: false }]) {
    const { rows: [row] } = await buildAudienceReport('owner', [id], 'Financier', '2099-01-02', scope, !scope);
    assert.equal(row['Next payment due'], '2099-02-01');
    assert.equal(row['Estimated balance excl. VAT'], scope?.includeFinanceFigures === false ? undefined : '72000.00');
    assert.equal(answers.nextPayment, '2099-01-01');
  }
  const ownerSummary = await buildAudienceReport('owner', [id], 'Financier', '2099-01-02');
  const estimate = ownerSummary.summary.find(row => row.Metric === 'Estimated balances excl. VAT (separate)');
  assert.equal(Number(estimate.Result.replace(/\D/g,''))/100,72000);
  assert.equal(ownerSummary.summary.find(row => row.Metric === 'Total recorded debt excl. VAT').Result,'Not available');
});

test('the next payment and schedule shortcuts require agreement updates on both scoped and original links', () => {
  const {sharedFactEditor}=load('lib/shared-fact-editor.ts');
  const {assetLinkGrant,selectedAssetLinkGrant}=load('lib/asset-link-access.ts');
  const editor=({roleActions,permissionSelection},label='Next payment due')=>sharedFactEditor('Financier',label,roleActions,start,permissionSelection);
  for(const link of [assetLinkGrant('Financier','allow-updating'),
    selectedAssetLinkGrant('Financier','allow-updating',{view:['agreement'],update:['agreement']})]) {
    assert.deepEqual(editor(link),{action:'agreementTerms',paperworkKey:'nextPayment'});
    for(const [field,focusKey] of [['Payment frequency','paymentFrequency'],['Payment schedule','paymentFrequencyOther'],
      ['Monthly instalment excl. VAT','financeMonthlyPaymentExVat'],['Instalment excl. VAT','scheduledInstalment']])
      assert.deepEqual(editor(link,field),{action:'agreementTerms',paperworkKey:'agreementPayments',focusKey});
  }
  for(const link of [assetLinkGrant('Financier','view-only'),
    selectedAssetLinkGrant('Financier','allow-updating',{view:['agreement','balance'],update:['balance']}),
    {roleActions:['agreementTerms'],permissionSelection:{view:['agreement'],update:[]}}]) {
    assert.equal(editor(link),undefined);
    assert.equal(editor(link,'Payment frequency'),undefined);
  }
});

test('totals keep estimates separate and count each facility, payment and balloon once across links',()=>{
  const load=require('./helpers/load-ts.cjs');
  const {financeSummaryRows}=load('lib/finance-summary.ts');
  const {markFacility,rowTarget}=load('lib/summary-target.ts');
  const date='2026-12-31';
  const loan={Asset:'Tractor',Status:'Financed','Outstanding balance excl. VAT':100000,'Balance as at':'2026-12-30',
    'Estimated balance excl. VAT':85000,'Estimate as at':date,'Monthly instalment excl. VAT':1500,'Next payment due':'2027-01-30',
    'Pledged as security?':'Yes','Recorded settlement / expiry date':'2027-02-01'};
  const fleet={Asset:'Truck',Status:'Financed','Finance type':'Shared facility','Agreement end date':'2027-03-01',
    'Balloon excl. VAT':30000,'Next payment due':'2027-01-30','Monthly instalment excl. VAT':2000};
  const facility={id:'private-id',name:'Fleet',balance:200000,date};
  const members=[{Asset:'Other','Outstanding balance excl. VAT':'Shared facility'},fleet,{...fleet}];
  members.forEach(r=>markFacility(r,facility.id));
  const scope=(...view)=>({selection:{view,update:[]},showIndividualFigures:true});
  const result=financeSummaryRows([loan,...members],date,[facility,facility],true,undefined,
    [scope('agreement','security','balance'),scope('balance'),scope('agreement'),scope('agreement')]);
  const value=key=>result.find(row=>row.Metric===key)?.Result;
  const amount=key=>Number(String(value(key)).replace(/[^0-9]/g,''))/100;
  assert.equal(value('Shared facilities'),1);
  assert.equal(amount('Total recorded debt excl. VAT'),300000);
  assert.equal(amount('Monthly instalments excl. VAT'),3500);
  assert.equal(amount('Estimated balances excl. VAT (separate)'),85000);
  assert.equal(value('Agreements ending within 60 days'),1);
  assert.equal(value('Payments due within 30 days'),2);
  assert.equal(value('Balloon payments within 60 days'),1);
  assert.equal(value('Assets pledged as security'),1);
  assert.equal(value('Settlements or expiries within 60 days'),1);
  assert.equal(result.find(r=>r.Section==='Asset list' && r.Asset==='Tractor')['Statement date'],'30 Dec 2026');
  assert.equal(rowTarget(result.find(r=>r.Action==='Agreement end approaching')).index,2);
  assert.doesNotMatch(JSON.stringify(result),/private-id/);
});
test('finance follow-ups respect hidden figures, zeroes, dated statements and calendar boundaries',()=>{
  const {financeSummaryRows}=require('./helpers/load-ts.cjs')('lib/finance-summary.ts');
  const amounts={Asset:'Test',Status:'Financed','Outstanding balance excl. VAT':0,'Balance as at':'2026-11-01',
    'Agreement end date':'2027-03-02','Next payment due':'2027-01-31'};
  const asOf='2026-12-31';
  const reviews=(row,enabled=true)=>financeSummaryRows([row],asOf,[],enabled).filter(r=>r.Action).map(r=>r.Action);
  assert.deepEqual(reviews(amounts),[]);
  assert.deepEqual(reviews({...amounts,'Balance as at':'2026-10-31'}),['Review earlier balance']);
  assert.deepEqual(reviews({...amounts,'Outstanding balance excl. VAT':'Not available'}),['Confirm outstanding balance']);
  assert.deepEqual(reviews({...amounts,'Balance as at':'Not available'}),['Add statement date']);
  assert.deepEqual(reviews({...amounts,'Balance as at':'Not available'},false),[]);
});
