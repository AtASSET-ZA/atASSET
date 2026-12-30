const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');
function load(file, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(name => name in mocks ? mocks[name] : ['./asset-history-schema','./maintenance-asset-lifecycle','./operational-asset','./financial-asset-history'].includes(name)?load(`lib/${name.slice(2)}.ts`,{'./db':mocks['./db']}):require(name), exports);
  return exports;
}
const seedModule = require('../lib/maintenance-catalogue-seed.ts');
const seed = seedModule.maintenanceCatalogueSeed;
const shared = load('lib/maintenance-catalogue.ts', { './maintenance-catalogue-seed': seedModule });
const basic = key => ({ specsJson: { basic_catalogue_release: 'basic_ballpark_20260907_v1', basic_catalogue: { familyKey: key } } });
const get = asset => shared.resolveMaintenanceChecklist(asset);

test('all 713 Basic and 135 public and Advanced families resolve to populated explicit checklists', () => {
  shared.validateMaintenanceCatalogue(seed);
  assert.equal(seed.families.filter(f => f.source === 'basic').length, 713);
  assert.equal(seed.families.filter(f => f.source === 'advanced').length, 135);
  for (const f of seed.families) {
    const c = get({ maintenanceIdentity: { source: f.source, sector: f.sector, release: f.release, familyKey: f.familyKey, familyId: f.familyId } });
    assert.equal(c.matched, true, shared.familyAssignmentKey(f));
    assert.notEqual(c.profileKey, 'general'); assert.ok(c.items.length > 0);
  }
});
test('saved nested Basic identity takes priority over an unrelated Advanced tractor ID', () => {
  const c = get({ ...basic('plough'), equipmentFamilyId: 38, equipmentFamilyKey: 'tractors', sectorId: 1 });
  assert.equal(c.profileKey, 'plough'); assert.equal(c.family.source, 'basic');
  assert.ok(c.items.some(i => i.id === 'ploughshares'));
  assert.ok(!c.items.some(i => i.id === 'engine_oil'));
  assert.equal(get({ specsJson: { basic_family_key: 'plough', basic_catalogue_release: 'basic_ballpark_20260907_v1' } }).profileKey, 'plough');
  assert.equal(get({ equipmentFamilyId: 114 }).profileKey, 'plough');
  assert.equal(get({ equipmentFamilyId: 115 }).profileKey, 'chisel_plough');
});
test('tractor attachments, mounted/trailed sprayers and electric equipment stay distinct', () => {
  assert.ok(!get(basic('mounted_tractor_grader')).items.some(i => i.id === 'engine_oil'));
  assert.ok(get(basic('compact_tractor')).items.some(i => i.id === 'oil_filter'));
  assert.ok(get(basic('articulated_tractor')).items.some(i => i.id === 'articulation_joint'));
  assert.ok(get(basic('trailed_boom_sprayer')).items.some(i => i.id === 'drawbar'));
  assert.ok(!get(basic('mounted_boom_sprayer')).items.some(i => i.id === 'drawbar'));
  assert.ok(get(basic('self_propelled_sprayer')).items.some(i => i.id === 'engine_oil'));
  assert.ok(!get(basic('electric_counterbalance_forklift')).items.some(i => i.id === 'fuel_filters'));
  assert.ok(!get(basic('battery_energy_storage_unit')).items.some(i => i.id === 'oil_filter'));
});
test('unknown, wrong-sector and ambiguous identities never guess from an asset title', () => {
  assert.equal(get({ title: 'Tractor', kind: 'tractor' }).profileKey, 'general');
  assert.equal(get({ ...basic('not_in_catalogue'), equipmentFamilyId: 38 }).profileKey, 'general');
  assert.equal(get({ specsJson: { basic_catalogue_release: 'future_release', basic_catalogue: { familyKey: 'plough' } } }).profileKey, 'general');
  assert.equal(get({ equipmentFamilyKey: 'trailers' }).profileKey, 'general');
  assert.equal(get({ equipmentFamilyId: 38, sectorId: 4 }).profileKey, 'general');
  assert.equal(get(null).matched, false);
});
test('completion snapshots survive renaming and serialisation for offline sync', () => {
  const c = get(basic('compact_tractor'));
  const work = shared.buildMaintenanceWorkSnapshot(c, 'serviced', ['Oil filter']);
  const payload = JSON.parse(JSON.stringify([work]));
  const next = structuredClone(seed); next.profiles.find(p => p.key === c.profileKey).items.find(i => i.id === 'oil_filter').serviceLabel = 'New wording';
  shared.validateMaintenanceCatalogue(next);
  assert.deepEqual(shared.validateMaintenanceWork(payload), JSON.parse(JSON.stringify([work])));
  assert.equal(work.items[0].label, 'Oil filter'); assert.equal(work.items[0].action, 'serviced');
  assert.equal(shared.validateMaintenanceWork(undefined), null);
});
test('imports reject missing assignments, duplicate labels, broken profiles and oversized work', () => {
  const dropped = structuredClone(seed); dropped.families.pop(); assert.throws(() => shared.validateMaintenanceCatalogue(dropped), /Keep every/);
  const duplicate = structuredClone(seed); duplicate.profiles[0].items.push({ ...duplicate.profiles[0].items[0] }); assert.throws(() => shared.validateMaintenanceCatalogue(duplicate), /unique/);
  const broken = structuredClone(seed); broken.families[0].profileKey = 'missing'; assert.throws(() => shared.validateMaintenanceCatalogue(broken), /unknown checklist/);
  assert.throws(() => shared.validateMaintenanceWork(Array(13).fill({})), /Invalid/);
  assert.throws(() => shared.validateMaintenanceWork([{ version: 1, family: { source: 'admin' }, mode: 'serviced', profileKey: 'general', items: [] }]), /Invalid/);
});
test('Admin saves persist a complete catalogue and reject stale versions', async () => {
  const pg = new PGlite();
  // PGlite is single-connection. PostgreSQL's transaction advisory lock is tested
  // by the production query; this adapter skips only that unsupported primitive.
  const query = (sql, params) => sql.includes('pg_advisory_xact_lock') ? Promise.resolve({ rows: [] }) : params?pg.query(sql,params):pg.exec(sql).then(r=>r.at(-1));
  const db = { query, connect: async () => ({ query, release() {} }) };
  const mod = load('lib/maintenance-catalogue-db.ts', { './db': { getDb: () => db }, './maintenance-catalogue-seed': seedModule, './maintenance-catalogue': shared });
  try {
    assert.deepEqual(await mod.getMaintenanceCatalogue(), seed);
    const next = structuredClone(seed); next.profiles[0].label = 'Edited tractors';
    const saved = await mod.saveMaintenanceCatalogue(next, seed.version, 'admin-user');
    assert.equal(saved.version, seed.version + 1); assert.equal((await mod.getMaintenanceCatalogue()).profiles[0].label, 'Edited tractors');
    await assert.rejects(mod.saveMaintenanceCatalogue(seed, seed.version, 'stale-user'), /Catalogue changed/);
    const audit = await pg.query('select version, updated_by from maintenance_catalogue');
    assert.deepEqual(audit.rows, [{ version: seed.version + 1, updated_by: 'admin-user' }]);
  } finally { await pg.close(); }
});

