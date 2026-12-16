import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), 'utf8');
}

test('Owner Work groups fuel, maintenance and problems with labelled icons', async () => {
  const operations = await source('app/owner-app/operations/page.tsx');
  assert.match(operations, /<OwnerIcon name=\{tool.icon\}/);
  assert.match(operations, /<strong>\{tool.title\}<\/strong><small>\{tool.detail\}/);
  assert.match(operations, /title: 'Report problem'/);
});

test('Fuel first asks for storage tank or petrol station', async () => {
  const choice = await source('app/owner-app/operations/fuel/page.tsx');

  assert.doesNotMatch(choice, /Choose fuel source|Where is the fuel coming from/);
  assert.doesNotMatch(choice, /Use fuel held|Record the fill, cost/);
  assert.match(choice, /styles\.fuelSourceContent/);
  assert.match(choice, /styles\.fuelSourceLauncher/);
  assert.match(choice, /backHref="\/owner-app\/operations"/);
  assert.match(choice, /href="\/owner-app\/operations\/fuel\/storage"/);
  assert.match(choice, />Storage tank</);
  assert.match(choice, /href="\/owner-app\/operations\/fuel\/petrol-station"/);
  assert.match(choice, />Petrol station</);
});

test('Storage tank choice opens the Owner App storage tool', async () => {
  const storage = await source('app/owner-app/operations/fuel/storage/page.tsx');

  assert.match(storage, /FieldManagerDieselClient ownerAppMode/);
});

test('Petrol station asset picker shows the full Owner asset summary', async () => {
  const client = await source('app/owner-app/operations/fuel/petrol-station/petrol-station-fuel-client.tsx');

  assert.match(client, /<AppAssetChoice key=\{asset.id\} title=\{assetName\(asset\)\}/);
  assert.match(client, /serial=\{asset.serialNumber\}/);
  assert.match(client, /yearDisplayText\(asset\)/);
  assert.match(client, /usageDisplayText\(asset\)/);
  assert.match(client, /lifeWorkedPercent/);
});

