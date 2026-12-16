const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const load = require('./helpers/load-ts.cjs');

test('group liability cover clears only own-damage amounts across the register and shared paperwork', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = 'owner';
  const ids = [1, 2, 3].map(i => '20000000-0000-4000-8000-00000000000' + i);
  const [first, second, third] = ids;
  await db.exec(`
    CREATE TABLE asset_register_items(id uuid PRIMARY KEY, user_id text, kind text, lifecycle_state text,
      specs_json jsonb, is_insured boolean, insured_value_ex_vat numeric, updated_at timestamptz);
    CREATE TABLE valuation_runs(id bigint, user_id text, equipment_family_id bigint, typed_model_name text,
      normalized_typed_model_name text, brand_name text, model_name text, specs_json jsonb);
    CREATE TABLE equipment_families(id bigint, family_key text, family_label text, usage_metric_type text, is_propelled boolean);
    CREATE TABLE asset_share_links(token text PRIMARY KEY);
  `);
  for (const name of ['170-register-paperwork', '175-asset-usual-locations', '177-insurance-group-limit-history',
    '179-insurance-schedule-members', '188-insurance-policy-premiums'])
    await db.exec(readFileSync('database/migrations/' + name + '.sql', 'utf8'));
  for (const id of ids) {
    await db.query("INSERT INTO asset_register_items VALUES ($1,$2,'tractor','active','{}',$3,$4,now())",
      [id, owner, id !== third, id === third ? 60000 : null]);
  }

  // Keep the register's actual SQL mapping, live updates and insurance revisions.
  const client = {
    connect: async () => client, release() {},
    async query(sql, args) {
      const result = await db.query(sql, args);
      return { ...result, rowCount: result.rows.length || result.affectedRows };
    },
  };
  const dependencies = {
    './db': { getDb: () => client },
    './asset-registers': { ensureAssetRegisterTables: async () => {} },
    './asset-history-schema': { installAssetHistoryTriggers: async () => {}, setAssetHistoryActor: async () => {} },
    './fuel-ledger': {}, './asset-depreciation-timeline': {}, './asset-lifecycle': {},
  };
  const store = load('lib/register-paperwork-db.ts', dependencies);
  const register = load('lib/asset-register-db.ts', dependencies);
  const { audienceRow } = load('lib/register-audience-report.ts');
  const { insuranceView } = load('lib/owner-view-insurance.ts');
  const read = id => store.readOwnerPaperwork(owner, id, 'insurance');
  const raw = async id => (await db.query('SELECT insured_value_ex_vat, specs_json FROM asset_register_items WHERE id=$1', [id])).rows[0];
  const items = () => register.getAssetRegisterItemsByRefs(ids.map(assetId => ({ assetId, userId: owner })), true);
  async function edit(id, patch, members) {
    const before = await read(id);
    return store.savePaperwork(owner, id, owner, 'insurance', patch, before.version, undefined, undefined,
      undefined, undefined, undefined, members && { ids: members, expected: before.answers.groupAssetIds });
  }
  const ownCover = { listing: 'Individually', cover: 'Agricultural motor', agriculturalMotorLevel: 'Comprehensive' };
  await edit(first, { ...ownCover, scheduledAmount: '115000.55', vatBasis: 'Including VAT', liabilityLimit: '4000000' });
  await edit(second, { ...ownCover, scheduledAmount: '50000', vatBasis: 'Excluding VAT', liabilityLimit: '2000000',
    assetPremium: '500.21', assetPremiumPeriod: 'Annual', excess: 'R 500' });
  await edit(first, { listing: 'Under a group', group: 'Fleet', groupLimit: '250000' }, [first, second]);
  await edit(first, { agriculturalMotorLevel: 'Third party only', cover: 'Agricultural motor\nMachinery damage' });
  assert.equal((await read(first)).answers.assetGroupAmount, '115000.55');
  assert.equal((await read(second)).answers.assetGroupAmount, '50000');

  // A restricted editor must not change the schedule on assets outside their share.
  const sharedEdit = async authorize => store.savePaperwork(owner, second, 'broker', 'insurance',
    { cover: 'Agricultural motor' }, (await read(second)).version, undefined, 'cover',
    undefined, undefined, undefined, undefined, authorize);
  await assert.rejects(sharedEdit(), /Permission/);
  assert.equal((await raw(first)).insured_value_ex_vat, '100000');
  assert.equal((await raw(second)).insured_value_ex_vat, '50000');
  await sharedEdit(async (_db, members) => assert.deepEqual(members, [first, second]));
  assert.equal((await read(first)).answers.liabilityLimit, '4000000');
  const peer = (await read(second)).answers;
  assert.equal(peer.liabilityLimit, '2000000');
  assert.equal(peer.assetPremium, '500.21');
  assert.equal(peer.excess, 'R 500');
  assert.equal(Number(peer.groupLimit), 250000);
  await edit(first, {}, ids);
  for (const item of await items()) {
    const { answers } = await read(item.id);
    assert.equal(item.insuredValueExVat, null);
    assert.equal(item.isInsured, true);
    for (const key of ['scheduledAmount', 'insuredValueExVat', 'assetGroupAmount', 'vatBasis', 'basis'])
      assert.equal(answers[key], '');
    const live = await raw(item.id);
    assert.equal(live.insured_value_ex_vat, null);
    assert.equal(live.specs_json.insuredScheduleAmount, '');
    assert.equal(live.specs_json.insurance_value_ex_vat, null);
    const card = insuranceView(audienceRow(item, 'Insurer', answers), '2026-12-16');
    assert.equal(card.caption, 'Liability limit');
    assert.equal(card.figure, item.id === first ? 'R 4 000 000' : item.id === second ? 'R 2 000 000' : 'Not recorded');
    const history = await db.query(`SELECT answers->>'scheduledAmount' AS amount FROM asset_paperwork_revisions
      WHERE asset_id=$1 AND section='insurance' ORDER BY id LIMIT 1`, [item.id]);
    assert.equal(history.rows[0].amount, item.id === first ? '115000.55' : item.id === second ? '50000' : '60000');
  }

  // Emulate legacy rows, including an alias-only value. Reads leave storage intact.
  await db.query(`UPDATE asset_register_items SET insured_value_ex_vat=100000,
    specs_json=specs_json || '{"insuredScheduleAmount":"115000.55","insuredScheduleVatBasis":"Including VAT"}' WHERE id=$1`, [first]);
  await db.query(`UPDATE asset_register_items SET specs_json=specs_json || '{"insurance_value":50000}' WHERE id=$1`, [second]);
  for (const item of await items()) {
    assert.equal(item.insuredValueExVat, null);
    assert.ok(!item.specsJson.insurance_value && !item.specsJson.insuredScheduleAmount);
    assert.equal((await read(item.id)).answers.assetGroupAmount, '');
  }
  assert.equal((await raw(first)).insured_value_ex_vat, '100000');
  assert.equal((await raw(second)).specs_json.insurance_value, 50000);
  await edit(first, { agriculturalMotorLevel: 'Comprehensive' });
  for (const item of await items()) {
    assert.equal(item.insuredValueExVat, null, 'old values must not reappear when cover changes');
    assert.equal((await raw(item.id)).insured_value_ex_vat, null);
  }
  await edit(first, { assetGroupAmount: '45000', vatBasis: 'No VAT' });
  await edit(first, { cover: 'Third party only' });
  assert.equal((await raw(first)).insured_value_ex_vat, null);
  await edit(first, { ...ownCover, scheduledAmount: '88000', vatBasis: 'Excluding VAT' });
  assert.equal((await register.getAssetRegisterItemById(owner, first)).insuredValueExVat, 88000);
});