test('Admin catalogue writes require admin identity, same origin and a valid import', async () => {
  const { NextRequest } = require('next/server');
  let user = null, writes = 0;
  const route = load('app/api/admin/maintenance-catalogue/route.ts', {
    '../../../../lib/trusted-request-origin': load('lib/trusted-request-origin.ts'),
    '../../../../lib/auth-session': { getAnyServerSession: async () => user ? { user } : null },
    '../../../../lib/account-constants': { isAim4priceAdminEmail: email => email === 'admin@example.invalid' },
    '../../../../lib/maintenance-catalogue-db': { getMaintenanceCatalogue: async () => seed, saveMaintenanceCatalogue: async input => { shared.validateMaintenanceCatalogue(input); writes++; return input; } },
  });
  const request = (origin = 'https://www.aim4price.com', catalogue = seed) => new NextRequest('https://www.aim4price.com/api/admin/maintenance-catalogue', { method: 'PUT', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ catalogue, expectedVersion: 1 }) });
  assert.equal((await route.GET()).status, 403); assert.equal((await route.PUT(request())).status, 403);
  user = { id: 'owner', email: 'owner@example.invalid' }; assert.equal((await route.PUT(request())).status, 403);
  user = { id: 'admin', email: 'admin@example.invalid' }; assert.equal((await route.PUT(request('https://attacker.example'))).status, 403);
  assert.equal((await route.PUT(request('https://www.aim4price.com', {}))).status, 400); assert.equal(writes, 0);
  assert.equal((await route.PUT(request())).status, 200); assert.equal(writes, 1);
});

