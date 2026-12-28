const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const ts = require('typescript');
const math = {};
require('node:vm').runInNewContext(ts.transpile(readFileSync('lib/cost-ledger-math.ts','utf8'),
  {module: ts.ModuleKind.CommonJS}), {exports:math});

test('derive only the missing invoice amount, keep explicit overrides', () => {
  const all = {subtotalExVat:'1 000,10',vatAmount:'150.02',totalIncVat:'1150.12'};
  for (const key of Object.keys(all)) {
    const changed = key === 'vatAmount' ? 'subtotalExVat' : 'vatAmount';
    const result = math.completeAmounts({...all,[key]:''},changed,null);
    assert.equal(result.target,key);
    assert.equal(result.value,all[key].replace(' ','').replace(',','.'));
    assert.equal(math.completeAmounts(all,key,key).target,null);
  }
  assert.equal(math.completeAmounts(all,'vatAmount',null).target,null);
  assert.equal(math.completeAmounts({...all,vatAmount:'0'},'vatAmount','totalIncVat').value,'1000.10');
  assert.equal(math.completeAmounts({...all,vatAmount:'',totalIncVat:'1'},'totalIncVat',null).target,null);
});

test('shares reconcile to a single payment including odd cents and reordered assets', () => {
  const ids = ['c','a','b'];
  assert.equal(math.paymentShares(ids,10,undefined),null);
  assert.equal(math.paymentShares(ids,10,'unallocated'),null);
  assert.deepEqual([...math.paymentShares(ids,10,'equal')],[334,333,333]);
  const input = {a:'1,25',b:'2.75',c:'6'};
  assert.deepEqual([...math.paymentShares(ids,10,'individual',input)],[600,125,275]);
  for (const b of ['-2.75','2.76','2.750','',undefined]) {
    assert.throws(() => math.paymentShares(ids,10,'individual',{...input,b}));
  }
});

test('annual shares persist together and a failed link rolls the payment back', async () => {
  const {PGlite} = require('@electric-sql/pglite');
  const db = new PGlite();
  const ids = [1,2,3].map(n => '00000000-0000-4000-8000-00000000000' + n);
  const migration = readFileSync('database/migrations/66-accounting-collaboration-foundation.sql','utf8');
  const api = {};
  const deps = {
    './db': {getDb: () => ({connect: async () => ({query: db.query.bind(db), release(){}})})},
    './asset-register-db': {listAssetRegisterItems: async () => ids.map(id => ({id}))},
    './cost-ledger-math': math,
  };
  const source = readFileSync('lib/accounting-collaboration.ts','utf8');
  require('node:vm').runInNewContext(ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),
    {exports:api,require:name=>deps[name]});
  try {
    await db.exec(`create table asset_register_items(id uuid primary key);
      insert into asset_register_items values ('${ids[0]}'), ('${ids[1]}');
      create table access_audit_events(owner_user_id text,actor_user_id text,event_type text,entity_type text,entity_id text,metadata_json jsonb,created_at timestamptz);`);
    await db.exec(migration.slice(migration.indexOf('create table if not exists public.asset_recurring_commitments'),migration.indexOf('create index if not exists idx_asset_recurring_commitment_links')));
    const save = (assetIds, splitMode) => api.saveRecurringCommitment({ownerUserId:'owner',actorUserId:'owner',
      body:{assetIds, splitMode, amount:10.01,description:'Policy',frequency:'monthly',startDate:'2026-12-28'}});
    await save(ids.slice(0,2),'equal');
    await save(ids.slice(0,2),'unallocated');
    await assert.rejects(save(ids,'equal'),/foreign key/i);
    const result = await db.query('select annual_allocation from asset_recurring_commitment_assets order by annual_allocation');
    assert.deepEqual(result.rows.map(row=>row.annual_allocation),['60.00','60.12',null,null]);
    assert.equal((await db.query('select * from asset_recurring_commitments')).rows.length,2);
  } finally { await db.close(); }
});
