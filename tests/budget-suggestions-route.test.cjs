const { test } = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./helpers/load-ts.cjs');
const requestData = {
  ids: ['allowed'], categories: ['fuel'], includeVat: false, includeFuelSlipCosts: false,
  period: 'monthly', shared: false, ownerUserId: 'other',
};
const permissions = { manageBudgets: true, viewBudgets: true, viewCosts: true, viewFuelCosts: true };

function setup({ grant, owner = 'current', manage = true, signedIn = true } = {}) {
  const calls = [];
  const team = grant && { grant: { permissions: grant } };
  const { POST } = loadTs('app/api/my-invoices/budgets/suggestions/route.ts', {
    '../../../../../lib/owner-workspace-access': {
      resolveOwnerWorkspaceContext: async () => signedIn
        ? { ok: true, context: { team, ownerUserId: 'current' } }
        : { ok: false, response: new Response(null, {status: 401}) },
      getWorkspaceAssetIds: async () => new Set(['allowed']),
    },
    '../../../../../lib/owner-app-access': {
      getOwnerAppAccess: async () => ({ ownerUserId: owner }),
      ownerAppCan: (_, key) => manage && key === 'manage_finance',
      ownerAppCanAccessAsset: (_, id) => id === 'allowed',
    },
    '../../../../../lib/cost-budgets': {
      suggestCostBudgets: async (...args) => {
        calls.push(args);
        return [{ assetId: 'allowed', amount: 525, months: 6, projected: false }];
      },
    },
  });
  const run = (changes = {}, query = grant ? '?desktopMembershipId=team' : '') =>
    POST(new Request('https://example.org/api/my-invoices/budgets/suggestions' + query, {
      method: 'POST', body: JSON.stringify({ ...requestData, ...changes }),
    }));
  return { run, calls };
}

test('suggestions use the authenticated owner and never cache spending', async () => {
  for (const grant of [undefined, permissions]) {
    const { run, calls } = setup({ grant });
    const result = await run();
    assert.equal(result.status, 200);
    assert.match(result.headers.get('Cache-Control'), /no-store/);
    assert.equal((await result.json()).suggestions[0].amount, 525);
    assert.deepEqual(calls, [['current', ['allowed'], false, requestData]]);
  }
});

test('a missing permission, invalid team, mixed scope or different owner never reads spending', async () => {
  for (const key of Object.keys(permissions)) {
    const { run, calls } = setup({ grant: { ...permissions, [key]: false } });
    assert.equal((await run()).status, 403);
    assert.equal(calls.length, 0);
  }
  for (const grant of [undefined, permissions]) {
    const { run, calls } = setup({ grant });
    assert.equal((await run({ ids: ['allowed', 'outside'], shared: true })).status, 403);
    for (const ids of [[], ['allowed', 'allowed'], [123], null]) assert.equal((await run({ ids })).status, 400);
    assert.equal(calls.length, 0);
  }
  assert.equal((await setup().run({}, '?desktopMembershipId=unknown')).status, 403);
  assert.equal((await setup({ owner: 'other' }).run()).status, 403);
  assert.equal((await setup({ manage: false }).run()).status, 403);
  assert.equal((await setup({ signedIn: false }).run()).status, 401);
});
