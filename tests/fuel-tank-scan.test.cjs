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
      return status ? { id: 'tank-2', status } : null;
    } },
    './fuel-scan-client': { default: () => null },
  };
  const target = {};
  new Function('require', 'exports', code)(name => mocks[name], target);
  return target.default({ params: { publicFuelStorageCode: 'fuel-123' }, searchParams });
}

test('tank scans resolve the actual storage ID and use the signed-in workspace only', async () => {
  await assert.rejects(scan({ searchParams: { desktopMembershipId: 'other', scannedTank: 'tank-1' } }),
    { message: '/fuel?view=storage&scannedTank=tank-2' });
  await assert.rejects(scan({ signedIn: false, team: { grant: { id: 'staff' } } }),
    { message: '/fuel?view=storage&scannedTank=tank-2&desktopMembershipId=staff' });
  for (const status of [null, 'archived']) await assert.rejects(scan({ status }), /not found/);
});

test('login returns to the same QR, PIN and asset issues stay scoped', async () => {
  await assert.rejects(scan({ signedIn: false }), { message: '/auth?returnTo=%2Ffuel-scan%2FFUEL-123#login' });
  assert.equal((await scan({ signedIn: false, searchParams: { pin: '1' } })).publicFuelStorageCode, 'FUEL-123');
  assert.equal((await scan({ searchParams: { assetId: 'tractor' } })).initialAssetId, 'tractor');
});
