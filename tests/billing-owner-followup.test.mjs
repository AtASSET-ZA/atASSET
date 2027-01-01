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
    accountType: 'business', accountSubtype: 'machinery-dealer', phone: '0821234567', businessName: 'Test business',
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

test('Paid Business sends invoices to accounts and one activation notice to the sign-in address', async t => {
  const { pg, billing, query, post } = await createSignupFixture(t);
  await pg.exec(`
    alter table account_profiles add column account_type text default 'dealer',
      add column account_status text default 'pending_payment', add column account_subtype text,
      add column display_name text, add column phone text, add column introduced_by_option text, add column created_at timestamptz,
      add column updated_at timestamptz, add column owner_trial_requested boolean default false,
      add column suspension_reason text, add column billing_suspension_invoice_id uuid;
    insert into account_profiles (user_id) values ('one'),('two');
  `);
  const db = { query, connect: async () => ({ query, release() {} }) };
  const deps = { './db': { getDb: () => db }, './billing': billing };
  const admin = load('lib/admin-users.ts', {
    ...deps, './account-profile': { ensureAccountProfileColumns: async () => {} },
    './account-deletion': {}, './admin-storage-usage': {},
  });
  const preferences = load('lib/billing-preferences.ts', deps);
  const sent = [];
  const mail = load('lib/billing-mail.ts', {
    ...deps, './report-pdf': {}, './billing-email-template': {},
    './email': { getSiteOrigin: () => 'https://example.test', sendAim4priceEmail: async item => sent.push(item) },
  });
  const planKey = 'business-standard-annual';
  const request = {
    signupPlan: 'paid', planKey, legalVersion: owner.legalVersion, acceptedTerms: true,
    accountType: 'business', accountSubtype: 'machinery-dealer', phone: '0821234567', businessName: 'Test Company',
    email: 'owner@example.test', billingAccepted: true, billingPlanVersion: 1, billingName: 'Company',
    billingAddress: 'George', billingEmail: 'accounts@example.test', manualInvoice: false,
    businessEstimate: planKey + '.assisted.5.host-2',
  };
  assert.equal((await post({ ...request, billingAddress: '' })).status, 400);
  assert.equal((await post({ ...request, billingEmail: 'invalid' })).status, 400);
  assert.equal((await post({ ...request, billingAddress: '', ownerQuickSignup: true })).status, 400);
  assert.equal((await post(request)).status, 200);
  await billing.processSignupInvoices();
  const pending = await billing.pendingBusinessSignup('one');
  assert.equal(pending.hasInvoices, false);
  assert.equal(pending.estimate, request.businessEstimate);
  assert.equal(pending.plan.amountCents, 199900);
  assert.equal(await billing.pendingBusinessSignup('two'), null);
  assert.equal((await preferences.getBillingEmailPreference('one')).billingEmail, request.billingEmail);
  const [draft] = (await billing.listBillingInvoices('one', true)).invoices;
  assert.equal(draft.status, 'draft');
  assert.equal(draft.totalCents, 199900);
  assert.equal(draft.lines.length, 1);
  await billing.actOnBillingInvoice(draft.id, { action:'issue', version:1 }, 'admin');
  assert.equal((await billing.pendingBusinessSignup('one')).hasInvoices, true);
  const payment = { action:'payment', paymentId:'721da623-3b27-416f-af69-d17efbe72902', amountCents:199900,
                    reference:'Test payment', paymentDate:'2026-01-01' };
  await billing.actOnBillingInvoice(draft.id, payment, 'admin');
  await billing.actOnBillingInvoice(draft.id, payment, 'admin');
  await admin.setAdminUserAccountStatus('one', 'active');
  await mail.dispatchSubscriptionMail();
  assert.equal(sent.length, 0, 'Activation cannot go to a mistyped, unverified account email');
  await query(`update aim4price_subscription_mail set created_at=now()-interval '1 day',
    next_attempt_at=now()-interval '1 day' where user_id='one'`);
  await query(`update "user" set email='corrected@example.test', "emailVerified"=true where id='one'`);
  await billing.confirmBusinessSignupEmail('one');
  assert.equal((await preferences.getBillingEmailPreference('one')).billingEmail, request.billingEmail);
  assert.equal((await billing.getBillingWorkspace('one')).customer.email, request.billingEmail);
  await mail.dispatchSubscriptionMail();
  await mail.dispatchSubscriptionMail();
  assert.equal(await billing.getBillingAgreement('one'), null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'corrected@example.test');
  assert.match(sent[0].text, /Payment received in full.*auth#login/);
  assert.match(sent[0].subject, /Business account is active/);
  assert.ok(!sent[0].html.includes(request.billingEmail));

  // A separate admin approval under a global hold must not issue or schedule invoices.
  await billing.setGlobalBillingHold({ held: true, version:2 }, 'admin');
  const second = await billing.validateSignupBilling({ ...request, accountAccess:'desktop', email:'two@example.test' });
  await billing.queueSignupInvoice('two', second);
  assert.equal((await billing.pendingBusinessSignup('two')).held, true);
  await admin.setAdminUserAccountStatus('two', 'active');
  await admin.setAdminUserAccountStatus('two', 'active');
  await admin.setAdminUserAccountStatus('two', 'suspended');
  await mail.dispatchSubscriptionMail();
  assert.equal(sent.length, 1, 'Never promise access to a suspended account');
  await admin.setAdminUserAccountStatus('two', 'active');
  await query("update aim4price_subscription_mail set next_attempt_at=now() where user_id='two'");
  await mail.dispatchSubscriptionMail();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].to, 'two@example.test');
  assert.ok(!sent[1].text.includes('Payment received'));
  assert.equal((await billing.listBillingInvoices('two', true)).total, 0);
  assert.equal(await billing.getBillingAgreement('two'), null);

  // A suspension after full payment but before delivery suppresses only the activation wording.
  await billing.setGlobalBillingHold({ held: false, version:3 }, 'admin');
  await pg.exec(`
    insert into "user" values ('three', 'Third', 'third@example.test', true);
    insert into account_profiles (user_id) values ('three');
  `);
  const third = await billing.validateSignupBilling({ ...request, accountAccess:'desktop', email:'third@example.test' });
  await billing.queueSignupInvoice('three', third);
  await billing.processSignupInvoices();
  const [thirdDraft] = (await billing.listBillingInvoices('three', true)).invoices;
  await billing.actOnBillingInvoice(thirdDraft.id, { action:'issue', version:1 }, 'admin');
  await billing.actOnBillingInvoice(thirdDraft.id, { ...payment, paymentId:'721da623-3b27-416f-af69-d17efbe72903' }, 'admin');
  await admin.setAdminUserAccountStatus('three', 'suspended');
  await mail.dispatchSubscriptionMail();
  await mail.dispatchSubscriptionMail();
  assert.equal(sent.length, 3);
  assert.equal(sent[2].to, 'third@example.test');
  assert.equal(sent[2].subject, 'atASSET payment received');
  assert.match(sent[2].text, /Payment received in full for invoice A4P-/);
  assert.doesNotMatch(sent[2].text + sent[2].html, /active|sign in|auth#login|Shared Assets/i);
});

