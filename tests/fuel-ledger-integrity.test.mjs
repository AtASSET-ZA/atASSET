import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import loadTs from './helpers/load-ts.cjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ledger = read('lib/fuel-ledger.ts');
const migration = read('database/migrations/76-fuel-ledger-exclusions-and-audit.sql');
const applicabilityMigration = read('database/migrations/100-fuel-slip-operational-applicability.sql');
const fuelClient = read('app/fuel/fuel-client.tsx');
const missingFuelEntryModal = read('app/fuel/missing-fuel-entry-modal.tsx');
const fuelStyles = read('app/fuel/page.module.css');
const report = read('lib/fuel-report.ts') + read('app/api/fuel/report/route.ts');
const exclusionRoute = read('app/api/fuel/exclusions/[assetId]/route.ts');
const slipRoute = read('app/api/fuel/slips/[slipId]/route.ts');
const storageRoute = read('app/api/fuel/storage/[storageId]/route.ts');
const petrolStationClient = read('app/owner-app/operations/fuel/petrol-station/petrol-station-fuel-client.tsx');
const fuelScanClient = read('app/owner-app/fuel-scan/fuel-scan-client.tsx');

test('asset exclusion is additive and propagated to existing and future ledger records', () => {
  assert.match(migration, /create table if not exists public\.fuel_asset_exclusions/);
  assert.match(migration, /work_use_excluded boolean not null default false/);
  assert.match(ledger, /update public\.fuel_storage_events\s+set work_use_excluded/);
  assert.match(ledger, /update public\.fuel_slips\s+set work_use_excluded/);
  assert.match(ledger, /getFuelAssetWorkUseExclusion\(client, input\.userId, input\.assetId\)/);
  assert.match(ledger, /workUseExcluded: assetWorkUse\.excluded/);
  assert.match(ledger, /left join public\.fuel_asset_exclusions fae/);
  assert.match(ledger, /coalesce\(fae\.is_excluded, false\) as work_use_excluded/);
  assert.match(exclusionRoute, /assertWorkspaceAssetAccess\(workspace, assetId\)/);
});

