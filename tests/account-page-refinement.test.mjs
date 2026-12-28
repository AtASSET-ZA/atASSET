import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from "node:assert/strict";
import { readFile } from './helpers/light-theme-source.mjs';
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("account overview stays compact without redundant update metadata", async () => {
  const source = await read("app/account/account-client.tsx");

  const overview = source.slice(source.indexOf('id="account-overview-title"'), source.indexOf('id="quick-actions-title"'));
  assert.equal((overview.match(/styles\.metricTile\b/g) ?? []).length, 4);
  assert.match(overview, /Account type[\s\S]*Assets in register[\s\S]*assetCount[\s\S]*Profile progress[\s\S]*completionPercentage/);
  assert.match(overview, /openActionModal\("storage"\)[\s\S]*Storage used[\s\S]*storageUsage\?\.total \?\? "Unavailable"[\s\S]*ShareAim4priceButton/);
  const storageButton = overview.split('openActionModal("storage")')[1].split('</button>')[0];
  assert.match(storageButton, /aria-haspopup="dialog"/);
  assert.doesNotMatch(storageButton, /QuickActionIcon|<svg|<img/);
  assert.doesNotMatch(overview, /Contact number|QR PIN status|metricChevron|30\.88 MB|>24</);
  const storageDialog = source.slice(source.indexOf('{activeAccountModal === "storage"'), source.indexOf('{activeAccountModal === "invoices" ||'));
  assert.match(storageDialog, /role="dialog" aria-modal="true" aria-labelledby="storage-title"/);
  assert.match(storageDialog, /storageUsage\.photos[\s\S]*storageUsage\.documents[\s\S]*storageUsage\.other[\s\S]*storageUsage\.total/);
  assert.match(storageDialog, /temporarily unavailable/);
  assert.doesNotMatch(source, /styles\.overviewUpdated|updatedLabel|Last updated/);
  assert.doesNotMatch(source, /function formatDate/);
  assert.match(source, /role="progressbar"/);
  assert.match(source, /aria-valuenow=\{completionPercentage\}/);
});

test("overview tiles share the Quick actions heading and value typography", async () => {
  const styles = await read("app/account/page.module.css");
  assert.match(styles, /\.overviewCard \.metricTile > span:first-child,\s*\.quickActionGroupHeader h3 \{[^}]*text-transform: none;/);
  assert.match(styles, /\.overviewCard \.metricTile > strong,\s*\.quickActionGroup \.quickActionButton strong,[^{]*\{[^}]*font-size:[^}]*font-weight:/);
});

test("quick actions keep their button treatment while gaining clear groups", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.match(source, /className=\{styles\.quickActionGroups\}/);
  assert.match(source, /Assets &amp; activity/);
  assert.match(source, /Access &amp; connections/);
  assert.match(source, /Marketplace &amp; visibility/);
  assert.match(source, /Account &amp; billing/);
  assert.doesNotMatch(source, /Manage asset registers/);
  assert.match(source, /href="\/account\/team-access"/);
  assert.doesNotMatch(source, /openOwnerAppAccessPage/);
  assert.match(source, /Marketplace contact details/);
  assert.match(source, /<strong>Multiple users<\/strong>/);
  assert.doesNotMatch(source, /<strong>(?:Field Manager|Owner App) access<\/strong>/);
  assert.match(source, /<strong>Marketplace contact<\/strong>/);
  assert.match(source, /Discovery settings/);
  assert.doesNotMatch(source, /Profile, registers and secure asset access/);
  assert.doesNotMatch(source, /People, marketplace and Discovery settings/);

  const quickActionsStart = source.indexOf("styles.quickActionsCard");
  const securityStart = source.indexOf("styles.securityCard", quickActionsStart);
  const quickActionsMarkup = source.slice(quickActionsStart, securityStart);

  assert.equal((quickActionsMarkup.match(/className=\{styles\.quickActionGroup\}/g) ?? []).length, 4);
  assert.match(quickActionsMarkup, /Quick actions[\s\S]*Disposed assets[\s\S]*Claim or send an asset[\s\S]*Notifications/);
  assert.doesNotMatch(quickActionsMarkup, /Delete account/);
  assert.doesNotMatch(quickActionsMarkup, /quickActionChevron\} aria-hidden="true"/);
  assert.doesNotMatch(source, /styles\.quickActionChevron/);
});

