import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { toNextJsHandler } from 'better-auth/next-js';
import ts from 'typescript';

// Exercise the app's actual confirmation and session guards in front of Better Auth.
// Use only in-memory accounts and capture email links instead of delivering them.
function changeRoute(auth) {
  const source = readFileSync(new URL('../app/api/auth/[...all]/route.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  Function('exports', 'require', outputText)(exports, name => {
    if (name === 'better-auth/next-js') return { toNextJsHandler };
    if (name === '../../../../lib/auth') return { auth };
    return {};
  });
  return exports.POST;
}

const share = '/asset-share/' + 'f'.repeat(43) + '?open=1&asset=11111111-2222-3333-4444-555555555555';
for (const [plan, invite] of [['Free', share], ['Paid', '/pending-payment?returnTo=' + encodeURIComponent(share)]]) {
  test(`${plan} Business corrections require the original unverified signup and verify the new inbox before changing the login`,
    () => verifyCorrection(invite));
}

async function verifyCorrection(invite) {
  const baseURL = 'http://localhost:3000';
  const db = { user: [], account: [], session: [], verification: [] };
  const messages = [];
  const auth = betterAuth({
    baseURL, database: memoryAdapter(db), secret: 'synthetic-key-for-business-signup-tests-only',
    emailAndPassword: { enabled: true },
    emailVerification: {
      autoSignInAfterVerification: true, sendOnSignUp: false,
      sendVerificationEmail: async ({user, url}) => messages.push({to: user.email, url}),
    },
    user: { changeEmail: {
      enabled: true, updateEmailWithoutVerification: false,
      sendChangeEmailConfirmation: async ({user, url}) => messages.push({to: user.email, url}),
    } },
  });
  const change = changeRoute(auth);
  const post = (path, body, cookie = '') => {
    const request = new Request(baseURL + '/api/auth/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', origin: baseURL, cookie },
      body: JSON.stringify(body),
    });
    return path === 'change-email' ? change(request) : auth.handler(request);
  };
  const email = 'original@example.test';
  const signup = { email, name: 'Business user', password: 'example-password' };
  const first = await post('sign-up/email', signup);
  const cookie = first.headers.getSetCookie()[0].split(';')[0];
  const {user} = await first.json();
  const session = () => auth.api.getSession({headers: new Headers({cookie})});
  assert.equal((await session()).user.id, user.id);
  assert.equal((await post('sign-up/email', signup)).status, 422);
  for (let i = 0; i < 2; i++) {
    assert.ok((await post('send-verification-email', {email, callbackURL: invite}, cookie)).ok);
    assert.equal(new URL(messages[i].url).searchParams.get('callbackURL'), invite);
  }
  const correction = {
    newEmail: 'correct@example.test', signupUserId: user.id, confirmation: 'CHANGE EMAIL',
    callbackURL: invite.replace(/[%&+]/g, encodeURIComponent),
  };
  assert.equal((await post('change-email', correction)).status, 403);
  assert.equal((await post('change-email', {...correction, signupUserId: 'other'}, cookie)).status, 403);
  assert.equal((await post('change-email', {...correction, confirmation: ''}, cookie)).status, 400);
  assert.equal(messages.length, 2);
  for (let i = 2; i < 4; i++) {
    assert.ok((await post('change-email', correction, cookie)).ok);
    assert.equal(messages[i].to, correction.newEmail);
    assert.equal(new URL(messages[i].url).searchParams.get('callbackURL'), invite);
    assert.equal((await session()).user.email, email);
  }
  const verified = await auth.handler(new Request(messages[3].url));
  assert.equal(verified.headers.get('location'), invite);
  const current = (await session()).user;
  assert.equal(current.emailVerified, true);
  assert.equal(current.email, correction.newEmail);
  assert.equal(current.id, user.id);
  assert.equal(db.user.length, 1);
  assert.equal((await post('change-email', correction, cookie)).status, 403);
  // The old link no longer verifies an account after the corrected inbox was confirmed.
  const old = await auth.handler(new Request(messages[0].url));
  assert.match(old.headers.get('location'), /error=USER_NOT_FOUND/);
}