test('fuel exclusions stay manageable on desktop but are hidden from operational app pickers', () => {
  assert.match(fuelClient, /chooseExclusionGroup\('included'\)/);
  assert.match(fuelClient, /chooseExclusionGroup\('excluded'\)/);
  assert.match(fuelClient, /const includedFuelAssets = useMemo/);
  assert.match(fuelClient, /function isIncludedFuelEntryAsset/);
  assert.match(fuelClient, /asset\.canReceiveFuel && asset\.isActive !== false && !asset\.workUseExcluded/);
  assert.match(fuelClient, /\(\) => assets\.filter\(isIncludedFuelEntryAsset\)/);
  assert.match(fuelClient, /if \(!pastFuel \|\| assetScan \|\| scan \|\| desktop\.workspace\) return includedFuelAssets/);
  assert.doesNotMatch(ledger, /includeDisposed/);
  assert.match(fuelClient, /asset\.id === initialAssetId && asset\.disposed && asset\.canReceiveFuel && !asset\.workUseExcluded/);
  assert.match(fuelClient, /\(\) => historicalEntryAssets\.filter\(\(asset\) => matchesFuelSlipAsset/);
  assert.match(fuelClient, /assets=\{includedFuelAssets\}/);
  assert.match(fuelClient, /if \(requestedAsset\.workUseExcluded\)/);
  assert.match(fuelClient, /loadLedger\(\{ discardAssetsOnError: true \}\)/);
  assert.doesNotMatch(fuelClient, /styles\.workUseBadgeExcluded/);
  assert.match(missingFuelEntryModal, /asset\.disposed \? asset\.id === historicalAssetId : asset\.isActive !== false/);
  assert.match(ledger, /await checkDisposalDate\(client,userId,assetId,issueDate\)/);
  assert.match(petrolStationClient, /asset\.isActive !== false && asset\.canReceiveFuel && !asset\.workUseExcluded/);
  assert.match(fuelScanClient, /assets\.filter\(\(asset\) => asset\.isActive !== false && asset\.canReceiveFuel && !asset\.workUseExcluded\)/);
  assert.doesNotMatch(fuelScanClient, /isAuthenticatedAppMode \? assets\.filter/);
  assert.doesNotMatch(fuelScanClient, /styles\.workUseNotice/);
  assert.doesNotMatch(fuelScanClient, /selectedAsset\?\.workUseExcluded/);
  assert.match(fuelScanClient, /if \(!query\) return appVisibleAssets/);
});

test('new fuel entries are rejected server-side when an asset is inactive, ineligible, or excluded', () => {
  assert.match(ledger, /function assertFuelAssetAvailableForEntry/);
  assert.match(ledger, /if \(!asset\.isActive\)/);
  assert.match(ledger, /if \(!asset\.canReceiveFuel\)/);
  assert.match(ledger, /if \(workUse\.excluded\)/);
  assert.equal((ledger.match(/assertFuelAssetAvailableForEntry\(/g) ?? []).length, 4);
  assert.match(ledger, /const preservesExistingAsset = Boolean\(existingSlip\?\.asset_register_item_id\)/);
  assert.match(ledger, /if \(!preservesExistingAsset\) assertFuelAssetAvailableForEntry\(asset, assetWorkUse\)/);
  assert.match(fuelClient, /if \(!fuelSlipDraft\.id && targetType === 'asset'\)/);
});

test('Fuel Ledger actions match Cost Ledger sizing and keep search below the buttons', () => {
  const actionsStart = fuelClient.indexOf('<div className={styles.topActions}>');
  const actionsEnd = fuelClient.indexOf('</div>\n            </div>', actionsStart);
  const actionsMarkup = fuelClient.slice(actionsStart, actionsEnd);
  assert.ok(actionsMarkup.indexOf('styles.topActionButtons') < actionsMarkup.indexOf('styles.searchWrap'));

  const parityStyles = fuelStyles.slice(
    fuelStyles.indexOf('/* Fuel Ledger work-use exclusions and preserved history */'),
    fuelStyles.indexOf('.topExclusionsButton'),
  );
  assert.match(parityStyles, /width: 100%/);
  assert.match(parityStyles, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(parityStyles, /min-height: clamp\(3\.62rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 4\.45\), 4\.08rem\)/);
  assert.match(parityStyles, /min-height: 3\.75rem/);
});

test('fuel slip choice modals use compact action cards without forced desktop wrapping', () => {
  const choicesStart = fuelClient.indexOf("modalMode === 'fuel-slip-menu'");
  const choicesEnd = fuelClient.indexOf("modalMode === 'fuel-slip' && (fuelSlipFlow === 'target-manual'", choicesStart);
  const choicesMarkup = fuelClient.slice(choicesStart, choicesEnd);
  const choicesStyles = fuelStyles.slice(
    fuelStyles.indexOf('/* Fuel slip choices share one compact, readable modal pattern. */'),
    fuelStyles.indexOf('/* Fuel Slip Manager final button styling overrides.'),
  );

  assert.match(choicesMarkup, /data-fuel-slip-choice-modal="menu"/);
  assert.match(choicesMarkup, /<CaptureChoiceModal\s+kind="slip"/);
  assert.equal((choicesMarkup.match(/styles\.fuelSlipChoiceArrow/g) ?? []).length, 2);
  assert.doesNotMatch(choicesMarkup, /<br\s*\/?\s*>/);
  assert.match(choicesStyles, /\.fuelSlipFlowBackdrop \.fuelSlipChoiceModal\s*\{\s*width: min\(var\(--website-dialog-reference-width, 100%\), 1120px\)/);
  assert.match(choicesStyles, /grid-template-columns: 4\.1rem minmax\(0, 1fr\) 1\.75rem/);
  assertNoWebsiteReflow(choicesStyles);
  assert.match(choicesStyles, /white-space: nowrap/);
  assert.doesNotMatch(choicesStyles, /grid-template-columns: 1fr/);
});

test('fuel exclusions support multi-select review without an included status pill', () => {
  assert.match(fuelClient, /selectedExclusionAssetIds/);
  assert.match(fuelClient, /toggleExclusionAsset/);
  assert.match(fuelClient, /for \(const asset of selectedExclusionAssets\)/);
  assert.match(fuelClient, /data-asset-choice-selected=\{isSelected \? 'true' : undefined\}/);
  assert.match(fuelClient, /Review exclusions \(\$\{selectedExclusionAssets\.length\}\)/);
  assert.doesNotMatch(fuelClient, /asset\.workUseExcluded \? 'Excluded' : 'Included'/);
});

test('bulk exclusion selection stays status-safe and excluded assets can be included again', () => {
  assert.match(fuelClient, /function toggleAllVisibleExclusionAssets\(\)/);
  assert.match(fuelClient, /Boolean\(asset\.workUseExcluded\) === \(exclusionGroup === 'excluded'\)/);
  assert.match(fuelClient, /const bulkSelectableExclusionAssets = filteredExclusionAssets/);
  assert.match(fuelClient, /Select all shown/);
  assert.match(fuelClient, /Review inclusions/);
  assert.match(fuelClient, /const excluded = exclusionSelectionAction === 'exclude'/);
  assert.match(fuelClient, /body: JSON\.stringify\(\{ excluded, reason:/);
  assert.match(fuelClient, /Include these assets in work-use totals again/);
});

test('fuel exclusion modal keeps its primary review action green', () => {
  const modalTheme = fuelStyles.slice(
    fuelStyles.indexOf('.fuelSlipFlowBackdrop {'),
    fuelStyles.indexOf('.fuelSlipFlowBackdrop .assetModal'),
  );
  assert.match(modalTheme, /--action-primary: #197454/);
  assert.match(modalTheme, /--action-primary-deep: #0f5840/);
  assert.match(modalTheme, /--action-primary-hover: #0b4b37/);
  assert.match(modalTheme, /--action-primary-border: #0f6248/);
});

test('exclusions never alter physical tank movement', () => {
  const exclusionFunction = ledger.slice(
    ledger.indexOf('export async function setFuelAssetWorkUseExclusion'),
    ledger.indexOf('export async function listFuelLedgerAuditEvents'),
  );
  assert.doesNotMatch(exclusionFunction, /current_litres\s*=/);
  assert.doesNotMatch(exclusionFunction, /delete from public\.fuel_storage_events/);
  assert.match(fuelClient, /Fuel movement and tank balances will stay unchanged/);
});

test('fuel slips are permanently deleted while storage units are archived', () => {
  assert.match(ledger, /export async function deleteFuelSlipTransaction/);
  assert.match(ledger, /delete from public\.fuel_slips fs where user_id=\$1/);
  assert.match(slipRoute, /permanent !== true/);
  assert.match(slipRoute, /deleteFuelSlipTransaction/);
  assert.match(ledger, /export async function archiveFuelStorage/);
  assert.doesNotMatch(storageRoute, /deleteFuelStorage/);
  assert.match(storageRoute, /archiveFuelStorage/);
  assert.doesNotMatch(ledger, /delete from public\.fuel_storage_units/);
});

test('accountant corrections and exclusions write actor-attributed audit history', () => {
  assert.match(migration, /create table if not exists public\.fuel_ledger_audit_events/);
  assert.match(ledger, /action: existingSlip \? 'updated' : 'created'/);
  assert.match(ledger, /action:'deleted'/);
  assert.match(ledger, /action: 'exclusion_changed'/);
  assert.match(slipRoute, /workspace\.actorName/);
  assert.match(exclusionRoute, /workspace\.actorName/);
  assert.match(fuelClient, /id="fuel-slip-history-title">Change history/);
});

test('reports separate physical issue totals from work-use and excluded totals', () => {
  assert.match(report, /totalWorkUseIssued/);
  assert.match(report, /totalExcludedIssued/);
  assert.match(report, /event\.eventType === 'asset_issue' && !event\.workUseExcluded/);
  assert.match(report, /event\.eventType === 'asset_issue' && event\.workUseExcluded/);
  assert.match(report, /Work-use Status/);
  assert.match(report, /not, by itself, a tax determination/);
});

test('supporting fuel proof remains optional at the petrol-station flow', () => {
  assert.doesNotMatch(petrolStationClient, /step === 'slip' && !receipt/);
  assert.match(petrolStationClient, /mode: upload \? 'automatic' : 'manual'/);
  assert.match(petrolStationClient, /Add fuel slip photo \(optional\)/);
  assert.match(petrolStationClient, /kept separately by your accountant/);
});

test('fuel-slip operational N/A choices are structured, nullable and migration-backed', () => {
  for (const column of [
    'usage_not_applicable',
    'operator_not_applicable',
    'activity_not_applicable',
    'work_area_not_applicable',
  ]) {
    assert.match(applicabilityMigration, new RegExp(`add column if not exists ${column} boolean not null default false`));
    assert.match(applicabilityMigration, new RegExp(`alter column ${column} set not null`));
    assert.match(ledger, new RegExp(`${column}: boolean \\| null`));
    assert.match(ledger, new RegExp(`fs\\.${column}`));
  }

  const saveFuelSlip = ledger.slice(ledger.indexOf('export async function saveFuelSlipTransaction'));
  assert.match(saveFuelSlip, /const odometerReading = usageNotApplicable \? null/);
  assert.match(saveFuelSlip, /const hourMeterReading = usageNotApplicable \? null/);
  assert.match(saveFuelSlip, /const operatorName = operatorNotApplicable \? ''/);
  assert.match(saveFuelSlip, /operatorName \|\| null,\s+activityText \|\| null,\s+workAreaText \|\| null/);
  assert.doesNotMatch(saveFuelSlip, /['"]N\/A['"]/);
  assert.match(ledger, /slip\.usageNotApplicable \? 'Usage: N\/A'/);
  assert.match(ledger, /slip\.operatorNotApplicable \? 'N\/A'/);
});

test('asset fuel-slip posting requires operational details and a recorded work area', () => {
  const saveFuelSlip = ledger.slice(ledger.indexOf('export async function saveFuelSlipTransaction'));
  assert.match(saveFuelSlip, /if \(usageNotApplicable\) \{\s+usageMetric = 'none';\s+usageReading = null;\s+usageComplete = true;/);
  assert.match(saveFuelSlip, /if \(!operatorName && !operatorNotApplicable\) postingMissingReasons\.push/);
  assert.match(saveFuelSlip, /if \(!activityText && !activityNotApplicable\) postingMissingReasons\.push/);
  assert.match(saveFuelSlip, /if \(!workAreaText\) postingMissingReasons\.push/);
});

test('fuel-slip usage updates are explicit, monotonic and stale valuation only after an advance', () => {
  const saveFuelSlip = ledger.slice(ledger.indexOf('export async function saveFuelSlipTransaction'));
  assert.match(saveFuelSlip, /updateAssetUsage = false;/);
  assert.match(saveFuelSlip, /let updateAssetUsage = normalizeBoolean\(input\.updateAssetUsage\) !== false && !usageNotApplicable/);
  assert.match(saveFuelSlip, /if \(updateAssetUsage && usageReading !== null && currentUsageReading !== null && usageReading < currentUsageReading\)/);
  assert.match(saveFuelSlip, /usageAdvanced = updateAssetUsage\s+&& usageReading !== null\s+&& \(currentUsageReading === null \|\| usageReading > currentUsageReading\)/);
  assert.match(saveFuelSlip, /when \$6::boolean and \$3::numeric is not null\s+then greatest\(coalesce\(hours, \$3::numeric\), \$3::numeric\)/);
  assert.match(saveFuelSlip, /const nextSpecs = usageAdvanced && assetHasSavedValuation\s+\? markFuelAssetValuationNeedsUpdate/);
});


test('only existing owned fuel slips may detach automatic capture evidence', () => {
  const guard = ledger.match(/if \(captureMode === 'automatic' && !existingFuelSlipId && !uploadId && !documentFileUrl\) \{[\s\S]*?\n  \}/)?.[0];
  assert.ok(guard);
  const validate = new Function('captureMode', 'existingFuelSlipId', 'uploadId', 'documentFileUrl', guard);
  assert.throws(() => validate('automatic', '', '', ''), /Upload the fuel slip/);
  assert.doesNotThrow(() => validate('automatic', 'existing-slip', '', ''));
  assert.doesNotThrow(() => validate('automatic', '', 'uploaded-file', ''));
  assert.match(ledger, /existingFuelSlipId \? await loadFuelSlipRowForUpdate\(client, userId, existingFuelSlipId\)/);
  const loader = ledger.slice(ledger.indexOf('async function loadFuelSlipRowForUpdate'), ledger.indexOf('function normalizedFuelSlipIdFromInput'));
  assert.match(loader, /where fs.user_id = \$1 and fs.id::text = \$2/);
  assert.match(loader, /if \(!row\) throw new Error\('Fuel slip not found.'\)/);
});

test('tank edits leave stock untouched unless a reasoned correction is submitted', () => {
  const submit = fuelClient.slice(fuelClient.indexOf('async function handleStorageSubmit'), fuelClient.indexOf('function setFuelSlipField'));
  assert.match(submit, /currentLitres: correction \? level : undefined/);
  assert.match(submit, /expectedCurrentLitres: correction \? body.currentLitres : undefined/);
  assert.match(submit, /auditReason: correction\?\.reason/);
  assert.match(fuelClient, /correction\?\.reason === 'Other' && !correction.explanation\?\.trim\(\)/);
  assert.match(submit, /'Other: ' \+ correction.explanation\?\.trim\(\) : correction\?\.reason/);
  assert.match(fuelClient, /type="radio" name="adjustmentReason" required/);
  assert.match(fuelClient, /if \(!adjustment.fromDetails\) return dismissModal\(\);\s*setNotice\(null\);\s*setAdjustment\(null\);/);
  const update = ledger.split('export async function updateFuelStorage(')[1].split('await client.query(\'COMMIT\')')[0];
  assert.match(update, /for update[\s\S]+normalizeMeasuredCurrentLitres\(input.expectedCurrentLitres\) !== currentStorage.currentLitres/);
  assert.match(update, /nextCurrentLitres !== currentStorage.currentLitres && !reason/);
  assert.match(update, /\(nextCurrentLitres \?\? currentStorage.currentLitres\) > capacity/);
  assert.match(update, /current_litres = coalesce\(\$6::numeric, current_litres\)/);
  assert.match(update, /asText\(input.auditActorName\) \|\| 'Owner adjustment'/);
  assert.match(update, /nextCurrentLitres, person, note/);
});

test('tank setup advances without writing and keeps confirmation out of the request', () => {
  const submit = fuelClient.split('async function handleStorageSubmit')[1].split('function setFuelSlipField')[0];
  assert.match(submit, /if \(!tankSecondStep\)[\s\S]*setTankSecondStep\(true\);\s*return;/);
  assert.match(fuelClient, /draft.pin !== confirmPin\) errors.confirmPin/);
  assert.match(submit, /!tankGuide.validate\(\)\) return;[\s\S]*desktop.request/);
  const payload = fuelClient.split('function buildApiBodyFromStorageDraft')[1].split('function isLowStorage')[0];
  assert.match(payload, /pin: draft.pin/);
  assert.doesNotMatch(payload, /confirmPin/);
  const form = fuelClient.split('id="storage-editor-title"')[1].split('</form>')[0];
  assert.match(form, /OpeningGauge draft=\{storageDraft\}/);
  assert.match(form, /setTankSecondStep\(false\); \}\}>Back<\/button>/);
  assert.match(form, /!tankSecondStep \? 'Next' : modalMode === 'edit-storage' \? 'Save changes' : 'Create tank'/);
});

test('tank editing shares the setup details page and supports direct stock adjustments', () => {
  const form = fuelClient.split('id="storage-editor-title"')[1].split('</form>')[0];
  assert.match(form, /tankSecondStep && modalMode === 'edit-storage' \? \(\s*<TankLevels/);
  assert.match(form, /: tankSecondStep \? \([\s\S]*<OpeningGauge[\s\S]*: \([\s\S]*Tank name[\s\S]*Reorder at[\s\S]*Add notes/);
  assert.match(form, /Update the tank details/);
  const edit = fuelClient.split('function openEditStorage')[1].split('function openMissingFuelEntry')[0];
  assert.match(edit, /setTankSecondStep\(start === 'adjust'\)/);
  assert.match(edit, /setAdjustment\(start === 'adjust' \? \{ reading: '', reason: '' \} : null\)/);
  assert.match(edit, /desktop.allow\('manageFuelStorage'\)/);
  assert.match(fuelClient, /onAdjust=\{\(\) => openEditStorage\(selectedStorage, 'adjust'\)\}/);
});

test('past fuel use validates each screen and requires an explicit balance decision before saving', () => {
  const wizard = missingFuelEntryModal.split('export function MissingFuelEntryModal')[1].split('export function ReconcileFuelBalanceModal')[0];
  const advance = wizard.split('function advance()')[1].split('async function saveEntry')[0];
  assert.match(wizard, /useFuelGuidance\(validateStep\(step\)/);
  assert.match(advance, /if \(!guide.validate\(\)\) return;/);
  assert.match(advance, /setTreatment\(''\);\s*setStep\(issueSteps\[stepIndex \+ 1\]\)/);
  assert.match(missingFuelEntryModal, /'asset', 'details', 'levels', 'usage', 'activity', 'context', 'review', 'balance'/);
  const review = wizard.slice(wizard.indexOf("{step === 'review' && selectedAsset"), wizard.indexOf("{step === 'balance' && ("));
  assert.match(review, /styles\.slipPurchase/);
  assert.match(review, /styles\.slipReviewGrid/);
  assert.doesNotMatch(review, /setTreatment|saveEntry/);
  assert.match(wizard, /step === 'balance' \? \([\s\S]*?void saveEntry\(\)/);
  assert.match(wizard, /!treatment \|\| insufficient \? '—' : formatLitres\(currentAfterDeduction\)/);
  assert.match(wizard, /for \(const page of issueSteps\)/);
  assert.match(wizard, /workAreaText: draft.workAreaText/);
  assert.match(wizard, /note: draft.note/);
  assert.doesNotMatch(advance, /fetch\(/);
  assert.match(wizard, /if \(!treatment\) errors.treatment/);
  assert.match(wizard, /Object.keys\(validateStep\(page\)\)[\s\S]*guide.reject\(first\); return;[\s\S]*await fetch/);
  assert.match(wizard, /disabled=\{isSaving \|\| insufficient\}/);
  for (const option of ['not_yet_reflected', 'already_reflected', 'not_sure']) {
    assert.ok(wizard.includes("setTreatment('" + option + "')"));
  }
  assert.match(wizard, /tankBalanceTreatment: treatment/);
  assert.match(wizard, /<FuelWorkField guided asset=\{selectedAsset\}/);
});

function section(start, end) {
  const from = missingFuelEntryModal.indexOf(start);
  const to = missingFuelEntryModal.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return missingFuelEntryModal.slice(from, to);
}

// Run the same form guards as the wizard without using the host machine's time zone.
const source = section('function johannesburgNow(', 'function useJohannesburgClock(') +
  section('function parseNumber(', 'export function ManageFuelStorageChoiceModal(') +
  'function runValidation(page, selectedAsset, historicalAssetId) {' +
  section('  const disposalDay = selectedAsset', '  const stepIndex = issueSteps') +
  section('  function validateStep(', '  const guide = useFuelGuidance(') +
  'return validateStep(page); }' +
  'function reconciliation(readingOnly = false) {' +
  section('  const currentLitres = parseNumber(draft.currentLitres)', '  const guide = useFuelGuidance(errors)') +
  'return errors; }';
const context = { litres: 10, storage: { capacityLitres: 1000 }, formatFuelSlipDate: day => day };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);

test('Johannesburg midnight changes the day and permits earlier dates even with a late issue time', () => {
  context.now = context.johannesburgNow(new Date('2026-12-15T22:01:00Z'));
  assert.equal(context.now.date, '2026-12-16');
  assert.equal(context.now.time, '00:01');
  function issues(issueDate, issueTime) {
    context.draft = { issueDate, issueTime, issueTimeRecorded: !!issueTime };
    return Object.keys(context.runValidation('details'));
  }
  assert.deepEqual(issues('2026-12-15', '23:59'), []);
  assert.deepEqual(issues('2026-12-16', ''), []);
  assert.deepEqual(issues('2026-12-16', '00:01'), []);
  assert.deepEqual(issues('2026-12-16', '00:02'), []);
  assert.deepEqual(issues('2026-12-17', '00:00'), ['issueDate']);
});

test('past fuel issues accept the disposal day and reject later dates only for the selected historical asset', () => {
  context.now = {date:'2026-12-28'};
  const asset = {id:'test', disposalDay:'2026-12-26'};
  for (const issueDate of ['2026-12-25', '2026-12-26']) {
    context.draft = { issueDate };
    assert.deepEqual(Object.keys(context.runValidation('details', asset, asset.id)), []);
  }
  context.draft = {issueDate:'2026-12-27'};
  assert.match(context.runValidation('details', asset, asset.id).issueDate, /2026-12-26/);
  assert.deepEqual(Object.keys(context.runValidation('details', {id:'active'})), []);
});

test('physical readings accept zero without a manual date and reject missing or negative amounts', () => {
  for (const value of ['0', '640']) {
    context.draft = {currentLitres:value};
    assert.deepEqual(Object.keys(context.reconciliation(true)), []);
  }
  for (const value of ['', '-1']) {
    context.draft = {currentLitres:value};
    assert.deepEqual(Object.keys(context.reconciliation(true)), ['currentLitres']);
  }
});

test('reconciliation requires a time and rejects future measurements before saving', () => {
  context.now = context.johannesburgNow(new Date('2026-12-16T09:00:00Z'));
  function issues(measurementDate, measurementTime) {
    context.draft = { measurementDate, measurementTime, currentLitres: '0' };
    return Object.keys(context.reconciliation());
  }
  assert.deepEqual(issues('2026-12-15', '23:59'), []);
  assert.deepEqual(issues('2026-12-16', ''), ['measurementTime']);
  assert.deepEqual(issues('2026-12-16', '11:00'), []);
  assert.deepEqual(issues('2026-12-16', '11:01'), ['measurementTime']);
  assert.deepEqual(issues('2026-12-17', '00:00'), ['measurementDate']);
});

function loadFuelApi(connect) {
  return loadTs('lib/fuel-ledger.ts', {
    './db': { getDb: () => ({ query: async () => ({ rows: [] }), connect }) },
    './asset-history-schema': { installAssetHistoryTriggers: async () => {} },
    './scan-pin': { hashScanPin: async () => 'test-pin' },
    './asset-register-uploads': { buildAssetRegisterUploadUrl: id => id ? '/uploads/' + id : '' },
    './account-profile': {}, './owner-app-access': {},
  });
}
const fuelApi = loadFuelApi(async () => { throw Error('Reached transaction'); });

const purchase = { fuelType: 'Diesel', litres: 10, totalAmount: 220, documentDate: '2026-01-01' };
const tankSlip = { ...purchase, targetType: 'storage_tank', storageId: 'tank' };
const assetSlip = {
  ...purchase, targetType: 'asset', assetId: 'asset', assetFuelPercentBefore: 25, assetFuelPercentAfter: 50,
  usageNotApplicable: true, operatorName: 'Operator', activityText: 'Moving feed',
};

test('slips require assets, supplier and work area before reserving a transaction', async () => {
  const save = input => fuelApi.saveFuelSlipTransaction('owner', input);
  for (const supplierName of [undefined, '', '  \t ']) {
    await assert.rejects(save({ ...assetSlip, supplierName }), { name: 'FuelFieldError', field: 'supplierName' });
  }
  const asset = { ...assetSlip, supplierName: 'Yard Garage', locationText: 'GPS 1, 2', note: 'North field' };
  for (const workAreaText of [undefined, '', '   ', '\n']) {
    await assert.rejects(save({ ...asset, workAreaText }), { name: 'FuelFieldError', field: 'workAreaText' });
  }
  await assert.rejects(save({ ...asset, workAreaText: 'North field', workAreaNotApplicable: true }), { field: 'workAreaText' });
  const draft = { ...asset, mode: 'automatic', uploadId: 'photo', reviewRequired: true };
  await assert.rejects(save({ ...draft, id: 'editing' }), { field: 'workAreaText' });
  await assert.rejects(save({ ...draft, captureRequestId: '99999999-9999-4999-8999-999999999999' }), { field: 'workAreaText' });
  await assert.rejects(save({ ...draft, id: 'editing', workAreaText: 'North field' }), /Reached transaction/);
  for(const input of [tankSlip, {...tankSlip,mode:'automatic'}, {...asset,storageId:'tank'}, {...asset,targetType:'tank'}]) {
    await assert.rejects(save({ ...input, supplierName: 'Yard Garage' }), /only be recorded against an asset/);
  }
});

test('incomplete automatic and offline drafts cannot post stock, usage or costs', async () => {
  const api = loadFuelApi(async () => ({
    release() {},
    async query(sql, values) {
      assert.doesNotMatch(sql, /update public\.(fuel_storage_units|asset_register_items)|insert into public\.(fuel_storage_events|asset_invoices)/i);
      if (sql.includes('from public.fuel_storage_units')) return { rows: [{ id: 'tank', current_litres: 100 }] };
      if (sql.includes('from public.asset_register_items')) return { rows: [{ id: 'asset', kind: 'vehicle', family_is_propelled: true }] };
      if (sql.includes('insert into public.fuel_slips')) {
        assert.equal(values[37], 'needs_review');
        assert.equal(values[39], true);
        return { rows: [{ id: 'draft' }] };
      }
      if (sql.includes('from public.fuel_slips fs')) return { rows: [{ id: 'draft', review_required: true }] };
      return { rows: [] };
    },
  }));
  for (const input of [
    { ...assetSlip, supplierName: 'Depot', mode: 'automatic', uploadId: 'photo', reviewRequired: true },
    { ...assetSlip, supplierName: 'Depot', offlineEventId: 'a'.repeat(64) },
  ]) {
    const result = await api.saveFuelSlipTransaction('owner', input);
    assert.equal(result.pendingReview, true);
    assert.equal(result.event, null);
  }
});

test('recording past fuel use needs its own work area even when a tank or note is known', async () => {
  const issue = {
    ...assetSlip, userId: 'owner', storageId: 'tank', usageMetric: 'none', issueDate: '2020-01-01',
    tankBalanceTreatment: 'not_sure', note: 'North field', idempotencyKey: 'test-issue',
  };
  await assert.rejects(fuelApi.recordMissingFuelAssetIssue({ ...issue, workAreaText: '   ' }), { field: 'workAreaText' });
  await assert.rejects(fuelApi.recordMissingFuelAssetIssue({ ...issue, workAreaText: 'North field' }), /Reached transaction/);
});

test('tank create and update reject a reorder level higher than capacity, permitting equality and unknown capacity', async () => {
  for (const save of [input => fuelApi.createFuelStorage('owner', input), input => fuelApi.updateFuelStorage('owner', 'tank', input)]) {
    const tank = { name: 'Yard', capacityLitres: 1000, reorderLevelLitres: 1200 };
    await assert.rejects(save(tank), { name: 'FuelFieldError', field: 'reorderLevelLitres' });
    await assert.rejects(save({ ...tank, reorderLevelLitres: 1000 }), /Reached transaction/);
    await assert.rejects(save({ ...tank, capacityLitres: null }), /Reached transaction/);
    await assert.rejects(save({ ...tank, reorderLevelLitres: null }), /Reached transaction/);
  }
});

test('server validation identifies the exact field for issue and measurement errors', async () => {
  const issue = { issueDate: '2999-01-01', issueTimeRecorded: true, issueTime: '10:00' };
  const reading = { measurementDate: '2999-01-01', measurementTime: '10:00', currentLitres: 0 };
  await assert.rejects(fuelApi.recordMissingFuelAssetIssue(issue), { field: 'issueDate' });
  await assert.rejects(fuelApi.recordMissingFuelAssetIssue({ ...issue, issueDate: '2020-01-01', issueTime: '24:00' }), { field: 'issueTime' });
  await assert.rejects(fuelApi.reconcileFuelStorageBalance(reading), { field: 'measurementDate' });
  await assert.rejects(fuelApi.reconcileFuelStorageBalance({ ...reading, measurementDate: '2020-01-01', measurementTime: '' }), { field: 'measurementTime' });
  await assert.rejects(fuelApi.reconcileFuelStorageBalance({ ...reading, currentLitres: -1 }), { field: 'currentLitres' });
});

test('scanned tank changes accept equivalent PostgreSQL timestamps and reject a replaced PIN', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { NextRequest, NextResponse } = await import('next/server.js');
  const db = new PGlite();
  const client = {
    query: (query, params) => query.includes('create extension if not exists pgcrypto;')
      ? db.exec(query.replace('create extension if not exists pgcrypto;', ''))
      : db.query(query, params),
    connect: async () => client,
    release() {},
  };
  const api = loadTs('lib/fuel-ledger.ts', {
    './db': { getDb: () => client },
    './asset-history-schema': { installAssetHistoryTriggers: async () => {} },
    './asset-register-uploads': {}, './account-profile': {}, './owner-app-access': {},
  });
  try {
    const tank = 'cccccccc-aaaa-4ddd-bbbb-cccccccccccc';
    const asset = 'dddddddd-aaaa-4ddd-bbbb-cccccccccccc';
    const code = 'FUEL-123';
    await db.exec(`
      create table asset_register_items(id uuid primary key, user_id text, title text, kind text, brand_name text,
        model_name text, typed_model_name text, hours numeric, specs_json jsonb, valuation_run_id uuid, equipment_family_id uuid);
      create table valuation_runs(id uuid primary key, equipment_family_id uuid);
      create table equipment_families(id uuid primary key, family_key text, family_label text, is_propelled boolean);
      insert into equipment_families values ('${asset}', 'tractor', 'Tractor', true);
      insert into asset_register_items(id,user_id,title,kind,equipment_family_id)
        values ('${asset}', 'owner', 'Test', 'tractor', '${asset}');
    `);
    await api.ensureFuelLedgerTables();
    await db.query(`insert into fuel_storage_units(id,user_id,name,fuel_type,capacity_litres,current_litres,public_fuel_storage_code,pin_enabled)
      values ($1,'owner','Tank A','Diesel',1000,600,$2,false)`, [tank, code]);
    await api.saveFuelStoragePin('owner', tank, '1234');
    const verified = await api.verifyFuelStoragePin(code, '1234');
    assert.ok(verified.ok);
    const response = NextResponse.json({ ok: true });
    api.applyFuelStorageSessionCookie(response, { storageId: tank, ownerUserId: 'owner', publicFuelStorageCode: code,
      pinUpdatedAtIso: verified.pinUpdatedAtIso }, true);
    const request = new NextRequest('https://www.atasset.co.za/api/fuel-scan/storage/FUEL-123/desktop',
      { headers: { cookie: response.cookies.toString() } });
    const access = await api.authorizeFuelStorageScanAccess(request, code, { desktopTank: true });
    assert.ok(access.ok);
    assert.equal((await api.authorizeFuelStorageScanAccess(request, code)).ok, false);
    const location = { latitude: -33, longitude: 19, capturedAtIso: new Date().toISOString() };
    const scan = { location, pinRevision: access.storage.pinUpdatedAtIso };
    const draft = { name: 'Updated tank', fuelType: 'Diesel', capacityLitres: 1200, reorderLevelLitres: 100,
      expectedCurrentLitres: 600, currentLitres: 650, auditReason: 'Physical dip reading', auditActorName: 'Tank PIN',
      adjustmentAt: '2026-12-18T00:25:00.000Z', adjustmentPerson: 'Thabo Mokoena', adjustmentNote: 'Rechecked' };
    await assert.rejects(api.updateFuelStorage('owner', tank, { ...draft, adjustmentPerson: ' ' }, scan), /person responsible/);
    await api.updateFuelStorage('owner', tank, draft, scan);
    const adjustment = (await db.query("select operator_name, added_by_name, note, issue_time::text as time from fuel_storage_events where event_type='adjustment'")).rows;
    assert.deepEqual(adjustment, [{ operator_name: 'Thabo Mokoena', added_by_name: 'Tank PIN',
      note: 'Physical dip reading: Rechecked', time: '02:25:00' }]);
    const issue = { userId: 'owner', addedByName: 'Tank PIN', storageId: tank, assetId: asset, usageMetric: 'none',
      issueDate: '2020-01-01', tankBalanceTreatment: 'not_sure', idempotencyKey: 'test-issue', litres: 15,
      assetFuelPercentBefore: 20, assetFuelPercentAfter: 55, operatorName: 'Operator', activityText: 'Moving feed', workAreaText: 'Field' };
    const result = await api.recordMissingFuelAssetIssue(issue, scan);
    assert.equal(result.storage.balanceNeedsChecking, true);
    assert.equal(result.event.latitude, -33);
    assert.equal((await api.recordMissingFuelAssetIssue(issue, scan)).event.id, result.event.id);
    const reconciled = await api.reconcileFuelStorageBalance({ userId: 'owner', storageId: tank, currentLitres: 635,
      addedByName: 'Tank PIN', measurementDate: '2020-01-03', measurementTime: '08:00', idempotencyKey: 'test-reconcile' }, scan);
    assert.equal(reconciled.storage.currentLitres, 635);
    assert.equal((await db.query('select actor_type from asset_scan_events')).rows[0].actor_type, 'scan_pin');
    assert.equal((await db.query('select * from fuel_storage_events where latitude=-33 and longitude=19')).rows.length, 3);
    const reading = { currentLitres: 0, clientEventId:'qr-reading-empty', revision:new Date(reconciled.storage.updatedAtIso).toISOString(), addedByName:'Tank PIN' };
    const empty = await api.recordScannedReading(reconciled.storage, reading, scan);
    assert.equal(empty.event.eventType, 'dip');
    assert.equal(empty.storage.currentLitres, 0);
    await assert.rejects(api.recordScannedReading(reconciled.storage, {...reading, clientEventId:'qr-stale'}, scan), /Tank changed/);
    await api.saveFuelStoragePin('owner', tank, '6879');
    await assert.rejects(api.recordScannedReading(empty.storage, {...reading, clientEventId:'qr-new'}, scan), /access changed/);
    await assert.rejects(api.updateFuelStorage('owner', tank, draft, scan), /access changed/);
    assert.equal((await api.authorizeFuelStorageScanAccess(request, code, { desktopTank: true })).ok, false);
  } finally {
    await db.close();
  }
});

test('stock review validates each visible page and checks the complete draft before saving', () => {
  const source = fuelClient.slice(fuelClient.indexOf('function tankFieldErrors('), fuelClient.indexOf('function formatTankNumber('))
    + fuelClient.slice(fuelClient.indexOf('function adjustmentErrors('), fuelClient.indexOf('function adjustmentTime('));
  const check = vm.runInNewContext(ts.transpileModule(source + '\nadjustmentErrors;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText);
  const tank = { currentLitres: '7000', capacityLitres: '8000' };
  const draft = { reading: '6850', reason: '' };
  assert.ok(check(tank, { ...draft, reading: '8001' }).reading);
  assert.ok(check(tank, { ...draft, reading: '7000' }).reading);
  assert.equal(check(tank, draft).reason, undefined);
  draft.stage = 'reason';
  assert.ok(check(tank, draft).reason);
  draft.reason = 'Other';
  assert.ok(check(tank, draft).explanation);
  draft.explanation = 'Manual correction';
  draft.stage = 'person';
  assert.ok(check(tank, { ...draft, person: '  ' }).person);
  draft.stage = 'review';
  assert.ok(check(tank, draft).person);
  draft.person = 'Thabo Mokoena';
  assert.deepEqual(Object.keys(check(tank, draft)), []);
  assert.ok(check(tank, { ...draft, reading: '-1' }).reading);
});

test('bulk fuel matches only serials, rolls back invalid batches and replays safely', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const client = {
    query: (query, params) => query.includes('create extension if not exists pgcrypto;')
      ? db.exec(query.replace('create extension if not exists pgcrypto;', ''))
      : db.query(query, params),
    connect: async () => client,
    release() {},
  };
  const api = loadTs('lib/fuel-ledger.ts', {
    './db': { getDb: () => client },
    './asset-history-schema': { installAssetHistoryTriggers: async () => {} },
    './asset-register-uploads': {}, './account-profile': {}, './owner-app-access': {},
  });
  try {
    const tank = 'cccccccc-aaaa-4ddd-bbbb-cccccccccccc';
    const asset = 'dddddddd-aaaa-4ddd-bbbb-cccccccccccc';
    const code = 'FUEL-123';
    await db.exec(`
      create table asset_register_items(id uuid primary key, user_id text, title text, kind text, brand_name text,
        model_name text, typed_model_name text, hours numeric, specs_json jsonb, valuation_run_id uuid, equipment_family_id uuid);
      create table valuation_runs(id uuid primary key, equipment_family_id uuid);
      create table equipment_families(id uuid primary key, family_key text, family_label text, is_propelled boolean);
      insert into equipment_families values ('${asset}', 'tractor', 'Tractor', true);
      insert into asset_register_items(id,user_id,title,kind,equipment_family_id)
        values ('${asset}', 'owner', 'Test', 'tractor', '${asset}');
    `);
    await api.ensureFuelLedgerTables();
    await db.query(`insert into fuel_storage_units(id,user_id,name,fuel_type,capacity_litres,current_litres,public_fuel_storage_code,pin_enabled)
      values ($1,'owner','Tank A','Diesel',1000,600,$2,false)`, [tank, code]);

    await db.exec("alter table asset_register_items add column serial_number text; update asset_register_items set serial_number='001-B'");
    const row = {serial:'001-b', date:'01/02/2020', time:'09:15', litres:'100', before:'15%', after:'80%',
      operator:'Johan', activity:'Moving feed', place:'Barn', notes:'Test', unit:'N/A', balance:'Deduct', assetId:'forged'};
    const save = (rows, files) => api.recordFuelBatch({userId:'owner',storageId:tank}, rows, 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', false, files);
    const pdf = new File(['%PDF-1.4 test'], 'test.pdf', {type:'application/pdf'});
    const files = new Map([[0,pdf]]);
    const evidenceCount = async () => (await db.query('select count(*)::int as n from fuel_late_entry_evidence')).rows[0].n;
    await assert.rejects(save([{...row,fuelType:'Petrol'}]),/does not match/);
    await assert.rejects(save([row,{...row,time:'10:00',litres:'501'}],files), /Row 2.*stock/);
    await assert.rejects(save([row],new Map([[0,new File(['bad'],'bad.pdf',{type:'application/pdf'})]])), /content does not match/);
    assert.equal(await evidenceCount(),0);
    const balance = async () => Number((await db.query('select current_litres from fuel_storage_units where id=$1',[tank])).rows[0].current_litres);
    for (const serial of ['', 'Test', asset, '1-B']) await assert.rejects(save([{...row,serial}]), /serial number/);
    await assert.rejects(save([row,{...row,time:'10:00',litres:'501'}]), /Row 2.*stock/);
    await assert.rejects(save([row,row]), /matches a fuel entry/);
    assert.equal(await balance(),600);
    assert.equal((await db.query('select * from asset_scan_events')).rows.length,0);
    const rows = [row,{...row,litres:'75',balance:'Already reflected'},{...row,litres:'30',balance:'Not sure'}];
    await save(rows,files);
    await save(rows,files);
    assert.equal(await evidenceCount(),1);
    const evidence = (await db.query('select e.id, e.issue_time, f.file_name from fuel_storage_events e join fuel_late_entry_evidence f on e.evidence_id=f.id')).rows[0];
    assert.equal(evidence.file_name,'test.pdf');
    assert.equal(evidence.issue_time,null);
    assert.equal(await api.getFuelLateEntryEvidence('other',evidence.id),null);
    assert.equal((await api.getFuelLateEntryEvidence('owner',evidence.id)).fileName,'test.pdf');
    assert.equal(await balance(),500);
    const events = (await db.query('select asset_id,work_area_text,note from asset_scan_events')).rows;
    assert.equal(events.length,3);
    assert.deepEqual(events[0],{asset_id:asset,work_area_text:'Barn',note:'Test'});
    const history = () => api.storageHistory('owner',tank);
    const change = (data,proof) => api.changeStorageMovement('owner',tank,data,proof);
    assert.equal((await history()).length,3);
    assert.equal((await api.storageHistory('other',tank)).length,0);
    const second='cccccccc-aaaa-4ddd-bbbb-cccccccccccd';
    await db.query(`insert into fuel_storage_units(id,user_id,name,fuel_type,capacity_litres,current_litres,public_fuel_storage_code,pin_enabled)
      values ($1,'owner','Tank B','Diesel',1000,300,'FUEL-456',false)`, [second]);
    await api.changeStorageMovement('owner',second,{action:'delivery',date:'2020-02-03',litres:50,supplier:'Test',total:1000,key:'second-delivery',current:300});
    const all=await api.storageHistory('owner',null);
    assert.equal(all.length,4);
    assert.equal(all.filter(e=>e.storageId===tank && !e.anchored).length,3);
    assert.equal(all.find(e=>e.storageId===second).current,350);
    assert.equal((await api.storageHistory('other',null)).length,0);
    const delivery = {action:'delivery',date:'2020-02-02',litres:200,supplier:'Farm',total:4200,key:'delivery-001',current:500};
    await change(delivery,pdf);
    await change(delivery,pdf);
    assert.equal(await balance(),700);
    const incoming = (await history()).find(e=>e.eventType==='stock_in');
    assert.equal((await api.getFuelLateEntryEvidence('owner',incoming.id)).fileName,'test.pdf');
    await assert.rejects(change({...incoming,action:'edit',date:delivery.date,litres:600}),/capacity/);
    const used = (await history()).find(e=>e.id===evidence.id);
    const edit = {...used,action:'edit',date:'2020-02-01',litres:80,prior:15,level:80,metric:'hours',reading:120,operator:'Operator',activity:'Moving feed',place:'Barn'};
    await change(edit);
    assert.equal(await balance(),720);
    await assert.rejects(change(edit),/changed/);
    const revise = async treatment => {
      const latest = (await history()).find(e => e.id === used.id);
      await change({...edit, revision:latest.revision, tankRevision:latest.tankRevision, treatment});
      assert.equal((await history()).filter(e => e.id === used.id).length, 1);
    };
    await revise('not_yet_reflected');
    assert.equal(await balance(),720);
    await revise('already_reflected');
    assert.equal(await balance(),800);
    await revise('not_sure');
    assert.equal(await balance(),800);
    await revise('not_yet_reflected');
    assert.equal(await balance(),720);
    assert.equal((await api.getFuelLateEntryEvidence('owner',used.id)).fileName,'test.pdf');
    assert.equal(Number((await db.query('select fuel_litres from asset_scan_events where fuel_storage_event_id=$1',[used.id])).rows[0].fuel_litres),80);
    await api.reconcileFuelStorageBalance({userId:'owner',storageId:tank,currentLitres:650,measurementDate:'2020-02-04',measurementTime:'12:00',idempotencyKey:'dip-history'});
    assert.equal((await api.storageHistory("owner",null)).find(e=>e.storageId===second).anchored,false);
    assert.equal(await balance(),650);
    await change({...(await history()).find(e=>e.id===used.id),action:'delete'});
    assert.equal(await balance(),650);
    assert.equal((await history()).some(e=>e.id===used.id),false);
    assert.equal(await api.getFuelLateEntryEvidence('owner',used.id),null);
    await change({...(await history()).find(e=>e.id===incoming.id),action:'delete'});
    assert.equal(await balance(),650);
    await assert.rejects(change({...delivery,current:650}),/deleted/);
    const deletionLog=(await db.query('select * from fuel_ledger_audit_events where record_id=$1',[incoming.id])).rows;
    assert.equal(deletionLog.length,1);
    assert.equal(deletionLog[0].action,'deleted');
    assert.equal(deletionLog[0].before_snapshot,null);
    assert.equal(deletionLog[0].after_snapshot,null);
    await db.exec("insert into asset_register_items(id,user_id,serial_number) values(gen_random_uuid(),'owner','001-B')");
    await assert.rejects(save([row]), /Ambiguous/);
    const dip = {mode:'dip',expectedCurrentLitres:650,currentLitres:640,clientEventId:'reading-1'};
    await assert.rejects(api.recordFuelStorageStock('owner',tank,{...dip,expectedCurrentLitres:600}), /balance changed/);
    assert.equal(await balance(),650);
    await api.recordFuelStorageStock('owner',tank,dip);
    await api.recordFuelStorageStock('owner',tank,dip);
    assert.equal(await balance(),640);
    assert.equal((await history()).filter(e=>e.eventType==='dip' && e.storageLevelAfter===640).length,1);
  } finally { await db.close(); }
});
test('bulk slips match owner serials, roll back all costs and replay once', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const client = {
    query: (query, params) => query.includes('create extension if not exists pgcrypto;')
      ? db.exec(query.replace('create extension if not exists pgcrypto;', ''))
      : db.query(query, params),
    connect: async () => client,
    release() {},
  };
  const api = loadTs('lib/fuel-ledger.ts', {
    './db': { getDb: () => client },
    './asset-history-schema': { installAssetHistoryTriggers: async () => {} },
    './asset-register-uploads': {buildAssetRegisterUploadUrl: () => ''}, './account-profile': {}, './owner-app-access': {},
  });
  try {
    const tank = 'cccccccc-aaaa-4ddd-bbbb-cccccccccccc';
    const asset = 'dddddddd-aaaa-4ddd-bbbb-cccccccccccc';
    const code = 'FUEL-123';
    await db.exec(`
      create table asset_register_items(id uuid primary key, user_id text, title text, kind text, brand_name text,
        model_name text, typed_model_name text, selected_method text, updated_at timestamptz, hours numeric, specs_json jsonb, valuation_run_id uuid, equipment_family_id uuid);
      create table valuation_runs(id uuid primary key, equipment_family_id uuid);
      create table equipment_families(id uuid primary key, family_key text, family_label text, is_propelled boolean);
      insert into equipment_families values ('${asset}', 'tractor', 'Tractor', true);
      insert into asset_register_items(id,user_id,title,kind,equipment_family_id)
        values ('${asset}', 'owner', 'Test', 'tractor', '${asset}');
    `);
    await api.ensureFuelLedgerTables();
    await db.exec(`
      create table document_capture_requests (id uuid primary key);
      alter table fuel_slips add constraint fuel_slips_capture_request_fkey
        foreign key (capture_request_id) references document_capture_requests(id) on delete restrict;
    `);
    await db.query(`insert into fuel_storage_units(id,user_id,name,fuel_type,capacity_litres,current_litres,public_fuel_storage_code,pin_enabled)
      values ($1,'owner','Tank A','Diesel',1000,600,$2,false)`, [tank, code]);

    await db.exec("alter table asset_register_items add column serial_number text, add column if not exists lifecycle_state text; update asset_register_items set serial_number='001-B'");
    const row = {serial:'001-b', date:'01/02/2020', time:'09:15', litres:'100', before:'15%', after:'80%',
      operator:'Johan', activity:'Moving feed', place:'Barn', notes:'Test', unit:'N/A', balance:'Deduct', assetId:'forged'};
    const slip = {...row, supplierName:'Garage', fuelType:'Diesel', pricePerLitre:'21.50', slipNumber:'0123'};
    const save = (rows, id = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa') => api.recordFuelSlipBatch('owner', {}, rows, id);
    const counts = async () => (await db.query('select (select count(*) from fuel_slips)::int as slips, (select count(*) from asset_invoices)::int as costs')).rows[0];
    await assert.rejects(save([slip, {...slip,serial:asset}]), /Row 2.*Unknown/);
    await assert.rejects(save([slip, slip]), /Row 2.*matches/);
    assert.deepEqual(await counts(), {slips:0, costs:0});
    await assert.rejects(api.saveAssetFuelCapacity('other',asset,90),/unavailable/);
    await api.saveAssetFuelCapacity('owner',asset,90);
    await assert.rejects(save([slip]),/capacity/);
    await assert.rejects(api.recordFuelBatch({userId:'owner',storageId:tank},[row],'aaaaaaab-aaaa-4aaa-aaaa-aaaaaaaaaaaa'),/capacity/);
    assert.deepEqual(await counts(), {slips:0,costs:0});
    await api.saveAssetFuelCapacity('owner',asset,110);
    await save([slip]);
    await save([slip]);
    assert.equal((await api.listAssetFuelHistory('owner',asset))[0].assetTankLitres,110);
    await assert.rejects(api.recordFuelBatch({userId:'owner',storageId:tank},[row],'aaaaaaab-aaaa-4aaa-aaaa-aaaaaaaaaaaa'),api.FuelDuplicateError);
    await api.saveAssetFuelCapacity('owner',asset,null);
    assert.deepEqual(await counts(), {slips:1, costs:1});
    const result = (await db.query('select asset_register_item_id, total_amount::int as amount, work_area_text from fuel_slips')).rows[0];
    assert.deepEqual(result, {asset_register_item_id:asset,amount:2150,work_area_text:'Barn'});
    await assert.rejects(save([slip], 'bbbbbbbb-aaaa-4aaa-aaaa-aaaaaaaaaaaa'), /matches/);
    const manual = {...assetSlip, assetId:asset, supplierName:'Garage', slipNumber:'01-23', workAreaText:'Farm'};
    await assert.rejects(api.saveFuelSlipTransaction('owner',manual), /Possible duplicate/);
    await assert.rejects(api.saveFuelSlipTransaction('owner',manual,{},'scan_pin'), /Possible duplicate/);
    const existing = (await db.query('select id from fuel_slips')).rows[0].id;
    assert.equal(await api.possibleFuelDuplicate('owner',manual,existing),false);
    assert.equal(await api.possibleFuelDuplicate('another',manual),false);
    assert.deepEqual(await counts(), {slips:1, costs:1});
    const batch = [2,3].map(n => ({...slip, litres:String(n), slipNumber:'QA-'+n, time:'10:0'+n}));
    const key = 'eeeeeeee-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
    await save(batch, key);
    await save(batch, key);
    assert.deepEqual(await counts(), {slips:3, costs:3});
    assert.deepEqual((await db.query('select count(distinct bulk_row_id)::int as keys, count(capture_request_id)::int as captures from fuel_slips')).rows[0], {keys:3,captures:0});
    assert.equal(Number((await db.query('select current_litres from fuel_storage_units')).rows[0].current_litres),600);
    await db.exec("alter table asset_register_items add column if not exists meter_confirmed_at timestamptz");
    for (const metric of ['hours', 'km']) {
      await db.query(`update asset_register_items set hours=1000, fuel_percent=75,
        meter_confirmed_at='2020-04-01T10:00:00Z', specs_json=$1::jsonb`, [JSON.stringify({usageMode:metric})]);
      const field = metric === 'km' ? 'odometerReading' : 'hourMeterReading';
      const record = (day, reading, fuelSlipId) => api.saveFuelSlipTransaction('owner', {
        ...manual, fuelSlipId, litres:metric === 'km' ? 20 : 10, documentDate:day, slipNumber:metric + day, usageNotApplicable:reading == null, [field]:reading,
      });
      await record('2020-03-01', 700);
      await record('2020-03-30', 900);
      const invalid = {name:'FuelFieldError', field:'usageReading'};
      await assert.rejects(record('2020-03-15', 699), invalid);
      await assert.rejects(record('2020-03-15', 901), invalid);
      await assert.rejects(record('2020-04-02', 999), invalid);
      const missing = await record('2020-03-15', null);
      const corrected = await record('2020-03-15', 800, missing.fuelSlip.id);
      assert.equal(corrected.fuelSlip[field], 800);
      assert.equal(corrected.fuelSlip.usageNotApplicable, false);
      await assert.rejects(record('2020-03-15', 901, missing.fuelSlip.id), invalid);
      await record('2020-03-15', 810, missing.fuelSlip.id);
      const state = (await db.query('select hours::int, fuel_percent::int from asset_register_items')).rows[0];
      assert.deepEqual(state, {hours:1000, fuel_percent:75});
    }
    await db.exec("insert into asset_register_items(id,user_id,serial_number) values(gen_random_uuid(),'owner','001-B')");
    await assert.rejects(save([slip], 'cccccccc-aaaa-4aaa-aaaa-aaaaaaaaaaaa'), /Ambiguous/);
  } finally { await db.close(); }
});

test('fuel sheet validation associates concurrent failures with their own columns', () => {
  const { checkFuelRow, example, slipExample } = loadTs('lib/fuel-sheet.ts');
  for (const slips of [false, true]) {
    const valid = slips ? slipExample : example;
    assert.ok(checkFuelRow(valid, slips).entry);
    const { errors, entry } = checkFuelRow({...valid, date:'31/02/2025', litres:'-1', before:'200', place:''}, slips);
    assert.equal(entry, undefined);
    assert.equal(errors.serial, undefined);
    assert.match(errors.date, /DD.MM.YYYY/);
    assert.match(errors.litres, /positive/);
    assert.match(errors.before, /percentage/);
    assert.match(errors.place, /place/);
    assert.equal(checkFuelRow({...valid, date:''}, slips).errors.date, 'Enter a date.');
  }
  const { errors } = checkFuelRow({...slipExample, supplierName:'', cardLast4:'12', vatRate:'130'}, true);
  assert.deepEqual(Object.keys(errors).sort(), ['cardLast4','supplierName','vatRate']);
});

test('fuel sheets format typed digits, normalise pasted aliases and reject unknowns', () => {
  const { fuelCellValue, parseSlip, fromCells, example, slipExample, parseEntry } = loadTs('lib/fuel-sheet.ts');
  const type = (key, digits) => [...digits].reduce((value, digit) => fuelCellValue(key, value + digit, true), '');
  assert.equal(type('date','01022026'), '01/02/2026');
  assert.equal(type('time','0830'), '08:30');
  assert.equal(fuelCellValue('date','2026-02-01'), '01/02/2026');
  assert.equal(fuelCellValue('time','930'), '09:30');
  assert.equal(fuelCellValue('fuelType','Diesel exhaust fluid'), 'AdBlue');
  assert.equal(fuelCellValue('unit','ure'), 'Hours');
  assert.equal(fuelCellValue('unit','na'), 'N/A');
  const cells = [['001', '01022026', '0830', 'ULP 95','KMs']];
  const [row] = fromCells(cells,0,false,['serial','date','time','fuelType','unit']);
  assert.deepEqual(row,{serial:'001',date:'01/02/2026',time:'08:30',fuelType:'Petrol',unit:'km'});
  const [oldSlip] = fromCells([['Serial number','Date','Time','Fuel type','Usage unit'], ...cells],0,true);
  assert.deepEqual(oldSlip,{serial:'001',date:'01/02/2026',fuelType:'Petrol',unit:'km'});
  const entry = parseSlip({...slipExample, date:'01022026', time:'0830', fuelType:'Diesel 50ppm', unit:'hrs', reading:'200'});
  assert.equal(entry.documentDate,'2026-02-01');
  assert.equal(entry.documentTime,null);
  assert.equal(entry.fuelType,'Diesel');
  assert.equal(entry.hourMeterReading,200);
  for (const invalid of [{date:'31022026'}, {fuelType:'petrol diesel'}, {unit:'miles'}])
    assert.throws(()=>parseSlip({...slipExample,...invalid}));
  const stored = parseEntry({...example,unit:'hrs',date:'01022026',time:'0830',fuelType:'diesel 50ppm'});
  assert.equal(stored.usageMetric,'hours');
  assert.equal(stored.issueDate,'2026-02-01');
  assert.equal(stored.issueTime,null);
  assert.equal(stored.expectedFuelType,'Diesel');
  assert.equal(parseEntry({...example,unit:'%',reading:'50%'}).usageMetric,'percentage');
  assert.throws(()=>parseEntry({...example,unit:'miles'}));
});

test('bulk slip columns preserve serials, cents, place, payment and VAT', () => {
  const { slipLabels, slipExample, fromCells, parseSlip, parseEntry, example } = loadTs('lib/fuel-sheet.ts');
  const { readPartsCsv } = loadTs('lib/parts-network-csv.ts');
  assert.ok(!Object.values(slipLabels).includes('Tank code'));
  assert.throws(()=>fromCells([['Serial number','Tank code'],['001','T1']],0,true),/unknown columns/);
  assert.throws(()=>parseSlip({...slipExample,serial:''}),/serial number/);
  const keys = Object.keys(slipLabels).reverse();
  const row = {...slipExample, serial:'0012', pricePerLitre:'', totalAmount:'2700,00',
    vatIncluded:'Yes', vatAmount:'100', vatRate:'15%', unit:'km', reading:'12345'};
  const csv = [keys.map(k => slipLabels[k]), keys.map(k => row[k])].map(r => r.join(';')).join('\n');
  const slip = parseSlip(fromCells(readPartsCsv(csv), 0, true)[0]);
  assert.equal(slip.serial,'0012');
  assert.equal(slip.pricePerLitre,22.5);
  assert.equal(slip.vatRate,15);
  assert.equal(slip.vatIncluded,true);
  assert.equal(slip.odometerReading,12345);
  assert.equal(slip.cardLast4,'0123');
  assert.equal(slip.workAreaText,'North field');
  assert.throws(() => parseSlip({...row, pricePerLitre:'20'}), /Check litres/);
  assert.throws(() => parseSlip({...row, cardLast4:'123456789'}), /four card digits/);
  assert.throws(() => parseSlip({...row, place:''}), /place/);
  assert.equal(parseEntry(example).tankBalanceTreatment,'not_yet_reflected');
});

test('asset slips never change tank stock, including mixed batches and retries', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { NextRequest, NextResponse } = await import('next/server.js');
  const db = new PGlite();
  const client = {
    query: (query, params) => query.includes('create extension if not exists pgcrypto;')
      ? db.exec(query.replace('create extension if not exists pgcrypto;', ''))
      : db.query(query, params),
    connect: async () => client,
    release() {},
  };
  const api = loadTs('lib/fuel-ledger.ts', {
    './db': { getDb: () => client },
    './asset-history-schema': { installAssetHistoryTriggers: async () => {} },
    './asset-register-uploads': {buildAssetRegisterUploadUrl: id=>id?'/uploads/'+id:''}, './account-profile': {}, './owner-app-access': {},
  });
  try {
    const tank = 'cccccccc-aaaa-4ddd-bbbb-cccccccccccc';
    const asset = 'dddddddd-aaaa-4ddd-bbbb-cccccccccccc';
    const code = 'FUEL-123';
    await db.exec(`
      create table asset_register_items(id uuid primary key, user_id text, title text, kind text, brand_name text,
        model_name text, typed_model_name text, hours numeric, specs_json jsonb, valuation_run_id uuid, equipment_family_id uuid);
      create table valuation_runs(id uuid primary key, equipment_family_id uuid);
      create table equipment_families(id uuid primary key, family_key text, family_label text, is_propelled boolean);
      insert into equipment_families values ('${asset}', 'tractor', 'Tractor', true);
      insert into asset_register_items(id,user_id,title,kind,equipment_family_id)
        values ('${asset}', 'owner', 'Test', 'tractor', '${asset}');
    `);
    await api.ensureFuelLedgerTables();
    await db.query(`insert into fuel_storage_units(id,user_id,name,fuel_type,capacity_litres,current_litres,public_fuel_storage_code,pin_enabled)
      values ($1,'owner','Tank A','Diesel',1000,600,$2,false)`, [tank, code]);

    await db.exec("alter table asset_register_items add column serial_number text; update asset_register_items set serial_number='001-B'");

    await db.exec("alter table asset_register_items add column if not exists selected_method text, add column if not exists updated_at timestamptz, add column if not exists fuel_percent integer");
    const schema=loadTs('lib/asset-history-schema.ts',{'./db':{getDb:()=>client}});
    await db.exec(schema.ASSET_HISTORY_SCHEMA+schema.ASSET_HISTORY_TRIGGERS);
    const batch='cccccccc-aaaa-4ddd-bbbb-ccccccccccca';
    const save=(rows,key=batch,confirmed=false)=>api.recordFuelSlipBatch('owner',{auditActorUserId:'owner'},rows,key,confirmed);
    const purchase={tank:code,supplierName:'Garage',fuelType:'Diesel',date:'01/01/2025',litres:'250',pricePerLitre:'20.50'};
    const fill={...purchase,tank:'',serial:'001-b',before:'20',after:'90',unit:'N/A',operator:'Jane',place:'Farm',activity:'Hauling',cardLast4:'0012',assetId:'forged'};
    await assert.rejects(save([fill,{...fill,serial:'Test'}]),/Row 2: Unknown serial/);
    await assert.rejects(save([fill,purchase]),/Row 2:.*Fuel Storage/);
    await assert.rejects(save([{...fill,tank:code}]),/Row 1:.*Fuel Storage/);
    await assert.rejects(save([fill,fill]),/duplicate/);
    assert.equal((await db.query('select * from fuel_slips')).rows.length,0);
    assert.equal((await db.query('select * from asset_invoices')).rows.length,0);
    assert.equal(await save([fill]),true);
    assert.equal(await save([fill]),false);
    await assert.rejects(save([fill],tank),/duplicate/);
    assert.equal((await db.query('select * from fuel_slips')).rows.length,1);
    assert.equal(Number((await db.query('select current_litres from fuel_storage_units')).rows[0].current_litres),600);
    const invoices=(await db.query('select * from asset_invoices')).rows;
    assert.equal(invoices.length,1);
    assert.equal(invoices[0].asset_register_item_id,asset);
    assert.equal(Number(invoices[0].total_inc_vat),5125);
    assert.equal((await db.query('select work_area_text from asset_scan_events')).rows[0].work_area_text,'Farm');
    await db.exec("insert into asset_register_items(id,user_id,serial_number) values(gen_random_uuid(),'owner','001-B')");
    await assert.rejects(save([fill],tank),/Ambiguous/);
    // A receipt posted by an older client as a delivery must stay read-only.
    const legacy = (await db.query("update fuel_slips set target_type='storage_tank',storage_id=$1,asset_register_item_id=null returning id", [tank])).rows[0].id;
    await assert.rejects(api.deleteFuelSlipTransaction('owner',legacy), /belongs to Fuel Storage/);
    await assert.rejects(api.saveFuelSlipTransaction('owner',{...assetSlip,assetId:asset,id:legacy,supplierName:'Depot',workAreaText:'Farm'}), /belongs to Fuel Storage/);
    assert.equal((await db.query('select record_status from fuel_slips')).rows[0].record_status,'active');
    await db.query("update fuel_slips set target_type='asset',asset_register_item_id=$1,storage_id=null",[asset]);
    await db.exec("create table asset_register_uploads(id text,user_id text,upload_category text); insert into asset_register_uploads values('receipt','owner','fuel-slip'),('unrelated','owner','other'); update fuel_slips set upload_id='receipt'");
    await assert.rejects(api.deleteFuelSlipTransaction('other',legacy),/not found/);
    await assert.rejects(api.deleteFuelSlipTransaction('owner',legacy,{}, {after:async()=>{throw Error('rollback');}}),/rollback/);
    assert.equal((await db.query('select * from asset_invoices')).rows.length,1);
    await api.deleteFuelSlipTransaction('owner',legacy,{actor:{userId:'operator',name:'Operator'}});
    for(const table of ['fuel_slips','asset_invoices','asset_scan_events']) {
      assert.equal((await db.query('select * from '+table)).rows.length,0);
    }
    const audit=(await db.query('select * from fuel_ledger_audit_events where record_id=$1',[legacy])).rows;
    assert.equal(audit.length,1);
    assert.equal(audit[0].actor_user_id,'operator');
    assert.equal(audit[0].action,'deleted');
    assert.deepEqual((await db.query('select id from asset_register_uploads')).rows,[{id:'unrelated'}]);
    assert.equal((await db.query("select 1 from asset_history_events where before_data::text like '%lastFuelSlipId%' or after_data::text like '%lastFuelSlipId%'")).rows.length,0);
    assert.equal(audit[0].before_snapshot,null);
    assert.equal(audit[0].after_snapshot,null);
    const deleted=(await db.query("select * from asset_history_events where record_id=$1 order by created_at desc",[legacy])).rows;
    assert.equal(deleted[0].operation,'DELETE');
    assert.equal(deleted[0].actor_name,'Operator');
    assert.ok(deleted.every(r=>!Object.keys(r.before_data).length && !Object.keys(r.after_data).length));
    await assert.rejects(db.query("update asset_history_events set actor_name='other' where record_id=$1",[legacy]),/append-only/);
    await assert.rejects(save([fill]),/deleted/);
    await assert.rejects(api.deleteFuelSlipTransaction('owner',legacy),/not found/);
    await api.saveAssetFuelCapacity('owner',asset,200);
    assert.equal(await api.readAssetFuelCapacity('owner',asset),200);
    assert.equal(await api.readAssetFuelCapacity('other',asset),null);
    await api.saveAssetFuelCapacity('owner',asset,null);
    assert.equal(await api.readAssetFuelCapacity('owner',asset),null);
    assert.equal(Number((await db.query('select current_litres from fuel_storage_units')).rows[0].current_litres),600);
  }finally{await db.close();}
});

test('fuel sheet range paste respects visible columns and named imports retain their fields', () => {
  const { fromCells, columns, example } = loadTs('lib/fuel-sheet.ts');
  const visible = ['serial', 'litres', 'date', 'place'];
  assert.deepEqual(fromCells([['65', '12/12/2025'], ['30', '13/12/2025']], 1, false, visible), [
    { litres: '65', date: '12/12/2025' }, { litres: '30', date: '13/12/2025' }
  ]);
  assert.deepEqual(fromCells([['Place', 'Serial number'], ['West', '001']], 0, true, visible),
    [{ place: 'West', serial: '001' }]);
  assert.deepEqual(fromCells([columns.map(key => example[key])], 0, false, visible), [example]);
  assert.throws(() => fromCells([['West', 'Overflow']], 3, false, visible), /Extra cells/);
});

test('Storage bulk edits count populated targets, preserve other cells and validate affected fields', () => {
  const { bulkTargets, planEdit, fields, groups, loadVisibility } = loadTs('app/fuel/batch-tools.ts');
  const { labels } = loadTs('lib/fuel-sheet.ts');
  assert.deepEqual(Object.values(groups).flat().sort(), Object.keys(labels).sort());
  assert.equal(new Set(fields).size, 11);
  assert.ok(!fields.includes('balance') && !fields.includes('fuelType'));
  assert.deepEqual(loadVisibility('no-browser'), ['notes', 'fuelType']);
  const rows = [{serial:'A', operator:'Anna'}, {serial:'B', after:'80'}, {operator:'  '}, {serial:'C'}];
  const index = new Map([['B', {title:'Tractor',usageMetric:'hours'}],['D', null]]);
  assert.deepEqual(bulkTargets(rows, []), [0,1,3]);
  const targets = bulkTargets(rows, [0,1,2]);
  assert.deepEqual(targets, [0,1]);
  const edit = (field, value, replace = false) => planEdit(rows, targets, field, value, replace, index);
  const fill = edit('operator','Johan');
  assert.equal(fill.changed,1);
  assert.equal(fill.next[0],rows[0]);
  assert.equal(fill.next[1].operator,'Johan');
  assert.equal(fill.next[3],rows[3]);
  assert.equal(rows[1].operator,undefined);
  assert.equal(edit('operator','Johan',true).changed,2);
  assert.equal(edit('operator','Anna',true).changed,1);
  assert.equal(edit('date','02012020').next[0].date,'02/01/2020');
  assert.ok(!fields.includes('time'));
  assert.equal(edit('unit','hrs').next[1].unit,'Hours');
  for (const [key, value] of [['before','81'],['after','101'],['date','31022022'],['litres','0'],
    ['unit','km'],['serial','D'],['serial','unknown'],['reading','-1']]) {
    assert.ok(edit(key,value,true).error,key);
  }
});

test('Fuel Slips tools cover exactly the slip fields and validate changes against each receipt', () => {
  const { planEdit, slipGroups, loadVisibility } = loadTs('app/fuel/batch-tools.ts');
  const { slipLabels, parseSlip } = loadTs('lib/fuel-sheet.ts');
  assert.ok(!('time' in slipLabels));
  assert.deepEqual(Object.values(slipGroups).flat().sort(), Object.keys(slipLabels).sort());
  assert.ok(loadVisibility('no-browser',true).includes('vatRate'));
  assert.ok(!loadVisibility('no-browser',true).includes('fuelType'));
  const slip = {
    serial:'GD6', supplierName:'Garage', date:'02/12/2024', fuelType:'Diesel', litres:'10',
    pricePerLitre:'20', before:'10', after:'60', unit:'km', reading:'100', operator:'Anna',
    activity:'Travel', place:'George',
  };
  const index = new Map([['GD6', {title:'Hilux',usageMetric:'km'}]]);
  const edit = (key, value, row = slip, slips = true) =>
    planEdit([row], [0], key, value, true, index, slips);
  for (const [key,value] of [['balance','Deduct'], ['fuelType','Unknown'], ['cardLast4','12345'],
    ['vatRate','101'], ['vatIncluded','Maybe'], ['vatAmount','201'], ['pricePerLitre','0'],
    ['totalAmount','195'], ['unit','%'], ['serial','missing']])
    assert.ok(edit(key,value).error, key);
  assert.ok(edit('supplierName','Shell',slip,false).error);
  assert.ok(edit('fuelType','Petrol',slip,false).error);
  assert.ok(edit('litres','9',{...slip,vatAmount:'195'}).error);
  assert.ok(edit('pricePerLitre','25',{...slip,totalAmount:'200'}).error);
  assert.equal(edit('pricePerLitre','20',{serial:'GD6'}).error,'');
  assert.equal(edit('fuelType','ulp95').next[0].fuelType,'Petrol');
  assert.equal(parseSlip(edit('pricePerLitre','22,50').next[0]).totalAmount,225);
  assert.equal(parseSlip(edit('cardLast4','0012').next[0]).cardLast4,'0012');
  assert.equal(parseSlip(edit('vatIncluded','No').next[0]).vatIncluded,false);
  const plan = planEdit([slip, {...slip, supplierName:''}], [0,1], 'supplierName', 'Shell', false, index, true);
  assert.equal(plan.changed,1);
  assert.equal(plan.next[0],slip);
  assert.equal(plan.next[1].supplierName,'Shell');
});

test('slip warnings distinguish suppliers and recognise repeated purchases and attachments', () => {
  const { slipWarnings } = loadTs('app/fuel/batch-tools.ts');
  const prior = { supplierName: 'Shell', slipNumber: '001' };
  const slip = { assetId:'a', supplierName:' SHELL ', documentDate:'2026-12-18', documentTime:'09:45', litres:40, totalAmount:800 };
  const file = { name:'slip.pdf', size:120, lastModified:200 };
  const warnings = slipWarnings([slip, {...slip, documentTime:'09:45:00'}, {...prior, supplierName:'BP'}, prior, {}],
    [prior], [file, undefined, undefined, undefined, file]);
  assert.equal(warnings[0], '');
  assert.match(warnings[1], /matches row 1/);
  assert.equal(warnings[2], '');
  assert.match(warnings[3], /saved slip/);
  assert.match(warnings[4], /Similar attachment/);
});

test('date-only tank fills use distinct readings for order and never guess ties', () => {
  const {calculateFuelConsumption} = loadTs('lib/fuel-report.ts',{'./report-theme.ts':{},'./simple-xlsx.ts':{}});
  for (const metric of ['km','hours']) {
    const fill = (reading,litres,level) => ({assetId:'qa',eventType:'asset_issue',sourceType:'desktop_late_entry',
      isLateEntry:true,issueDate:'2020-02-01',issueTimeRecorded:false,assetUsageMetric:metric,
      assetUsageReading:reading,litres,assetFuelPercentAfter:level});
    const start=fill(100,20,100), partial=fill(105,2,70), end=fill(110,3,100);
    const [result]=calculateFuelConsumption([end,start,partial]);
    assert.equal(result.average,metric==='km'?50:0.5);
    assert.deepEqual(calculateFuelConsumption([start,end,fill(110,3,100)]),[]);
    assert.deepEqual(calculateFuelConsumption([start,end,fill(null,3,50)]),[]);
  }
});

test('active fuel picks exclude disposed assets even if marked active, and past entry is scoped to one asset', () => {
  const predicate = fuelClient.slice(fuelClient.indexOf('function isIncludedFuelEntryAsset'), fuelClient.indexOf('function matchesFuelSlipAsset'));
  const choices = fuelClient.slice(fuelClient.indexOf('const includedFuelAssets ='), fuelClient.indexOf('const selectedExclusionAssets ='));
  const code = ts.transpile(predicate + choices + 'historicalEntryAssets.map(item => item.id);', {target: ts.ScriptTarget.ES2022});
  const assets = ['live', 'sold', 'other'].map(id => ({id, isActive:true, canReceiveFuel:true, disposed:id !== 'live'}));
  function pick(overrides = {}) {
    return Array.from(vm.runInNewContext(code, {
      assets, useMemo: fn => fn(), assetScan:false, scan:null, desktop:{}, initialAssetId:'sold',
      quickLaunchAssetId:'sold', initialReturnTo:'/asset-register', ...overrides,
    }));
  }
  assert.deepEqual(pick(), ['live']);
  const past = {initialReturnTo:'/disposed-assets'};
  assert.deepEqual(pick(past), ['sold']);
  assert.deepEqual(pick({...past, quickLaunchAssetId:null}), ['live']);
  assert.deepEqual(pick({...past, assetScan:true}), []);
  assert.deepEqual(pick({...past, scan:{}}), ['live']);
  assert.deepEqual(pick({...past, desktop:{workspace:true}}), ['live']);
  assert.match(ledger.slice(ledger.indexOf('async function lockBatchAssets'), ledger.indexOf('export async function recordFuelBatch')), /operationalAssetSql/);
});
