import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

function sectionBetween(source, start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);

  assert.notEqual(startIndex, -1, `Missing section marker: ${start}`);
  assert.notEqual(endIndex, -1, `Missing section marker: ${end}`);
  return source.slice(startIndex, endIndex);
}

test("signup uses the login frame and one unnumbered panel per step", async () => {
  const source = await read("app/auth/auth-client.tsx");
  const styles = await read("app/auth/page.module.css");
  assert.match(source, /type SignupStep = 1 \| 2 \| 3/);
  assert.match(source, /<div className=\{styles\.shell\} ref=\{signupFlowRef\}>/);
  assert.doesNotMatch(source, /signupShell|signupStepNumber|signupProgress/);
  assert.match(styles, /\.shell\s*\{[^}]*40rem/);
  assert.match(styles, /\.signupFieldGrid\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(styles, /\.signupFooter\s*\{[^}]*flex-direction: column/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none/);
  assertNoWebsiteReflow(styles);
});

test("signup renders one focused panel at a time", async () => {
  const source = await read("app/auth/auth-client.tsx");
  const workspaceStep = sectionBetween(
    source,
    "{signupStep === 1 ? (",
    "{signupStep === 2 ? (",
  );
  const detailsStep = sectionBetween(
    source,
    "{signupStep === 2 ? (",
    "{signupStep === 3 ? (",
  );
  const accountStep = sectionBetween(
    source,
    "{signupStep === 3 ? (",
    '<div className={styles.signupFooter}>',
  );

  assert.match(workspaceStep, /name="accountType"/);
  assert.match(workspaceStep, /name="accountSubtype"/);
  assert.match(workspaceStep, /directoryParticipation/);
  assert.doesNotMatch(workspaceStep, /name="email"|name="password"/);

  for (const field of [
    'name="name"',
    'name="phone"',
    'name="introducedByOption"',
    'name="province"',
    'name="townCity"',
  ]) {
    assert.match(detailsStep, new RegExp(field));
  }
  assert.doesNotMatch(detailsStep, /name="email"|name="password"/);

  assert.match(accountStep, /name="email"/);
  assert.match(accountStep, /name="password"/);
  assert.match(accountStep, /name="confirmPassword"/);
  assert.match(accountStep, /acceptTerms/);
  assert.match(source, /ariaLabel="What would you like to use atASSET for\?"/);
  assert.match(source, /ariaLabel=\{industryLabel\}/);
  assert.match(source, /ariaLabel="How did you hear about atASSET\?"/);
  assert.match(source, /ariaLabel="Province"/);
});

test("the submit guard advances early steps without creating an account", async () => {
  const source = await read("app/auth/auth-client.tsx");
  const earlyStepGuard = source.indexOf("if (signupStep < 3)");
  const signupRequest = source.indexOf('postAuth("/sign-up/email"');

  assert.ok(earlyStepGuard >= 0, "The early-step submit guard is missing");
  assert.ok(signupRequest > earlyStepGuard, "The signup request must follow the early-step guard");
  assert.match(
    source.slice(earlyStepGuard, signupRequest),
    /moveToSignupStep\(\(signupStep \+ 1\) as SignupStep\)[\s\S]*?return;/,
  );
  assert.match(source, /signupStep === 1[\s\S]*?<Link href="\/" className=\{styles\.secondaryButton\}>\s*Cancel/);
  assert.match(source, /signupStep - 1/);
  assert.match(source, /signupStep < 3\s*\? "Next"\s*: "Create my account"/);
  assert.match(source, /signupPanelRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(source, /signupFlowRef\.current\?\.scrollIntoView/);
  assert.match(source, /setSignupForm\(initialSignupState\);\s*setSignupStep\(1\);/);
  assert.match(
    source,
    /const nextMode = getModeFromHash\(window\.location\.hash\);[\s\S]*?nextMode === "signup"[\s\S]*?setSignupStep\(1\)/,
  );
});

test("the staged flow preserves signup account and activation rules", async () => {
  const source = await read("app/auth/auth-client.tsx");

  assert.match(source, /options=\{PUBLIC_SIGNUP_OPTIONS\}/);
  assert.match(source, /accountType: signupForm\.accountType,/);
  assert.doesNotMatch(source, /Create enquiry account/);
  assert.doesNotMatch(source, /Free workspace for valuation-backed adverts and your public showroom/);
  assert.match(source, /awaiting payment\/admin approval/);
});

