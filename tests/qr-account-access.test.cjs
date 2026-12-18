const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');

test('asset QR website login requires an active QR and current owner or assigned team access', async () => {
  const context = { asset: { id: 'tractor', userId: 'farm', qrStatus: 'active' }, scanPinEnabled: true };
  let session, scope, assigned = false;
  const mocks = {
    './auth-session': { getServerSession: async options => {
      assert.equal(options.requireActive, true);
      return session;
    } },
    './scan-assets': { getScanAssetAccessContext: async () => context, normalizePublicAssetCode: value => value },
    './desktop-workspace': { getDesktopScope: async () => scope },
    './team-access': { requireTeamAsset: async (_, id) => {
      assert.equal(id, 'tractor');
      if (!assigned) throw Error('Unassigned');
    } },
  };
  const auth = {};
  const code = ts.transpileModule(readFileSync('lib/scan-auth.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', code)(name => mocks[name] || {}, auth);
  const access = (query = '?qrAccount=1') => auth.authorizePublicQrScanAccess({
    nextUrl: new URL('https://example.com/' + query), cookies: { get: () => null },
  }, 'tractor');

  assert.equal((await access()).ok, false);
  session = { user: { id: 'other' } };
  assert.equal((await access()).ok, false);
  session.user.id = 'farm';
  assert.equal((await access()).accessMode, 'website_account');
  assert.equal((await access('')).ok, false);
  context.asset.qrStatus = 'revoked';
  assert.equal((await access()).ok, false);

  context.asset.qrStatus = 'active';
  session = null;
  scope = { grant: { ownerId: 'farm', permissions: { updateUsage: true } } };
  assert.equal((await access()).ok, false);
  assigned = true;
  assert.deepEqual((await access()).permissions, { updateUsage: true });
  scope.grant.ownerId = 'other';
  assert.equal((await access()).ok, false);
});