test('actual maintenance SQL saves snapshots, preserves them on retry and leaves recurring work empty', async (t) => {
  const pg = new PGlite();
  const owner = 'owner-one'; const assetId = '11111111-1111-4111-8111-111111111111';
  const query = (sql, params) => /create extension if not exists pgcrypto/.test(sql) ? Promise.resolve({ rows: [] }) : params?pg.query(sql,params):pg.exec(sql).then(r=>r.at(-1));
  const db = { query, connect: async () => ({ query, release() {} }) };
  await pg.exec(`create table asset_register_items(id uuid primary key,user_id text,title text,kind text,hours numeric,specs_json jsonb,equipment_family_id bigint,sector_id bigint);
    create table equipment_families(id bigint primary key,family_key text,family_label text,sector_id bigint);
    create table valuation_runs(id bigint primary key,equipment_family_id bigint,specs_json jsonb);
    create table equipment_models(id bigint primary key,equipment_family_id bigint);
    create table owner_app_users(id uuid primary key,display_name text);
    create table asset_scan_events(id uuid primary key,asset_id uuid,actor_type text,operator_name text,note text,photo_urls jsonb,created_at timestamptz);
    insert into equipment_families values(38,'tractors','Tractors',1);
    insert into asset_register_items values('${assetId}','${owner}','Test tractor','tractor',100,'{}',38,1);`);
  const asset = { id: assetId, title: 'Test tractor', userId: owner, kind: 'tractor', hours: 100, equipmentFamilyId: 38, sectorId: 1, specsJson: {} };
  const mod = load('lib/asset-maintenance.ts', {
    './maintenance-correction': load('lib/maintenance-correction.ts'),
    './schedule-routing': load('lib/schedule-routing.ts'),
    './maintenance-units': load('lib/maintenance-units.ts'),
    './asset-display-details': require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
    './db': { getDb: () => db }, './maintenance-catalogue': shared, './average-usage-math': load('lib/average-usage-math.ts'),
    './asset-register-db': { getAssetRegisterItemById: async (user, id) => user === owner && id === assetId ? asset : null },
    './asset-registers': {}, './asset-usage': load('lib/asset-usage.ts'),
    './owner-app': { ensureOwnerAppTables: async () => {}, listOwnerAppUsers: async () => [] }, './scan-assets': {listCompletedMaintenanceScanEventsForAssets:async()=>[]},
    './database-schema-readiness': { isDatabaseSchemaReady: async f => { try { await f(); return true; } catch { return false; } } },
  });
  try {
    const work = JSON.parse(JSON.stringify([shared.buildMaintenanceWorkSnapshot(get({equipmentFamilyId:38}), 'checked', ['Oil filter'])]));
    work[0].items=[{id:'oil_filter',label:'Oil filter checked for leaks',action:'checked',result:'problem',problem:'Seal leaking'}];
    const input = { assetId, maintenanceType: 'checkup', sourceScanEventId: '22222222-2222-4222-8222-222222222222', completedNotes: 'Checked\nChecked items: Oil filter', completedBy: 'Tester', maintenanceWork: work };
    const first = await mod.recordStandaloneAssetMaintenanceCompletion(owner, input);
    assert.deepEqual(first.maintenanceWork, work);
    const retry = await mod.recordStandaloneAssetMaintenanceCompletion(owner, { ...input, maintenanceWork: [] });
    assert.equal(retry.id, first.id); assert.deepEqual(retry.maintenanceWork, work);
    await assert.rejects(mod.recordStandaloneAssetMaintenanceCompletion('other-owner', input), /ASSET_NOT_FOUND/);

    const routing = {manager:'workshop',dealerId:'',email:'custom',address:'service@example.test'};
    const fix = {action:'correctCompletion', revision:first.updatedAtIso, edit:{...load('lib/maintenance-correction.ts').completionEdit(first),note:'QA correction'}};
    await assert.rejects(mod.changeCompletedMaintenance('other-owner',first.id,fix,{}),/changed/);
    await assert.rejects(mod.cancelAssetMaintenanceRecord(owner,first.id),/Only upcoming/);
    await mod.changeCompletedMaintenance(owner,first.id,fix,{});
    await assert.rejects(mod.changeCompletedMaintenance(owner,first.id,fix,{}),/changed/);
    const amended = await mod.getAssetMaintenanceRecordById(owner,first.id);
    assert.deepEqual(amended.maintenanceWork,work);
    assert.match(amended.completedNotes,/Owner note: QA correction/);
    await mod.changeCompletedMaintenance(owner,first.id,{action:'hideCompletion',revision:amended.updatedAtIso},{});
    const kept = await mod.getAssetMaintenanceRecordById(owner,first.id);
    assert.ok(kept.hiddenFromMaintenance); assert.equal(kept.status,'done');
    const changes=(await pg.query('SELECT completion_edits FROM asset_maintenance_records WHERE id=$1',[first.id])).rows[0].completion_edits;
    assert.equal(changes.length,1);assert.equal(changes[0].notes,first.completedNotes);
    const payload = {assetId,maintenanceType:'checkup',triggerType:'date',dueDate:'2027-06-01',routing};
    const created = await mod.createAssetMaintenanceRecord(owner,payload,{ownerRouting:true});
    const scheduledId=created.id;
    await assert.rejects(mod.createAssetMaintenanceRecord(owner,payload),/already has an open checkup/);
    assert.equal(created.assignedName,'External workshop');
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM maintenance_assignment_emails WHERE record_id=$1',[created.id])).rows[0].n,1);
    const revise = changes => mod.updateAssetMaintenanceRecord(owner,created.id,{...payload,...changes},{ownerRouting:true});
    await pg.query('DELETE FROM maintenance_assignment_emails WHERE record_id=$1',[created.id]);
    assert.equal((await revise({notes:'Ordinary edit'})).reminderRevision,undefined);
    const moved = await revise({dueDate:'2027-06-08'});
    assert.ok(moved.reminderRevision);
    assert.equal((await revise({dueDate:'2027-06-08',notes:'New note'})).reminderRevision,moved.reminderRevision);
    const meter = {triggerType:'usage',usageMetric:'hours',dueUsage:500};
    const changed = await revise(meter);
    assert.notEqual(changed.reminderRevision,moved.reminderRevision);
    assert.notEqual((await revise({...meter,dueUsage:600})).reminderRevision,changed.reminderRevision);
    assert.equal((await pg.query('SELECT * FROM maintenance_assignment_emails')).rows.length,0);
    const replacement = {...routing,address:'new@example.test'};
    await revise({routing:replacement});
    assert.equal((await pg.query('SELECT * FROM maintenance_assignment_emails')).rows.length,1);
    await pg.query('DELETE FROM maintenance_assignment_emails WHERE record_id=$1',[created.id]);
    await revise({routing:replacement,notes:'Same workshop'});
    assert.equal((await pg.query('SELECT * FROM maintenance_assignment_emails')).rows.length,0);
    await revise({routing});
    assert.equal((await pg.query('SELECT * FROM maintenance_assignment_emails')).rows.length,1);
    await mod.updateAssetMaintenanceRecord(owner,created.id,{...payload,routing:{manager:'team',email:'owner'}},{ownerRouting:true});
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM maintenance_assignment_emails')).rows[0].n,0);
    assert.equal(created.routing,undefined);
    await assert.rejects(mod.createAssetMaintenanceRecord(owner,{...payload,routing:{...routing,address:'bad'}},{ownerRouting:true}),/valid reminder/);
    await mod.updateAssetMaintenanceRecord(owner,scheduledId,{...payload,recurringEnabled:true,recurringIntervalUnit:'months',recurringIntervalValue:1},{ownerRouting:true});
    const result = await mod.completeAssetMaintenanceRecord(owner, scheduledId, { completedNotes: input.completedNotes, completedBy: 'Tester', maintenanceWork: work, continueSchedule: true });
    assert.deepEqual(result.completed.maintenanceWork, work); assert.ok(result.nextRecord); assert.equal(result.nextRecord.maintenanceWork, null);
    assert.deepEqual((await pg.query('SELECT routing FROM maintenance_schedule_routes WHERE record_id=$1',[result.nextRecord.id])).rows[0].routing,routing);
    const again = await mod.completeAssetMaintenanceRecord(owner, scheduledId, { maintenanceWork: [], continueSchedule: false });
    assert.deepEqual(again.completed.maintenanceWork, work);
    const issues = (await pg.query("SELECT note FROM asset_scan_events WHERE asset_id=$1 AND note LIKE 'Notes/Problems:%'",[assetId])).rows;
    assert.equal(issues.length,2,'one issue per actual completion, none for retries');
    assert.ok(issues.every(issue=>issue.note.includes('Seal leaking')));
    assert.equal((await pg.query('select count(*)::int as n from asset_maintenance_records where generated_from_maintenance_id=$1', [scheduledId])).rows[0].n, 1);
    // The owner sees a redacted route. Editing dates must preserve private dealer reminders.
    const dealerRoute = {manager:'dealer',dealerId:'dealer',dealerManaged:true,dealerStaffId:'tech',email:'custom',address:'tech@example.test'};
    const followUpId = result.nextRecord.id;
    await pg.query('UPDATE maintenance_schedule_routes SET routing=$2 WHERE record_id=$1',[followUpId,dealerRoute]);
    const edit = {...payload,dueDate:'2028-06-01',routing:{manager:'dealer',dealerId:'dealer',email:'off',address:''}};
    await assert.rejects(mod.updateAssetMaintenanceRecord('other-owner',followUpId,edit,{ownerRouting:true}), /MAINTENANCE_NOT_FOUND/);
    const edited = await mod.updateAssetMaintenanceRecord(owner,followUpId,edit,{ownerRouting:true});
    assert.equal(edited.dueDate,edit.dueDate);
    assert.deepEqual((await pg.query('SELECT routing FROM maintenance_schedule_routes WHERE record_id=$1',[followUpId])).rows[0].routing,dealerRoute);
    await mod.cancelAssetMaintenanceRecord(owner,followUpId);
    const dual = {...payload,...meter,dueDate:'2020-01-01',calendarLimit:{alertDays:7,months:12},
      recurringEnabled:true,recurringIntervalUnit:'hours',recurringIntervalValue:250};
    await assert.rejects(mod.createAssetMaintenanceRecord(owner,{...dual,dueDate:'2026-02-30'}), /DUE_DATE_REQUIRED/);
    const calendarFirst = await mod.createAssetMaintenanceRecord(owner,dual);
    assert.equal(calendarFirst.computedStatus,'overdue');
    assert.equal(calendarFirst.dateLeads,true);
    assert.match(calendarFirst.readingWarning,/unknown/);
    const readDual=()=>mod.getAssetMaintenanceRecordById(owner,calendarFirst.id);
    await pg.exec("update asset_register_items set meter_confirmed_at=now()-interval '31 days'; update asset_register_items set title=title");
    assert.match((await readDual()).readingWarning,/31 days/);
    await pg.exec("begin; select set_config('aim4price.tracking_usage_write','on',true); update asset_register_items set hours=105; commit;");
    assert.match((await readDual()).readingWarning,/31 days/);
    await pg.exec("begin; select set_config('aim4price.confirm_usage','on',true); update asset_register_items set hours=105; commit;");
    assert.equal((await readDual()).readingWarning,undefined);
    await pg.exec("update asset_register_items set hours=110");
    assert.equal((await readDual()).readingWarning,undefined);
    const {scheduleReview}=load('lib/maintenance-units.ts');
    const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Johannesburg'});
    const basis=await readDual();
    const review={...scheduleReview(basis,today),updatedAtIso:basis.updatedAtIso};
    const advance={assetId,maintenanceType:'checkup',review};
    assert.equal(review.nextUsage,500);
    await assert.rejects(mod.updateAssetMaintenanceRecord('other-owner',basis.id,advance),/MAINTENANCE_NOT_FOUND/);
    await assert.rejects(mod.updateAssetMaintenanceRecord(owner,basis.id,{...advance,review:{...review,nextUsage:999}}),/changed/);
    await assert.rejects(mod.updateAssetMaintenanceRecord(owner,basis.id,advance,{after:async()=>{throw Error('rollback')}}),/rollback/);
    assert.equal((await readDual()).dueDate,basis.dueDate);
    const advanced=await mod.updateAssetMaintenanceRecord(owner,basis.id,advance);
    assert.equal(advanced.status,'upcoming');
    assert.equal(advanced.completedAtIso,null);
    assert.equal(advanced.dueDate,review.nextDate);
    assert.equal(advanced.scheduleReviews[0].fromDate,basis.dueDate);
    assert.ok(advanced.reminderRevision);
    await assert.rejects(mod.updateAssetMaintenanceRecord(owner,basis.id,advance),/changed/);
    const meterFirst=await mod.updateAssetMaintenanceRecord(owner,calendarFirst.id,{...dual,dueDate:'2099-01-01',dueUsage:110});
    assert.equal(meterFirst.dateLeads,false);
    assert.equal(meterFirst.computedStatus,'due');
    const finish={completedAt:'2024-02-29',completedUsage:110,completedBy:'Tester',completedNotes:input.completedNotes,maintenanceWork:work,continueSchedule:true};
    const next=(await mod.completeAssetMaintenanceRecord(owner,calendarFirst.id,finish)).nextRecord;
    assert.equal(next.dueDate,'2025-02-28');
    assert.equal(next.dueUsage,360);
    assert.deepEqual(next.calendarLimit,dual.calendarLimit);
    await mod.completeAssetMaintenanceRecord(owner,calendarFirst.id,finish);
    assert.equal((await pg.query('select count(*)::int as n from asset_maintenance_records where generated_from_maintenance_id=$1',[calendarFirst.id])).rows[0].n,1);
    await mod.cancelAssetMaintenanceRecord(owner,next.id);
    const cancelledRetry=await mod.completeAssetMaintenanceRecord(owner,calendarFirst.id,finish);
    assert.equal(cancelledRetry.nextRecord,null);
    // Only an explicit reopen can undo End schedule. A one-off stays a one-off.
    for (const draft of [payload, {...payload,recurringEnabled:true,recurringIntervalUnit:'months',recurringIntervalValue:6},
      {...dual,calendarLimit:null,dueDate:null}, dual]) {
      const scheduled = await mod.createAssetMaintenanceRecord(owner,draft);
      const stopped = await mod.completeAssetMaintenanceRecord(owner,scheduled.id,{...finish,continueSchedule:false});
      assert.equal(stopped.nextRecord,null);
      assert.equal((await mod.completeAssetMaintenanceRecord(owner,scheduled.id,finish)).nextRecord,null);
      const reopened = await mod.reopenAssetMaintenanceRecord(owner,scheduled.id);
      assert.equal(reopened.recurringEnabled,!!draft.recurringEnabled);
      assert.deepEqual(reopened.calendarLimit,scheduled.calendarLimit);
      const resumed = await mod.completeAssetMaintenanceRecord(owner,scheduled.id,finish);
      assert.equal(!!resumed.nextRecord,!!draft.recurringEnabled);
      if (resumed.nextRecord) {
        if (draft.triggerType==='usage') assert.equal(resumed.nextRecord.dueUsage,360);
        if (draft.calendarLimit) assert.equal(resumed.nextRecord.dueDate,'2025-02-28');
        await mod.cancelAssetMaintenanceRecord(owner,resumed.nextRecord.id);
      }
    }
    // Moving the original schedule and entering historical work are independent.
    await pg.exec('update asset_register_items set hours=5000');
    const tractor=await mod.createAssetMaintenanceRecord(owner,{...dual,maintenanceType:'service',dueDate:null,calendarLimit:null,dueUsage:2850});
    const tractorPlan={...scheduleReview(tractor,today),updatedAtIso:tractor.updatedAtIso};
    const moveTractor=()=>mod.updateAssetMaintenanceRecord(owner,tractor.id,{assetId,maintenanceType:'service',review:tractorPlan});
    await pg.exec('update asset_register_items set hours=5001');
    await assert.rejects(moveTractor(),/changed/);
    await pg.exec('update asset_register_items set hours=5000');
    const nextService=await moveTractor();
    assert.equal(nextService.dueUsage,5100);
    assert.equal(nextService.scheduleReviews[0].count,9);
    await mod.recordStandaloneAssetMaintenanceCompletion(owner,{...input,maintenanceType:'service',completedUsage:3000,
      completedAt:'2024-02-15',completedNotes:'Serviced\nCompany: QA\nMechanic: Chris',sourceScanEventId:'88888888-8888-4888-8888-888888888888'});
    const stillScheduled=await mod.getAssetMaintenanceRecordById(owner,tractor.id);
    assert.equal(stillScheduled.currentUsage,5000);
    assert.equal(stillScheduled.dueUsage,5100);
    assert.equal(stillScheduled.status,'upcoming');
    await mod.cancelAssetMaintenanceRecord(owner,tractor.id);
    for (const maintenanceType of ['service','checkup']) {
      const job=await mod.createAssetMaintenanceRecord(owner,{...dual,maintenanceType,dueDate:null,calendarLimit:null,dueUsage:2850});
      const catchUp={updatedAtIso:job.updatedAtIso,reviewedOn:today,reading:5000,confirmGaps:false,
        entries:[0,1,2].map(index=>({index,date:'2024-01-0'+(index+1),reading:2850+index*250}))};
      const save=(batch,after)=>mod.completeAssetMaintenanceRecord(owner,job.id,{completedBy:'Tester'},
        {allowUnknownDetails:true,catchUp:batch,after});
      await assert.rejects(save({...catchUp,entries:[catchUp.entries[1]]}),/skip/);
      await assert.rejects(save({...catchUp,reading:5001}),/Refresh/);
      await assert.rejects(save({...catchUp,entries:[catchUp.entries[0],catchUp.entries[0]]}),/intervals/);
      let written=0;
      await assert.rejects(save(catchUp,async()=>{if(++written===2)throw Error('rollback');}),/rollback/);
      assert.equal((await mod.getAssetMaintenanceRecordById(owner,job.id)).status,'upcoming');
      const {nextRecord}=await save(catchUp);
      assert.equal(nextRecord.currentUsage,5000);
      assert.equal(nextRecord.dueUsage,3600);
      assert.equal(scheduleReview(nextRecord,today).count,6);
      await assert.rejects(save(catchUp),/changed/);
      const restart={...scheduleReview(nextRecord,today),updatedAtIso:nextRecord.updatedAtIso};
      const reset=value=>mod.updateAssetMaintenanceRecord(owner,nextRecord.id,{assetId,maintenanceType,review:{...restart,restart:{value}}});
      await assert.rejects(reset(0),/interval/);
      const restarted=await reset(300);
      assert.equal(restarted.dueUsage,5300);
      assert.equal(restarted.recurringIntervalValue,300);
      assert.equal(restarted.scheduleReviews[0].count,6);
      assert.equal(restarted.status,'upcoming');
      await assert.rejects(reset(300),/changed/);
      await mod.cancelAssetMaintenanceRecord(owner,restarted.id);
      const first=await mod.createAssetMaintenanceRecord(owner,{...dual,maintenanceType,dueDate:null,calendarLimit:null,dueUsage:2850});
      const detailed=await mod.completeAssetMaintenanceRecord(owner,first.id,{...finish,completedUsage:2850,completedNotes:maintenanceType==='service'?'Serviced\nCompany: QA\nMechanic: Chris':input.completedNotes});
      const remaining=await mod.getAssetMaintenanceRecordById(owner,detailed.nextRecord.id);
      assert.equal(scheduleReview(remaining,today).count,8);
      assert.equal(remaining.currentUsage,5000);
      const records=[];
      const result=await mod.completeAssetMaintenanceRecord(owner,remaining.id,{completedBy:'Tester'},{
        allowUnknownDetails:true,after:async(_,record)=>{records.push(record.completedUsage);},
        catchUp:{...catchUp,updatedAtIso:remaining.updatedAtIso,entries:Array.from({length:8},(_,index)=>({
          index,date:'2024-03-0'+(index+1),reading:3100+index*250
        }))}
      });
      assert.deepEqual(records,[3100,3350,3600,3850,4100,4350,4600,4850]);
      assert.equal(result.nextRecord.dueUsage,5100);
      assert.equal(scheduleReview(result.nextRecord,today,true),null);
      await mod.cancelAssetMaintenanceRecord(owner,result.nextRecord.id);
    }
    await pg.exec('update asset_register_items set hours=110');
    const tenDays = new Date(Date.now()+10*86400000+7200000).toISOString().slice(0,10);
    for (const [amount,unit,status] of [[2,'weeks','due_soon'],[1,'months','due_soon'],[1,'weeks','upcoming'],[0,'days','upcoming']]){
      const job=await mod.createAssetMaintenanceRecord(owner,{...payload,dueDate:tenDays,alertBeforeValue:amount,alertBeforeUnit:unit,emailOwner:amount!==0});
      assert.equal(job.computedStatus,status);
      assert.equal((await pg.query('select routing from maintenance_schedule_routes where record_id=$1',[job.id])).rows[0].routing.email, amount?'owner':'off');
      await mod.cancelAssetMaintenanceRecord(owner,job.id);
    }
    await pg.exec("update asset_register_items set meter_confirmed_at=now()-interval '60 days'");
    const stale=await mod.createAssetMaintenanceRecord(owner,dual);
    await assert.rejects(mod.completeAssetMaintenanceRecord(owner,stale.id,{...finish,completedAt:undefined,completedUsage:undefined}),/COMPLETION_USAGE_REQUIRED/);
    await assert.rejects(mod.completeAssetMaintenanceRecord(owner,stale.id,{...finish,completedAt:undefined,completedUsage:80}),/COMPLETION_USAGE_LOWER_THAN_CURRENT/);
    const historicalJob=await mod.completeAssetMaintenanceRecord(owner,stale.id,{...finish,completedUsage:80});
    assert.equal(historicalJob.nextRecord.dueUsage,330);
    assert.equal(historicalJob.nextRecord.currentUsage,110);
    assert.match(historicalJob.nextRecord.readingWarning,/60 days/);
    await mod.cancelAssetMaintenanceRecord(owner,historicalJob.nextRecord.id);
    const overdueService=await mod.createAssetMaintenanceRecord(owner,{...dual,maintenanceType:'service',dueUsage:90,dueDate:tenDays});
    const secondType=await mod.createAssetMaintenanceRecord(owner,dual);
    await assert.rejects(mod.updateAssetMaintenanceRecord(owner,secondType.id,{maintenanceType:'service'}),/already has an open service/);
    await assert.rejects(mod.reopenAssetMaintenanceRecord(owner,stale.id),/already has an open checkup/);
    await mod.cancelAssetMaintenanceRecord(owner,secondType.id);
    const facts=(await mod.dealerServiceFacts(owner,[asset])).get(assetId);
    assert.match(facts['Service reminder'],/overdue by 20 machine hours/);
    assert.match(facts['Next service'],/ or /);
    await mod.cancelAssetMaintenanceRecord(owner,overdueService.id);
    await pg.exec("update asset_register_items set hours=100");
    assert.ok(!(await mod.listAssetMaintenanceRecords(owner)).some(record=>record.id===followUpId));
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,scheduledId)).status,'done');
    const endedId = '44444444-4444-4444-8444-444444444444';
    await pg.query(`insert into asset_maintenance_records(id,user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,due_date,recurring_enabled,recurring_interval_value,recurring_interval_unit) values($1,$2,$3,'checkup','date','upcoming','Check',current_date,true,1,'months')`, [endedId, owner, assetId]);
    await assert.rejects(mod.completeAssetMaintenanceRecord(owner, endedId, { continueSchedule: 'false' }), /COMPLETION_SCHEDULE_CHOICE_INVALID/);
    await assert.rejects(mod.completeAssetMaintenanceRecord('other-owner', endedId, { continueSchedule: false }), /MAINTENANCE_NOT_FOUND/);
    const customWork = JSON.parse(JSON.stringify([shared.buildCustomMaintenanceWorkSnapshot(get({equipmentFamilyId:38}), 'checked', ['Checked custom guard'])]));
    const historical = await mod.recordStandaloneAssetMaintenanceCompletion(owner, { ...input, sourceScanEventId: '55555555-5555-4555-8555-555555555555', completedAt: '2026-01-10', completedUsage: 50, maintenanceWork: customWork });
    assert.equal(historical.completedUsage, 50);
    const unchanged = await mod.getAssetMaintenanceRecordById(owner, endedId);
    assert.equal(unchanged.status, 'upcoming');
    assert.equal(unchanged.recurringEnabled, true);
    const ended = await mod.completeAssetMaintenanceRecord(owner, endedId, { completedNotes: input.completedNotes, completedBy: 'Tester', maintenanceWork: customWork, continueSchedule: false });
    assert.equal(ended.completed.status, 'done');
    assert.equal(ended.completed.recurringEnabled, false);
    assert.equal(ended.nextRecord, null);
    assert.deepEqual(ended.completed.maintenanceWork, customWork);
    // A retry from an older client, or one with a changed choice, must not restart the schedule.
    for (const retryInput of [{}, { continueSchedule: true }]) {
      const replay = await mod.completeAssetMaintenanceRecord(owner, endedId, retryInput);
      assert.equal(replay.nextRecord, null);
      assert.deepEqual(replay.completed.maintenanceWork, customWork);
    }
    assert.equal((await pg.query('select count(*)::int as n from asset_maintenance_records where generated_from_maintenance_id=$1', [endedId])).rows[0].n, 0);
    // Removing maintenance preserves its details and includes it only in report queries.
    await assert.rejects(mod.cancelAssetMaintenanceRecord('other-owner', endedId), /MAINTENANCE_NOT_FOUND/);
    await assert.rejects(mod.cancelAssetMaintenanceRecord(owner,endedId), /Only upcoming/);
    await mod.changeCompletedMaintenance(owner,endedId,{action:'hideCompletion',revision:ended.completed.updatedAtIso},{});
    const allRecords = await mod.listAssetMaintenanceRecords(owner);
    assert.ok(!mod.visibleMaintenanceRecords(allRecords,{}, {ownerRouting:true}).some(record => record.id === endedId));
    assert.ok(mod.visibleMaintenanceRecords(allRecords,{},{}).some(record => record.id === endedId));
    const retained = (await mod.listAssetMaintenanceRecords(owner, { includeCancelled: true })).find(record => record.id === endedId);
    assert.equal(retained.status, 'done');
    assert.equal(retained.hiddenFromMaintenance,true);
    assert.deepEqual(retained.maintenanceWork, customWork);
    assert.ok(retained.completedAtIso);
    assert.ok(!(await mod.listAssetMaintenanceRecords('other-owner', { includeCancelled: true })).some(record => record.id === endedId));
    // The same saved schedule must use the latest asset meter on every read.
    const meterId = '66666666-6666-4666-8666-666666666666';
    await pg.query(`insert into asset_maintenance_records(id,user_id,asset_register_item_id,maintenance_type,trigger_type,status,title,due_usage,usage_metric) values($1,$2,$3,'service','usage','upcoming','Meter service',1000,'hours')`, [meterId, owner, assetId]);
    for (const [reading, remaining, status] of [[100,900,'upcoming'],[980,20,'due_soon'],[1000,0,'due'],[1010,-10,'overdue']]) {
      await pg.query('update asset_register_items set hours=$1 where id=$2', [reading, assetId]);
      const card = await mod.getAssetMaintenanceRecordById(owner, meterId);
      assert.equal(card.currentUsage, reading);
      assert.equal(card.remainingUsage, remaining);
      assert.equal(card.computedStatus, status);
    }
    await pg.query('update asset_register_items set hours=980,specs_json=$1 where id=$2',[JSON.stringify({trackingUsage:{source:'Average usage',enabled:true,estimated:true,metric:'hours',baselineValue:900,dailyUsage:10,workingDays:[1,2,3,4,5]}}),assetId]);
    const forecast = await mod.getAssetMaintenanceRecordById(owner,meterId);
    assert.equal(forecast.currentUsage,900);
    assert.equal(forecast.estimatedUsage,null);
    assert.equal(forecast.remainingUsage,100);
    assert.doesNotMatch(forecast.computedStatusLabel,/Estimated/);
    await pg.query('update asset_register_items set hours=1200 where id=$1',[assetId]);
    const projectedPastTarget=await mod.getAssetMaintenanceRecordById(owner,meterId);
    assert.equal(projectedPastTarget.remainingUsage,100);
    assert.equal(projectedPastTarget.computedStatus,forecast.computedStatus);
    assert.match(forecast.estimatedDueDate,/^\d{4}-\d{2}-\d{2}$/);
    await pg.query("update asset_register_items set specs_json=jsonb_set(specs_json,'{trackingUsage,enabled}','false') where id=$1",[assetId]);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).estimatedDueDate,null);
    await pg.query("update asset_maintenance_records set due_usage=20000, usage_metric='km' where id=$1", [meterId]);
    await pg.query("update asset_register_items set kind='vehicle', hours=null, specs_json=$1 where id=$2", [JSON.stringify({usage_metric:'km',km:18500}),assetId]);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).remainingUsage,1500);
    await pg.query("update asset_register_items set specs_json=$1 where id=$2", [JSON.stringify({usage_metric:'km',km:19250}),assetId]);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).remainingUsage,750);
    await pg.query("update asset_maintenance_records set trigger_type='date',due_date='2026-09-20',alert_before_value=2 where id=$1", [meterId]);
    t.mock.timers.enable({apis:['Date'],now:new Date('2026-09-16T21:59:00Z').getTime()});
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).daysUntilDue,4);
    t.mock.timers.tick(60000); // Midnight in South Africa, still 16 September UTC.
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).daysUntilDue,3);
    t.mock.timers.tick(3*86400000);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).computedStatus,'due');
    t.mock.timers.tick(86400000);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).daysUntilDue,-1);
    assert.equal((await mod.getAssetMaintenanceRecordById(owner,meterId)).computedStatus,'overdue');
    t.mock.timers.reset();


  } finally { await pg.close(); }
});

