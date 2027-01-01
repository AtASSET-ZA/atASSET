import { assertNoWebsiteReflow, websiteCanvas } from './helpers/site-layout-audit.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const auth = await read('app/auth/auth-client.tsx');
const business = await read('app/business/join/business-signup.tsx');

test('public account choice and direct Business invitations share the Owner signup layout', async () => {
  assert.match(auth, /name="accountType"[\s\S]*?options=\{PUBLIC_SIGNUP_OPTIONS\}/);
  assert.match(auth, /businessSignup \|\| account === 'business'[\s\S]*?<BusinessSignup/);
  assert.match(auth, /account === 'owner'[\s\S]*?<OwnerSignup/);
  assert.match(await read('app/business/join/page.tsx'), /<BusinessSignup /);
  for (const source of [business, await read('app/auth/owner-signup.tsx')]) {
    assert.match(source, /<PackageSignup\b/);
    assert.match(source, /<JourneyNavigation\b/);
  }
  assert.match(business, /<BusinessSummary plan=\{plan\} estimate=\{estimate\}/);
  assert.match(await read('app/auth/owner-signup.module.css'), /\.panel\s*\{[^}]*grid-template-columns:\s*minmax\([^)]+\) minmax\(/);
});

test('Business signup stays on the canonical website canvas in both orientations', async () => {
  for (const path of ['/auth', '/business/join']) assert.equal(websiteCanvas.isNativeWorkspace(path), false);
  assert.equal(websiteCanvas.shouldSuggestWebsiteLandscape(390, 844, true), true);
  assert.equal(websiteCanvas.shouldSuggestWebsiteLandscape(844, 390, true), false);
  for (const name of ['page', 'owner-signup', 'business-signup', 'business-verification']) {
    const file = 'app/auth/' + name + '.module.css';
    assertNoWebsiteReflow(await read(file), file);
  }
});

test('Business details precede credentials and only paid packages show invoice fields', () => {
  const panels = business.match(/\{step === 1 \? <>([\s\S]*?)<\/> : <>([\s\S]*?)<\/fieldset>/);
  assert.ok(panels, 'Expected a single active panel for each step');
  const fields = source => Array.from(source.matchAll(/\bname="([^"]+)"/g), match => match[1]);
  assert.deepEqual(fields(panels[1]), ['businessName', 'accountSubtype', 'name', 'phone']);
  assert.deepEqual(fields(panels[2]), ['email', 'password', 'billingAddress', 'billingAccepted', 'terms']);
  const paid = panels[2].match(/\{plan && <>([\s\S]*?)<\/>\}/);
  assert.ok(paid, 'Only paid accounts require billing information');
  assert.deepEqual(fields(paid[1]), ['billingAddress', 'billingAccepted']);
  assert.match(panels[2], /name="terms" required/);
  assert.match(panels[2], /autoComplete="new-password" minLength=\{8\}/);
  assert.match(panels[2], /'Hide password' : 'Show password'/);
  assert.match(business, /Step \{step\} of 2/);
  assert.doesNotMatch(business, /confirmPassword|name="province"|name="townCity"|name="introducedByOption"/);
});

test('step navigation preserves form state and changing the software offer resets invoice consent', () => {
  assert.match(business, /if \(step === 1\) \{\s*goToAccount\(\);\s*return;\s*\}[\s\S]*?postAuth\('\/sign-up\/email'/);
  assert.match(business, /destination="your business" onBack=\{backToBusiness\}/);
  assert.match(business, /title.current\?\.focus\(/);
  assert.match(business, /shell.current\?\.scrollIntoView/);
  assert.match(business, /if \(nextOffer !== offer\) \{\s*setAccepted\(false\)/);
  assert.deepEqual(Array.from(business.matchAll(/url\.searchParams\.set\('([^']+)'/g), match => match[1]), ['offer', 'estimate']);
  assert.match(auth, /function resetAccount\(\)[\s\S]*?setAccount\(''\)[\s\S]*?setOffer\(null\)[\s\S]*?setEstimate\(undefined\)/);
});

test('invitation destinations and activation remain separate from account creation', async () => {
  assert.match(business, /target = sharedEnquiryReturnTo\(returnTo\)/);
  assert.match(business, /target === '\/team'/);
  assert.match(business, /accountType: 'business', accountSubtype: team \? 'contributor' : industry/);
  assert.match(business, /signupPlan: 'free', accountAccess: 'free'/);
  assert.match(business, /signupPlan: 'paid', accountAccess: 'desktop', planKey: plan.key, billingPlanVersion: plan.version/);
  assert.match(business, /paid \? '\/pending-payment'[\s\S]*?encodeURIComponent\(target\)[\s\S]*?target \|\| '\/business'/);
  assert.match(business, /update\('password', ''\)[\s\S]*?postAuth\('\/send-verification-email'[\s\S]*?setCreated\(/);
  const verification = await read('app/auth/business-verification.tsx');
  assert.match(verification, /\/api\/auth\/send-verification-email/);
  assert.doesNotMatch(verification, /\/sign-up\/email/);
});
