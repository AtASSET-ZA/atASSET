const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const { maintenanceSearchRows, searchMaintenanceAssets } = load('lib/maintenance-client-picker.ts');

test('one search finds assets, owners, registration and serials without merging customers', () => {
  const asset = {
    assetTitle: 'Hilux', serialNumber: 'VIN-111', registrationNumber: 'CAW 123',
    assetId: 'truck', ownerUserId: 'owner', ownerName: 'Hill Farm', permissions: {canAddMaintenance: true},
  };
  const rows = maintenanceSearchRows([
    {...asset, source:'shared'},
    {...asset, source:'registers', registerId:'first', serialNumber:'VIN-222', permissions:{canCreateMaintenanceSchedules:true}},
    {...asset, source:'registers', registerId:'second', serialNumber:'VIN-333'},
    {...asset, source:'own', registerId:'main', ownerName:'My own assets'},
    {...asset, source:'shared', permissions:{canViewMaintenanceReports:true}},
  ]);
  assert.equal(rows.length, 4);
  assert.equal(new Set(rows.map(row => row.id)).size, 4);
  const ids = (query, source = 'all') => searchMaintenanceAssets(rows, source, query).map(row => row.clientId).sort();
  assert.deepEqual(ids('hill HILUX'), ['first','owner','second']);
  assert.deepEqual(ids('  VIN-222 '), ['first']);
  assert.deepEqual(ids('CAW 123', 'shared'), ['owner']);
  assert.deepEqual(ids('', 'registers'), ['first','second']);
  assert.deepEqual(ids('hill', 'own'), []);
});

test('combined inventory and live grants are loaded once, without exposing private links', async () => {
  let shared = true;
  let loads = 0;
  const viewer = {id:'dealer'};
  const context = {source:'all', viewer, inventory:true};
  const {listMaintenanceChoices, resolveMaintenanceChoice} = load('lib/dealer-maintenance-sources.ts', {
    './asset-display-details': {registerAssetDetailLine:()=>'', assetDisplayFacts:()=>[], assetDetailLine:()=>''},
    './asset-registers': {listAssetRegisters: async () => [{id:'main',isPrimary:true},{id:'farm',isPrimary:false}]},
    './asset-register-db': {listAssetRegisterItemsForRegisters: async (_,ids) => ids.map(registerId => ({
      id: registerId+'-asset', registerId, userId:viewer.id, title:'TEST Tractor',
    }))},
    './dealer-maintenance-tracker': {dealerMaintenanceChoices: async () => []},
    './received-grants': {
      receivedGrants: async () => {
        loads++;
        return [{asset_id:'shared', owner_id:'owner', source:'private-link', enabled:shared}];
      },
      latestGrants: rows => new Map(rows.map(g => [g.asset_id, g])),
    },
    './guest-leads': {readLeadPage: async () => ({
      ownerId:'owner', share:{senderName:'Farm', assets:[{assetId:'shared',title:'TEST Bakkie'}]},
    })},
    './external-lead-access': {externalLeadAccess: async () => ({access:'active',user:viewer}),leadAllows:()=>true},
  });
  const choices = await listMaintenanceChoices(context);
  assert.equal(loads, 1);
  assert.deepEqual(choices.map(row => row.source).sort(), ['own','registers','shared']);
  assert.ok(!JSON.stringify(choices).includes('private-link'));
  assert.deepEqual((await listMaintenanceChoices({...context,inventory:false})).map(a => a.assetId), ['shared']);
  shared = false;
  assert.equal(await resolveMaintenanceChoice({...context,source:'shared'}, 'shared', 'owner'), null);
});

test('all is a read-only scope, including for staff with no inventory permission', async () => {
  const base = '../../../../../lib/';
  const route = load('app/api/dealer/maintenance/choices/route.ts', {
    [base+'account-profile']: {getAccountProfile: async () => ({accountType:'dealer',accountStatus:'active'})},
    [base+'auth-session']: {getServerSession: async () => ({user:{id:'viewer'}, dealerApp:{role:'workshop'}}), isDealerAppSession:()=>true},
    [base+'dealer-app-access']: {dealerRoleCan: (_, capability) => capability === 'maintenance'},
    [base+'trusted-request-origin']: {isTrustedRequestOrigin:()=>true},
    [base+'dealer-maintenance-sources']: {
      listMaintenanceChoices: async ({source,inventory}) => [{source,inventory}],
      resolveMaintenanceChoice: () => assert.fail('all must never resolve a write'),
    },
  });
  const url = 'https://example.org/api/dealer/maintenance/choices?source=all';
  const response = await route.GET(new Request(url));
  assert.deepEqual(await response.json(), {choices:[{source:'all',inventory:false}]});
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await route.POST(new Request(url, {method:'POST',body:JSON.stringify({assetId:'x',clientId:'y'})}))).status, 403);
});
