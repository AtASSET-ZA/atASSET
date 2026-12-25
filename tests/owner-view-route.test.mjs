import assert from 'node:assert/strict';
import test from 'node:test';
import load from './helpers/load-ts.cjs';

const tractor = 'a0000000-0000-4000-8000-000000000001';
const trailer = 'b0000000-0000-4000-8000-000000000002';
const foreign = 'c0000000-0000-4000-8000-000000000003';
const origin = 'https://www.atasset.co.za';
const root = '../../../../lib/';
const assets = [
  { id: tractor, title: 'Tractor', kind: 'tractor', value: 831600, insuredValueExVat: 900000,
    isLicensed: true, licenseRegistrationNumber: 'CA 123 456', financeNote: 'Private note',
    specsJson: { licence_renewal_date: '2100-01-31', insuranceStatus: 'yes', insuranceInsurerName: 'Santam',
      financeStatus: 'Financed', financierName: 'WesBank', financeType: 'asset_specific', financeCurrentOutstandingExVat: 420000 } },
  { id: trailer, title: 'Trailer', kind: 'trailer', specsJson: { financeStatus: 'Financed', financeType: 'bulk_group' } },
];

// Run the report and view projections together, with the database boundary stubbed.
const reads = [];
const db = { query: async sql => {
  if (sql.includes('asset_accounting_value_snapshots')) {
    return { rows: [{ asset_id: tractor, amount: '650000', day: '2099-11-01' }] };
  }
  return { rows: [] };
} };
const data = load('lib/register-audience-data.ts', {
  './db': { getDb: () => db },
  './asset-register-db': { getAssetRegisterItemsByRefs: async (refs, activeOnly) => {
    reads.push({ refs, activeOnly });
    return assets.filter(asset => refs.some(ref => ref.userId === 'owner' && ref.assetId === asset.id));
  } },
  './register-share-documents': { eligibleShareDocuments: async () => [] },
  './accounting-collaboration': { listFinanceAgreements: async () => [{
    agreementName: 'Fleet', agreementStatus: 'active', outstandingBalance: 120000, links: [{ assetId: trailer }],
  }] },
});

function route(accountType = 'owner', reports = data) {
  const { POST } = load('app/api/asset-register/views/route.ts', {
    [root + 'auth-session']: { getServerSession: async options => {
      assert.deepEqual(options, { requireActive: true });
      return accountType && { user: { id: 'owner' } };
    } },
    [root + 'asset-register-account-access']: { getAssetRegisterAccountAccess: async () => ({ accountType }) },
    [root + 'register-audience-data']: reports,
    [root + 'paperwork-review']: { localDay: () => '2099-12-16' },
  });
  return (body, query = '', site = origin) => POST({
    nextUrl: new URL(origin + '/api/asset-register/views' + query),
    headers: new Headers({ origin: site }), json: async () => body,
  });
}

test('owner views project only the selected data by asset ID, even out of database order', async () => {
  const post = route();
  for (const [view, expected] of Object.entries({
    insurance: 'R 900 000', finance: 'R 420 000', accounting: 'R 650 000', licence: '31 Jan 2100',
  })) {
    const response = await post({ view, assetIds: [trailer, tractor, tractor.toUpperCase()], ownerId: 'other' });
    assert.equal(response.status, 200, view);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['ok', 'view', 'items']);
    assert.equal(body.view, view);
    assert.deepEqual(Object.keys(body.items), [trailer, tractor]);
    assert.equal(body.items[tractor].figure, expected);
    assert.doesNotMatch(JSON.stringify(body), /Private note|831600/);
    if (view === 'finance') {
      assert.equal(body.items[trailer].figure, 'R 120 000');
      assert.match(body.items[trailer].caption, /Shared facility/);
    }
    assert.deepEqual(reads.at(-1), { activeOnly: true, refs: [trailer, tractor].map(assetId => ({ userId: 'owner', assetId })) });
  }
});

test('unauthorised contexts, unknown views and invalid batches stop before reading assets', async () => {
  const before = reads.length;
  const body = { view: 'insurance', assetIds: [tractor] };
  assert.equal((await route(null)(body)).status, 401);
  assert.equal((await route('dealer')(body)).status, 403);
  const post = route();
  assert.equal((await post(body, '', 'https://other.invalid')).status, 403);
  assert.equal((await post(body, '?desktopMembershipId=staff')).status, 403);
  assert.equal((await post(body, '?accountantShareId=shared')).status, 403);
  for (const view of ['asset', 'constructor', '__proto__', ['finance'], null]) {
    assert.equal((await post({ ...body, view })).status, 400);
  }
  for (const assetIds of [null, [], [tractor, 'bad'], Array(51).fill(tractor)]) {
    assert.equal((await post({ ...body, assetIds })).status, 400);
  }
  assert.equal(reads.length, before);
});

test('foreign or stale assets fail the entire batch and database errors remain private', async () => {
  const body = { view: 'accounting', assetIds: [tractor, foreign] };
  const response = await route()(body);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).items, undefined);
  const failed = await route('owner', { buildAudienceReport: async () => { throw Error('Private database error'); } })(body);
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /Private database error/);
});

test('disposed views request only the signed-in owner’s historical assets', async () => {
  const response = await route()({ view:'insurance', disposed:true, assetIds:[tractor], ownerId:'other' });
  assert.equal(response.status, 200);
  assert.deepEqual(reads.at(-1), {activeOnly:'disposed', refs:[{userId:'owner',assetId:tractor}]});
});