test('scan insertion and history queries retain checklist snapshots without changing old notes', async () => {
  const pg = new PGlite();
  const assetId = '11111111-1111-4111-8111-111111111111';
  const work = JSON.parse(JSON.stringify([shared.buildMaintenanceWorkSnapshot(get(basic('plough')), 'checked', ['Ploughshares'])]));
  await pg.exec(`create table asset_scan_events(id uuid primary key default gen_random_uuid(),asset_id uuid,actor_type text,operator_name text,hours numeric,fuel_percent integer,condition text,note text,maintenance_work jsonb,photo_urls jsonb,latitude double precision,longitude double precision,location_text text,client_event_id text,client_captured_at timestamptz,synced_at timestamptz,gps_accuracy_meters double precision,field_manager_id uuid,field_manager_display_name text,field_manager_session_id text,asset_usage_reading numeric,asset_usage_metric text,source_type text,source_label text,created_at timestamptz,maintenance_noted_at timestamptz);`);
  try {
    const source = fs.readFileSync('lib/scan-assets.ts','utf8');
    const insert = source.slice(source.indexOf('const insertedEvent =')).match(/`([\s\S]*?)`/)[1];
    const result = await pg.query(insert, [assetId,'owner_session','Tester',null,null,null,'Checked\nChecked items: Ploughshares','[]',-25.7,28.2,'GPS','event-one',null,10,null,null,null,null,'percentage','asset_qr_scan','QR Scan',JSON.stringify(work)]);
    assert.deepEqual(result.rows[0].maintenance_work,work);
    const scan = load('lib/scan-assets.ts', {
      './asset-display-details': require('./helpers/load-ts.cjs')('lib/asset-display-details.ts'),
      './scan-current-inputs': load('lib/scan-current-inputs.ts'),
      './db': { getDb: () => pg }, './maintenance-catalogue': shared,
      './asset-display-title': {}, './asset-owner-resolver': {}, './asset-register-uploads': {MAX_ASSET_REGISTER_PHOTOS:12},
      './asset-usage': {}, './fuel-ledger': {ensureFuelLedgerTables:async()=>{}}, './account-profile': {}, './asset-depreciation-timeline': {}, './usage-readings': {toFiniteNumberOrNull:v=>v==null?null:Number(v)},
    });
    const history = await scan.listCompletedMaintenanceScanEventsForAssets([assetId]);
    assert.equal(history.length,1);assert.deepEqual(history[0].maintenanceWork,work);assert.match(history[0].sourceNote,/Ploughshares/);
    const latest = await scan.attachLatestMaintenanceStatusToAssets([{id:assetId}]);
    assert.deepEqual(latest[0].latestMaintenanceStatus.maintenanceWork,work);
  } finally { await pg.close(); }
});

