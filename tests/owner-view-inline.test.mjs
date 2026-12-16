import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import load from './helpers/load-ts.cjs';

const origin = 'https://www.atasset.co.za';
const root = '../../../../../lib/';
const asset = 'a0000000-0000-4000-8000-000000000001';
const peer = 'b0000000-0000-4000-8000-000000000002';
const migration = name => readFileSync('database/migrations/' + name + '.sql', 'utf8');

function route(db) {
  let role = 'owner';
  const { PATCH } = load('app/api/asset-register/[assetId]/inline/route.ts', {
    [root + 'auth-session']: { getServerSession: async options => {
      assert.deepEqual(options, { requireActive: true });
      return role && { user: { id: 'owner', name: 'Owner' }, adminSupport: role === 'support' ?
        { adminUserId: 'support-user', adminEmail: 'support@example.test' } : undefined };
    }, isAdminSupportSession: session => Boolean(session.adminSupport) },
    [root + 'asset-register-account-access']: { getAssetRegisterAccountAccess: async () =>
      ({ accountType: role === 'support' ? 'owner' : role }) },
    './asset-registers': { ensureAssetRegisterTables: async () => {} },
    './db': { getDb: () => db },
  });
  return (body, { account = 'owner', query = '', site = origin, id = asset } = {}) => {
    role = account;
    return PATCH({
      nextUrl: new URL(origin + '/api/asset-register/' + id + '/inline' + query),
      headers: new Headers({ origin: site }), json: async () => body,
    }, { params: { assetId: id } });
  };
}

test('inline edits require the active owner, trusted origin and exactly one editable field', async () => {
  const patch = route(null);
  const body = { field: 'serialNumber', expected: '001', value: '002' };
  assert.equal((await patch(body, { account: null })).status, 401);
  assert.equal((await patch(body, { account: 'dealer' })).status, 403);
  assert.equal((await patch(body, { site: 'https://other.invalid' })).status, 403);
  for (const query of ['?desktopMembershipId=123', '?accountantShareId=123', '?accountantRegisterId=123']) {
    assert.equal((await patch(body, { query })).status, 403);
  }
  assert.equal((await patch(body, { id: 'invalid' })).status, 400);
  for (const change of [
    { field: 'constructor' }, { field: '__proto__' }, { field: 'insuredValueExVat' }, { field: 'balanceDate' },
    { expected: undefined }, { userId: 'other' }, { value: 'x'.repeat(201) }, { value: 123 },
    { value: '  ' }, { value: 'Not recorded' }, { value: 'First\nSecond' },
  ]) {
    assert.equal((await patch({ ...body, ...change })).status, 400);
  }
});

