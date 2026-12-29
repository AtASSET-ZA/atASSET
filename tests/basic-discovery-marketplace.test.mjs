import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

const nativeRequire = createRequire(import.meta.url);
function load(name, db, extra = '') {
  const source = readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), 'utf8') + extra;
  const exports = {};
  const require = dependency => {
    if (dependency === './discovery-enquiry-controls' || dependency === './discovery-pins' || dependency === './discovery-query' || dependency === './discovery-search' || dependency.startsWith('./basic-type-names')) return load(dependency.slice(2).replace(/\.ts$/, ''), db);
    if (dependency.startsWith('node:')) return nativeRequire(dependency);
    if (dependency === './marketplace') return { calculateMarketplaceDealRating: () => ({ rating: 'fair', percentDiff: 0 }) };
    if (dependency === './business-credits') return {saveBusinessResult: (_id, _label, write) => write(db)};
    if (dependency === './realistic-selling-assessments') return { withRealisticSellingAssessments: () => [] };
    if (dependency === './db') return { getDb: () => db };
    if (['./basic-asset-catalogue', './basic-usage-profiles', './asset-usage', './asset-display-details', './asset-field-rules', './general-asset-catalogue', './marketplace-equipment', './marketplace-listing-facts', './marketplace-title', './asset-display-title'].includes(dependency)) return load(dependency.slice(2), db);
    return new Proxy({}, { get: () => () => undefined });
  };
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInThisContext(`(function(require,exports){${code}\n})`)(require, exports);
  return exports;
}
test('model, brand and equipment aliases match across SQL and owner search',async()=>{
  const db=new PGlite();
  try {
    const search=load('discovery-search',db);
    const {tokens,relevance}=load('discovery-query',db);
    const aliases=search.aliasesForTypes(['Tractors']);
    const match=search.discoveryMatch('$1','family',"concat_ws('|',brand,model,family,year)",'model');
    for(const [query,expected] of [['JD 5075','5075E'],['John Deere 5075','5075E'],['trekker 2020','5075E'],
      ['T6050','T6050 Plus'],['NH TS-90','TS90'],['Hilux 2020','Hilux'],['1980 New Holland TS90',undefined]]) {
      const rows=[['John Deere','5075E','Tractors','2020'],['New Holland','T6050 Plus','Tractors','2015'],
        ['New Holland','TS90','Tractors','2000'],['Toyota','Hilux','Bakkies','2020']];
      const result=await db.query(`select model from jsonb_to_recordset($2::jsonb) as records(brand text,model text,family text,year text)
        where ${match.where} order by ${match.rank} model`,[search.discoveryTerms(query),JSON.stringify(rows.map(([brand,model,family,year])=>({brand,model,family,year})))]);
      assert.equal(result.rows[0]?.model,expected,query);
      const local=rows.filter(row=>relevance(tokens(query,aliases),row[2],row[1],row)>=0);
      assert.equal(local[0]?.[1],expected,query);
    }
  } finally {await db.close();}
});

test('Discovery cleans generated names and keeps meaningful equipment identifiers', () => {
  const { discoveryTitle, advertTitle } = load('discovery-display');
  assert.equal(discoveryTitle('Unknown', 'Specs-based valuation', 'Generators'), 'Generators');
  assert.equal(discoveryTitle('2,5-Cube Unknown Damscoop', '2.5-Cube Dam Scoop', 'Equipment'), '2.5-Cube Dam Scoop');
  assert.equal(discoveryTitle('Unknown', '2,5-Cube Unknown Damscoop 2.5-Cube Dam Scoop', 'Equipment'), '2.5-Cube Dam Scoop');
  assert.equal(discoveryTitle('New Holland', 'New Holland TS90', 'Tractors'), 'New Holland TS90');
  assert.equal(discoveryTitle('Claas', 'Unknown', 'Balers'), 'Claas · Balers');
  assert.equal(discoveryTitle('Toyota', 'Toyota', 'Bakkies'), 'Toyota · Bakkies');
  assert.equal(advertTitle({title:'Equipment', brand:'Toyota', model:'Hilux', type:'Bakkies'}), 'Toyota Hilux');
  assert.equal(advertTitle({title:'2015 Claas', year:'2015', brand:'Claas', model:'Unknown', type:'Balers'}), '2015 Claas · Balers');
  assert.equal(discoveryTitle('Claas', 'Axion 850', 'Tractors'), 'Claas Axion 850');
  assert.equal(advertTitle({title:'Specs-based valuation', brand:'Toyota', model:'Hilux', type:'Bakkies'}), 'Toyota Hilux');
});

const identity = (sector, key, basis = 'reading') => ({
  basic_catalogue_release: 'basic_ballpark_20260907_v1',
  basic_catalogue: { familyKey: key, familyLabel: 'PRIVATE CUSTOM LABEL' },
  basic_usage_profile: { sectorKey: sector },
  basic_usage_basis: basis,
});

test('every reviewed Basic family resolves consistently in JavaScript and PostgreSQL without exposing saved labels', async () => {
  const db = new PGlite();
  try {
    const helper = load('basic-asset-catalogue', db);
    const { BASIC_USAGE_FAMILIES } = load('basic-usage-profiles', db);
    await db.exec('create table fixtures (specs jsonb, label text, metric text)');
    for (const [sector, key, label, metric] of BASIC_USAGE_FAMILIES) {
      const specs = identity(sector, key);
      assert.equal(helper.basicAssetFamily(specs).label, label);
      assert.equal(helper.basicAssetUsage(specs), metric);
      assert.equal(helper.basicAssetUsage({ ...specs, basic_usage_basis: 'percent' }), 'percent');
      await db.query('insert into fixtures values ($1,$2,$3)', [JSON.stringify(specs), label, metric]);
    }
    const result = await db.query(`select count(*)::int as failures from fixtures where
      ${helper.basicAssetFamilySql('specs', 'label')} is distinct from label or
      ${helper.basicAssetUsageSql('specs')} is distinct from metric`);
    assert.equal(result.rows[0].failures, 0);
    for (const specs of [{}, identity('fake', 'compact_tractor'), { ...identity('agricultural', 'compact_tractor'), basic_catalogue_release: 'fake' }]) {
      assert.equal(helper.basicAssetFamily(specs), null);
      const result = await db.query(`select ${helper.basicAssetFamilySql('$1::jsonb', 'label')} as label`, [JSON.stringify(specs)]);
      assert.equal(result.rows[0].label, null);
    }
  } finally { await db.close(); }
});

const listingsMigration = readFileSync(new URL('../database/migrations/190-discovery-listings.sql', import.meta.url), 'utf8');