test('specialist family choices exclude unrelated components in both catalogues', () => {
  const ids = asset => get(asset).items.map(i => i.id);
  for (const asset of [basic('mounted_tractor_tree_shaker'), {equipmentFamilyId: 51}]) {
    assert.ok(ids(asset).includes('clamp_pads'));
    assert.ok(!ids(asset).includes('cutting_and_picking_parts'));
  }
  for (const asset of [basic('disc_harrow'), {equipmentFamilyId: 118}]) {
    assert.ok(ids(asset).includes('discs'));
    assert.ok(!ids(asset).includes('points_and_tines'));
  }
  assert.ok(ids(basic('refrigerated_truck')).includes('refrigeration_unit'));
  assert.ok(!ids(basic('vehicle_diagnostic_scanner')).includes('lenses_and_optics'));
  assert.ok(ids(basic('vehicle_diagnostic_scanner')).includes('diagnostic_cable'));
  assert.ok(!ids(basic('golf_cart')).includes('cabin_filter'));
  assert.ok(!ids(basic('mobile_scaffold_tower')).includes('emergency_lowering'));
  assert.ok(ids(basic('two_post_vehicle_lift')).includes('safety_locks'));
  assert.ok(!ids(basic('air_receiver')).includes('drive_mechanism'));
  assert.ok(!ids(basic('plastic_mulch_layer')).includes('seed_meters'));
});

