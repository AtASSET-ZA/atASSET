const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {assetHasEngine} = load('lib/asset-engine.ts');
const {licenceReportRow} = load('lib/licence-report.ts');
const {BASIC_USAGE_FAMILIES} = load('lib/basic-usage-profiles.ts');
const {BASIC_FUEL_FAMILY_KEYS} = load('lib/basic-fuel-families.ts');

test('catalogue families use reviewed power defaults even for imported and unlicensed assets', () => {
  for (const [sector, family] of BASIC_USAGE_FAMILIES) {
    const kind = sector==='motor' ? 'vehicle' : 'equipment';
    for (const specsJson of [{basic_catalogue:{familyKey:family}}, {basic_family_key:family}, {family_key:family}]) {
      assert.equal(assetHasEngine({kind,specsJson,familyIsPropelled:true}),BASIC_FUEL_FAMILY_KEYS.has(family),family);
    }
  }
});

test('legacy, towed and self-powered families, with individual power overrides', () => {
  for (const family of ['tractors','combines','double_cab_bakkie','truck_tractor','road_motorcycle','motorhome','trailer_generator','trailer_concrete_pump','excavators']) {
    const asset = {kind:'equipment',equipmentFamilyKey:family};
    assert.equal(assetHasEngine(asset),true,family);
    for (const powerSource of ['electric','battery','pto','manual']) {
      assert.equal(assetHasEngine({...asset,specsJson:{powerSource}}),false,family);
    }
  }
  for (const family of ['trailers','off_road_caravan','converter_dolly','warehouse_equipment','mounted_tractor_forage_harvester']) {
    assert.equal(assetHasEngine({kind:'vehicle',familyIsPropelled:true,equipmentFamilyKey:family}),false,family);
  }
  for (const kind of ['property','stock','manual','tools','other']) {
    assert.equal(assetHasEngine({kind,familyIsPropelled:true}),false);
  }
});

test('licensing reads live owner and engine, respects clearing and hides dormant engine numbers', () => {
  const asset={kind:'tractor',specsJson:{licenseStatus:'yes',registeredOwner:'Farm Ltd',engineNumber:'001A'}};
  const previous={registeredOwner:'Old name',engineNumber:'002B'};
  const row=licenceReportRow(asset,previous);
  assert.equal(row['Engine number'],'001A');
  assert.equal(row['Owner'],'Farm Ltd');
  asset.specsJson.registeredOwner='';
  assert.equal(licenceReportRow(asset,previous)['Owner'],'Not available');
  assert.equal('Engine number' in licenceReportRow({...asset,equipmentFamilyKey:'trailers'},previous),false);
});

test('licence changes update asset identity without replacing other specs', async () => {
  const asset={kind:'vehicle',specsJson:{licenseStatus:'yes',engine_number:'009',registered_owner:'Farm Ltd',hours:75}};
  const {livePaperwork,applyLivePaperwork}=load('lib/register-paperwork-live.ts',{
    './asset-register-db':{
      getAssetRegisterItemById:async()=>asset,
      updateAssetRegisterItemStatusDetails:async(_,patch)=>Object.assign(asset.specsJson,patch.specsJson),
    },'./asset-site-db':{},'./asset-lifecycle':{},'./db':{},
  });
  const read=()=>livePaperwork('owner','id','license');
  const before=await read();
  assert.equal(before.engineNumber,'009');
  assert.equal(before.registeredOwner,'Farm Ltd');
  await applyLivePaperwork({},'owner','id','license',before,{...before,engineNumber:'',registeredOwner:'A. Test'});
  assert.equal((await read()).engineNumber,'');
  assert.equal((await read()).registeredOwner,'A. Test');
  assert.equal(asset.specsJson.hours,75);
  asset.equipmentFamilyKey='trailers';
  assert.equal('engineNumber' in await read(),false);
});