async function setupDiscovery(db) {
  await db.exec(`
      create table "user" (id text primary key, email text);
      create table account_profiles (user_id text, account_type text, account_status text, discovery_participation_enabled boolean default false, province text,
        business_name text, display_name text, phone text, marketplace_email text, town_city text, updated_at timestamp);
      create table asset_registers (id int primary key, user_id text, is_primary boolean);
      create table asset_register_items (id uuid primary key, register_id int, user_id text, specs_json jsonb, equipment_family_id int, equipment_model_id int, brand_id int,
        selected_method text, kind text, lifecycle_state text, title text, year_model int, hours numeric, life_worked_percent numeric, condition text, updated_at timestamp, created_at timestamp,
        valuation_run_id uuid, brand_name text, model_name text, typed_model_name text, depreciation_method_used text);
      create table equipment_families (id int, family_label text, usage_metric_type text);
      create table equipment_models (id int, brand_id int, model_name text, display_name text);
      create table brands (id int, name text);
      create table asset_discovery_enquiries (id uuid primary key default gen_random_uuid(), asset_register_item_id uuid, status text,
        requester_user_id text, requester_account_type text, owner_user_id text, requester_message text, dealer_user_id text, dealer_message text, approved_at timestamp,
        updated_at timestamp, denied_at timestamp, request_again_at timestamp, created_at timestamp);
      create table asset_leads (asset_register_item_id uuid, owner_user_id text, partner_user_id text, included_sections_json jsonb, status text);
      create table dealer_maintenance_access (asset_register_item_id uuid, owner_user_id text, dealer_user_id text, is_active boolean);
      insert into account_profiles values ('owner', 'owner', 'active', true, 'Western Cape');
    `);
}

test('public Discovery lists Basic assets across sectors, filters by family, and preserves privacy and lifecycle rules', async () => {
  const db = new PGlite();
  try {
    await setupDiscovery(db);
    const families = load('basic-usage-profiles', db).BASIC_USAGE_FAMILIES;
    const samples = ['agricultural', 'construction', 'industrial', 'motor'].map(sector => families.find(row => row[0] === sector));
    for (const [index, [sector, key]] of samples.entries()) {
      const specs = identity(sector, key, index === 1 ? 'percent' : 'reading');
      await db.query(`insert into asset_register_items (id,user_id,specs_json,selected_method,kind,lifecycle_state,title,year_model,hours,life_worked_percent,condition)
        values ($1,'owner',$2,'aim4price','equipment','active','PRIVATE OWNER TITLE',2020,1200,25,'good')`,
        [`00000000-0000-0000-0000-00000000000${index + 1}`, JSON.stringify(specs)]);
    }
    const discovery = load('asset-discovery', db, '\nexports.baseAssetWhere = baseAssetWhere;');
    await db.exec(listingsMigration);
    const signedInWhere = discovery.baseAssetWhere({ viewerUserId: 'viewer', viewerAccountType: 'dealer' });
    const signedIn = await db.query(`select asset.id from asset_register_items asset
      join account_profiles owner on owner.user_id = asset.user_id
      left join equipment_families family on family.id = asset.equipment_family_id
      left join equipment_models model on model.id = asset.equipment_model_id
      left join brands brand on brand.id = model.brand_id ${signedInWhere.whereClause}`, signedInWhere.params);
    assert.equal(signedIn.rows.length, 4);
    await db.exec(`
      insert into "user" (id) values ('viewer');
      insert into account_profiles values ('viewer','dealer','active',false);`);
    const pins = load('asset-discovery', db, '\nassetDiscoveryTablesPromise = Promise.resolve();');
    const viewer = { viewerUserId: 'viewer', viewerAccountType: 'dealer', pinActor: 'account' };
    const pin = { userId: 'viewer', actor: 'account', id: '00000000-0000-0000-0000-000000000001', pinned: true };
    assert.equal(await pins.setAssetPin({...pin, id:'00000000-0000-0000-0000-000000000099'}), false);
    assert.equal(await pins.setAssetPin(pin), true);
    const first = (await pins.listAssetDiscoveryAssets(viewer)).assets[0];
    assert.equal(first.id, pin.id);
    assert.equal(first.pinned, true);
    const filteredPins = await pins.listAssetDiscoveryAssets({...viewer,pinned:true,minYear:'2020',maxYear:'2020',condition:'Good',enquiryStatus:'required'});
    assert.equal(filteredPins.summary.totalAssets,1);
    assert.equal(filteredPins.assets[0].id,pin.id);
    assert.equal((await pins.listAssetDiscoveryAssets({...viewer,pinned:true,pinActor:'dealer:1'})).pagination.totalItems,0);
    assert.equal((await pins.listAssetDiscoveryAssets({...viewer,enquiryStatus:'approved'})).pagination.totalItems,0);
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({minYear:'2021'})).assets.length,0);
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({condition:'Fair'})).assets.length,0);
    assert.ok((await pins.listAssetDiscoveryAssets({...viewer, pinActor:'dealer:1'})).assets.every(a => !a.pinned));
    await pins.setAssetPin({...pin,pinned:false});
    assert.ok((await pins.listAssetDiscoveryAssets(viewer)).assets.every(a => !a.pinned));
    const result = await discovery.listPublicAssetDiscoveryAssets({});
    assert.equal(result.assets.length, 4);
    const multi = await discovery.listPublicAssetDiscoveryAssets({ search: 'trekker 2020 CAPE good' });
    assert.equal(multi.assets.length, 1);
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({ search: 'PRIVATE' })).assets.length, 0);
    assert.equal(result.typeOptions.length, 4);
    assert.ok(!JSON.stringify(result).includes('PRIVATE'));
    assert.ok(result.assets.some(asset => asset.usage.includes('25%')));
    for (const [, , label] of samples) {
      const filtered = await discovery.listPublicAssetDiscoveryAssets({ type: label });
      assert.equal(filtered.assets.length, 1);
      assert.equal(filtered.assets[0].type, label);
    }
    const manager = load('asset-discovery', db, '\nassetDiscoveryTablesPromise = Promise.resolve();');
    const ids = result.assets.slice(0,2).map(asset=>asset.id);
    const update = change => manager.changeDiscoveryListings('owner',change);
    assert.ok(await update({ids:[ids[0]], interests:['Hire','Contracting']}));
    assert.ok(await update({ids:[ids[1]], interests:['Purchase offers']}));
    const patch = { Hire:false, 'General enquiries':true };
    assert.ok(await update({ids,interestChanges:patch}));
    assert.ok(await update({ids,interestChanges:patch}));
    assert.equal(await update({ids:[...ids,'00000000-0000-0000-0000-000000000099'],interestChanges:{Hire:true}}),false);
    const matches = await discovery.listPublicAssetDiscoveryAssets({interest:'General enquiries'});
    assert.equal(matches.summary.totalAssets,2);
    assert.equal(matches.pagination.totalItems,2);
    assert.deepEqual(matches.assets.map(a=>a.id).sort(),[...ids].sort());
    const signedFilter = discovery.baseAssetWhere({viewerUserId:'viewer',viewerAccountType:'dealer',interest:'Contracting'});
    const filtered = await db.query(`select asset.id from asset_register_items asset
      join account_profiles owner on owner.user_id = asset.user_id
      left join equipment_families family on family.id = asset.equipment_family_id
      left join equipment_models model on model.id = asset.equipment_model_id
      left join brands brand on brand.id = model.brand_id ${signedFilter.whereClause}`,signedFilter.params);
    assert.deepEqual(filtered.rows.map(a=>a.id),[ids[0]]);
    const edited = await manager.ownDiscoveryAssets('owner');
    assert.deepEqual(edited.find(a=>a.id===ids[0]).interests,['Contracting','General enquiries']);
    assert.deepEqual(edited.find(a=>a.id===ids[1]).interests,['Purchase offers','General enquiries']);
    assert.ok(await manager.changeDiscoveryListings('owner',{ids,visible:false}));
    assert.equal((await manager.listPublicAssetDiscoveryAssets({})).assets.length,2);
    assert.ok(await manager.changeDiscoveryListings('owner',{ids,visible:true}));
    assert.equal((await manager.listPublicAssetDiscoveryAssets({})).assets.length,4);
    await db.exec("update asset_register_items set lifecycle_state = 'archived' where id = '00000000-0000-0000-0000-000000000001'");
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({})).assets.length, 3);
    await db.exec('update account_profiles set discovery_participation_enabled = false');
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({})).assets.length, 0);
  } finally { await db.close(); }
});

