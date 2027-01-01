import * as path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import load from './helpers/load-ts.cjs';

const key = 'owner-band-1-monthly';
const owner = {
  ownerQuickSignup: true, accountType: 'owner', name: 'Owner', email: 'owner@example.test',
  signupPlan: 'paid', planKey: key, legalVersion:'2027-01-01', acceptedTerms: true, billingAccepted: true, billingPlanVersion: 1,
};

function signupHandler(billing, create) {
  const workspace = load('lib/signup-workspace-context.ts');
  const { POST } = load('app/api/auth/[...all]/route.ts', {
    '../../../../lib/billing': billing,
    '../../../../lib/auth': {},
    '../../../../lib/signup-workspace-context': workspace,
    'better-auth/next-js': { toNextJsHandler: () => ({ POST: async () => {
      await create(workspace.readSignupWorkspaceField);
      return Response.json({ ok: true });
    } }) },
  });
  return fields => POST(new Request('https://example.test/api/auth/sign-up/email', {
    method: 'POST', body: JSON.stringify(fields), headers: { 'Content-Type': 'application/json' },
  }));
}

test('quick Owner signup checks the plan, terms and service choices before authentication', async () => {
  const created = [];
  const post = signupHandler({
    BillingError: class extends Error {},
    validateSignupBilling: async () => ({ plan: { key } }),
    signupTerms: async () => ({ version: 3, trial_days: 21 }),
  }, read => created.push([read('accountAccess'), read('accountSubtype'), read('billingSignup'), read('signupTerms')]));
  const trial = { ownerQuickSignup: true, name: 'Owner', accountType: 'owner', legalVersion:'2027-01-01', acceptedTerms: true, signupPlan: 'free', termsVersion: 3 };
  for (const invalid of [
    { ...trial, legalVersion:'outdated' }, { ...trial, acceptedTerms: false }, { ...trial, name: ' ' }, { ...trial, termsVersion: 2 },
    { ...trial, ownerEstimate: key + '.assisted.2.none' }, { ...trial, accountType: 'business' },
    { ...owner, accountSubtype: 'equipment-middleman' }, { ...owner, planKey: 'owner' },
    { ...owner, planKey: 'owner-enterprise' }, { ...owner, ownerEstimate: 'owner-band-1-annual.visit.2.none' },
    { ...owner, ownerEstimate: key + '.assisted.3.none' }, { ...owner, ownerEstimate: key + '.self.5.host' },
    { ...owner, ownerEstimate: 'business-standard-monthly.self.2.none' }, { ...owner, ownerEstimate: { admin: 2 } },
  ]) assert.equal((await post(invalid)).status, 400, JSON.stringify(invalid));
  assert.equal(created.length, 0);
  assert.equal((await post({ ...trial, billingSignup: { plan: { key } } })).status, 200);
  assert.deepEqual(created[0], ['trial', 'other-owner', null, { version: 3, trial_days: 21 }]);
  assert.equal((await post({ ...owner, ownerEstimate: key + '.self.self.none' })).status, 200);
  assert.deepEqual(created[1], ['desktop', 'other-owner', { plan: { key } }, null]);
});

async function createSignupFixture(t) {
  const pg = new PGlite();
  t.after(() => pg.close());
  const { BILLING_SCHEMA_SQL } = load('lib/billing-schema.ts');
  const query = async (sql, params) => {
    if (sql === BILLING_SCHEMA_SQL) return pg.exec(sql);
    if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
    const result = await pg.query(sql, params);
    return { ...result, rowCount: result.affectedRows || result.rows.length };
  };
  const db = { query, connect: async () => ({ query, release() {} }) };
  const deps = { 'node:path': path, './db': { getDb: () => db } };
  const billing = load('lib/billing.ts', deps);
  const help = load('lib/owner-signup-support.ts', { ...deps, './billing': billing });
  await pg.exec(`
    create table "user"(id text primary key, name text, email text, "emailVerified" boolean default false);
    create table account_profiles(user_id text primary key, marketplace_email text);
    insert into "user" values ('one', 'Owner', 'owner@example.test', false), ('two','Other','two@example.test',true);
  `);
  await billing.ensureBillingSchema();
  await billing.setGlobalBillingHold({ held: false, version: 1 }, 'admin');
  const post = signupHandler(billing, read => billing.queueSignupInvoice('one', read('billingSignup')));
  return { pg, billing, help, query, post };
}