async function setup(pg) {
  await pg.exec(`
    CREATE TABLE asset_register_items (
      id uuid PRIMARY KEY, user_id text, kind text DEFAULT 'tractor', serial_number text DEFAULT '001',
      lifecycle_state text DEFAULT 'active', specs_json jsonb DEFAULT '{}', license_registration_number text,
      year_model int DEFAULT 2022, updated_at timestamptz DEFAULT now(), insured_value_ex_vat numeric DEFAULT 300000
    );
    CREATE TABLE valuation_runs (id bigint, user_id text, equipment_family_id bigint, typed_model_name text,
      normalized_typed_model_name text, specs_json jsonb, brand_name text, model_name text);
    CREATE TABLE equipment_families (id bigint, family_key text, family_label text, usage_metric_type text, is_propelled boolean);
    CREATE TABLE asset_share_links (token text PRIMARY KEY);
  `);
  for (const name of ['170-register-paperwork', '175-asset-usual-locations', '177-insurance-group-limit-history',
    '179-insurance-schedule-members', '188-insurance-policy-premiums']) await pg.exec(migration(name));
  const agreements = migration('66-accounting-collaboration-foundation');
  await pg.exec(agreements.slice(agreements.indexOf('create table if not exists public.asset_finance_agreements'),
    agreements.indexOf('create table if not exists public.asset_accounting_value_snapshots')));
  await pg.exec(migration('182-finance-balloon-basis'));
  await pg.query("INSERT INTO asset_register_items(id,user_id,specs_json) VALUES($1,'owner',$2),($3,'other','{}')", [
    asset, { engine_number: 'E000', equipmentFamilyKey: 'tractor', insuranceStatus: 'yes', insuranceInsurerName: 'Santam',
      insurancePolicyNumber: '001', financeStatus: 'yes', financeType: 'asset_specific', financierName: 'Bank',
      licenseStatus: 'yes', registeredOwner: 'Sam', untouched: { raw: 1200 }, yearUnknown: true }, peer,
  ]);
  await pg.query(`INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id)
    VALUES ('owner',$1,'insurance',$2,'owner')`, [asset, { cover: 'Agricultural motor', vatBasis: 'Including VAT',
    scheduledAmount: '345000', coverTerms: '[{"cover":"Agricultural motor","updated":"2026-01-01"}]' }]);

  const query = async (sql, args) => {
    const result = args ? await pg.query(sql, args) : (await pg.exec(sql)).at(-1);
    return { ...result, rowCount: result.rows.length || result.affectedRows };
  };
  return { query, connect: async () => ({ query, release() {} }) };
}