test('business Discovery publishes only eligible assets in its own register and revokes listing approvals on opt-out', async () => {
  const db = new PGlite();
  try {
    await setupDiscovery(db);
    const discovery = load('asset-discovery', db, '\nassetDiscoveryTablesPromise = Promise.resolve(); exports.findSafeAssetForEnquiry = findSafeAssetForEnquiry;');
    await db.exec(`
      insert into account_profiles (user_id, account_type, account_status, phone) values
        ('publisher','business','active','0123456789'), ('viewer','dealer','active','0111111111');
      insert into asset_registers values (1,'publisher',true), (2,'publisher',false), (3,'viewer',true);
      insert into equipment_families values (1,'Tractor','hours');
    `);
    const assets = [];
    for (const [register, method] of [[1,'aim4price'], [2,'aim4price'], [3,'aim4price'], [null,'aim4price'], [1,'manual']]) {
      const { rows } = await db.query(`insert into asset_register_items (id,register_id,user_id,equipment_family_id,selected_method,kind)
        values (gen_random_uuid(),$1,'publisher',1,$2,'equipment') returning id`, [register, method]);
      assets.push(rows[0].id);
    }
    await db.exec(listingsMigration);
    const [own, hosted] = assets;
    const publicIds = async () => (await discovery.listPublicAssetDiscoveryAssets({})).assets.map(asset => asset.id);
    const toggle = enabled => discovery.setDiscoveryParticipation({userId:'publisher',enabled});
    const details = assetId => discovery.getAssetDiscoveryAssetDetails({assetId,viewerUserId:'viewer',viewerAccountType:'dealer'});
    assert.deepEqual(await publicIds(), []);
    const enabled = await toggle(true);
    assert.equal(enabled.eligibleAssetCount, 1);
    const change = patch => discovery.changeDiscoveryListings('publisher', { ids:[own], ...patch });
    assert.deepEqual(await publicIds(), []);
    assert.deepEqual((await discovery.ownDiscoveryAssets('publisher')).map(a=>a.id), [own]);
    assert.equal(await change({ids:[own,hosted],visible:true}), false);
    assert.equal(await discovery.changeDiscoveryListings('viewer',{ids:[own],visible:true}),false);
    await assert.rejects(details(own), /not found/);
    assert.equal(await change({visible:true, interests:['Hire']}), true);
    assert.equal((await discovery.listPublicAssetDiscoveryAssets({interest:'Hire'})).summary.totalAssets,0);
    assert.deepEqual(await publicIds(), []);
    assert.equal((await details(own)).ownerContact, null);
    assert.equal(await change({publicPreview:true}),true);
    assert.deepEqual((await discovery.listPublicAssetDiscoveryAssets({})).assets[0].interests,['Hire']);
    assert.deepEqual(await publicIds(), [own]);
    for (const id of assets.slice(1)) {
      assert.equal(await discovery.findSafeAssetForEnquiry(id, 'viewer', 'dealer'), null);
      await assert.rejects(details(id), /not found/);
    }
    assert.equal(await discovery.findSafeAssetForEnquiry(own, 'publisher', 'dealer'), null);
    assert.equal((await details(own)).ownerContact, null);
    const legacy = await db.query(`insert into asset_discovery_enquiries
      (asset_register_item_id,owner_user_id,requester_user_id,requester_account_type,status,created_at,requester_message)
      values ($1,'publisher','viewer','dealer','pending',now(),'Private until approval') returning id`, [own]);
    const migration = readFileSync(new URL('../database/migrations/195-discovery-message-visibility.sql', import.meta.url),'utf8');
    await db.exec(migration);
    await db.exec(migration);
    const inbox = () => discovery.listPendingAssetDiscoveryEnquiriesForOwner('publisher',true);
    const readOwner = enquiryId => discovery.getAssetDiscoveryEnquiryForUser({enquiryId,userId:'publisher',accountType:'dealer'});
    assert.equal((await inbox())[0].requesterMessage,'');
    assert.equal((await readOwner(legacy.rows[0].id)).requesterMessage,'');
    await db.query('delete from asset_discovery_enquiries where id=$1',[legacy.rows[0].id]);
    const message = 'Could I hire this for two weeks?';
    const enquiry = await discovery.createAssetDiscoveryEnquiry({assetId:own,requesterUserId:'viewer',requesterAccountType:'dealer',message,showMessageBeforeApproval:true});
    const enquiryId = enquiry.id;
    assert.equal(enquiry.ownerContact,null);
    assert.equal((await inbox())[0].id,enquiryId);
    assert.equal((await inbox())[0].requesterMessage,message);
    const pending = await readOwner(enquiryId);
    assert.equal(pending.requesterMessage,message);
    assert.equal((await inbox())[0].createdAtIso,pending.createdAtIso);
    assert.equal((await inbox())[0].requesterAccountType,pending.requesterAccountType);
    assert.equal(pending.requesterContact,null);
    assert.equal(pending.dealerContact,null);
    assert.equal((await details(own)).photosUnlocked,false);
    await db.exec(`
      insert into "user"(id) values ('other'),('third');
      insert into account_profiles(user_id,account_status,account_type) values ('other','active','dealer'),('third','active','dealer');
    `);
    const send = requesterUserId => discovery.createAssetDiscoveryEnquiry({assetId:own,requesterUserId,requesterAccountType:'dealer',message});
    const other = await send('other');
    await assert.rejects(send('other'), /pending/);
    await discovery.updateAssetDiscoveryOwnerDecision({enquiryId:other.id,ownerUserId:'publisher',decision:'no'});
    assert.deepEqual((await inbox()).map(e=>e.id),[enquiryId]);
    assert.ok((await publicIds()).includes(own));
    await assert.rejects(send('other'), /again after/);
    await send('third');
    db.connect = async () => ({ query:db.query.bind(db), release(){} });
    const admin = load('admin-discovery-enquiries', db);
    const report = (q='',status='') => admin.enquiryReport(q,status,0);
    const changeControls = (action, extra={}) => admin.changeEnquiryControls('admin',{userId:'third',action,reason:'Reviewed activity',...extra});
    const before = await report();
    assert.equal(before.summary.declined,1);
    assert.equal(before.summary.pending,2);
    assert.equal(before.summary.people,3);
    assert.equal(before.summary.assets,1);
    assert.equal(before.enquiries[0].asset_volume,3);
    assert.equal(before.enquiries[0].recipients,1);
    assert.equal((await report('other')).summary.total,1);
    assert.equal((await admin.enquiryReport('','',0,'','','third')).summary.total,1);
    await assert.rejects(admin.enquiryReport('','',0,'2026-02-29',''),/Invalid date/);
    await assert.rejects(admin.enquiryReport('','',0,'2026-03-01','2026-02-28'),/Invalid date/);
    await db.exec("update asset_discovery_enquiries set created_at='2020-03-01 22:00:00+00' where requester_user_id='other'");
    assert.equal((await admin.enquiryReport('other','',0,'2020-03-02','2020-03-02')).summary.declined,1);
    assert.equal((await admin.enquiryReport('other','',0,'','2020-03-01')).enquiries.length,0);
    assert.equal((await report('other','temporarily_denied')).enquiries.length,1);
    assert.deepEqual(before.limits,{hourly:5,daily:15,per_owner:3});
    await db.query("update asset_discovery_enquiries set status='retracted' where requester_user_id='third'");
    await assert.rejects(changeControls('limits',{hourly:0,daily:15,per_owner:3}), /whole numbers/);
    await changeControls('limits',{hourly:5,daily:15,per_owner:1});
    await assert.rejects(send('third'), /for this owner/);
    assert.match((await report()).accounts[0].flag_reason,/for this owner/);
    await changeControls('suspend');
    await changeControls('clear');
    await assert.rejects(send('third'), /suspended/);
    await changeControls('reinstate');
    await changeControls('limits',{hourly:1,daily:15,per_owner:3});
    await assert.rejects(send('third'),/in one hour/);
    await changeControls('limits',{hourly:5,daily:1,per_owner:3});
    await assert.rejects(send('third'),/in 24 hours/);
    await db.query("update asset_discovery_enquiries set created_at=now()-interval '25 hours' where requester_user_id='third'");
    await send('third');
    assert.equal((await report()).history.length,6);
    assert.equal((await report('third')).enquiries[0].volume,2);
    await db.query("delete from asset_discovery_enquiries where requester_user_id in ('third','other')");
    await discovery.updateAssetDiscoveryOwnerDecision({enquiryId, ownerUserId:'publisher', decision:'yes'});
    assert.equal((await details(own)).ownerContact.phone, '0123456789');
    await db.query('update asset_register_items set register_id=2 where id=$1',[own]);
    assert.deepEqual(await publicIds(), []);
    await assert.rejects(details(own), /not found/);
    await assert.rejects(discovery.getAssetDiscoveryEnquiryForUser({enquiryId, userId:'viewer', accountType:'dealer'}), /not found/);
    await db.query('update asset_register_items set register_id=1 where id=$1',[own]);
    await db.query(`insert into asset_discovery_enquiries (asset_register_item_id,owner_user_id,requester_user_id,status)
      values ($1,'viewer','publisher','pending')`, [hosted]);
    const disabled = await toggle(false);
    assert.equal(disabled.canBrowse, true);
    assert.equal(disabled.participationEnabled, false);
    assert.deepEqual(await publicIds(), []);
    const statuses = (await db.query('select owner_user_id, status from asset_discovery_enquiries')).rows;
    assert.deepEqual(Object.fromEntries(statuses.map(row => [row.owner_user_id, row.status])), {publisher:'revoked',viewer:'pending'});
    assert.equal((await report('','revoked')).summary.revoked,1);
    assert.equal((await report('','revoked')).enquiries.length,1);
    await toggle(true);
    assert.equal((await details(own)).ownerContact, null);
    await db.exec("update account_profiles set account_type='dealer' where user_id='publisher'");
    await db.query("update asset_discovery_enquiries set status='approved',approved_at=now() where id=$1",[enquiryId]);
    assert.equal(await change({visible:false}),true);
    await db.exec(listingsMigration);
    assert.deepEqual(await publicIds(), []);
    await assert.rejects(details(own),/not found/);
    assert.equal(await discovery.findSafeAssetForEnquiry(own, 'viewer', 'dealer'), null);
    await assert.rejects(discovery.getAssetDiscoveryEnquiryForUser({enquiryId,userId:'viewer',accountType:'dealer'}), /not found/);
    assert.equal(await change({visible:true}),true);
    assert.equal((await details(own)).ownerContact,null);
    assert.deepEqual(await publicIds(), [own]);
  } finally { await db.close(); }
});