test("password controls are compact on the dashboard and edit inside a modal", async () => {
  const [source, styles] = await Promise.all([
    read("app/account/account-client.tsx"),
    read("app/account/page.module.css"),
  ]);

  assert.match(source, /\| "password"/);
  assert.match(source, /openActionModal\("password"\)/);
  assert.match(source, /className=\{styles\.securityActionsGrid\}/);
  assert.match(source, /activeAccountModal === "password"/);
  assert.match(
    source,
    /activeAccountModal === "password"[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"[\s\S]*?onSubmit=\{handlePasswordChangeSubmit\}/,
  );
  const passwordDialog = source.slice(source.indexOf('{activeAccountModal === "password" ?'), source.indexOf('{activeAccountModal === "email" &&'));
  assert.equal((passwordDialog.match(/<SecretField kind="password"/g) ?? []).length, 2);
  assert.match(source, /autoComplete="new-password"/);
  assert.match(passwordDialog, /styles\.secretFooter[\s\S]*Email a reset link[\s\S]*styles\.secretActions[\s\S]*"Send code"/);
  assert.doesNotMatch(passwordDialog, /current-password|Secure every signed-in device/i);
  assert.match(passwordDialog, /autoComplete="one-time-code"/);
  assert.match(source, /className=\{`\$\{styles\.modalInlineNotice\}/);
  assert.equal(
    (source.match(/<ModalInlineNotice notice=\{actionModalNotice\} \/>/g) ?? [])
      .length,
    5,
  );
  assert.match(source, /window\.location\.replace\("\/auth\?passwordReset=complete#login"\)/);
  const securityStart = source.indexOf("styles.securityCard");
  const dangerStart = source.indexOf("styles.accountDeleteCard", securityStart);
  const securityMarkup = source.slice(securityStart, dangerStart);
  assert.match(securityMarkup, /Manage password[\s\S]*Manage general QR PIN/);
  assert.match(source, /<h2 id="scan-pin-modal-title">Manage general QR PIN<\/h2>/);
  assert.match(source, /aria-describedby="scan-pin-modal-description"/);
  assert.match(source, /through their QR codes, including assets with their own PIN/);
  assert.doesNotMatch(securityMarkup, /<small>|handleSignOut/);
  assert.doesNotMatch(securityMarkup, />Use your current password</);
  assert.doesNotMatch(
    securityMarkup,
    /\{profile\?\.email \|\| "Your account email"\}/,
  );
  assert.match(styles, /\.securityActionCard \{[^}]*min-height: 4rem;/);
  assert.match(
    styles,
    /\.securityActionCard \{[^}]*grid-template-columns: auto minmax\(0, 1fr\);/,
  );
  assert.doesNotMatch(styles, /\.securityActionCopy small/);
});

test("dangerous account removal sits in its own guarded bottom section", async () => {
  const [source, styles] = await Promise.all([
    read("app/account/account-client.tsx"),
    read("app/account/page.module.css"),
  ]);

  assert.match(source, /className=\{styles\.accountDeleteCard\}/);
  assert.doesNotMatch(source, /styles\.dangerZoneEyebrow|>Danger zone<\/span>/);
  assert.doesNotMatch(styles, /\.dangerZoneEyebrow/);
  assert.match(source, /onClick=\{openDeleteDialog\}/);
  assert.match(source, /role="alertdialog"/);
  assert.match(source, /ref=\{deleteDialogRef\}/);
  assert.match(source, /deleteModalError/);
  assert.match(source, /className=\{styles\.dangerZoneButtonIcon\}/);
  assert.doesNotMatch(source, /QuickActionIcon name="delete"/);
  assert.match(
    source,
    /value=\{deletePassword\}[\s\S]*?disabled=\{isDeletingAccount\}/,
  );
  assert.match(
    source,
    /onClick=\{closeDeleteDialog\}[\s\S]*?disabled=\{isDeletingAccount\}[\s\S]*?autoFocus/,
  );
  assert.match(styles, /\.dangerZoneButton \{[^}]*min-height: 44px;[^}]*background: transparent;/);
  assert.match(styles, /\.accountDeleteCard \{[^}]*justify-content: flex-end;/);
  assert.match(styles, /\.dangerZoneButtonIcon svg \{[^}]*width: 1\.16rem;[^}]*height: 1\.16rem;/);
  assert.match(source, /onClick=\{openDeleteDialog\}[^>]+data-tooltip-tone="danger"/);
  assert.match(source, /className=\{styles\.dangerZoneButton\}/);
  assert.match(styles, /\.dangerButton\s*\{\s*composes: appRedAction from global;/);
});

test("account dialogs restore focus and keep keyboard focus contained", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.match(source, /ACCOUNT_DIALOG_FOCUSABLE_SELECTOR/);
  assert.match(source, /keepFocusInsideAccountDialog\(event, dialog\)/);
  assert.match(source, /returnFocusTarget\.focus\(\)/);
  assert.match(source, /ref=\{activeDialogRef\}/);
  assert.match(source, /tabIndex=\{-1\}/);
});

test("dashboard styling balances desktop cards and remains touch safe", async () => {
  const styles = await read("app/account/page.module.css");

  assert.match(
    styles,
    /Account dashboard refinement, August 2026[\s\S]*?\.accountDashboard \{[\s\S]*?grid-template-areas:[\s\S]*?"overview quick"[\s\S]*?"security quick"/,
  );
  assert.match(
    styles,
    /\.quickActionGroups \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/,
  );
  assert.doesNotMatch(styles, /\.overviewUpdated/);
  assert.doesNotMatch(styles, /\.quickActionGroupHeader p/);
  assert.doesNotMatch(styles, /\.quickActionChevron/);
  assert.match(
    styles,
    /\.quickActionButton \{[\s\S]*?grid-template-columns: 2\.34rem minmax\(0, 1fr\);/,
  );
  assert.match(styles, /\.heroAvatarEditBadge \{/);
  assert.match(
    styles,
    /\.modalCloseButton \{[^}]*border-radius: 14px;[^}]*color: #254733;[^}]*background: #f7faf8;/,
  );
  const refinementStyles = styles.slice(
    styles.indexOf("/* === Account dashboard refinement, August 2026 === */"),
  );
  assert.doesNotMatch(
    refinementStyles,
    /\.accountScrollableModalCard \.modalCloseButton \{[^}]*#(?:5b8bee|315fbe)/,
  );
  assert.doesNotMatch(
    refinementStyles,
    /\.accountScrollableModalCard \.modalCloseButton \{[^}]*border-radius: 999px/,
  );
  assert.match(
    styles,
    /\.quickActionGroup \.quickActionButton strong \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/,
  );
  assertNoWebsiteReflow(styles);
  assert.match(styles, /min-height: var\(--tap-target-min, 44px\)/);
});

test("logo editing and account feedback are always discoverable and announced", async () => {
  const source = await read("app/account/account-client.tsx");

  assert.match(source, /className=\{styles\.heroAvatarEditBadge\}/);
  assert.match(source, /role=\{notice\.tone === "error" \? "alert" : "status"\}/);
  assert.match(source, /aria-live=\{notice\.tone === "error" \? "assertive" : "polite"\}/);
  assert.match(source, /aria-atomic="true"/);
  assert.match(source, /if \(!notice \|\| notice\.tone === "error"\) return undefined/);
  assert.match(source, /className=\{styles\.noticeDismissButton\}/);
});


test("profile progress opens the first incomplete editable section", async () => {
 const source = await read("app/account/account-client.tsx");
 const ts = (await import('typescript')).default;
 const start=source.indexOf('  function openOverviewDetails('), end=source.indexOf('  function openAssetTransfersPage(', start);
 const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 for (const [saved,expected] of [
  [{displayName:'Name',businessName:'Business',phone:'',marketplaceEmail:'mail@test.com',province:'',townCity:'',addressLine1:''},1],
  [{displayName:'Name',businessName:'Business',phone:'123',marketplaceEmail:'mail@test.com',province:'',townCity:'George',addressLine1:''},2],
  [{displayName:'Name',businessName:'Business',phone:'123',marketplaceEmail:'mail@test.com',province:'Western Cape',townCity:'George',addressLine1:'Street'},1],
 ]) {
  let modal, step, reviewed;
  const openActionModal = value => { modal = value; step = 1; reviewed = 0; };
  const open = new Function('sharedAccount','profile','profileDraft','buildProfileDraft','openActionModal','setBusinessDetailsStep','setReviewedAccountSteps',code+';return openOverviewDetails;')(
    false,saved,saved,v=>v,openActionModal,v=>step=v,v=>reviewed=v);

  open(true);assert.equal(modal,'business');assert.equal(step,expected);assert.equal(reviewed,expected-1);
 }
 assert.match(source,/business: "Business"/);
 // Account type is displayed read-only; profile completion must not expose a type editor.
 assert.doesNotMatch(source, /<select[^>]*value=\{profileDraft\.accountType\}/);
 assert.doesNotMatch(source, /onChange=[^\n]*accountType:/);
});

test("profile and password actions keep the overview easy to scan", async () => {
  const source = await read("app/account/account-client.tsx");
  const dashboard = source.slice(source.indexOf("<main"), source.indexOf("styles.accountDeleteCard", source.indexOf("<main")));
  assert.match(dashboard, /styles\.editProfile[^>]*onClick=\{\(\) => openOverviewDetails\(\)\}/);
  assert.match(dashboard.slice(0, dashboard.indexOf('styles.accountDashboard')), /styles\.heroSignOut[\s\S]*handleSignOut/);
  assert.doesNotMatch(dashboard, /styles\.(metricLink|metricChevron|heroShare)/);
  assert.match(dashboard, /canEditSignInSettings \? openPasswordEditor : handleSendSelfResetEmail/);
  const password = source.slice(source.indexOf('{activeAccountModal === "password" ?'), source.indexOf('{activeAccountModal === "email" &&'));
  assert.match(password, /awaitingResetCode \? [\s\S]*onClick=\{handleSendSelfResetEmail\}/);
  assert.match(password, /Email a reset link/);
});

test("Marketplace contact groups the four fields and keeps ended advert sharing opt-in", async () => {
  const source = await read("app/account/account-client.tsx");
  const editor = source.split('id="marketplace-contact-modal-title"')[1].split("</form>")[0];
  assert.match(editor, /Seller name[\s\S]*Phone number[\s\S]*Business email[\s\S]*Location/);
  assert.match(editor, /canEditSignInSettings &&[\s\S]*role="switch"[\s\S]*aria-checked=\{profileDraft.shareArchivedAdverts === true\}/);
  assert.match(editor, /shareArchivedAdverts: !current.shareArchivedAdverts/);
  assert.match(editor, /Save changes/);
});
