import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';
import load from './helpers/load-ts.cjs';

test('Paid Business pending page keeps signup details private and resumes only valid routes after activation', async () => {
  const source = readFileSync(new URL('../app/pending-payment/page.tsx', import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  let session = null;
  let signup = { plan: { key: 'business-standard-monthly' }, held: true, hasInvoices: false };
  const lookups = [];
  const profile = { accountType: 'dealer', accountStatus: 'pending_payment', businessName: 'Example Ltd' };
  const deps = {
    'react/jsx-runtime': jsxRuntime,
    'next/navigation': { redirect(url) { throw Error(url); } },
    '../../lib/auth-session': { getAnyServerSession: async () => session },
    '../../lib/account-access': { getAccountAccess: async () => ({
      status: profile.accountStatus, isActive: profile.accountStatus === 'active',
    }) },
    '../../lib/account-profile': { getAccountProfile: async () => profile },
    '../../lib/sharing-foundation': { sharingPlan: async () => profile.accountType === 'business' ? 'free' : 'desktop' },
    '../../lib/billing': { pendingBusinessSignup: async id => { lookups.push(id); return signup; } },
    '../../lib/billing-preferences': { getBillingEmailPreference: async id => {
      lookups.push(id);
      return { accountEmail: 'login@example.test', billingEmail: 'billing@example.test' };
    } },
    '../../lib/billing-suspension': { getBillingSuspension: async () => null },
    '../../lib/owner-signup-support': {},
    '../../lib/external-share-permissions': load('lib/external-share-permissions.ts'),
    '../../lib/middleman-account': load('lib/middleman-account.ts'),
    './BusinessPending': { default: 'business-pending' },
    './PendingAccessClient': { default: 'pending-access' },
  };
  const exports = {};
  Function('exports', 'require', outputText)(exports, name => deps[name]);
  const view = (returnTo, verification) => exports.default({ searchParams: { userId: 'other', returnTo, verification } });
  const share = '/asset-share/' + 'a'.repeat(43) + '?open=1&asset=11111111-2222-3333-4444-555555555555';
  const query = '?returnTo=' + encodeURIComponent(share);
  await assert.rejects(view(share), { message: '/auth' + query + '#login' });
  await assert.rejects(view('//outside.test'), { message: '/auth#login' });
  assert.deepEqual(lookups, []);

  session = { user: { id: 'mine', email: 'login@example.test', emailVerified: false } };
  const pending = await view(share, 'failed');
  assert.equal(pending.type, 'business-pending');
  assert.equal(pending.props.userId, 'mine');
  assert.equal(pending.props.returnTo, share);
  assert.equal(pending.props.verified, false);
  assert.equal(pending.props.verificationFailed, true);
  assert.equal(pending.props.invoiceEmail, 'billing@example.test');
  assert.deepEqual(lookups, ['mine', 'mine']);
  const paidSignup = signup;
  signup = null;
  assert.equal((await view()).type, 'pending-access');
  assert.deepEqual(lookups, ['mine', 'mine', 'mine']);

  profile.accountStatus = 'suspended';
  assert.equal((await view()).props.isSuspended, true);
  profile.accountStatus = 'active';
  await assert.rejects(view(share), { message: share });
  lookups.length = 0;
  signup = paidSignup;
  const earlyActivation = await view('//outside.test');
  assert.equal(earlyActivation.type, 'business-pending');
  assert.equal(earlyActivation.props.returnTo, null);
  assert.equal(earlyActivation.props.verified, false);
  assert.deepEqual(lookups, ['mine', 'mine']);
  lookups.length = 0;
  session.user.emailVerified = true;
  await assert.rejects(view(share), { message: share });
  await assert.rejects(view('https://outside.test'), { message: '/leads' });
  profile.accountSubtype = 'equipment-middleman';
  await assert.rejects(view(), { message: '/my-showroom' });
  profile.accountType = 'owner';
  await assert.rejects(view(), { message: '/asset-register' });
  profile.accountType = 'business';
  await assert.rejects(view(), { message: '/upgrade-account' });
  assert.deepEqual(lookups, []);
});