test('Marketplace uses Basic usage before legacy percentage and vehicle defaults', () => {
  const { buildMarketplaceListing } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const listingUsageUnit = (row, specs_json, life_worked_percent, hours) =>
    buildMarketplaceListing({ ...row, specs_json, life_worked_percent, hours }, {}).usageUnit;
  const tractor = identity('agricultural', 'compact_tractor');
  for (const listingSnapshot of [false, true]) {
    const listing = buildMarketplaceListing({ id: 'asset', title: 'Tractor', specs_json: tractor, hours: 1200, equipment_family_label: 'Equipment' }, { exposeContact: false, listingSnapshot });
    assert.equal(listing.familyLabel, 'Compact Tractor');
    assert.equal(listing.familyKey, 'compact_tractor');
    assert.equal(listing.usageUnit, 'hours');
  }
  assert.equal(listingUsageUnit({ equipment_family_valuation_mode: 'percent_used' }, tractor, 25, 1200), 'hours');
  assert.equal(listingUsageUnit({}, { ...tractor, basic_usage_basis: 'percent' }, 25, 0), 'percent');
  const motor = load('basic-usage-profiles').BASIC_USAGE_FAMILIES.find(row => row[0] === 'motor' && row[3] === 'km');
  assert.equal(listingUsageUnit({}, identity(motor[0], motor[1]), null, 1200), 'km');
});