test('Held Paid Business signup supplies manual draft defaults until a billing profile exists', async t => {
  const { billing, query, post } = await createSignupFixture(t);
  await billing.setGlobalBillingHold({ held: true, version: 2 }, 'admin');
  const request = {
    signupPlan: 'paid', planKey: 'business-standard-monthly', legalVersion: owner.legalVersion, acceptedTerms: true,
    accountType: 'business', accountSubtype: 'machinery-dealer', phone: '0821234567', businessName: 'Test Company',
    email: 'owner@example.test', billingAccepted: true, billingPlanVersion: 1, billingName: 'Invoice Company',
    billingAddress: '12 Example Street, George', billingEmail: 'accounts@example.test',
  };
  assert.equal((await post(request)).status, 200);
  await billing.setGlobalBillingHold({ held: false, version: 3 }, 'admin');
  await billing.processSignupInvoices();
  const workspace = await billing.getBillingWorkspace('one');
  assert.equal(workspace.accountCustomer.email, request.email);
  assert.equal(workspace.customer.name, request.billingName);
  assert.equal(workspace.customer.email, request.billingEmail);
  assert.equal(workspace.customer.address, request.billingAddress);
  assert.equal(workspace.interval, 'monthly');
  assert.equal(workspace.amountCents, 19900);
  assert.equal(workspace.nextBillingDate, null);
  assert.equal(workspace.agreement, null);
  assert.equal((await query("select 1 from aim4price_billing_invoices where user_id='one'")).rowCount, 0);
  assert.equal((await billing.getBillingWorkspace('two')).customer.email, 'two@example.test');

  const updated = { name: 'Updated Company', email: 'updated@example.test', address: 'Updated address' };
  await query(`insert into aim4price_billing_profiles(user_id,customer,interval,amount_cents)
    values ('one', $1, 'annual', 199900)`, [JSON.stringify(updated)]);
  const saved = await billing.getBillingWorkspace('one');
  assert.equal(saved.customer.email, updated.email);
  assert.equal(saved.customer.address, updated.address);
  assert.equal(saved.interval, 'annual');
  assert.equal(saved.amountCents, 199900);
});