test('inspection choices focus on safety while service choices retain consumables', () => {
  const tractor = get(basic('compact_tractor'));
  const checks = shared.checklistOptions(tractor, 'checked');
  const service = shared.checklistOptions(tractor, 'serviced');
  assert.ok(checks.some(i => /brake/i.test(i.label)));
  assert.ok(checks.some(i => /lights/i.test(i.label)));
  assert.ok(!checks.some(i => i.id === 'oil_filter' || i.id === 'engine_oil'));
  assert.ok(service.some(i => i.id === 'oil_filter'));
  assert.ok(!service.some(i => i.id === 'pto_guards'));
  const plough = shared.checklistOptions(get(basic('plough')), 'checked');
  assert.ok(!plough.some(i => /horn|seat belt/i.test(i.label)));
  const selection = checks.find(i => i.id === 'inspection_lights');
  const snapshot = shared.buildMaintenanceWorkSnapshot(tractor, 'checked', [selection.label]);
  assert.equal(snapshot.items[0].id, selection.id);
  assert.equal(shared.validateMaintenanceWork([snapshot])[0].items[0].action, 'checked');
});

test('manual items save as structured work without requiring preset selections', () => {
  const checklist = get(basic('compact_tractor'));
  const work = shared.buildCustomMaintenanceWorkSnapshot(checklist, 'serviced', [' Replaced custom hose ', 'Replaced custom hose']);
  const restored = shared.validateMaintenanceWork(JSON.parse(JSON.stringify([work])));
  assert.equal(restored[0].items.length, 1);
  assert.equal(restored[0].items[0].label, 'Replaced custom hose');
  assert.equal(restored[0].items[0].action, 'serviced');
  assert.throws(() => shared.buildCustomMaintenanceWorkSnapshot(checklist, 'checked', ['x'.repeat(161)]));
  assert.throws(() => shared.buildCustomMaintenanceWorkSnapshot(checklist, 'checked', ['line\nbreak']));
});