test('Petrol station flow captures GPS, fuel details and a receipt-backed cost', async () => {
  const [page, client, locationModal] = await Promise.all([
    source('app/owner-app/operations/fuel/petrol-station/page.tsx'),
    source('app/owner-app/operations/fuel/petrol-station/petrol-station-fuel-client.tsx'),
    source('components/FuelLocationModal.tsx'),
  ]);

  assert.match(page, /ownerAppCan\(access, 'addFuel'\)/);
  assert.match(page, /operatorName=\{access\.displayName\}/);
  assert.match(client, /\['diesel', 'petrol'\]/);
  assert.match(client, /capture="environment"/);
  assert.match(client, /fetch\('\/api\/fuel\/slips\/upload'/);
  assert.match(client, /fetch\('\/api\/fuel\/slips'/);
  assert.match(client, /mode: upload \? 'automatic' : 'manual'/);
  assert.match(client, /targetType: 'asset'/);
  assert.match(client, /latitude: coordinates\.latitude/);
  assert.match(client, /gpsAccuracyMeters: coordinates\.accuracyMeters/);
  assert.match(locationModal, />Location required</);
  assert.match(locationModal, /enableHighAccuracy: true/);
  assert.match(locationModal, /maximumAge: 0/);
});

test('Owner fuel requires supplier and work area independently of the GPS position and activity', async () => {
  const client = await source('app/owner-app/operations/fuel/petrol-station/petrol-station-fuel-client.tsx');
  const errors = vm.runInNewContext(ts.transpileModule(
    client.slice(client.indexOf('function stationErrors('), client.indexOf('function assetName(')) + '\nstationErrors;',
    { compilerOptions: { target: ts.ScriptTarget.ES2020 } },
  ).outputText);
  assert.deepEqual(Object.keys(errors('  ', '  ', 'Delivery')), ['supplierName', 'workAreaText']);
  assert.deepEqual(Object.keys(errors('Engen', '  ', 'Delivery')), ['workAreaText']);
  assert.deepEqual(Object.keys(errors('', 'Block 4', 'Delivery')), ['supplierName']);
  assert.deepEqual(Object.keys(errors('Engen', 'Block 4', 'Delivery')), []);
  for (const field of ['supplierName', 'workAreaText']) {
    assert.ok(client.includes(`stationGuide.field('${field}')} required`));
    assert.ok(client.includes(`stationGuide.hint('${field}')`));
  }
  assert.match(client, /step === 'activity' && !stationGuide\.validate\(\)/);
  assert.match(client, /setWorkAreaText\(''\)/);
});

test('Owner fuel submits trimmed supplier and work area separately from GPS for online and queued slips', async () => {
  const client = await source('app/owner-app/operations/fuel/petrol-station/petrol-station-fuel-client.tsx');
  const sync = await source('app/api/app-offline/[app]/sync/route.ts');
  const sourceText = client.slice(client.indexOf('async function saveFuelCost('), client.indexOf('function resetFlow('));
  let saved;
  const save = vm.runInNewContext(ts.transpileModule(sourceText + '\nsaveFuelCost;', {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText, {
    stationGuide: { validate: () => true }, validateStep: () => '', fuelGaugeError: () => '',
    coordinates: { latitude: -33.9, longitude: 22.4 }, selectedAsset: { id: 'asset-1' },
    stationName: ' Engen George ', workAreaText: '   Block 7 ', activityText: 'Harvesting',
    receipt: null, litres: '5', fuelType: 'diesel', totalAmount: '100', usageNotApplicable: true,
    documentDate: '2026-12-16', currentTime: () => '11:00', slipNumber: '', operatorName: 'Owner',
    note: '', fuelBefore: '10', fuelAfter: '60', numberValue: Number, clampFuel: Number, meterUnit: () => 'hours',
    setIsSaving() {}, setNotice() {}, setIsDone() {}, window: { scrollTo() {} },
    fetch: async (url, options) => {
      saved = JSON.parse(options.body);
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  await save();
  assert.equal(saved.supplierName, 'Engen George');
  assert.equal(saved.workAreaText, 'Block 7');
  assert.equal(saved.locationText, 'GPS -33.900000, 22.400000');
  const queuedSlip = sync.slice(sync.indexOf("if (body.kind === 'fuel-slip'"));
  assert.match(queuedSlip, /supplierName: p\.supplierName/);
  assert.match(queuedSlip, /workAreaText: p\.workAreaText/);
});

test('Fuel slip persistence links the photo cost and GPS event to the asset', async () => {
  const [ledger, uploadRoute] = await Promise.all([
    source('lib/fuel-ledger.ts'),
    source('app/api/fuel/slips/upload/route.ts'),
  ]);

  assert.match(ledger, /source,\s+raw_extracted_text[\s\S]*'fuel_slip'/);
  assert.match(ledger, /insert into public\.asset_invoices/);
  assert.match(ledger, /insert into public\.asset_invoice_blocks/);
  assert.match(ledger, /latitude,\s+longitude,\s+location_text,\s+client_captured_at,\s+gps_accuracy_meters/);
  assert.match(ledger, /lastFuelSlipLocationText: locationText/);
  assert.match(uploadRoute, /resolved\.context\.ownerUserId/);
  assert.match(uploadRoute, /ALLOWED_ASSET_REGISTER_IMAGE_TYPES/);
});

test('Storage-tank fuelling uses the standard blocking location modal', async () => {
  const fuelScan = await source('app/fuel-scan/[publicFuelStorageCode]/fuel-scan-client.tsx');

  assert.match(fuelScan, /import FuelLocationModal/);
  assert.match(fuelScan, /!isLoading && \(preview \|\| storage\) && !coordinates/);
  assert.match(fuelScan, /subject=\{visibleStorageName\}/);
  assert.match(fuelScan, /owner-app\/operations\/fuel\/storage/);
});