test('verified Paid Business correction follows the default email on held and untouched signup drafts only', async t => {
  const { pg, billing, query } = await createSignupFixture(t);
  await pg.exec(`
    alter table account_profiles add column account_type text default 'dealer',
      add column account_status text default 'pending_payment', add column phone text;
    insert into account_profiles(user_id) values ('one'), ('two');
    update "user" set "emailVerified"=false;
  `);
  const quote = email => billing.validateSignupBilling({
    accountType: 'business', accountAccess: 'desktop', signupPlan: 'paid', planKey: 'business-standard-monthly',
    billingAccepted: true, billingPlanVersion: 1, billingName: 'Company', billingAddress: 'George', billingEmail: email, email,
  });
  const original = 'owner@example.test';
  const corrected = 'corrected@example.test';
  const draftEmail = async () => (await billing.listBillingInvoices('one', true)).invoices[0].customer.email;
  await billing.queueSignupInvoice('one', await quote(original));
  await billing.processSignupInvoices();
  await query('update "user" set email=$1 where id=$2', [corrected, 'one']);
  await billing.confirmBusinessSignupEmail('one');
  assert.equal(await draftEmail(), original);
  await query(`update "user" set "emailVerified"=true where id='one'`);
  await billing.confirmBusinessSignupEmail('one');
  assert.equal(await draftEmail(), corrected);
  assert.equal((await billing.getBillingWorkspace('one')).customer.email, corrected);
  assert.equal((await query('select * from aim4price_billing_mail')).rowCount, 0);

  await billing.setGlobalBillingHold({ held: true, version: 2 }, 'admin');
  await billing.queueSignupInvoice('two', await quote('two@example.test'));
  await query(`update "user" set "emailVerified"=true, email='other@example.test' where id='two'`);
  await billing.confirmBusinessSignupEmail('two');
  assert.equal((await billing.getBillingWorkspace('two')).customer.email, 'other@example.test');
  assert.equal((await billing.listBillingInvoices('two', true)).total, 0);

  // Later profile changes on an active account are not signup corrections.
  await query("update account_profiles set account_status='active' where user_id='one'");
  await query(`update "user" set email='later@example.test' where id='one'`);
  await billing.confirmBusinessSignupEmail('one');
  assert.equal(await draftEmail(), corrected);
});