test('linked Marketplace cards and detail panels use saved register facts after edits', () => {
  const { buildMarketplaceListing: build } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const { marketplaceListingFacts: facts } = load('marketplace-listing-facts', null);
  const row = { id: 'scoop', title: '2.5-Cube Dam Scoop', kind: 'equipment', year_model: 0,
    life_worked_percent: 60, condition: 'fair', note: 'PRIVATE FLEET NOTE', specs_json: { usageBasis: 'percentage' } };
  const listing = build(row, {});
  const values = listing => facts(listing).map(fact => fact.value);
  assert.deepEqual(values(listing), ['60% worked', 'Fair']);
  assert.deepEqual([listing.tractorType, listing.drive, listing.cab, listing.description], ['', '', '', '']);
  assert.deepEqual(values(build({ ...row, title: 'Bertanha 2.4M Mulcher', life_worked_percent: 80, condition: 'used' }, {})), ['80% worked', 'Used']);
  assert.deepEqual(values(build({ ...row, year_model: 2013, hours: 14056, specs_json: { usageMode: 'hours' } }, {})),
    ['2013', (14056).toLocaleString('en-ZA') + ' hours', 'Fair']);
  assert.deepEqual(values(build({ ...row, hours: 0, year_model: 2023, specs_json: { usageTypeConfirmed: true, usageMode: 'km', yearModelUnknown: true } }, {})),
    ['0 km', 'Fair']);
  assert.deepEqual(values(build({ ...row, specs_json: { usageMode: 'not_applicable' }, hours: 300, condition: null }, {})), []);
  for (const [subtype, expected] of [['livestock', []], ['resale_goods', ['Refurbished']]]) {
    assert.deepEqual(values(build({ ...row, kind: 'stock', specs_json: { stockAssetSubtype: subtype, stockCondition: 'refurbished' } }, {})), expected);
  }
  const studio = { id: 'standalone', description: 'Buyer notes', specs_json: { yearModel: 2021, usageUnit: 'km', usageAmount: 0, conditionLabel: 'good', marketplaceFactsVersion: 1 } };
  assert.deepEqual(values(build(studio, { listingSnapshot: true })), ['2021', '0 km', 'Good']);
  assert.deepEqual(values(build({ ...studio, specs_json: { usageUnit: 'none', usageAmount: 0 } }, { listingSnapshot: true })), []);
  assert.equal(build(studio, { listingSnapshot: true }).description, 'Buyer notes');
});