test('owner edits use real register and paperwork writes, retain history and reject stale or linked records', async t => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const db = await setup(pg);
  const patch = route(db);
  const save = async (field, expected, value, status = 200, options) => {
    const result = await patch({ field, expected, value }, options);
    const body = await result.json();
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(result.status, status, field + ' ' + (body.error || ''));
    assert.equal(body.ok, status === 200);
    if (status !== 200) assert.equal(body.item, undefined);
    return body.item;
  };
  const row = async () => (await pg.query('SELECT * FROM asset_register_items WHERE id=$1', [asset])).rows[0];
  const revise = async (section, answers) => pg.query(`INSERT INTO asset_paperwork_revisions(owner_id,asset_id,section,answers,actor_id)
    VALUES ('owner',$1,$2,$3,'owner')`, [asset, section, answers]);
  const spec = async change => pg.query('UPDATE asset_register_items SET specs_json=specs_json || $1 WHERE id=$2', [JSON.stringify(change), asset]);

  await save('serialNumber', '001', '002', 404, { id: peer });
  const first = await save('serialNumber', '001', ' 002 ');
  assert.equal(first.serialNumber, '002');
  await save('serialNumber', '001', '003', 409);
  assert.equal((await save('engineNumber', 'E000', 'E123')).specsJson.engineNumber, 'E123');
  await save('insuranceInsurerName', 'Santam', 'Old Mutual');
  await save('insurancePolicyNumber', '001', '0001');
  await save('insurancePolicyNumber', '0001', '0001'); // No duplicate revision.
  await save('insurancePolicyNumber', '001', '0002', 409);
  await save('financierName', 'Bank', 'New Bank');
  await spec({ financeStatus: 'paid' });
  await save('financeReferenceNumber', '', '00007');
  assert.equal((await save('licenseRegistrationNumber', '', ' ca   012 ')).licenseRegistrationNumber, 'CA 012');
  await save('registeredOwner', 'Sam', 'Kim');
  await save('titleholder', '', 'Pat');
  const updated = await row();
  assert.equal(updated.serial_number, '002');
  assert.equal(updated.year_model, 2022);
  assert.equal(Number(updated.insured_value_ex_vat), 300000);
  for (const [key, expected] of Object.entries({
    untouched: { raw: 1200 }, yearUnknown: true, engine_number: 'E123', insuranceInsurerName: 'Old Mutual',
    insurance_policy_number: '0001', financierName: 'New Bank', financeReferenceNumber: '00007',
    registeredOwner: 'Kim', numberPlate: 'CA 012',
  })) assert.deepEqual(updated.specs_json[key], expected, key);
  const revisions = (await pg.query('SELECT * FROM asset_paperwork_revisions ORDER BY id')).rows;
  assert.equal(revisions.length, 8);
  assert.ok(revisions.every(revision => revision.actor_id === 'owner' && revision.asset_id === asset));
  assert.equal(revisions.at(-1).answers.titleholder, 'Pat');
  for (const [key, value] of Object.entries(revisions[0].answers)) assert.equal(revisions[2].answers[key], value);
  assert.equal(revisions[2].answers.coverProfile, undefined);
  assert.ok((await pg.query("SELECT * FROM asset_history_events WHERE actor_id='owner' AND actor_name='Owner'")).rows.length >= 8);
  await save('registeredOwner', 'Kim', 'Lee', 200, { account: 'support' });
  for (const table of ['asset_paperwork_revisions', 'asset_history_events']) {
    const audit = await pg.query(`SELECT owner_id,asset_id FROM ${table} WHERE actor_id='support-user'`);
    assert.deepEqual(audit.rows, [{ owner_id: 'owner', asset_id: asset }]);
  }

  await revise('license', { titleholderSameAsOwner: 'Yes' });
  await save('titleholder', '', 'Pat', 409);
  await spec({ licenseStatus: 'no', financeStatus: 'outright' });
  await save('licenseRegistrationNumber', 'CA 012', 'CA 123', 409);
  await save('financierName', 'New Bank', 'Another', 409);
  await spec({ financeStatus: 'yes', financeType: 'bulk_group' });
  await save('financeReferenceNumber', '00007', '00008', 409);
  await spec({ financeType: 'asset_specific' });
  await pg.query(`WITH a AS (INSERT INTO asset_finance_agreements
    (owner_user_id, agreement_name, agreement_status, created_by_user_id, updated_by_user_id)
    VALUES ('owner','Fleet','active','owner','owner') RETURNING id)
    INSERT INTO asset_finance_agreement_assets(owner_user_id,finance_agreement_id,asset_register_item_id,link_role)
    SELECT 'owner',id,$1,'directly_financed' FROM a`, [asset]);
  await save('financierName', 'New Bank', 'Another', 409);
  await pg.query(`INSERT INTO insurance_policy_premium_history(owner_id,policy_key,amount,period)
    VALUES ('owner',$1,500,'Monthly')`, [JSON.stringify(['old mutual', '9999'])]);
  await save('insurancePolicyNumber', '0001', '9999', 409);
  await pg.query('UPDATE insurance_policy_premium_history SET policy_key=$1', [JSON.stringify(['old mutual', '0001'])]);
  await save('insuranceInsurerName', 'Old Mutual', 'Replacement', 409);
  await pg.exec('DELETE FROM insurance_policy_premium_history');
  // Force the history write to fail after the live field update, and verify both roll back.
  await pg.exec(`ALTER TABLE asset_paperwork_revisions ADD CONSTRAINT test_failure
    CHECK (answers->>'insurancePolicyNumber' IS DISTINCT FROM '1234')`);
  await save('insurancePolicyNumber', '0001', '1234', 503);
  assert.equal((await row()).specs_json.insurancePolicyNumber, '0001');
  await pg.query("INSERT INTO insurance_schedule_members VALUES('owner',gen_random_uuid(),$1)", [asset]);
  await save('insurancePolicyNumber', '0001', '0099', 409);
  await pg.exec("UPDATE asset_register_items SET kind='property'");
  await save('engineNumber', 'E123', 'E456', 409);
  await save('serialNumber', '002', '003', 409);
  await pg.exec("UPDATE asset_register_items SET lifecycle_state='disposed'");
  await save('serialNumber', '002', '003', 404);
  assert.equal((await row()).specs_json.insurancePolicyNumber, '0001');
  assert.equal((await pg.query('SELECT * FROM asset_paperwork_revisions')).rows.length, 10);
});
