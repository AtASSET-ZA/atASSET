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
  let access = 'active',
    member = true,
    details;
  const set = async (mode, audience = 'Insurer') => {
    details = { assetLinkAccess: mode, audience, roleActions: mode === 'allow-updating' ? ['cover'] : [] };
    await db.query('UPDATE asset_share_links SET lead_details=$1', [JSON.stringify(details)]);
  };
  const external = {
    ExternalLeadAccessError,
    externalLeadAccess: async () => ({ access, user: { id: 'reader' } }),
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
    './db': { getDb: () => ({ connect: async () => client }) },
  });
  const call = (body, query = '', id = assetId) => {
    const method = body ? 'PUT' : 'GET';
    const req = new Request('https://test.invalid/claims' + query, { method, body });
    req.nextUrl = new URL(req.url);
    return route[method](req, { params: { assetId: id, token: 'link' } });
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
  body.set('date', '2025-01-01');
  body.set('status', 'Submitted');
  body.append('upload', new Blob(['%PDF-test']), 'quote.pdf');
  const saved = await (await call(body)).json();
  assert.equal(saved.claims[0].loss, 'Fire');
  const file = '?file=' + saved.claims[0].files[0].id;
  assert.equal((await call(body)).status, 409);
  await db.exec(
    `UPDATE asset_share_links SET lead_details=jsonb_set(lead_details,'{assetLinkAccess}','"view-only"')`,
  );
  assert.equal((await call(form('clear', 2))).status, 403);
  await set('view-only');
  assert.equal((await (await call()).json()).claims[0].loss, 'Fire');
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
  await db.exec('UPDATE asset_share_links SET revoked_at=now()');
  assert.equal((await call(null, file)).status, 403);
  assert.equal((await call()).status, 403);
  assert.equal((await call(body)).status, 403);
});