test('recent adverts resolve Basic snapshots and live fallbacks with public-safe family and usage filters', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create table marketplace_listings (id uuid, user_id text, asset_register_item_id uuid, status text, title text, description text,
        asking_price_ex_vat numeric, province text, area text, seller_name text, seller_company text, primary_image_url text, image_urls jsonb,
        published_at timestamp, created_at timestamp, updated_at timestamp, sector_id int, equipment_family_id int, brand_id int,
        equipment_model_id int, brand_name_snapshot text, model_name_raw text, specs_json jsonb);
      create table marketplace_listing_outcomes (marketplace_listing_id uuid, outcome_reason text);
      create table asset_register_items (id uuid, user_id text, title text, marketplace_notes text, marketplace_price_ex_vat numeric,
        marketplace_province text, marketplace_area text, marketplace_seller_name text, marketplace_seller_company text, photo_urls jsonb,
        updated_at timestamp, created_at timestamp, sector_id int, equipment_family_id int, brand_id int, equipment_model_id int,
        typed_model_name text, specs_json jsonb, year_model int, hours numeric, life_worked_percent numeric, condition text,
        marketplace_status text, lifecycle_state text);
      create table account_profiles (user_id text, business_name text, marketplace_seller_name text, display_name text,
        account_type text, account_subtype text, account_status text);
      create table equipment_families (id int, family_label text, usage_metric_type text, sector_id int);
      create table sectors (id int, sector_label text);
      create table equipment_models (id int, model_name text, brand_id int);
      create table brands (id int, name text);
      insert into account_profiles values ('owner','PRIVATE BUSINESS',null,null,'owner',null,'active');
    `);
    const specs = { ...identity('agricultural', 'compact_tractor', 'percent'), usageAmount: 20, usageUnit: 'percent' };
    await db.query(`insert into asset_register_items (id,user_id,title,specs_json,hours,life_worked_percent,marketplace_status,lifecycle_state,updated_at)
      values ('00000000-0000-0000-0000-000000000001','owner','PUBLIC ADVERT TITLE',$1,1200,35,'live','active',now())`, [JSON.stringify(specs)]);
    const recent = load('recent-marketplace-adverts', db);
    let result = await recent.listRecentMarketplaceAdverts({});
    assert.equal(result.adverts.length, 1);
    assert.equal(result.adverts[0].type, 'Compact Tractor');
    assert.equal(result.adverts[0].usage, '35% worked');
    assert.equal(result.adverts[0].title, 'PUBLIC ADVERT TITLE');
    assert.ok(!JSON.stringify(result).includes('PRIVATE BUSINESS'));
    await db.query(`insert into marketplace_listings (id,user_id,asset_register_item_id,status,title,published_at,specs_json)
      values ('00000000-0000-0000-0000-000000000002','owner','00000000-0000-0000-0000-000000000001','live','PUBLIC ADVERT TITLE',now(),$1)`, [JSON.stringify(specs)]);
    await db.exec(`alter table asset_register_items add column photos jsonb;
      update asset_register_items set photo_urls='["/1.jpg","/2.jpg","/3.jpg"]', photos='["/3.jpg","/4.jpg"]';
      update marketplace_listings set primary_image_url='/old.jpg', image_urls='["/1.jpg","/2.jpg"]'`);
    result = await recent.listRecentMarketplaceAdverts({ type: 'Compact Tractor' });
    assert.equal(result.adverts.length, 1);
    assert.equal(result.adverts[0].usage, '20% worked');
    assert.equal(result.typeOptions[0].label, 'Compact Tractor');
    const signedIn = await recent.listRecentMarketplaceAdverts({ viewerUserId: 'viewer', identityVisible: true });
    assert.equal(signedIn.adverts[0].type, 'Compact Tractor');
    assert.deepEqual(signedIn.adverts[0].imageUrls, ['/1.jpg','/2.jpg','/3.jpg','/4.jpg']);
    assert.deepEqual(result.adverts[0].imageUrls, signedIn.adverts[0].imageUrls);
    await db.exec(`update asset_register_items set photo_urls='[]', photos='[]'`);
    assert.deepEqual((await recent.listRecentMarketplaceAdverts({})).adverts[0].imageUrls, []);
    await db.exec(`update asset_register_items set marketplace_status='draft', photo_urls='["/private.jpg"]'`);
    assert.deepEqual((await recent.listRecentMarketplaceAdverts({})).adverts[0].imageUrls, ['/old.jpg','/1.jpg','/2.jpg']);
    await db.exec("update asset_register_items set marketplace_status='live'");
    assert.equal(signedIn.adverts[0].usage, '20% worked');
    for (const search of ['TS90', 'TS 90', 'ts-90', 'trekker TS90']) {
      await db.exec("update marketplace_listings set model_name_raw='TS-90'");
      assert.equal((await recent.listRecentMarketplaceAdverts({search})).summary.allCount, 1);
    }
    await db.exec("update marketplace_listings set model_name_raw=null");
    assert.equal((await recent.listRecentMarketplaceAdverts({search:'PRIVATE BUSINESS'})).summary.allCount, 0);
    const bounds = recent.advertDateBounds('7', new Date('2026-12-31T22:01:00Z'));
    assert.deepEqual(bounds.map(date => date.toISOString()), ['2026-12-25T22:00:00.000Z', '2027-01-01T22:00:00.000Z']);
    await db.exec(`update marketplace_listings set published_at='2025-12-31 22:00:00';
      insert into marketplace_listings (id,user_id,status,title,published_at,asking_price_ex_vat)
      values ('00000000-0000-0000-0000-000000000003','owner','withdrawn','Trailer','2026-03-03',45000),
             ('00000000-0000-0000-0000-000000000004','owner','withdrawn','Tractor','2026-12-31 21:59:59',50000),
             ('00000000-0000-0000-0000-000000000005','owner','withdrawn','Older','2025-12-31 21:59:59',60000);
      insert into marketplace_listing_outcomes values ('00000000-0000-0000-0000-000000000004','sold')`);
    await db.exec(`create table "user" (id text primary key); insert into "user" values ('viewer');`);
    const pin = { userId:'viewer', actor:'account', id:'00000000-0000-0000-0000-000000000003', pinned:true };
    const viewer = { viewerUserId:'viewer', identityVisible:true, pinActor:'account', pageSize:1 };
    await recent.setAdvertPin(pin);
    await recent.setAdvertPin(pin);
    const pinned = await recent.listRecentMarketplaceAdverts(viewer);
    assert.equal(pinned.adverts[0].id, pin.id);
    assert.equal(pinned.adverts[0].pinned, true);
    const filteredPins=await recent.listRecentMarketplaceAdverts({...viewer,pinned:true,status:'historical',period:'2026',minPrice:'45000',maxPrice:'45000'});
    assert.equal(filteredPins.pagination.totalItems,1);
    assert.equal(filteredPins.adverts[0].id,pin.id);
    assert.equal((await recent.listRecentMarketplaceAdverts({...viewer,pinned:true,pinActor:'dealer:1'})).summary.allCount,0);
    assert.equal((await recent.listRecentMarketplaceAdverts({...viewer,pinned:true,minPrice:'45001'})).summary.allCount,0);
    assert.equal((await recent.listRecentMarketplaceAdverts({...viewer,pinned:true,minYear:'1990'})).summary.allCount,0);
    assert.equal((await recent.listRecentMarketplaceAdverts({...viewer,period:'2025'})).adverts[0].pinned, false);
    assert.equal((await recent.listRecentMarketplaceAdverts({...viewer,pinActor:'dealer:1'})).adverts[0].pinned, false);
    assert.equal((await recent.listRecentMarketplaceAdverts({...viewer,identityVisible:false})).adverts[0].pinned, undefined);
    await recent.setAdvertPin({...pin,pinned:false});
    const original = signedIn.adverts[0].id;
    await recent.setAdvertPin({...pin,id:original});
    const replacement = '00000000-0000-0000-0000-000000000077';
    await db.query('update marketplace_listings set id=$1 where id=$2',[replacement,original]);
    const relisted = (await recent.listRecentMarketplaceAdverts(viewer)).adverts[0];
    assert.equal(relisted.id,replacement);
    assert.equal(relisted.pinned,true);
    await recent.setAdvertPin({...pin,id:replacement,pinned:false});
    await db.query('update marketplace_listings set id=$1 where id=$2',[original,replacement]);
    assert.equal((await recent.listRecentMarketplaceAdverts(viewer)).adverts[0].pinned, false);
    const filtered = await recent.listRecentMarketplaceAdverts({period:'2026',status:'historical',pageSize:1});
    assert.deepEqual([filtered.summary.allCount,filtered.summary.activeCount,filtered.summary.historicalCount], [3,1,2]);
    assert.deepEqual(filtered.summary.years,[2026,2025]);
    assert.equal(filtered.pagination.totalPages,2);
    assert.equal(filtered.adverts[0].status,'sold');
    assert.equal(filtered.adverts[0].priceExVat,50000);
    assert.equal(filtered.adverts[0].marketplaceHref,null);
    await db.exec("update marketplace_listings set title='PRIVATE NAME 3 Ton Tip Trailer' where title='Trailer'");
    const publicArchive = await recent.listRecentMarketplaceAdverts({status:'historical',search:'Trailer'});
    assert.deepEqual(publicArchive.adverts.map(ad => ad.title), ['Tip Trailer']);
    assert.ok(!JSON.stringify(publicArchive).includes('PRIVATE NAME'));
    const active = await recent.listRecentMarketplaceAdverts({period:'2026',status:'available'});
    assert.deepEqual(active.adverts.map(ad => ad.status),['available']);
    const searched = await recent.listRecentMarketplaceAdverts({period:'2026',status:'historical',search:'Trailer',identityVisible:true,viewerUserId:'viewer'});
    assert.deepEqual([searched.summary.allCount,searched.summary.activeCount,searched.summary.historicalCount],[1,0,1]);
    assert.equal(searched.adverts[0].status,'ended');
    await db.exec('delete from marketplace_listing_outcomes; delete from marketplace_listings where asset_register_item_id is null; update marketplace_listings set published_at=now()');
    // Missing historical facts must not be filled from a subsequently edited asset.
    await db.exec(`update asset_register_items set year_model = 2025, condition = 'fair', hours = 830;
      update marketplace_listings set status = 'withdrawn', specs_json = '{"marketplaceFactsVersion":1,"usageUnit":"none","hours":1200,"yearModel":null,"condition":"good"}'::jsonb;
      update asset_register_items set marketplace_status = 'draft'`);
    const archived = (await recent.listRecentMarketplaceAdverts({ viewerUserId: 'viewer', identityVisible: true })).adverts[0];
    assert.deepEqual(archived.imageUrls, []);
    assert.deepEqual([archived.year, archived.usage, archived.condition], ['', '', '']);
    await db.exec("update marketplace_listings set specs_json = '{}'::jsonb");
    const legacy = (await recent.listRecentMarketplaceAdverts({})).adverts[0];
    assert.deepEqual([legacy.year, legacy.usage, legacy.condition], ['', '', '']);
    await db.exec(`alter table asset_register_items add column marketplace_published_at timestamp;
      alter table marketplace_listings add column withdrawn_at timestamp, add column normalized_model_name text,
        add column seller_phone text, add column seller_email text, alter column id set default gen_random_uuid()`);
    await db.exec("create unique index uq_marketplace_one_live_listing_per_asset on marketplace_listings(asset_register_item_id) where status='live'");
    const { snapshot } = load('marketplace-db', db, '\nexports.snapshot = createMarketplaceListingSnapshot;');
    const register = { id: '00000000-0000-0000-0000-000000000001', user_id: 'owner', title: 'Mulcher',
      kind: 'equipment', year_model: null, life_worked_percent: 80, condition: 'used', marketplace_price_ex_vat: 10000,
      specs_json: { usageMode: 'percentage', privateReference: 'PRIVATE FLEET NOTE' }, note: 'PRIVATE FLEET NOTE' };
    await db.exec("update asset_register_items set marketplace_published_at='2027-01-10'");
    await assert.rejects(snapshot(register,{query:async()=>{throw Error('archive failure')}}),/archive failure/);
    const publish = asset => db.transaction(tx => snapshot(asset, tx));
    await publish(register);
    // A failed replacement must roll back the withdrawal of the live version.
    await assert.rejects(publish({ ...register, sector_id: 'invalid' }), /invalid input syntax/);
    await assert.rejects(publish({ ...register, user_id: 'other' }), { code: '23505' });
    const live = await db.query("select specs_json, description from marketplace_listings where status = 'live'");
    assert.equal(live.rows.length, 1);
    assert.equal(live.rows[0].specs_json.usageAmount, 80);
    assert.equal(live.rows[0].specs_json.conditionLabel, 'Used');
    assert.equal(live.rows[0].specs_json.yearModel, null);
    assert.ok(!JSON.stringify(live.rows).includes('PRIVATE FLEET NOTE'));
    await publish({ ...register, life_worked_percent: 90, marketplace_price_ex_vat: 9000, photo_urls:["/original.png","/second.png"], marketplace_seller_name:"Original advertiser" });
    const dates = await db.query("select distinct published_at::date::text as day from marketplace_listings where specs_json ? 'marketplaceFactsVersion'");
    assert.deepEqual(dates.rows, [{ day: '2027-01-10' }]);
    const saved = await db.query("select status, specs_json->>'usageAmount' as reading from marketplace_listings where specs_json ? 'marketplaceFactsVersion' order by reading");
    assert.deepEqual(saved.rows, [{ status: 'withdrawn', reading: '80' }, { status: 'live', reading: '90' }]);
    await db.exec(`alter table account_profiles add column share_archived_adverts boolean not null default false,
      add column marketplace_phone text, add column marketplace_email text;
      update account_profiles set marketplace_phone='082 123 4567', marketplace_email='sales@example.com';
      update marketplace_listings set image_urls=image_urls || '["javascript:bad","//bad"]'::jsonb;
      update asset_register_items set photo_urls='["/new-private.jpg"]'`);
    const edited = await recent.listRecentMarketplaceAdverts({});
    assert.deepEqual(edited.adverts.map(ad => ad.priceExVat),[9000]);
    await db.exec("update marketplace_listings set status='withdrawn' where status='live'");
    const ended = await recent.listRecentMarketplaceAdverts({status:'historical'});
    assert.deepEqual(ended.adverts.map(ad => ad.priceExVat),[9000]);
    const listingId = (await db.query("select id from marketplace_listings where asking_price_ex_vat=9000")).rows[0].id;
    const archive = () => recent.readSharedArchive('viewer', listingId);
    assert.equal(await archive(), null);
    await db.exec('update account_profiles set share_archived_adverts=true');
    assert.deepEqual(await archive(), {
      imageUrls:['/original.png','/second.png'],phone:'082 123 4567',number:'27821234567',email:'sales@example.com'
    });
    await db.exec(`update marketplace_listings set image_urls='"/legacy.jpg"'::jsonb where asking_price_ex_vat=9000`);
    assert.deepEqual((await archive()).imageUrls, ['/original.png','/legacy.jpg']);
    assert.equal(await recent.readSharedArchive('owner',listingId),null);
    const summary = await recent.listRecentMarketplaceAdverts({viewerUserId:'viewer',identityVisible:true});
    assert.equal(summary.adverts[0].advertiserName,'Original advertiser');
    assert.equal(summary.adverts[0].usage,'90% worked');
    assert.doesNotMatch(JSON.stringify(summary), /original.png|sales@example.com|082 123/);
    await db.exec("update account_profiles set share_archived_adverts=false");
    assert.equal(await archive(),null);
    await db.exec("update account_profiles set share_archived_adverts=true; update marketplace_listings set status='live' where asking_price_ex_vat=9000");
    assert.equal(await archive(),null);
    await db.exec("update marketplace_listings set status='withdrawn'");
    await db.exec("update asset_register_items set lifecycle_state = 'disposed'");
    assert.equal(await archive(),null);
    assert.equal((await recent.listRecentMarketplaceAdverts({})).adverts.length, 0);
    // External ads stay off Marketplace. Edits and subsequent publication use a single identity.
    await db.exec('alter table marketplace_listings add primary key (id)');
    const studio = load('marketplace-db', db, '\nmarketplaceColumnsEnsured = true;');
    const external = {
      id:'00000000-0000-4000-8000-000000000010', historyOnly:true, sourceAssetId:'',
      photos:['/photo.jpg'], province:'Western Cape', area:'George', brand:{},
      details:{title:'Loader',askingPrice:'12000',condition:'good',usageUnit:'none',businessName:'Farm'},
    };
    const record = input => studio.publishStudioAdvert('owner', input);
    const browse = () => recent.listRecentMarketplaceAdverts({identityVisible:true,viewerUserId:'viewer'});
    await record(external);
    const first = await browse();
    assert.deepEqual(first.adverts.map(row=>[row.status,row.priceExVat,row.marketplaceHref]),[['ended',12000,null]]);
    await record({...external,details:{...external.details,askingPrice:'11000'}});
    const revised = await browse();
    assert.equal(revised.adverts[0].publishedAtIso,first.adverts[0].publishedAtIso);
    assert.deepEqual(revised.adverts.map(row=>row.priceExVat),[11000]);
    await record({...external,historyOnly:false});
    assert.deepEqual((await browse()).adverts.map(row=>row.status),['available']);
    await assert.rejects(record(external));
    await db.exec("update marketplace_listings set status='withdrawn' where specs_json ? 'advertStudioId'");
    await assert.rejects(record({...external,historyOnly:false}));
    await assert.rejects(record({...external,id:'00000000-0000-4000-8000-000000000011',sourceAssetId:register.id}));
    await db.exec("update asset_register_items set lifecycle_state='active'");
    await record({...external,id:'00000000-0000-4000-8000-000000000011',sourceAssetId:register.id});
    const studioListing = {...external,historyOnly:false,id:'00000000-0000-4000-8000-000000000021',sourceAssetId:register.id};
    await record(studioListing);
    await record(studioListing);
    await assert.rejects(record({...studioListing,id:'00000000-0000-4000-8000-000000000022'}),/ADVERT_ALREADY_LIVE/);
    await db.query('delete from marketplace_listings where id=$1',[studioListing.id]);
    assert.equal((await browse()).summary.allCount,2);
    await db.exec("delete from asset_register_items");
    assert.equal((await browse()).summary.allCount,1);
    await db.exec("update account_profiles set account_status='inactive'");
    assert.equal((await browse()).summary.allCount,0);
  } finally { await db.close(); }
});

test('marketplace dates stay fixed when an asset is edited', () => {
  const { buildMarketplaceListing } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const row = { id: 'asset', title: 'Tractor', marketplace_published_at: new Date('2026-01-02T00:00:00Z'), created_at: '2025-01-01T00:00:00Z', updated_at: '2026-10-19T00:00:00Z' };
  assert.equal(buildMarketplaceListing(row, {}).publishedAtIso, '2026-01-02T00:00:00.000Z');
  assert.equal(buildMarketplaceListing({ ...row, marketplace_published_at: undefined }, {}).publishedAtIso, '2025-01-01T00:00:00Z');
});

test('live edits preserve the date and a new publication resets it', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table asset_register_items (id uuid primary key, marketplace_status text, marketplace_published_at timestamptz, created_at timestamptz);
      create table marketplace_listings (asset_register_item_id uuid, published_at timestamptz, created_at timestamptz);
      insert into asset_register_items values ('00000000-0000-0000-0000-000000000001', 'live', null, '2025-01-01T00:00:00Z');
      insert into marketplace_listings values ('00000000-0000-0000-0000-000000000001', '2026-02-01T00:00:00Z', '2026-02-01T00:00:00Z');`);
    const source = readFileSync(new URL('../lib/marketplace-db.ts', import.meta.url), 'utf8');
    const backfill = source.match(/update asset_register_items a\s+set marketplace_published_at[\s\S]+?where a.marketplace_status = 'live' and a.marketplace_published_at is null/)[0];
    await db.exec(backfill);
    const assignment = source.match(/"(marketplace_published_at = case [^"]+)"/)[1];
    await db.exec(`update asset_register_items set ${assignment}`);
    await db.exec(backfill);
    const result = await db.query('select marketplace_published_at from asset_register_items');
    assert.equal(new Date(result.rows[0].marketplace_published_at).toISOString(), '2026-02-01T00:00:00.000Z');
    await db.exec("update asset_register_items set marketplace_status='draft', marketplace_published_at='2001-01-01'");
    await db.exec(`update asset_register_items set ${assignment}, marketplace_status='live'`);
    assert.ok((await db.query("select marketplace_published_at > '2001-01-01' as fresh from asset_register_items")).rows[0].fresh);
  } finally { await db.close(); }
});

