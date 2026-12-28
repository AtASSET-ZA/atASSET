const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');

const source = readFileSync('app/fuel-scan/[publicFuelStorageCode]/page.tsx', 'utf8');
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;

function scan({ signedIn = true, team = null, status = 'active', searchParams = {} } = {}) {
  const mocks = {
    'react/jsx-runtime': { jsx: (_, props) => props },
    'next/navigation': {
      redirect: url => { throw Error(url); },
      notFound: () => { throw Error('not found'); },
    },
    '../../../lib/account-access': { redirectAdminToAdmin: async () => {} },
    '../../../lib/auth-session': { getAnyServerSession: async () => signedIn ? { user: { id: 'owner' } } : null },
    '../../../lib/desktop-workspace': { getDesktopScope: async () => team },
    '../../../lib/fuel-ledger': { getFuelStoragePublicPreview: async value => {
      assert.equal(value, 'FUEL-123');
      return status ? { id: 'tank-2', name: 'Main', pinRequired: true, status } : null;
    } },
    './TankScan': { default: () => null },
  };
  const target = {};
  new Function('require', 'exports', code)(name => mocks[name], target);
  return target.default({ params: { publicFuelStorageCode: 'fuel-123' }, searchParams });
}

test('login, PIN and asset links all open the actual tank', async () => {
  for (const signedIn of [true, false]) {
    const page = await scan({ signedIn, searchParams: { desktopMembershipId: 'other', scannedTank: 'other', assetId: 'tractor', pin: '1' } });
    assert.equal(page.tankId, 'tank-2');
    assert.equal(page.assetId, 'tractor');
    assert.equal(page.startPin, true);
    assert.equal(Boolean(page.account), signedIn);
  }
  assert.equal((await scan({ signedIn: false, team: { grant: { displayName: 'Team' } } })).account, 'Team');
  for (const status of [null, 'archived']) await assert.rejects(scan({ status }), /not found/);
  assert.doesNotMatch(source, /FuelScanClient/);
});

const load = require('./helpers/load-ts.cjs');
const { NextRequest } = require('next/server');
const location = { latitude: -33, longitude: 19, capturedAtIso: new Date().toISOString() };
const route = 'app/api/fuel-scan/storage/[publicFuelStorageCode]/desktop/route.ts';
const prefix = '../../../../../../lib/';
const tank = { currentLitres: 987, stockPercent: 90, notes: 'private', id: 'valid', name: 'Main', userId: 'owner', pinUpdatedAtIso: 'revision', status: 'active' };
const writes = [];
let verified = true;
const { POST } = load(route, {
  [prefix + 'owner-workspace-access']: {
    resolveOwnerWorkspaceContext: async () => ({ ok:true, context:{ ownerUserId:'owner', actorName:'Owner', actorEmail:'' } }),
    getWorkspaceAssetIds: async () => null,
  },
  [prefix + 'team-write-guard']: { teamWriteGuard: () => ({}) },
  [prefix + 'business-network-api']: { requireBusinessOrigin() {}, businessBody: req => req.json() },
  [prefix + 'business-network']: { limitBusinessAction() {} },
  [prefix + 'fuel-work-choices']: { getFuelWorkChoices: async () => ({ choices: [] }) },
  [prefix + 'fuel-scan-assets']: { fuelScanSelectableAssets: (_, assets) => assets.filter(a => a.canReceiveFuel) },
  [prefix + 'fuel-ledger']: {
    FUEL_SCAN_COOKIE_NAME: 'fuel',
    verifyFuelStoragePin: async (code, pin) => code === 'FUEL-123' && pin === '0012'
      ? { ok: true, ownerUserId: 'owner', storage: tank, pinUpdatedAtIso: 'revision' }
      : { ok: false, status: 401, error: 'Incorrect PIN' },
    applyFuelStorageSessionCookie() {},
    FuelFieldError: class extends Error {},
    FuelDuplicateError: class extends Error {},
    authorizeFuelStorageScanAccess: async (_, code, options) => verified && code === 'FUEL-123' && options.desktopTank
      ? { ok: true, accessMode: 'scan_pin', storage: tank, ownerUserId: tank.userId }
      : { ok: false, status: 401, error: 'PIN required' },
    listFuelAssetsForUser: async () => [{ id: 'tractor', currentValue: 500, canReceiveFuel: true }, { id: 'blocked' }],
    getFuelStorageByPublicCode: async () => tank,
    updateFuelStorage: async (...args) => { writes.push(args); return tank; },
    recordMissingFuelAssetIssue: async (...args) => { writes.push(args); return { storage: tank, event: { id: 'saved' } }; },
    recordScannedReading: async (...args) => { writes.push(args); return { storage: tank }; },
  },
});
function send(action, body = {}, point = location, code = 'FUEL-123', account = false) {
  return POST(new NextRequest('https://www.atasset.co.za/api/fuel-scan/storage/' + code + '/desktop?action=' + action, {
    method: 'POST', headers: { ...(point ? { 'x-tank-location': JSON.stringify(point) } : {}), 'x-tank-access': account ? 'account' : 'pin' }, body: JSON.stringify(body),
  }), { params: { publicFuelStorageCode: code } });
}