test('a paid Owner signup creates only a software draft and a verified, independently actionable request', async t => {
  const { pg, billing, help, query, post } = await createSignupFixture(t);
  const request = { ...owner, billingEmail: 'accounts@example.test', ownerEstimate: key + '.assisted.2.none',
    amountCents: 1, billingSignup: { manualInvoice: false, plan: { amountCents: 1 } } };
  assert.equal((await post({ ...request, billingPlanVersion: 0 })).status, 400);
  const result = await post(request);
  assert.equal(result.status, 200, await result.text());
  assert.deepEqual(await help.listSignupHelpRequests('owner'), []);
  await pg.exec('update "user" set "emailVerified"=true');
  await billing.processSignupInvoices();
  await billing.processSignupInvoices();
  const { rows } = await query('select status,total_cents,customer from aim4price_billing_invoices');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'draft');
  assert.equal(Number(rows[0].total_cents), 9900);
  assert.equal(rows[0].customer.email, 'accounts@example.test');
  assert.equal((await query('select * from aim4price_billing_mail')).rows.length, 0);
  assert.equal((await query('select * from aim4price_billing_agreements')).rows.length, 0);
  assert.equal(await help.pendingOwnerInvoice('two'), null);
  assert.deepEqual(await help.pendingOwnerInvoice('one'), { pendingHelp: true, stage: 'preparing' });
  const [task] = await help.listSignupHelpRequests('owner');
  assert.equal(task.email, 'owner@example.test');
  assert.deepEqual(task.services.map(s => s.price), ['R250/hour', 'R399/month']);
  await help.markSignupContacted('owner', 'one', 'admin');
  await help.markSignupContacted('owner', 'one', 'another-admin');
  assert.deepEqual(await help.listSignupHelpRequests('owner'), []);
  assert.deepEqual(await help.pendingOwnerInvoice('one'), { pendingHelp: false, stage: 'preparing' });
  const job = (await query('select quote from aim4price_billing_signup_jobs')).rows[0];
  assert.equal(job.quote.ownerContactedBy, 'admin');
  assert.equal(job.quote.ownerEstimate, request.ownerEstimate);
  assert.deepEqual((await query('select status,total_cents,customer from aim4price_billing_invoices')).rows, rows);
  await billing.setGlobalBillingHold({ held: true, version: 2 }, 'admin');
  await billing.queueSignupInvoice('two', { ...job.quote, ownerEstimate: key + '.visit.custom.none', ownerContactedAt: undefined });
  await billing.processSignupInvoices();
  assert.equal((await help.pendingOwnerInvoice('two')).stage, 'review');
  assert.deepEqual((await help.listSignupHelpRequests('owner'))[0].services.map(s => s.price), ['R450/hour + R7.50/km', 'Custom quote']);
  assert.equal((await query('select * from aim4price_billing_invoices')).rows.length, 1);
  await billing.setGlobalBillingHold({ held: false, version: 3 }, 'admin');
  assert.equal((await help.pendingOwnerInvoice('two')).stage, 'review');
  await pg.exec("update aim4price_billing_invoices set status='issued',number='DEMO-1'");
  assert.equal((await help.pendingOwnerInvoice('one')).stage, 'issued');
});

test('verified Business requests preserve hosting scope and cannot add charges or be closed as Owner help', async t => {
  const { pg, billing, help, query, post } = await createSignupFixture(t);
  const planKey = 'business-standard-monthly';
  const request = {
    signupPlan: 'paid', planKey, legalVersion: owner.legalVersion, acceptedTerms: true,
    accountType: 'business', accountSubtype: 'machinery-dealer', businessName: 'Test business',
    billingAccepted: true, billingPlanVersion: 1, billingName: 'Test business',
    billingAddress: 'George', billingEmail: 'accounts@example.test',
    businessEstimate: planKey + '.assisted.5.host-3',
  };
  for (const invalid of [
    { signupPlan: 'free' }, { ownerEstimate: key + '.self.self.none' },
    { businessEstimate: key + '.self.self.none' }, { businessEstimate: planKey + '.self.self.host-5' },
    { businessEstimate: 'business-standard-annual.assisted.5.host-3' },
  ]) assert.equal((await post({ ...request, ...invalid })).status, 400);
  const result = await post(request);
  assert.equal(result.status, 200, await result.text());
  assert.deepEqual(await help.listSignupHelpRequests('business'), []);
  await pg.exec('update "user" set "emailVerified"=true');
  await billing.processSignupInvoices();
  assert.deepEqual(await help.listSignupHelpRequests('owner'), []);
  await help.markSignupContacted('owner', 'one', 'admin');
  const [task] = await help.listSignupHelpRequests('business');
  assert.equal(task.email, 'owner@example.test');
  assert.equal(task.code, request.businessEstimate);
  assert.deepEqual(task.services.map(service => service.price), ['R899/month', 'Separate quote', 'R250/hour']);
  assert.match(task.services[1].label, /101–300 assets/);
  await help.markSignupContacted('business', 'one', 'admin');
  assert.deepEqual(await help.listSignupHelpRequests('business'), []);
  assert.equal((await query('select last_error from aim4price_billing_signup_jobs')).rows[0].last_error, null);
  const invoices = await query('select total_cents from aim4price_billing_invoices');
  assert.deepEqual(invoices.rows.map(row => Number(row.total_cents)), [19900]);
});
