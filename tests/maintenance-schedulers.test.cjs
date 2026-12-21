const {test} = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const {maintenanceSchedulers} = require('./helpers/load-ts.cjs')('lib/maintenance-schedulers.ts');

test('owner cards identify the original business for direct, recurring and approved schedules only', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const ids = Array.from({length: 6}, (_,i) => '10000000-0000-4000-8000-00000000000'+i);
  await db.exec(`
    CREATE TABLE asset_maintenance_records(id uuid, user_id text, asset_register_item_id text, generated_from_maintenance_id uuid);
    CREATE TABLE maintenance_reminder_sources(record_id uuid, scheduler_id text, owner_id text, asset_id text);
    CREATE TABLE dealer_maintenance_schedule_proposals(created_maintenance_record_id uuid, dealer_user_id text, owner_user_id text, asset_register_item_id text, proposal_status text);
    CREATE TABLE account_profiles(user_id text, business_name text, display_name text);
    INSERT INTO account_profiles VALUES ('dealer','Test Motors','Technician'), ('supplier','','Test Parts');
    INSERT INTO asset_maintenance_records VALUES
      ('${ids[0]}','owner','a',null), ('${ids[1]}','owner','a','${ids[0]}'),
      ('${ids[2]}','owner','a',null), ('${ids[3]}','owner','a',null),
      ('${ids[4]}','owner','b','${ids[0]}'), ('${ids[5]}','other','a',null);
    INSERT INTO maintenance_reminder_sources VALUES ('${ids[0]}','dealer','owner','a'), ('${ids[5]}','dealer','other','a');
    INSERT INTO dealer_maintenance_schedule_proposals VALUES ('${ids[2]}','supplier','owner','a','approved');
  `);
  const result = await maintenanceSchedulers(db,'owner',ids);
  assert.deepEqual(result, new Map([[ids[0],'Test Motors'],[ids[1],'Test Motors'],[ids[2],'Test Parts']]));
});