test('Tank scans work without GPS and finish clears just the tank cookie', async () => {
  assert.equal((await send('unlock', { pin: '0000' }, null)).status, 401);
  assert.equal((await send('unlock', { pin: '0012' }, null)).status, 200);
  assert.equal((await send('load', {}, null)).status, 200);
  for (const action of ['missing-entry','reading']) {
    assert.equal((await send(action, { assetId: 'tractor' }, null)).status, 200);
    const scan = writes.pop().at(-1);
    assert.equal(scan.pinRevision, 'revision');
    assert.equal(scan.location, undefined);
  }
  const response = await send('finish', {}, null);
  assert.deepEqual(response.cookies.getAll().map(cookie => cookie.name), ['fuel_tank']);
  assert.equal(response.cookies.get('fuel_tank').expires.getTime(), 0);
});

test('PIN operations validate supplied GPS and require fresh, scoped access', async () => {
  for (const point of [{}, { ...location, latitude: 95 }, { ...location, capturedAtIso: '2000-01-01' }]) {
    for (const op of ['unlock','load','update','missing-entry','reading']) assert.equal((await send(op, {}, point)).status, 400);
  }
  assert.equal((await send('load', {}, location, 'FUEL-999')).status, 401);
  const data = await (await send('load')).json();
  assert.equal(data.storages.length, 1);
  assert.equal(data.storages[0].userId, undefined);
  assert.deepEqual(data.assets, [{ id:'tractor', canReceiveFuel:true }]);
  assert.equal((await send('missing-entry', { assetId: 'blocked' })).status, 403);
  const forged = { assetId: 'tractor', userId: 'other', storageId: 'other', pin: '1122', addedByName: 'wrong', mode: 'stock_in' };
  for (const account of [false,true]) {
    const request = action => send(action, forged, location, 'FUEL-123', account);
    for (const action of ['update','archive','refill','reconcile','adjust','report']) {
      assert.equal((await request(action)).status,403);
    }
    for (const action of ['load','missing-entry','reading']) {
      const reply = await request(action);
      assert.equal(reply.status,200);
      const data = await reply.json();
      assert.deepEqual(data.storages,[{id:'valid', name:'Main', status:'active'}]);
      assert.equal(data.recentEvents,undefined);
    }
    const [[issue,scan],[storage,reading]] = writes.splice(0);
    assert.equal(storage.id,'valid');
    assert.equal(reading.mode,undefined);
    assert.equal(issue.historicalDisposalEntry,false);
    for (const payload of [issue,reading]) {
      assert.equal(payload.userId,'owner');
      assert.equal(payload.storageId,'valid');
      assert.equal(payload.addedByName,account ? 'Owner' : 'Tank PIN');
    }
    assert.equal(scan.pinRevision, account ? undefined : 'revision');
    assert.equal(scan.location.latitude,-33);
  }
  verified = false;
  assert.equal((await send('reading', forged)).status, 401);
  assert.equal(writes.length, 0);
});