test('Discovery changes require unique asset IDs, explicit booleans and supported interests', () => {
  const { validChange } = load('discovery-listing');
  const id = '00000000-0000-0000-0000-00000000000a';
  const ids = [id];
  assert.ok(validChange({ids,visible:false}));
  assert.ok(validChange({ids,interestChanges:{Hire:false,Contracting:true}}));
  for (const interestChanges of [{},null,[],{Hire:1},{Other:true}])
    assert.equal(validChange({ids,interestChanges}),false);
  assert.equal(validChange({ids,interests:[],interestChanges:{Hire:true}}),false);
  assert.ok(validChange({ids,interests:['Hire','Contracting'],publicPreview:true}));
  for (const change of [{ids},{ids:[],visible:true},{ids:[id,id.toUpperCase()],visible:true},
    {ids,visible:'false'},{ids,publicPreview:1},{ids,interests:['Hire','Hire']},{ids,interests:['Other']}]) {
    assert.equal(validChange(change),false);
  }
});

test('only owners receive valuation inputs and exact comparisons', () => {
  const { buildMarketplaceListing } = load('marketplace-db', null, '\nexports.buildMarketplaceListing = buildMarketplaceListing;');
  const row = { id:'asset', user_id:'owner', title:'Tractor', selected_value_ex_vat:123456,
    marketplace_price_ex_vat:100000, realistic_selling_assessment:{priceExVat:112233, assessedAt:'2026-01-01', needsReview:false} };
  for (const options of [{}, {viewerUserId:'buyer', exposeContact:true}, {listingSnapshot:true}]) {
    const listing = buildMarketplaceListing(row, options);
    assert.equal(listing.askingPriceExVat,100000);
    assert.equal(listing.dealRating,'fair');
    for (const key of ['aim4priceValueExVat','realisticSellingPriceExVat','sellingPriceAssessedAt','sellingPriceNeedsReview','dealRatingPercentDiff']) {
      assert.ok(!(key in listing), key);
    }
    assert.doesNotMatch(JSON.stringify(listing), /123456|112233/);
  }
  assert.equal(buildMarketplaceListing({...row, marketplace_price_ex_vat:null}, {}).askingPriceExVat,0);
  assert.equal(buildMarketplaceListing({...row, marketplace_show_deal_rating:false}, {}).dealRating,'none');
  assert.equal(buildMarketplaceListing(row,{viewerUserId:'owner'}).aim4priceValueExVat,123456);
});