test('service part snapshots survive validation and reject incomplete or oversized entries', () => {
  const checklist = get(basic('compact_tractor'));
  const work = shared.buildMaintenanceWorkSnapshot(checklist, 'serviced', ['Oil filter']);
  work.items[0].label = 'Changed for this service';
  work.items[0].parts = [{name:'Oil filter',partNumber:'OF-42',brand:'Toyota'}];
  assert.deepEqual(shared.validateMaintenanceWork(JSON.parse(JSON.stringify([work]))), JSON.parse(JSON.stringify([work])));
  for (const parts of [[{name:'Filter',partNumber:'',brand:''}], [{name:'Filter',partNumber:'OF-42',brand:'x'.repeat(121)}], Array(21).fill(work.items[0].parts[0])]) {
    assert.throws(() => shared.validateMaintenanceWork([{...work,items:[{...work.items[0],parts}]}]));
  }
});

test('every family has distinct inspection, service, repair and parts choices', () => {
  for (const f of seed.families) {
    const c = get({ maintenanceIdentity: f });
    for (const mode of ['checked', 'serviced', 'repaired']) {
      const options = shared.checklistOptions(c, mode);
      assert.ok(options.length > (mode === 'checked' ? 2 : 0), f.familyKey);
      assert.equal(new Set(options.map(o => o.label)).size, options.length, f.familyKey);
      const work = shared.buildMaintenanceWorkSnapshot(c, mode, options.map(o => o.label));
      assert.equal(shared.validateMaintenanceWork([work])[0].items.length, options.length);
    }
    const parts = shared.maintenanceParts(c);
    assert.ok(parts.length, f.familyKey);
    assert.ok(!parts.some(i => /^(cleaning|calibration|leaks|grease_points|communication_test)/.test(i.id)));
    if (/trailer|^trailed_|motorcycle|_quad$/.test(f.familyKey)) {
      assert.ok(!shared.checklistOptions(c, 'checked').some(i => i.id === 'inspection_restraints'), f.familyKey);
    }
  }
});

test('family search uses the valuation names and respects ambiguous and unknown identities', () => {
  const { matchMaintenanceType } = load('lib/maintenance-type-search.ts', {
    './maintenance-catalogue-seed': seedModule,
    './maintenance-profiles': require('../lib/maintenance-profiles.ts'),
    './basic-type-search': load('lib/basic-type-search.ts'),
  });
  assert.equal(get(basic('small_field_tractor')).label, 'Tractor - Small');
  for (const [term, key] of [['ghrop','field_cultivator'], ['boordtrekker','orchard_vineyard_tractor'], ['bote','boats']]) {
    const f = seed.families.find(f => f.familyKey === key);
    const match = matchMaintenanceType(term);
    assert.ok(match(f));
    assert.ok(!match({ ...f, release: 'future_release' }));
    assert.ok(!match({ ...f, sector: 'unknown' }));
  }
  assert.ok(!matchMaintenanceType('trailers')({ source: 'advanced', familyKey: 'trailers' }));
  assert.ok(matchMaintenanceType('motorboot')({ source: 'advanced', familyId: 206 }));
});

test('specialist parts follow the working mechanism and power source', () => {
  for (const [key, required, absent] of [
    ['egg_incubator','egg_trays','heating_elements_or_burners'],
    ['field_cultivator','sweeps','discs'],
    ['mounted_orchard_sprayer','fan_and_guard','drawbar'],
    ['trailed_boom_sprayer','boom_sections','fan_and_guard'],
    ['manual_pallet_jack','release_valve','battery'],
    ['gravity_roller_conveyor','rollers','drive_mechanism'],
    ['loader_pallet_forks','fork_tines','hydraulic_couplers'],
    ['truck_tractor','fifth_wheel','body_and_tailgate'],
    ['boat_trailer','winch_and_strap','propeller_where_fitted'],
    ['boats','hull_and_transom','tyres'],
  ]) {
    const c = get(key === 'boats' ? {equipmentFamilyId:206} : basic(key));
    const parts = shared.maintenanceParts(c).map(i => i.id);
    assert.ok(parts.includes(required) && !parts.includes(absent), key);
    assert.ok(shared.checklistOptions(c,'serviced').some(i => i.id === required), key);
  }
});

test('schedule review respects confirmed readings, interval boundaries, month ends and dual limits',()=>{
  const {scheduleReview}=load('lib/maintenance-units.ts');
  const job={status:'upcoming',triggerType:'usage',usageMetric:'hours',currentUsage:5000,dueUsage:2850,
    recurringEnabled:true,recurringIntervalValue:250,recurringIntervalUnit:'hours'};
  const review=(changes={},today='2026-12-22')=>scheduleReview({...job,...changes},today);
  assert.equal(review().count,9);
  assert.equal(review().nextUsage,5100);
  assert.equal(review({usageMetric:'km',recurringIntervalUnit:'km'}).nextUsage,5100);
  for(const change of [{currentUsage:3099.99},{dueUsage:null},{currentUsage:null},{status:'done'},{status:'cancelled'},
    {recurringEnabled:false},{readingWarning:'Last reading date unknown.'},{currentUsage:3000,estimatedUsage:5000}])
    assert.equal(review(change),null);
  assert.equal(review({currentUsage:3100}).count,2);
  assert.equal(review({currentUsage:.3,dueUsage:.1,recurringIntervalValue:.1}).nextUsage,.4);
  const byDate={triggerType:'date',dueDate:'2024-01-31',recurringIntervalUnit:'months',recurringIntervalValue:1};
  assert.equal(review(byDate,'2024-02-28'),null);
  assert.equal(review(byDate,'2024-02-29').nextDate,'2024-03-31');
  assert.equal(review({...byDate,recurringIntervalUnit:'weeks'},'2024-02-08').nextDate,'2024-02-14');
  assert.equal(review({...byDate,recurringIntervalUnit:'days'},'2024-02-02').count,3);
  const both=review({calendarLimit:{months:3},dueDate:'2026-06-22'});
  assert.equal(both.count,9);
  assert.equal(both.nextDate,'2027-03-22');
  assert.equal(both.nextUsage,5100);
});

