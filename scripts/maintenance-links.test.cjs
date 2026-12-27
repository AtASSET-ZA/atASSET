const test = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { randomUUID } = require('node:crypto');
const ts = require('typescript');
const fs = require('node:fs');

function load(name, imports={}) {
  const out = {};
  const {outputText} = ts.transpileModule(fs.readFileSync('lib/'+name+'.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}
  });
  new Function('exports','require',outputText)(out,key=>imports[key]);
  return out;
}
const {reserveProblemRepair,readLinks,changeCostLink,openRepairId,reportLinks} = load('maintenance-links',{'./asset-issue-notes':load('asset-issue-notes')});
const {workKind} = load('maintenance-display');

test('repair and cost links respect asset, owner, status and stale edits', async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  const [asset,other,report,job,invoice,pending,foreign,wrongAsset] = Array.from({length:8},()=>randomUUID());
  await db.exec(`
    CREATE TABLE asset_register_items(id uuid PRIMARY KEY,user_id text);
    CREATE TABLE asset_scan_events(id uuid, asset_id uuid, note text, issue_noted_at timestamptz);
    CREATE TABLE asset_maintenance_records(id uuid, user_id text,asset_register_item_id uuid,status text,linked_problem_id text,linked_cost_id uuid);
    CREATE TABLE asset_invoices(id uuid,user_id text,asset_register_item_id uuid,created_by_dealer_user_id text,owner_storage_status text,
      supplier_name text, invoice_number text, invoice_date date,total_inc_vat numeric);
    INSERT INTO asset_register_items VALUES ('${asset}','owner'),('${other}','owner');
    INSERT INTO asset_scan_events VALUES ('${report}','${asset}','Notes / Problems: Broken belt',NULL);
    INSERT INTO asset_maintenance_records VALUES (gen_random_uuid(),'owner','${asset}','upcoming',NULL,NULL);
    INSERT INTO asset_invoices(id,user_id,asset_register_item_id,created_by_dealer_user_id,owner_storage_status) VALUES
      ('${invoice}','owner','${asset}','dealer','approved'),('${pending}','owner','${asset}','dealer','pending'),
      ('${foreign}','other','${asset}',NULL,'owner'),('${wrongAsset}','owner','${other}',NULL,'owner');
  `);
  await reserveProblemRepair(db,'owner',asset,report);
  await assert.rejects(reserveProblemRepair(db,'owner',other,report),/no longer available/);
  await assert.rejects(reserveProblemRepair(db,'dealer',asset,report),/no longer available/);
  await db.query("INSERT INTO asset_maintenance_records VALUES ($1,'owner',$2,'upcoming',$3,NULL)",[job,asset,report]);
  await assert.rejects(reserveProblemRepair(db,'owner',asset,report),/already scheduled/);
  assert.equal(await openRepairId(db,'owner',asset,report),job);
  assert.equal(await openRepairId(db,'dealer',asset,report),undefined);
  assert.equal(await openRepairId(db,'owner',other,report),undefined);
  assert.equal(await changeCostLink(db,'owner',job,null,invoice),false);
  await db.query("UPDATE asset_maintenance_records SET status='done' WHERE id=$1",[job]);
  assert.equal(workKind({problemRepair:true,maintenanceType:'service',status:'done',completedNotes:'Serviced'}),'repair');
  for (const user of ['dealer','supplier','other']) {
    assert.equal(await readLinks(db,user,job,true),null);
    assert.equal(await changeCostLink(db,user,job,null,invoice),false);
  }
  for (const cost of [pending,foreign,wrongAsset]) assert.equal(await changeCostLink(db,'owner',job,null,cost),false);
  const options = await readLinks(db,'owner',job,true);
  assert.deepEqual(options.costs.map(c=>c.id),[invoice]);
  assert.equal(options.problem,report);
  assert.equal(await changeCostLink(db,'owner',job,null,invoice),true);
  assert.equal(await changeCostLink(db,'owner',job,null,null),false);
  assert.equal((await readLinks(db,'owner',job,false)).linked,invoice);
  const second=randomUUID();
  await db.query("INSERT INTO asset_maintenance_records VALUES ($1,'owner',$2,'done',NULL,NULL)",[second,asset]);
  assert.equal((await readLinks(db,'owner',second,true)).costs[0].reused,true);
  assert.equal((await readLinks(db,'owner',job,true)).costs[0].reused,false);
  await db.query("UPDATE asset_invoices SET invoice_number='QA-PRIVATE',total_inc_vat=1 WHERE id=$1",[invoice]);
  assert.match((await reportLinks(db,'owner',[job],true)).get(job),/QA-PRIVATE/);
  assert.match((await reportLinks(db,'owner',[job],false)).get(job),/Broken belt/);
  assert.doesNotMatch((await reportLinks(db,'owner',[job],false)).get(job),/QA-PRIVATE/);
  assert.equal((await reportLinks(db,'dealer',[job],true)).size,0);
  assert.equal(await changeCostLink(db,'owner',job,invoice,null),true);
  assert.equal((await db.query('SELECT * FROM asset_invoices')).rows.length,4);
  assert.equal((await db.query('SELECT issue_noted_at FROM asset_scan_events')).rows[0].issue_noted_at,null);
  await db.exec('UPDATE asset_scan_events SET issue_noted_at=now()');
  await assert.rejects(reserveProblemRepair(db,'owner',asset,report),/no longer available/);
});

test('PDF and Excel source labels distinguish desktop retry keys from scan events', () => {
  const {maintenanceSourceLabel} = load('asset-maintenance-report');
  const desktop = {sourceScanEventId:randomUUID(),status:'done',capturedViaScan:false};
  assert.equal(maintenanceSourceLabel(desktop), 'Maintenance');
  assert.equal(maintenanceSourceLabel({...desktop,capturedViaScan:true}), 'QR Scanner');
  assert.equal(maintenanceSourceLabel({...desktop,status:'upcoming'}), 'Scheduled Maintenance');
});