test('Marketplace and showrooms exclude disposed register and Studio listings even with stale live flags', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create table equipment_families (id bigint, sector_id bigint, family_key text, family_label text, usage_metric_type text, valuation_mode text);
      create table sectors (id bigint, sector_key text, sector_label text);
      create table account_profiles (user_id text, business_name text, marketplace_phone text, phone text, province text,
        town_city text, marketplace_location text, marketplace_seller_name text, display_name text, marketplace_email text);
      create table asset_register_items (id uuid primary key, user_id text, lifecycle_state text, marketplace_status text,
        equipment_family_id bigint, sector_id bigint, created_at timestamptz, marketplace_published_at timestamptz);
      create table marketplace_listings (id uuid default gen_random_uuid(), user_id text, asset_register_item_id uuid,
        status text, specs_json jsonb, equipment_family_id bigint, sector_id bigint, published_at timestamptz, created_at timestamptz);
      insert into asset_register_items values (gen_random_uuid(),'owner','active','live');
      insert into marketplace_listings(user_id,status,specs_json)
        select user_id,'live',jsonb_build_object('studioSourceAsset',id) from asset_register_items;
      insert into marketplace_listings(user_id,status,specs_json) values ('owner','live','{}');
    `);
    const market = load('marketplace-db', db, '\nmarketplaceColumnsEnsured = true;');
    const list = sellerUserId => market.listPublishedMarketplaceAssetListings({sellerUserId, exposeContact:false});
    assert.equal((await list()).length,3);
    for (const state of ['disposed','transfer_pending','archived']) {
      await db.query('update asset_register_items set lifecycle_state=$1',[state]);
      assert.equal((await list()).length,1);
      assert.equal((await list('owner')).length,1);
    }
  } finally { await db.close(); }
});
