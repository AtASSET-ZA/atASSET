const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../app/api/scan/assets/[publicAssetCode]/fuel/route.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function setup(overrides = {}) {
  const writes = [];
  const asset = { id: 'tractor', canUpdateFuel: true };
  const api = {};
  const dependencies = {
    NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) },
    requireBusinessOrigin() {}, businessBody: req => req.body, limitBusinessAction() {},
    authorizePublicQrScanAccess: () => ({ ok: true, asset, ownerUserId: 'owner', accessMode: 'scan_pin', ...overrides }),
    getDesktopScope: () => ({ grant: { ownerId: 'owner', fuelStorageIds: ['tank'] }, actor: {} }),
    teamWriteGuard: () => ({}),
    listFuelAssetsForUser: () => [{ id: 'other' }, { ...asset, isActive: true, canReceiveFuel: true, currentValue: 9999 }],
    listScanFuelTanks: (_, ids) => [{ id: 'tank' }, { id: 'other' }].filter(row => !ids || ids.includes(row.id)),
    getFuelWorkChoices: () => ({ choices: [] }),
    saveFuelSlipTransaction: (owner, input, guard, actor) => { writes.push({ owner, input, actor }); return { pendingReview: false }; },
    recordMissingFuelAssetIssue: (input, scan) => writes.push({ input, scan }),
    FuelFieldError: class extends Error {},
  };
  new Function('exports', 'require', code)(api, () => dependencies);
  const run = (source, action, body = {}) => api.POST({
    nextUrl: new URL('https://example.org/?source=' + source + '&action=' + action), body,
  }, { params: { publicAssetCode: 'example' } });
  return { run, writes };
}

const slip = { assetId: 'tractor', targetId: 'tractor', targetType: 'asset', mode: 'manual' };
test('asset PIN loads only this asset and creates a new manual slip without trusting owner or file references', async () => {
  const { run, writes } = setup();
  const { body } = await run('slip', 'load');
  assert.deepEqual(body.assets.map(a => a.id), ['tractor']);
  assert.equal(body.assets[0].currentValue, undefined);
  assert.deepEqual(body.storages, []);
  for (const change of [{ assetId: 'other' }, { targetId: 'other' }, { id: 'existing' }, { uploadId: 'file' }, { mode: 'automatic' }]) {
    assert.equal((await run('slip', 'save', { ...slip, ...change })).status, 403);
  }
  assert.equal((await run('slip', 'save', { ...slip, userId: 'other', auditActorName: 'owner' })).status, 200);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].owner, 'owner');
  assert.equal(writes[0].actor, 'scan_pin');
  assert.equal(writes[0].input.auditActorName, 'Asset PIN');
});
test('tank use stays tied to the scanned asset, owner and authorised tanks', async () => {
  const entry = { assetId: 'tractor', storageId: 'tank', userId: 'other', litres: 11 };
  const pin = setup();
  assert.equal((await pin.run('storage', 'save', entry)).status, 200);
  assert.equal(pin.writes[0].input.userId, 'owner');
  assert.equal(pin.writes[0].scan.assetPin, true);
  const account = setup({ accessMode: 'website_account', permissions: { viewFuel: true, viewFuelStorage: true, recordFuelIssues: true } });
  assert.deepEqual((await account.run('storage', 'load')).body.storages, [{ id: 'tank' }]);
  assert.equal((await account.run('storage', 'save', { ...entry, storageId: 'other' })).status, 403);
  assert.equal((await account.run('storage', 'save', entry)).status, 200);
  assert.equal(account.writes.length, 1);
  assert.ok(account.writes[0].scan.guard);
});
test('expired sessions, unsupported assets and restricted accounts cannot load or write fuel', async () => {
  for (const denied of [{ ok: false, status: 401 }, { asset: { canUpdateFuel: false } }, { accessMode: 'website_account', permissions: { viewFuel: true } }]) {
    const { run, writes } = setup(denied);
    for (const source of ['slip', 'storage']) for (const action of ['load', 'save']) {
      assert.equal((await run(source, action, slip)).status, denied.status ?? 403);
    }
    assert.equal(writes.length, 0);
  }
});
