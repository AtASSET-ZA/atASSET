const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const load = require('./helpers/load-ts.cjs');
const assetId = '12345678-1234-4321-8432-123456789012';
const prefix = '../../../../../../../lib/';
class ExternalLeadAccessError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
test('insurance claims follow the live share, asset, recipient and edit toggle', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE TABLE asset_register_items (id uuid primary key,user_id text);
 INSERT INTO asset_register_items VALUES ('${assetId}','owner');
 CREATE TABLE asset_share_links (token text,user_id text,revoked_at timestamptz,disposed boolean,umbrella_id uuid,lead_details jsonb,removed_recipient_ids text[],asset_ids uuid[]);
 INSERT INTO asset_share_links VALUES ('link','owner',null,false,null,'{}','{}',ARRAY['${assetId}'::uuid]);`);
  await db.exec(readFileSync('database/migrations/191-insurance-claims.sql', 'utf8'));
  const client = {
    release() {},
    async query(sql, args) {
      const res = await db.query(sql, args);
      return { ...res, rowCount: res.rows.length };
    },
  };
  const database = {
    getDb: () => ({
      connect: async () => client,
      query: (sql, args) => args ? client.query(sql, args) : db.exec(sql),
    }),
  };
  let access = 'active',
    actor = 'reader',
    member = true,
    details;
  const set = async (mode, audience = 'Insurer', legacy = false) => {
    const update = mode === 'allow-updating';
    details = { assetLinkAccess: mode, audience,
      roleActions: update ? (legacy ? ['cover'] : ['claims']) : [],
      ...(!legacy && { permissionSelection: { view: ['claims'], update: update ? ['claims'] : [] } }) };
    await db.query('UPDATE asset_share_links SET lead_details=$1', [JSON.stringify(details)]);
  };
  const external = {
    ExternalLeadAccessError,
    externalLeadAccess: async () => ({ access, user: { id: actor } }),
  };
  const route = load('app/api/asset-share-links/[token]/assets/[assetId]/claims/route.ts', {
    'next/server': { NextResponse: Response },
    [prefix + 'external-lead-access']: external,
    './external-lead-access': external,
    './guest-leads': {
      readLeadPage: async () => ({ ownerId: 'owner', share: { assets: [{ assetId }] }, details }),
    },
    './register-audience-report': { specialistSection: { Insurer: 'insurance' } },
    './asset-share-links': { shareLifecycleSql: () => 'TRUE' },
    './received-grants': { currentSourceAssets: async () => (member ? [assetId] : []) },
    './financier-permissions': {},
    './register-paperwork': { unsharedBusinessDetails: () => false },
    './trusted-request-origin': { isTrustedRequestOrigin: () => true },
    './db': database,
  });
  const ownerPrefix = '../../../../../lib/';
  const owner = load('app/api/asset-register/[assetId]/claims/route.ts', {
    'next/server': { NextResponse: Response },
    [ownerPrefix + 'auth-session']: {
      getServerSession: async () => ({ user: { id: 'owner', name: 'Owner' } }),
      isOwnerAppSession: () => false,
    },
    [ownerPrefix + 'asset-register-account-access']: { getAssetRegisterAccountAccess: async () => true },
    [ownerPrefix + 'asset-register-db']: { getAssetRegisterItemById: async () => ({ id: assetId }) },
    './external-lead-access': external,
    './trusted-request-origin': { isTrustedRequestOrigin: () => true },
    './db': database,
  });
  const call = (body, query = '', id = assetId, target = route) => {
    const method = body ? 'PUT' : 'GET';
    const req = new Request('https://test.invalid/claims' + query, { method, body });
    req.nextUrl = new URL(req.url);
    return target[method](req, { params: { assetId: id, token: 'link' } });
  };
  const form = (action, revision) => {
    const body = new FormData();
    body.set('action', action);
    body.set('revision', String(revision));
    return body;
  };
  await set('view-only');
  assert.equal((await (await call()).json()).canEdit, false);
  assert.equal((await call(form('confirm', 0))).status, 403);
  assert.equal((await call(null, '', 'another')).status, 404);
  await set('allow-updating');
  assert.equal((await call(form('confirm', 0))).status, 200);
  const body = form('save', 1);
  for (const [key, value] of Object.entries(load('lib/insurance-claims.ts').blankClaim)) body.set(key, value);
  body.set('loss', 'Fire');
  body.set('notes', 'Follow up with the assessor');
  body.set('date', '2025-01-01');
  body.set('status', 'Submitted');
  body.append('upload', new Blob(['%PDF-test']), 'quote.pdf');
  const saved = await (await call(body)).json();
  assert.equal(saved.claims[0].loss, 'Fire');
  const file = '?file=' + saved.claims[0].files[0].id;
  assert.equal((await call(body)).status, 409);
  await t.test('selected claim files require both grants and revocation hides names and bytes',async()=>{
    await set('view-only');
    details.permissionSelection.view.push('documents');
    const persist=()=>db.query('UPDATE asset_share_links SET lead_details=$1',[JSON.stringify(details)]);
    details.claimFileIds=[saved.claims[0].files[0].id];
    await persist();
    const store=load('lib/register-share-documents.ts',{'./db':{getDb:()=>db},'./account-documents':{},'./asset-register-db':{}});
    await store.validateClaimFiles('owner',[assetId],details.claimFileIds);
    await assert.rejects(store.validateClaimFiles('another',[assetId],details.claimFileIds));
    assert.equal(await (await call(null,file)).text(),'%PDF-test');
    details.claimFileIds=[];
    await persist();
    assert.deepEqual((await (await call()).json()).claims[0].files,[]);
    assert.equal((await call(null,file)).status,404);
    details.claimFileIds=[saved.claims[0].files[0].id];
    details.permissionSelection.view=['claims'];
    await persist();
    assert.equal((await call(null,file)).status,404);
    await set('allow-updating');
  });
  await t.test('legacy cover links cannot view or update claims, notes or attachments', async () => {
    for (const mode of ['view-only', 'allow-updating']) {
      await set(mode, 'Insurer', true);
      assert.equal((await call()).status, 403);
      assert.equal((await call(null, file)).status, 403);
      assert.equal((await call(body)).status, 403);
    }
    assert.equal((await (await call(null, '', assetId, owner)).json()).claims[0].notes, 'Follow up with the assessor');
    await set('allow-updating');
  });
  await t.test('owner and insurer retain claim evidence, reject demotion and preserve corrections', async () => {
    const update = (revision, status) => {
      const result = form('save', revision);
      for (const [key, value] of body) if (!['upload', 'revision'].includes(key)) result.set(key, value);
      result.set('id', saved.claims[0].id);
      result.set('status', status);
      result.set('settlement', '70000.99');
      return result;
    };
    // A normal edit omitting the list of retained files cannot remove a recorded attachment.
    const settled = await (await call(update(2, 'Settled'), '', assetId, owner)).json();
    assert.equal(settled.claims[0].status, 'Settled');
    assert.deepEqual(settled.claims[0].files, saved.claims[0].files);
    for (const target of [owner, route]) {
      const rejected = await call(update(3, 'Draft'), '', assetId, target);
      assert.equal(rejected.status, 400);
      assert.match((await rejected.json()).error, /cannot return to Draft/);
      const remove = form('remove', 3);
      remove.set('id', saved.claims[0].id);
      assert.equal((await call(remove, '', assetId, target)).status, 400);
      assert.equal((await call(form('confirm', 3), '', assetId, target)).status, 400);
      assert.equal(await (await call(null, file, assetId, target)).text(), '%PDF-test');
      const current = await (await call(null, '', assetId, target)).json();
      assert.equal(current.revision, 3);
      assert.equal(current.confirmed, null);
      assert.deepEqual(current.claims, settled.claims);
    }
    const correction = update(3, 'Settled');
    correction.set('settlement', '71000.25');
    assert.equal((await call(correction)).status, 200);
    assert.equal(await (await call(null, file, assetId, owner)).text(), '%PDF-test');
    const { listUnifiedAssetHistory } = load('lib/asset-history.ts', { './db': database });
    const { items } = await listUnifiedAssetHistory('owner', assetId);
    assert.equal(items.length, 3);
    assert.equal(items[0].action, 'Insurance claim updated');
    assert.deepEqual(items[0].before, { settlement_paid: 'R 70000.99' });
    assert.deepEqual(items[0].after, { settlement_paid: 'R 71000.25' });
    assert.deepEqual(items[2].after.attachments, ['quote.pdf']);
    assert.ok(!JSON.stringify(items).includes(saved.claims[0].files[0].id));
    const shared = await listUnifiedAssetHistory('owner', assetId, {
      owner: false, actorId: 'reader', detailFields: ['settlement_paid', 'claim_status'],
    });
    assert.deepEqual(shared.items, []);
  });
  await t.test('a genuine draft and its own files can still be deleted', async () => {
    const draft = form('save', 4);
    for (const [key, value] of Object.entries(load('lib/insurance-claims.ts').blankClaim)) draft.set(key, value);
    draft.set('notes', 'Private draft details');
    draft.append('upload', new Blob(['%PDF-draft']), 'draft.pdf');
    const added = await (await call(draft)).json();
    const pending = added.claims.find((claim) => claim.status === 'Draft');
    assert.equal(pending.notes, 'Private draft details');
    assert.ok(!Object.hasOwn(pending, 'draftActor'));
    const draftFile = '?file=' + pending.files[0].id;
    assert.equal(await (await call(null, draftFile)).text(), '%PDF-draft');
    const remove = form('remove', 5);
    remove.set('id', pending.id);
    actor = 'other-business';
    assert.doesNotMatch(await (await call()).text(), /Private draft details|draft\.pdf/);
    assert.equal((await call(null, draftFile)).status, 404);
    assert.equal((await call(remove)).status, 404);
    actor = 'reader';
    await set('view-only');
    assert.doesNotMatch(await (await call()).text(), /Private draft details|draft\.pdf/);
    assert.equal((await call(null, draftFile)).status, 404);
    await set('allow-updating');
    assert.equal((await call(remove)).status, 200);
    assert.equal((await call(null, '?file=' + pending.files[0].id)).status, 404);
    assert.equal(await (await call(null, file)).text(), '%PDF-test');
    assert.equal((await call(form('confirm', 6))).status, 400);
  });
  await db.exec(
    `UPDATE asset_share_links SET lead_details=jsonb_set(lead_details,'{assetLinkAccess}','"view-only"')`,
  );
  assert.equal((await call(form('clear', 6))).status, 403);
  await set('view-only');
  const recorded = (await (await call()).json()).claims[0];
  assert.equal(recorded.loss, 'Fire');
  assert.equal(recorded.notes, 'Follow up with the assessor');
  assert.equal(await (await call(null, file)).text(), '%PDF-test');
  assert.equal((await call(body)).status, 403);
  await set('allow-updating', 'Accountant');
  assert.equal((await call()).status, 403);
  await set('allow-updating');
  access = 'wrong-recipient';
  assert.equal((await call()).status, 403);
  access = 'active';
  member = false;
  assert.equal((await call(null, file)).status, 403);
  member = true;
  await t.test('scoped claims and attachments require View, and drafts remain private', async () => {
    const select = async (view, update) => {
      details = {
        audience: 'Insurer', assetLinkAccess: 'allow-updating',
        roleActions: update.includes('claims') ? ['claims'] : ['cover'],
        permissionSelection: { view, update },
      };
      await db.query('UPDATE asset_share_links SET lead_details=$1', [JSON.stringify(details)]);
    };
    await select(['policy'], ['policy']);
    assert.equal((await call()).status, 403);
    assert.equal((await call(null, file)).status, 403);
    assert.equal((await call(body)).status, 403);
    await select(['claims', 'policy'], ['policy']);
    assert.equal((await (await call()).json()).canEdit, false);
    assert.equal((await call(body)).status, 403);
    assert.equal(await (await call(null, file)).text(), '%PDF-test');
    const draft = form('save', 6);
    for (const [key, value] of Object.entries(load('lib/insurance-claims.ts').blankClaim)) draft.set(key, value);
    draft.append('upload', new Blob(['%PDF-owner']), 'owner-private.pdf');
    const added = await (await call(draft, '', assetId, owner)).json();
    const pending = added.claims.find((claim) => claim.status === 'Draft');
    const draftFile = '?file=' + pending.files[0].id;
    await select(['claims'], ['claims']);
    const scoped = await (await call()).json();
    assert.equal(scoped.canEdit, true);
    assert.deepEqual(scoped.claims.map(c => c.id), [saved.claims[0].id]);
    assert.equal((await call(null, draftFile)).status, 404);
    const remove = form('remove', 7);
    remove.set('id', pending.id);
    assert.equal((await call(remove)).status, 404);
    assert.equal(await (await call(null, draftFile, assetId, owner)).text(), '%PDF-owner');
    // Change only the fine-grained grant between initial resolution and the live query.
    await db.exec(`UPDATE asset_share_links SET lead_details=jsonb_set(lead_details,'{permissionSelection,view}','[]')`);
    assert.equal((await call(null, file)).status, 403);
  });
  await set('allow-updating');
  await db.exec('UPDATE asset_share_links SET revoked_at=now()');
  assert.equal((await call(null, file)).status, 403);
  assert.equal((await call()).status, 403);
  assert.equal((await call(body)).status, 403);
});