test('restart intervals use today and the confirmed meter, with hard percentage limits',()=>{
  const {scheduleReview,restartTargets}=load('lib/maintenance-units.ts');
  const job={status:'upcoming',triggerType:'usage',usageMetric:'hours',currentUsage:5000,dueUsage:2850,
    recurringEnabled:true,recurringIntervalValue:250,recurringIntervalUnit:'hours'};
  const restart=(changes,interval)=>{
    const record={...job,...changes};
    return restartTargets(record,scheduleReview(record,'2026-12-23'),interval);
  };
  assert.equal(restart({},{value:250}).nextUsage,5250);
  assert.equal(restart({usageMetric:'km',recurringIntervalUnit:'km'},{value:1000}).nextUsage,6000);
  const percent={usageMetric:'percentage',recurringIntervalUnit:'percentage',currentUsage:85,dueUsage:50,recurringIntervalValue:10};
  assert.equal(restart(percent,{value:15}).nextUsage,100);
  assert.equal(restart(percent,{value:16}),null);
  assert.deepEqual(restart({calendarLimit:{months:3},dueDate:'2025-05-01'},{value:250,months:6}),
    {nextUsage:5250,nextDate:'2027-06-23'});
  assert.equal(restart({triggerType:'date',dueDate:'2024-01-01',recurringIntervalValue:1,recurringIntervalUnit:'weeks'},{value:2}).nextDate,'2027-01-06');
});

const completed = load('lib/completed-work.ts', {
  './maintenance-catalogue': shared, './maintenance-catalogue-seed': seedModule,
});
test('completion labels round-trip for every family without changing parts or the original checklist', () => {
  const before = JSON.stringify(seed);
  for (const family of seed.families) {
    const checklist = get({ maintenanceIdentity: family });
    assert.equal(checklist.profileKey, family.profileKey);
    for (const mode of ['checked','serviced']) {
      const options = completed.completionOptions(checklist,mode);
      const labels = options.map(i=>i.label);
      assert.ok(labels.length && labels.length<=80,family.familyKey);
      assert.equal(new Set(labels).size,labels.length);
      const work = completed.completedSnapshot(checklist,mode,labels);
      const [saved] = shared.validateMaintenanceWork([work]);
      assert.deepEqual(saved.items.map(i=>[i.id,i.label]),options.map(i=>[i.id,i.label]));
      if (mode==='checked') assert.ok(labels.every(l=>/checked/i.test(l)),JSON.stringify(labels));
      else assert.ok(labels.every(l=>!/ condition$/.test(l)),JSON.stringify(labels));
    }
  }
  assert.equal(JSON.stringify(seed),before);
});
test('completion actions preserve part keys, search, custom wording, and old drafts',()=>{
  const tractor=get({maintenanceIdentity:seed.families.find(f=>f.profileKey==='tractors')});
  const work=completed.completedSnapshot(tractor,'serviced',['Air filter cleaned','Air filter replaced']);
  assert.equal(work.items.length,2);
  assert.equal(new Set(work.items.map(i=>i.id)).size,2);
  assert.deepEqual(work.items.map(i=>completed.partKey(i.id)),['air_filter','air_filter']);
  assert.equal(completed.completedSnapshot(tractor,'serviced',['Oil filter']).items[0].label,'Oil filter');
  assert.ok(completed.matchesWork('fanbelt','Fan belt replaced'));
  assert.ok(completed.matchesWork('tire','Tyre pressure adjusted'));
  assert.ok(completed.matchesWork('of-42','Oil filter replaced','OF-42'));
  const customItems=[{id:'a',mode:'serviced',sourceId:'oil_filter',hidden:true},{id:'b',mode:'serviced',sourceId:'air_filter',label:'Owner filter task',description:''}];
  const labels=completed.completionOptions({...tractor,customItems},'serviced').map(i=>i.label);
  assert.ok(labels.includes('Owner filter task'));
  assert.ok(!labels.some(l=>/^(Oil filter|Air filter)/.test(l)));
});
test('completion suggestions respect explicit power and attached implements',()=>{
  const identity=seed.families.find(f=>f.profileKey==='cars_suvs');
  const labels=(fuel_type,mode='serviced')=>completed.completionOptions(get({maintenanceIdentity:identity,specsJson:{fuel_type}}),mode).map(i=>i.label);
  assert.ok(!labels('electric').some(l=>/Engine oil|Oil filter|Spark plug|Fuel filter/.test(l)));
  assert.ok(labels('electric','checked').includes('Charging system checked'));
  assert.ok(labels('petrol').includes('Spark plugs replaced'));
  assert.ok(labels('diesel').includes('Fuel filter replaced'));
  assert.ok(!labels('diesel').includes('Spark plugs replaced'));
  assert.ok(!completed.completionOptions(get(basic('plough')),'serviced').some(i=>/Engine oil/.test(i.label)));
});

test('checkup findings retain only validated results and internal photo references',()=>{
  const snapshot=completed.completedSnapshot(get(basic('compact_tractor')),'checked',['Oil filter checked for leaks']);
  const validate=patch=>shared.validateMaintenanceWork([{...snapshot,items:[{...snapshot.items[0],...patch}]}])[0].items[0];
  const finding={result:'problem',problem:'Seal leaking',photos:['/api/asset-register/uploads/11111111-1111-4111-8111-111111111111']};
  assert.deepEqual(validate(finding),{...snapshot.items[0],...finding});
  assert.deepEqual(validate({...finding,result:'good'}),{...snapshot.items[0],result:'good'});
  assert.throws(()=>validate({...finding,problem:'  '}));
  assert.throws(()=>validate({...finding,photos:['https://example.test/photo.jpg']}));
  assert.throws(()=>validate({result:'unknown'}));
});

test('tractor running gear and baler models narrow down actions',()=>{
  const tractor=get(basic('compact_tractor'));
  const labels=(checklist,mode='serviced')=>completed.completionOptions(checklist,mode).map(i=>i.label);
  assert.ok(!labels(tractor).includes('Tracks replaced'));
  const crawler=get({...basic('compact_tractor'),specsJson:{...basic('compact_tractor').specsJson,drive_type:'Tracked'}});
  assert.ok(labels(crawler).includes('Tracks replaced'));
  assert.ok(!labels(crawler).includes('Tyres replaced'));
  assert.ok(!labels(tractor,'checked').includes('Operation checked'));
  const baler=get({maintenanceIdentity:seed.families.find(f=>f.profileKey==='baler'),assetTitle:'2013 Claas Rollant 340'});
  assert.ok(labels(baler).includes('Net wrapping unit serviced'));
  assert.ok(!labels(baler).includes('Knotters serviced'));
});
