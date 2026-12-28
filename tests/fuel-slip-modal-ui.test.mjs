import loadTs from './helpers/load-ts.cjs';
import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const client = read('app/fuel/fuel-client.tsx');
const shell = read('app/fuel/recording-wizard.tsx');
const storage = read('app/fuel/missing-fuel-entry-modal.tsx');
const styles = read('app/fuel/page.module.css');

const sliceBetween = (source, startMarker, endMarker) => {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0, 'Expected to find ' + startMarker);
  assert.ok(end > start, 'Expected ' + endMarker + ' after ' + startMarker);
  return source.slice(start, end);
};

const sharedResults = sliceBetween(client, 'const fuelSlipResults =', '  return (\n    <>\n      {costLedgerEntry');
const manageDialog = sliceBetween(client, "&& managedFuelSlip ?", "&& fuelSlipManagerFilterOpen ?");
const managerModal = sharedResults + manageDialog + sliceBetween(
  client,
  "modalMode === 'fuel-slip-manager' && !isSlipsPage ?",
  "(modalMode === 'fuel-slip-manager' || isSlipsPage) && fuelSlipManagerFilterOpen",
);
const filterModal = sliceBetween(
  client,
  "(modalMode === 'fuel-slip-manager' || isSlipsPage) && fuelSlipManagerFilterOpen",
  "(modalMode === 'fuel-slip-manager' || isSlipsPage) && fuelSlipDownloadOpen",
);
const downloadModal = sliceBetween(
  client,
  "(modalMode === 'fuel-slip-manager' || isSlipsPage) && fuelSlipDownloadOpen",
  "(modalMode === 'fuel-slip-manager' || isSlipsPage) && historyFuelSlip",
);
// Anchor the JSX block: the allowance hook uses the same flow condition.
const slipFormStart = "modalMode === 'fuel-slip' && (fuelSlipFlow === 'manual-form' || fuelSlipFlow === 'review')";
const uploadModal = sliceBetween(
  client,
  "{modalMode === 'fuel-slip' && fuelSlipFlow === 'upload'",
  slipFormStart,
);
const slipModal = sliceBetween(client, slipFormStart, "modalMode === 'create-storage'");

test('fuel entry and review surfaces share the canonical cost wizard shell', () => {
  assert.ok(client.includes("import wizardStyles from '../../components/AimWizardModal.module.css'"));

  for (const className of ['overlay', 'dialog', 'header', 'headerText', 'closeButton', 'body', 'panel', 'panelHeading', 'footer']) {
    assert.ok(shell.includes('wizardStyles.' + className));
  }
  assert.match(shell, /role="dialog" aria-modal="true"/);
  assert.match(shell, /styles\.manualFuelSlipModal/);
  assert.doesNotMatch(shell, /wizardStyles\.intro|renderFuelSlipWizardProgress/);
  for (const modal of [slipModal, storage]) {
    assert.match(modal, /<RecordingWizard/);
    assert.match(modal, /wizardStyles\.secondaryAction/);
    assert.match(modal, /wizardStyles\.primaryAction/);
  }
  assert.doesNotMatch(storage + styles, /pastWizard|pastBody/);
  assert.match(storage, /styles\.fuelUsageGrid/);
  assert.match(storage, /<FuelSlipDetailIcon kind="operator"/);
  assert.match(storage, /<RecordingProgress/);
  assert.match(slipModal, /subtitle=\{slipSubtitle\}/);
  assert.doesNotMatch(slipModal, /Raw OCR and parser debug/);
});

test('asset uploads send gauge readings without requesting usage or operator details', () => {
  const extraction = sliceBetween(client, 'async function handleFuelSlipExtract()', 'function preventFuelSlipImplicitSubmit');

  assert.match(extraction, /formData\.append\('file', fuelSlipUploadFile\)/);
  assert.match(extraction, /formData\.append\('targetType', targetType\)/);
  assert.match(extraction, /formData\.append\('targetId', targetId\)/);
  assert.doesNotMatch(extraction, /customerFields|missingCustomerFields|getFuelSlipMissingFields/);
  assert.match(extraction, /if \(targetType === 'asset'\) \{\s*formData\.append\('submittedPayload'[\s\S]*?assetFuelPercentBefore:[\s\S]*?assetFuelPercentAfter:/);
  assert.match(uploadModal, /role="dialog"/);
  assert.match(uploadModal, /aria-modal="true"/);
  assert.match(uploadModal, /styles\.formModal[\s\S]*?styles\.costUploadModal/);
  assert.match(uploadModal, /Automatic upload/);
  assert.match(uploadModal, /atASSET captures, verifies and allocates/);
  assert.match(uploadModal, /<section className=\{captureAttachmentStyles\.panel\}>[\s\S]*?Fuel slip or photo/);
  assert.match(uploadModal, /<CaptureUploadDropzone[\s\S]*?onFiles=\{handleFuelSlipUploadFiles\}/);
  assert.match(uploadModal, /disabled=\{isSaving \|\| isExtractingFuelSlip\}/);
  assert.match(uploadModal, /inputLabel="Choose fuel slip or photo"/);
  assert.match(uploadModal, /styles\.modalFooter/);
  assert.doesNotMatch(uploadModal, /fuelSlipUploadWizardModal|fuelSlipWizardPanel|fuelSlipWizardHeading/);
  assert.doesNotMatch(uploadModal, /renderFuelSlipExtraFields\(\)|renderFuelSlipValidationNotice\(\)|operational details/);
  assert.match(styles, /\.fuelSlipFlowBackdrop \.costUploadModal\s*\{\s*width:\s*min\(var\(--website-dialog-reference-width, 100%\), 860px\)/);
});

test('manual and review forms share the compact layout and save only after the final summary', () => {
  assert.match(slipModal, /<RecordingWizard/);
  assert.doesNotMatch(slipModal, /wizardStyles\.intro|renderFuelSlipWizardProgress/);
  assert.match(slipModal, /renderFuelSlipCurrentPage\(\)/);
  assert.match(slipModal, /onClick=\{handleFuelSlipFormBack\}/);
  assert.match(slipModal, /fuelSlipFormPage !== 'confirm'[\s\S]*?onClick=\{handleFuelSlipNextPage\}[\s\S]*?onClick=\{handleFuelSlipSaveClick\}/);
  assert.match(slipModal, /Save fuel slip/);
  assert.match(slipModal, /fuelSlipDraft\.id \? 'Save changes' : 'Save fuel slip'/);
  assert.match(client, /function handleFuelSlipStepSelect[\s\S]*?focusFuelSlipFirstEditableField\(\)/);
});

test('fuel slip manager is compact, scalable and exposes secondary details on demand', () => {
  assert.match(managerModal, /paginatedFuelSlipManagerSlips\.map/);
  assert.match(managerModal, /ref=\{fuelSlipManagerListRef\}/);
  assert.match(managerModal, /aria-expanded=\{isExpanded\}/);
  assert.match(managerModal, /aria-controls=\{detailsId\}/);
  assert.match(managerModal, /styles\.fuelSlipManagerExpanded/);
  assert.doesNotMatch(managerModal, /<span>Change history<\/span>/);
  assert.match(managerModal, /<ListPagination\s+label="Fuel slips pagination"/);
  assert.match(managerModal, /Show all fuel slips/);
  assert.match(managerModal, /styles\.fuelSlipManagerBackdrop/);
  assert.doesNotMatch(managerModal, /styles\.fuelSlipManagerEyebrow|>\s*Fuel Ledger\s*</);
  assert.doesNotMatch(managerModal, /styles\.fuelSlipManagerSummaryLabel|>\s*Ledger summary\s*</i);
  assert.match(managerModal, /activeFuelSlipManagerFilterChips\.map/);
  assert.match(managerModal, /removeFuelSlipManagerFilter\(chip\.id\)/);
  assert.match(managerModal, /Remove search for/);
  assert.match(managerModal, /<section className=\{styles\.fuelSlipManagerContextBar\} aria-label="Current fuel slip view">/);
  assert.match(managerModal, /role="group" aria-label="Active fuel slip search and filters"/);
  assert.match(managerModal, /Clear all/);
  assert.doesNotMatch(managerModal, /wizardStyles\.overlay/);
  assert.doesNotMatch(managerModal, /styles\.fuelSlipManagerDetailGrid/);
});

test('fuel slip filters use the Cost Ledger modal language without limiting month-only filtering', () => {
  assert.match(filterModal, /<FilterFlow title="Filter fuel slips"/);
  assert.match(filterModal, /dialogRef=\{fuelSlipManagerChildDialogRef\}/);
  assert.doesNotMatch(filterModal, /Which source or status|draftFuelSlipManagerFilters\.capture/);
  assert.deepEqual([...filterModal.matchAll(/\slabel="([^"]+)"/g)].map(match => match[1]), ['Which asset?', 'Which year?', 'Which month?']);
  assert.equal(filterModal.match(/<FilterQuestion/g).length, 3);
  assert.match(filterModal, /label="Which asset\?"/);
  assert.match(filterModal, /headerProgress=.*<RecordingProgress index=\{index\} count=\{count\}/);
  assert.match(client, /incompleteSlipCount > 0 && fuelSlipManagerFilters.capture === 'all'/);
  assert.match(client, /className=\{styles.incompleteSlips\}[^>]*?onClick=.*capture: 'needs_review'/);
  assert.match(filterModal, /year: value/);
  assert.match(filterModal, /month: value/);
  assert.doesNotMatch(filterModal, /disabled=\{draftFuelSlipManagerFilters\.year === 'all'\}/);
  assert.doesNotMatch(downloadModal, /styles\.fuelSlipManagerFilterModal/);
});

test('downloads inherit applied filters across pages and retain a custom full-history option', () => {
  assert.match(client, /visibleFuelSlipManagerSlips\.slice\(startIndex, startIndex \+ fuelSlipLimit\)/);
  const downloadHandler = sliceBetween(client, '<ReportDownloadFlow pdfOnly={Boolean(desktop.workspace)} instantDownload compactTimeline title="Fuel slip reports"', 'historyFuelSlip ?');
  assert.match(client, /scopedApiUrl\('\/api\/fuel\/slips\/export'\)/);
  assert.match(downloadHandler, /filters:\{assetId:selection\.assetId,year:selection\.year,month:selection\.month/);
  assert.match(downloadHandler, /capture:'all'/);
  assert.doesNotMatch(downloadHandler, /Source \/ status|selection.fields.capture/);
  assert.doesNotMatch(downloadHandler, /paginatedFuelSlipManagerSlips|recentFuelSlips/);
  assert.match(downloadHandler,/currentResults=\{activeFuelSlipManagerRefinementCount/);
  assert.match(downloadHandler,/ids:visibleFuelSlipManagerSlips.map/);
  assert.match(downloadHandler,/filters:\{assetId,year,month,capture\}/);
  assert.match(client, /setCurrentFuelSlipManagerPage\(1\);[\s\S]*?\}, \[fuelSlipManagerFilters, fuelSlipManagerSearch\]\)/);
  assert.match(client, /fuelSlipManagerListRef\.current\.scrollTop = 0/);
});

test('editing or backing out of a saved slip preserves the manager context', () => {
  const backHandler = sliceBetween(
    client,
    'function handleFuelSlipFormBack()',
    'function handleFuelSlipUploadBack()',
  );
  assert.match(backHandler, /if \(fuelSlipDraft\.id\)[\s\S]*?setModalMode\('fuel-slip-manager'\)/);
  assert.doesNotMatch(backHandler, /openFuelSlipManager\(\)/);

  const postSave = sliceBetween(
    client,
    'if (reviewingExistingSlip) {\n        setExpandedFuelSlipId',
    'setQuickLaunchAssetId(null);',
  );
  assert.match(postSave, /setExpandedFuelSlipId\(fuelSlipDraft\.id\)/);
  assert.match(postSave, /else \{[\s\S]*?setFuelSlipManagerSearch\(''\)/);
  assert.match(postSave, /else \{[\s\S]*?setFuelSlipManagerFilters\(DEFAULT_FUEL_SLIP_MANAGER_FILTERS\)/);
  assert.match(postSave, /else \{[\s\S]*?setCurrentFuelSlipManagerPage\(1\)/);
});

test('manager-origin cancellation and same-target backtracking preserve user context', () => {
  assert.match(client, /function openFuelSlipModal\(returnToManager = false\)/);
  assert.match(client, /openFuelSlipModal\(true\)/);
  assert.match(client, /function closeFuelSlipFlow\([\s\S]*?setModalMode\('fuel-slip-manager'\)/);
  assert.match(client, /setFuelSlipDraft\(\(current\) => current\.targetKey === value \? current :/);
  assert.match(client, /setFuelSlipReturnToManager\(true\);[\s\S]*?const draft = buildFuelSlipDraftFromRecord\(slip\);[\s\S]*?setFuelSlipDraft\(correction === 'reading' && draft\.usageNotApplicable \? \{ \.\.\.draft, usageNotApplicable: false \} : draft\)/);
});

test('upload capture cannot navigate away or let a stale response close a newer flow', () => {
  const extraction = sliceBetween(client, 'async function handleFuelSlipExtract()', 'function preventFuelSlipImplicitSubmit');
  assert.match(extraction, /if \(isExtractingFuelSlip \|\| !captureAllowance\.ready\) return/);
  assert.match(extraction, /fuelSlipExtractionRequestRef\.current !== extractionRequest/);
  assert.match(extraction, /closeFuelSlipFlow\(\{ force: true \}\)/);
  assert.match(uploadModal, /aria-label="Close" disabled=\{isExtractingFuelSlip\}/);
  assert.match(uploadModal, /onClick=\{handleFuelSlipUploadBack\} disabled=\{isExtractingFuelSlip\}/);
});

test('manager child dialogs provide names, Escape handling, focus containment and manual year retention', () => {
  assert.match(client, /fuelSlipManagerChildDialogRef/);
  assert.match(client, /event\.key === 'Escape'/);
  assert.match(client, /event\.key !== 'Tab'/);
  assert.match(client, /trigger\?\.isConnected/);
  assert.doesNotMatch(client, /availableYears\.has\(filters\.year\)/);
  assert.match(filterModal, /presentation="year" value=\{draftFuelSlipManagerFilters.year\}/);
  assert.match(client, /aria-label=\{`\$\{isExpanded \? 'Hide' : 'View'\} details for/);
});

test('manager and guided wizard stay usable on desktop and mobile viewports', () => {
  const redesignStyles = styles.slice(styles.indexOf('/* Fuel-slip wizard parity and high-volume manager */'));
  assert.match(redesignStyles, /\.fuelSlipManagerModal\.fuelSlipManagerModal \.fuelSlipManagerBody\s*\{[\s\S]*?grid-template-rows:\s*auto auto minmax\(0, 1fr\)/);
  assert.match(redesignStyles, /\.fuelSlipManagerModal\.fuelSlipManagerModal\s*\{[\s\S]*?width:\s*min\(1320px, var\(--website-dialog-reference-width, 100%\)\)[\s\S]*?height:\s*auto !important[\s\S]*?min-height:\s*0 !important/);
  assert.match(redesignStyles, /\.fuelSlipManagerPanel\s*\{[\s\S]*?max-height:\s*590px/);
  assert.match(redesignStyles, /\.fuelSlipManagerList\s*\{[\s\S]*?overflow-y:\s*auto/);
  assert.match(redesignStyles, /\.fuelSlipManagerModal \.fuelSlipManagerToolbarButtons\s*\{[\s\S]*?repeat\(auto-fit, minmax\(148px, 1fr\)\)/);
  assert.match(redesignStyles, /\.fuelSlipManagerModal button\.fuelSlipManagerToolbarButton\s*\{[\s\S]*?min-height:\s*64px !important[\s\S]*?border-radius:\s*16px !important/);
  assert.match(redesignStyles, /\.fuelSlipManagerContextChips > button\s*\{[\s\S]*?border-radius:\s*10px/);
  assert.match(redesignStyles, /\.fuelSlipManagerRowMain \.fuelSlipManagerStatusBadge\s*\{[\s\S]*?min-height:\s*42px[\s\S]*?border-radius:\s*10px/);
  assert.match(redesignStyles, /\.fuelSlipManagerModal \.fuelSlipManagerExpanded \.fuelSlipManagerRowActions button,[\s\S]*?min-height:\s*52px !important/);
  assert.match(redesignStyles, /\.fuelSlipManagerRowMain\s*\{[\s\S]*?grid-template-columns:\s*var\(--fuel-slip-manager-columns\)/);
  assertNoWebsiteReflow(redesignStyles);
  assert.doesNotMatch(redesignStyles, /"identity status"\s*"date details"\s*"fuel litres"\s*"amount amount"/);
  assert.doesNotMatch(redesignStyles, /\.fuelSlipManagerBackdrop\s*\{[\s\S]*?align-items:\s*flex-end;[\s\S]*?padding:\s*0;/);
  assert.match(redesignStyles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(redesignStyles, /\.fuelSlipManagerFilterModal\.fuelSlipManagerFilterModal\s*\{[\s\S]*?width:\s*min\(var\(--website-dialog-reference-width, 100%\), 960px\)[\s\S]*?border-radius:\s*2rem/);
  assert.match(redesignStyles, /\.fuelSlipManagerFilterModal \.fuelSlipFilterGrid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
});


// Exercise the rate formatter under the same Node 20 runtime as CI.
import ts from 'typescript';
import vm from 'node:vm';
const numberExports = {};
vm.runInNewContext(ts.transpileModule(read('lib/fuel-slip-number.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: numberExports });

test('typed and pasted fuel rates insert a decimal after two digits', () => {
  const format = numberExports.formatFuelSlipPriceInput;
  let typed = '';
  for (const digit of '3660') typed = format(typed + digit);
  assert.equal(typed, '36.60');
  for (const [input, expected] of [
    ['3660', '36.60'], ['36,60', '36.60'], ['36.60', '36.60'],
    ['', ''], ['3', '3'], ['36', '36'], ['36.', '36.'],
    ['36.6', '36.6'], ['9,50', '9.50'], ['R 36,60', '36.60'],
    ['19.8345', '19.8345'], ['0.50', '0.50'],
  ]) assert.equal(format(input), expected, input);
  assert.equal(numberExports.parseFuelSlipDecimal(format('3660'), 4), 36.6);
});

test('purchase uses two three-field rows without asking for a slip time', () => {
  const fields = sliceBetween(client, 'function renderFuelSlipDetailsFields()', 'function renderFuelSlipPaymentFields()');
  const rows = fields.split('<div className={styles.formGrid}>');
  assert.equal(rows.length, 3);
  assert.match(rows[1], /Supplier \/ garage[^]*Slip date[^]*<FuelSlipTypeSelect/);
  assert.match(rows[2], /Litres[^]*Price per litre[^]*Total amount/);
  assert.doesNotMatch(client, /FuelTimePicker|sameDayFill|fillDate:|Slip time/);
  assert.doesNotMatch(read('app/fuel/FuelBatch.tsx'), /Add the time|sameDay/);
  assert.match(styles, /@container slipPurchase[^]*grid-template-columns: minmax\(0, 1fr\)/);
});

test('purchase, payment and context are short pages without expanding accordions', () => {
  const fields = sliceBetween(client, 'function renderFuelSlipDetailsFields()', 'function renderFuelSlipPaymentFields()');
  const standard = fields.replace(/\{timeCorrection &&[^]*?<\/label>\}/,'');
  assert.equal((standard.match(/className=\{styles\.fuelEntryLabel\}/g) ?? []).length, 6);
  assert.match(fields,/timeCorrection === fuelSlipDraft.id[^]*Time on receipt/);
  const allFields = sliceBetween(client, 'function renderFuelSlipDetailsFields()', 'async function handleFuelEvidenceUpload');
  assert.doesNotMatch(allFields, /<details|type="file"/);
  assert.match(allFields, /<RecordingContext draft=\{fuelSlipDraft\}/);
  assert.match(client, /<FuelLevelFields draft=\{fuelSlipDraft\}/);
  assert.equal(allFields.match(/placeholder="Optional"/g).length, 5);
  assert.doesNotMatch(storage, /Time issued/);
  const picker = read('app/fuel/fuel-time-picker.tsx');
  assert.match(picker, /\[.Hours., .Minutes.\]/);
  assert.match(picker, /index === 0 \? 24 : 60/);
  assert.match(picker, />Clear<[^]*>Done</);
  for (const field of ['cardLast4', 'slipNumber', 'transactionNumber', 'paymentMethod', 'cardType', 'operatorName', 'odometerReading', 'hourMeterReading', 'activityText']) {
    assert.ok(allFields.includes('fuelSlipDraft.' + field), field + ' must remain available');
  }
});

const recording = {};
vm.runInNewContext(ts.transpileModule(read('lib/fuel-recording.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: recording });

const stepExports = {};
const stepSource = sliceBetween(client, 'function getFuelSlipFormPages(', 'const FUEL_SLIP_PAGE_COPY') +
  sliceBetween(client, 'function getFuelSlipMissingFieldPage(', 'function IconBase');
vm.runInNewContext(ts.transpileModule(stepSource + '\nexports.pages = getFuelSlipFormPages; exports.pageForField = getFuelSlipMissingFieldPage;', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: stepExports });

test('fuel slips always include the asset stages and return validation to the relevant page', () => {
  assert.equal(stepExports.pages().join(','), 'details,levels,extra,activity,payment,context,attachment,confirm');
  for (const field of ['documentDate', 'fuelType', 'litres', 'totalAmount']) assert.equal(stepExports.pageForField(field), 'details');
  for (const field of ['odometerReading', 'hourMeterReading', 'operatorName']) assert.equal(stepExports.pageForField(field), 'extra');
  assert.equal(stepExports.pageForField('activityText'), 'activity');
  assert.equal(stepExports.pageForField('workAreaText'), 'context');
});

test('supporting attachment upload is owner scoped and separate from credit-based capture', () => {
  const upload = sliceBetween(client, 'async function handleFuelEvidenceUpload(', 'function renderFuelSlipAttachment()');
  assert.match(upload, /scopedApiUrl\('\/api\/fuel\/slips\/upload'\)/);
  assert.doesNotMatch(upload, /capture-requests|extract|allowance/i);
  assert.match(upload, /requestId !== fuelEvidenceRequestRef.current/);
  const route = read('app/api/fuel/slips/upload/route.ts');
  assert.match(route, /resolveOwnerWorkspaceContext\(request, \{ ledger: 'fuel' \}\)/);
  assert.match(route, /userId: resolved.context.ownerUserId/);
  assert.match(route, /contentType !== 'application\/pdf'/);
  assert.match(slipModal, /disabled=\{isSaving \|\| isUploadingFuelEvidence\}/);
});

test('evidence upload preserves entry values and handles failure, invalid files and stale responses', async () => {
  const source = sliceBetween(client, 'async function handleFuelEvidenceUpload(', 'function renderFuelSlipAttachment()');
  let draft = { litres: '25', documentFileUrl: '/old', originalFilename: 'old.jpg' };
  let error = '', busy = false, calls = 0;
  const ref = { current: 0 };
  let response = { ok: true, json: async () => ({ uploads: [{ uploadId: 'new-id', url: '/new', fileName: 'slip.pdf', contentType: 'application/pdf', byteSize: 123 }] }) };
  const context = {
    isUploadingFuelEvidence: false, fuelEvidenceRequestRef: ref,
    setFuelEvidenceError: value => { error = value; }, setIsUploadingFuelEvidence: value => { busy = value; },
    setFuelSlipDraft: update => { draft = update(draft); },
    scopedApiUrl: value => value, appRealmForPath: () => 'website', window: { location: { pathname: '/fuel' } },
    FormData: class { append() {} },
    fetch: async () => { calls++; return response; },
  };
  context.desktop = { request: (...args) => context.fetch(...args) };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  await context.handleFuelEvidenceUpload({ type: 'text/plain', size: 123 });
  assert.equal(calls, 0);
  assert.match(error, /JPG/);
  await context.handleFuelEvidenceUpload({ type: 'application/pdf', size: 123 });
  assert.equal(draft.litres, '25');
  assert.equal(draft.documentFileUrl, '/new');
  assert.equal(draft.originalFilename, 'slip.pdf');
  assert.equal(draft.pendingAttachment, true);
  assert.equal(busy, false);
  response = { ok: false, json: async () => ({ error: 'Upload failed' }) };
  await context.handleFuelEvidenceUpload({ type: 'image/jpeg', size: 123 });
  assert.equal(error, 'Upload failed');
  assert.equal(draft.documentFileUrl, '/new');
  context.fetch = async () => { ref.current++; return { ok: true, json: async () => ({ uploads: [{ uploadId: 'stale', url: '/stale' }] }) }; };
  await context.handleFuelEvidenceUpload({ type: 'image/jpeg', size: 123 });
  assert.equal(draft.documentFileUrl, '/new');
});

test('supporting dropzone accepts 25 MB while automatic upload retains its 12 MB limit', () => {
  const source = read('components/CaptureUploadDropzone.tsx');
  assert.match(source, /maxFileSizeMb = 12/);
  const choose = sliceBetween(source, 'function choose(files:', '  return <div');
  const accepted = [];
  let error = '';
  const context = { disabled: false, multiple: false, maxFileSizeMb: 12, setError: value => { error = value; }, onFiles: files => accepted.push(files) };
  vm.runInNewContext(ts.transpileModule(choose, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const file = { type: 'application/pdf', size: 20 * 1024 * 1024 };
  context.choose([file]);
  assert.match(error, /12 MB/);
  assert.equal(accepted.length, 0);
  context.maxFileSizeMb = 25;
  context.choose([file]);
  assert.equal(error, '');
  assert.equal(accepted.length, 1);
  context.choose([{ ...file, size: 26 * 1024 * 1024 }]);
  assert.match(error, /25 MB/);
  assert.equal(accepted.length, 1);
});

test('explicit N/A bypasses only usage validation, while missing and zero readings stay distinct', () => {
  const source = sliceBetween(client, 'function hasFuelSlipPositiveNumber(', 'function getFuelSlipMissingFieldPage(');
  const context = { parseFuelSlipDecimal: numberExports.parseFuelSlipDecimal, levelErrors: recording.levelErrors };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const draft = { supplierName: 'Depot', workAreaText: 'Field 3', assetFuelPercentBefore: '0', assetFuelPercentAfter: '100', documentDate: '2026-10-25', fuelType: 'Diesel', litres: '25', totalAmount: '500', odometerReading: '', hourMeterReading: '', operatorName: 'Driver', activityText: 'Delivery', usageNotApplicable: false };
  for (const metric of ['km', 'hours', 'both']) {
    assert.ok(context.getFuelSlipMissingFields(draft, 'asset', metric, true).length > 0);
    assert.equal(context.getFuelSlipMissingFields({ ...draft, usageNotApplicable: true }, 'asset', metric, true).length, 0);
  }
  assert.equal(context.getFuelSlipMissingFields({ ...draft, odometerReading: '0' }, 'asset', 'km', true).length, 0);
  assert.equal(context.getFuelSlipMissingFields({ ...draft, usageNotApplicable: true, operatorName: '', activityText: '' }, 'asset', 'km', true).join(','), 'operatorName,activityText');
  assert.equal(context.getFuelSlipMissingFields({ ...draft, usageNotApplicable: true }, 'asset', null, false).length, 0);
  assert.match(client, /usageNotApplicable: slip\.usageNotApplicable === true/);
  assert.match(client, /usageNotApplicable: fuelSlipDraft\.usageNotApplicable/);
  assert.match(client, /odometerReading: fuelSlipDraft\.usageNotApplicable \|\| !showFuelSlipOdometer \? null/);
  assert.match(client, /hourMeterReading: fuelSlipDraft\.usageNotApplicable \|\| !showFuelSlipHours \? null/);
});

test('reopening a fuel slip restores explicit N/A without inferring it from an empty reading', () => {
  const context = {
    emptyFuelSlipDraft: {}, fuelSlipNeedsReview: () => false, fuelSlipTargetKey: () => 'asset:test',
    numberToInput: value => value == null ? '' : String(value), cardLast4FromValue: () => '', getVisibleFuelSlipExtractionWarnings: () => [],
  };
  const source = sliceBetween(client, 'function buildFuelSlipDraftFromRecord(', 'function fuelSlipSearchText(');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const record = { id: 'test', odometerReading: null, hourMeterReading: null };
  assert.equal(context.buildFuelSlipDraftFromRecord(record).usageNotApplicable, false);
  const reopened = context.buildFuelSlipDraftFromRecord({ ...record, usageNotApplicable: true });
  assert.equal(reopened.usageNotApplicable, true);
  assert.equal(reopened.odometerReading, '');
});

test('operator N/A is explicit, restored on edit and does not bypass activity validation', () => {
  const context = { parseFuelSlipDecimal: numberExports.parseFuelSlipDecimal, levelErrors: recording.levelErrors };
  vm.runInNewContext(ts.transpileModule(sliceBetween(client, 'function hasFuelSlipPositiveNumber(', 'function getFuelSlipMissingFieldPage('), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const draft = { supplierName: 'Depot', workAreaText: 'Field 3', assetFuelPercentBefore: '0', assetFuelPercentAfter: '100', documentDate: '2026-10-25', fuelType: 'Diesel', litres: '25', totalAmount: '500', usageNotApplicable: true, operatorName: '', activityText: '' };
  assert.equal(context.getFuelSlipMissingFields(draft, 'asset', 'km', true).join(','), 'operatorName,activityText');
  assert.equal(context.getFuelSlipMissingFields({ ...draft, operatorNotApplicable: true }, 'asset', 'km', true).join(','), 'activityText');
  assert.equal(context.getFuelSlipMissingFields({ ...draft, operatorNotApplicable: true, activityText: 'Delivery' }, 'asset', 'km', true).length, 0);
  assert.match(client, /operatorNotApplicable: slip\.operatorNotApplicable === true/);
  assert.match(client, /operatorName: fuelSlipDraft\.operatorNotApplicable \? null : fuelSlipDraft\.operatorName/);
});

test('any two purchase entries fill the third in either order at slip precision', () => {
  const blank = { litres: '', pricePerLitre: '', totalAmount: '' };
  const update = numberExports.updateFuelPurchase;
  for (const [first, second, target, expected] of [
    ['litres', 'pricePerLitre', 'totalAmount', '499.91'],
    ['litres', 'totalAmount', 'pricePerLitre', '19.8334'],
    ['pricePerLitre', 'totalAmount', 'litres', '25.214'],
  ]) {
    const inputs = { litres: '25,21', pricePerLitre: '1983', totalAmount: '500,00' };
    for (const [a,b] of [[first,second],[second,first]]) {
      const draft = update(update(blank, a, inputs[a]), b, inputs[b]);
      assert.equal(draft[target], expected, target);
      assert.equal(draft.calculatedField, target);
    }
  }
});

test('purchase calculation follows corrections, protects overrides and clears stale results', () => {
  const update = numberExports.updateFuelPurchase;
  const start = { litres: '1', pricePerLitre: '', totalAmount: '' };
  const draft = update(start, 'pricePerLitre', '20.005');
  assert.equal(draft.totalAmount, '20.01');
  assert.equal(update(draft, 'litres', '4').totalAmount, '80.02');
  for (const invalid of ['', '0', 'bad', '-3', '1,']) {
    assert.equal(update(draft, 'litres', invalid).totalAmount, '');
  }
  const corrected = update(draft, 'totalAmount', '20.00');
  assert.equal(update(corrected, 'litres', '2').totalAmount, '20.00');
  assert.equal(update({ litres: '', totalAmount: '500', pricePerLitre: '' }, 'pricePerLitre', '0').litres, '');
  assert.equal(update({ litres: '', totalAmount: '500', pricePerLitre: '' }, 'litres', '0').pricePerLitre, '');
  assert.equal(update({ litres: '20', totalAmount: '500', pricePerLitre: '25' }, 'litres', '30').totalAmount, '500');
});

test('fuel slip review shows each streamlined step once and keeps attachment guidance', () => {
  const copy = sliceBetween(client, 'const FUEL_SLIP_PAGE_COPY', 'type ReportFormat');
  const steps = vm.runInNewContext(ts.transpileModule(copy + '\nFUEL_SLIP_PAGE_COPY;', {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText);
  assert.match(slipModal, /title=\{fuelSlipFlow === 'review' \|\| fuelSlipFormPage === 'confirm' \? 'Review fuel slip' : 'Enter fuel slip manually'/);
  assert.match(client, /const slipSubtitle = fuelSlipFormPage === 'confirm' \|\| fuelSlipFormPage === 'activity' \|\| showPaymentChoice\s+\? selectedFuelSlipTargetName/);
  assert.match(slipModal, /fuelSlipFlow === 'review' && fuelSlipFormPage === 'confirm' && visibleFuelSlipExtractionWarnings/);
  for (const step of ['details', 'extra', 'payment', 'context', 'attachment']) {
    assert.equal(steps[step].help, undefined);
    assert.equal(steps[step].title.endsWith('· Optional'), ['payment', 'attachment'].includes(step));
  }
  const evidence = sliceBetween(client, 'function renderFuelSlipAttachment()', 'function renderFuelSlipConfirmation()');
  for (const zone of [uploadModal, evidence]) assert.match(zone, /<CaptureUploadDropzone\s+clickableZone/);
  assert.match(read('components/CaptureUploadDropzone.module.css'), /\.clickableZone:enabled::after\s*\{[^}]*position: absolute;[^}]*inset: 0;/);
  assert.match(evidence, /Up to 25 MB · No credits used/);
  assert.match(evidence, /selectedLabel="Replace file"/);
  assert.match(evidence, /<DocumentFileLink[\s\S]*?fuelSlipDraft.originalFilename/);
  assert.match(evidence, />Remove<\/button>/);
});

test('review shows only the linked asset meters, including historical assets', () => {
  const source = sliceBetween(client, '  const selectedFuelSlipAsset =', '  const slipPages =');
  function meters(asset, slips = [], type = 'asset') {
    const context = {
      selectedFuelSlipTarget: { type, asset, id: 'tractor' },
      fuelSlipDraft: { id: 'receipt' }, recentFuelSlips: slips,
    };
    vm.runInNewContext(source + '\nresult = [showFuelSlipOdometer, showFuelSlipHours, selectedFuelSlipAssetResolved];', context);
    return Array.from(context.result);
  }
  for (const [usageMetric, km, hours] of [
    ['km', true, false], ['hours', false, true], ['both', true, true],
    ['none', false, false], ['percentage', false, false],
  ]) {
    assert.deepEqual(meters({ usageMetric }), [km, hours, true]);
  }
  assert.deepEqual(meters(null, [], 'storage_tank'), [false, false, true]);
  const historical = { id: 'receipt', assetId: 'tractor', assetUsageMetric: 'hours' };
  assert.deepEqual(meters(null, [historical]), [false, true, true]);
  assert.deepEqual(meters(null, [{ ...historical, assetId: 'other' }]), [false, false, false]);
  assert.deepEqual(meters(null, []), [false, false, false]);
});

test('missing register links are looked up once per owner without adding historical assets to the picker', async () => {
  const source = sliceBetween(read('lib/fuel-ledger.ts'), '  const activeIds = new Set(assets.map', '  const storages = storageResult.rows.map');
  const assets = [{ id: 'active' }];
  const fuelSlips = ['active', 'old', 'old', 'unknown'].map(assetId => ({ targetType: 'asset', assetId }));
  const calls = [];
  const queryFuelAssets = async (owner, _, ids) => {
    calls.push([owner, ...ids]);
    return [{ id: 'old', usageMetric: 'km' }];
  };
  await vm.runInNewContext('(async () => {' + source + '})()', { assets, fuelSlips, userId: 'owner', queryFuelAssets });
  assert.deepEqual(calls, [['owner', 'old', 'unknown']]);
  assert.deepEqual(fuelSlips.map(s => s.assetUsageMetric), [undefined, 'km', 'km', undefined]);
  assert.deepEqual(assets, [{ id: 'active' }]);
});

test('expanded slips show only the asset name beneath its label', () => {
  const source = sliceBetween(client, 'function fuelSlipTargetLabel(', 'function fuelSlipStatusLabel(')
    + sliceBetween(client, 'function fuelSlipTargetTypeLabel(', 'function buildFuelSlipDraftFromRecord(');
  const context = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const asset = { targetType: 'asset', assetTitle: '2001 BMW 3 Series Sedan' };
  assert.equal(context.fuelSlipTargetTypeLabel(asset), 'Asset');
  assert.equal(context.fuelSlipTargetLabel(asset), asset.assetTitle);
  assert.doesNotMatch(source, /storageName|storage_tank/);
  assert.equal(context.fuelSlipTargetLabel({ ...asset, assetTitle: ' ' }, 'Not recorded'), 'Not recorded');
  assert.ok(sharedResults.includes('{fuelSlipTargetTypeLabel(slip)}</small>'));
  assert.ok(sharedResults.includes("<strong>{fuelSlipTargetLabel(slip, 'Not recorded')}</strong>"));
});

test('both percentages are required for asset fills only and invalid values return to levels', () => {
  const source = sliceBetween(client, 'function hasFuelSlipPositiveNumber(', 'function getFuelSlipMissingFieldPage(');
  const context = { parseFuelSlipDecimal: numberExports.parseFuelSlipDecimal, levelErrors: recording.levelErrors };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const draft = { supplierName: 'Depot', workAreaText: 'Field 3', documentDate: '2026-10-25', fuelType: 'Diesel', litres: '25', totalAmount: '500', operatorName: 'Driver', activityText: 'Delivery' };
  const missing = (before, after, target = 'asset') => Array.from(context.getFuelSlipMissingFields(
    { ...draft, assetFuelPercentBefore: before, assetFuelPercentAfter: after }, target, 'none', true));
  assert.deepEqual(missing('', ''), ['assetFuelPercentBefore', 'assetFuelPercentAfter']);
  for (const key of missing('', '')) assert.equal(stepExports.pageForField(key), 'levels');
  assert.deepEqual(missing('', '', 'storage_tank'), []);
  assert.deepEqual(missing('0', '100'), []);
  assert.deepEqual(missing('81', '80'), ['assetFuelPercentAfter']);
  for (const value of ['-1', '101', '10.5', 'abc', null, ' ']) assert.equal(recording.fuelPercent(value), null);
});

test('past issue cost estimates use only completed purchases for the same tank at the time of issue', () => {
  const purchase = { targetType: 'storage_tank', storageId: 'a', documentDate: '2026-07-01', documentTime: '09:00', litres: 50, totalAmount: 1000 };
  const later = { ...purchase, documentDate: '2026-07-02', pricePerLitre: 22 };
  const slips = [purchase, later, { ...later, documentTime: '08:30', reviewRequired: true }, { ...later, storageId: 'b', documentTime: '08:00' }];
  assert.equal(recording.tankIssueRate(slips, 'a', '2026-07-02', '08:45'), 20);
  assert.equal(recording.tankIssueRate(slips, 'a', '2026-07-02', '10:00'), 22);
  assert.equal(recording.tankIssueRate(slips, 'a', '2026-07-01', ''), null);
  assert.equal(recording.tankIssueRate(slips, 'c', '2026-07-03', ''), null);
});

test('purchase summary identifies the target once and keeps the private attachment link conditional', () => {
  assert.match(slipModal, /question=\{slipHeading\}/);
  assert.doesNotMatch(slipModal, /actions=\{<>\s*\{renderFuelSlipReviewLink\(\)\}/);
  const summary = sliceBetween(client, 'function renderFuelSlipConfirmation()', 'function renderFuelSlipReviewLink()');
  assert.doesNotMatch(summary, /Asset \/ storage|selectedFuelSlipTargetName|originalFilename|FuelSlipDetailIcon|StorageFieldIcon/);
  assert.match(summary, /styles\.slipPurchase[^]*draft\.supplierName[^]*formatFuelSlipDate\(draft\.documentDate\)[^]*formatLitres[^]*formatFuelType[^]*rand\(price, 4\)\}\/L[^]*rand\(total\)[^]*editSection\('details'\)/);
  assert.match(summary, /styles\.slipReviewGrid[^]*isAsset && <div><dt>Fuel levels.*% → /);
  assert.match(summary, /isAsset && <div><dt>Activity/);
  assert.match(summary, /<dt>Location[^]*draft\.workAreaText/);
  assert.match(summary, /draft\.note && <div[^>]*><dt>Notes/);
  assert.match(summary, /<dt>Attachment[^]*<dd>\{renderFuelSlipReviewLink\(\)/);
  const link = sliceBetween(client, 'function renderFuelSlipReviewLink()', 'function renderFuelSlipCurrentPage()');
  assert.match(link, /fuelSlipFormPage !== 'confirm' \|\| !draft\.documentFileUrl\) return null/);
  assert.match(link, /<DocumentFileLink[^]*fuelSource=\{draft\.documentFileUrl\}[^]*kind="attachment" \/>View slip/);
});

test('both preview links use the saved download route only for an existing attachment', () => {
  const source = sliceBetween(client, 'const useSavedFuelDocument =', 'const optionalPageEmpty =');
  const isSaved = (draft, workspace = false) => vm.runInNewContext(source + 'useSavedFuelDocument', {
    fuelSlipDraft: draft, desktop: { workspace },
  });
  assert.equal(isSaved({ id: 'slip' }), true);
  assert.equal(isSaved({ id: 'slip', pendingAttachment: true }), false);
  assert.equal(isSaved({ id: '' }), false);
  assert.equal(isSaved({ id: 'slip' }, true), false);
  const previews = sliceBetween(client, 'function renderFuelSlipAttachment()', 'function renderFuelSlipCurrentPage()');
  assert.equal(previews.match(/fuelDocument=\{useSavedFuelDocument\}/g)?.length, 2);
});

// Render the last two steps with the wizard's own calculations and formatting.
const pastUseSource = sliceBetween(storage, 'function formatNumber(', 'function defaultMetric(') +
  sliceBetween(storage, 'function parseNumber(', 'export function ManageFuelStorageChoiceModal(') +
  sliceBetween(storage, 'const currentAfterDeduction =', ';') + ';\n' +
  sliceBetween(storage, 'const insufficient =', ';') + ';\n' +
  sliceBetween(storage, 'const missingReading =', ';') + ';\n' +
  '<>' + sliceBetween(storage, "{step === 'review' && selectedAsset", '</RecordingWizard>') + '</>';
const pastUseScript = new vm.Script(ts.transpileModule(pastUseSource, {
  fileName: 'past-use.tsx',
  compilerOptions: { target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText);
function renderPastUseMarkup(step, props) {
  return renderToStaticMarkup(pastUseScript.runInNewContext({
    React, styles: {}, fuelNext: 'fuel-next', guide: { field() {}, hint() {} }, isSaving: false, step,
    formatFuelSlipDate: recording.formatFuelSlipDate, selectedAsset: { title: 'Massey Ferguson' },
    storage: { name: 'Main Diesel Tank', currentLitres: 7000 }, fuelTypeLabel: 'Diesel',
    tankEndpoint: undefined, draft: {}, rate: null, edit: undefined, treatment: '', editSection: page => React.createElement('button',null,'Edit '+page), ...props,
  }));
}

test('each tank balance option pulses until the operator makes a choice', () => {
  const preview = treatment => renderPastUseMarkup('balance', { treatment, litres: 11 });
  assert.equal(preview('').match(/<button[^>]*class="fuel-next"/g)?.length, 3);
  for (const choice of ['not_yet_reflected', 'already_reflected', 'not_sure']) {
    assert.doesNotMatch(preview(choice), /fuel-next/);
  }
});

function renderPastUse(step, props) {
  return renderPastUseMarkup(step, props).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('past fuel review keeps the asset in the header and the issue details in the summary', () => {
  const header = sliceBetween(storage, '<RecordingWizard', 'busy={isSaving}');
  assert.match(header, /title=\{step === 'review' \? 'Review fuel use'/);
  assert.match(header, /subtitle=\{step === 'review' \? selectedAsset\?\.title/);
  const draft = {
    issueDate: '2026-12-16', issueTime: '08:30', assetFuelPercentBefore: '30', assetFuelPercentAfter: '100',
    usageMetric: 'hours', usageReading: '3200', operatorName: 'Kuyler', activityText: 'Field maintenance', workAreaText: '1',
  };
  const review = renderPastUse('review', { draft, litres: 100 });
  const qr = { tankEndpoint:'/scan', draft, litres:100, treatment:'not_yet_reflected' };
  assert.match(renderPastUse('review',qr), /100 L Diesel/);
  for (const page of ['review','balance']) {
    assert.doesNotMatch(renderPastUse(page,qr), /available|if deducted|7 000|6 900|Current balance|New balance/);
  }
  assert.match(review, /^Main Diesel Tank 16 Dec 2026 100 L Diesel 6 900 L if deducted 7 000 L available/);
  for (const page of ['details','levels','usage','activity','context']) assert.ok(review.includes('Edit ' + page));
  assert.match(review,/30% → 100% .*3 200 hours · Kuyler .*Field maintenance .*Location .*1$/);
  const detailed = renderPastUse('review', {
    draft: { ...draft, issueTimeRecorded: true, usageMetric: 'none', operatorNotApplicable: true, note: 'West field' },
    litres: 100, rate: 20,
  });
  assert.doesNotMatch(detailed, /08:30/);
  assert.match(detailed, /Usage \/ operator Edit usage N\/A Activity/);
  assert.match(detailed, /Notes · West field .*Estimated cost .*R2 000,00/);
});

test('tank preview deducts only unrecorded fuel and never displays negative stock', () => {
  const preview = (treatment, litres = 1) => renderPastUse('balance', { treatment, litres });
  assert.match(preview(''), /New balance —$/);
  assert.match(preview('not_yet_reflected'), /Yes, deduct 1 L .*Current balance 7 000 L \D*New balance 6 999 L$/);
  assert.match(preview('not_yet_reflected', 7000), /New balance 0 L$/);
  assert.match(preview('not_yet_reflected', 7001), /New balance —$/);
  assert.match(preview('already_reflected'), /Current balance 7 000 L \D*New balance 7 000 L$/);
  assert.match(preview('not_sure'), /New balance 7 000 L .*balance check/);
});

test('both fuel summaries own keyboard scrolling between the header and footer', () => {
  assert.match(shell, /const isSummary = step === 'confirm' \|\| step === 'review'/);
  assert.match(shell, /data-page-scroll-lock data-fuel-recording/);
  assert.match(shell, /data-fuel-slip-scroll-body="true"\s+tabIndex=\{isSummary \? 0 : undefined\}/);
  assert.match(shell, /role=\{isSummary \? 'region' : undefined\}/);
  for (const step of ['review', 'confirm']) {
    const rule = sliceBetween(styles, '[data-recording-step="' + step + '"] > .formModalScrollBody', '}');
    assert.match(rule, /overflow-y: auto;[^}]*overscroll-behavior-y: contain;/);
  }
});

test('fuel pickers keep the shared asset scrollbar while other recording controls hide their tracks', () => {
  const rules = read('app/modal-scrollbars.css');
  assert.match(storage, /data-fuel-recording data-website-overlay[^]*data-asset-choice-list="true"/);
  assert.match(client, /data-fuel-recording data-website-overlay>\s*<SavedAssetPicker/);
  assert.match(read('components/SavedAssetPicker.tsx'), /data-asset-choice-list="true"/);
  assert.match(rules, /body \[data-fuel-recording\] :not\(\[data-asset-choice-list='true'\]\):where\(:not\(\[data-cost-work-scroll\]\)\),[^{}]*\{\s*scrollbar-width: none !important;/);
  assert.match(rules, /body \[data-fuel-recording\] :not\(\[data-asset-choice-list='true'\]\):where\(:not\(\[data-cost-work-scroll\]\)\)::-webkit-scrollbar,[^{}]*\{\s*display: none !important;/);
  assert.match(rules, /body:has\(\[data-fuel-recording\]\) :is\(\[data-dropdown-overlay\], dialog\[open\]\) \*::-webkit-scrollbar/);
});

test('fuel slip and storage steps keep the wider picker width through review', () => {
  assert.match(styles, /\.accountFuelBackdrop\[data-fuel-recording\],\s*\.page ~ \[data-fuel-recording\] \{\s*--fuel-recording-width: 62rem;/);
  assert.match(styles, /\.page ~ \[data-fuel-recording\] > section \{\s*width: min\([^;]*var\(--fuel-recording-width\)/);
  assert.match(styles, /\.accountFuelModal\.accountFuelModal \{[^}]*width: min\([^;]*var\(--fuel-recording-width, 58rem\)/);
  assert.match(shell, /styles\.accountFuelBackdrop[^>]*data-fuel-recording>\s*<form[^]*?styles\.accountFuelModal/);
  assert.match(client, /styles\.accountFuelModal\} \$\{styles\.storageEditor/);
  assert.match(read('components/AssetPicker.module.css'), /width: min\([^;]*var\(--asset-picker-max-width, 58rem\)/);
  assert.match(styles, /\.accountFuelBackdrop\[data-fuel-recording\] > \.accountFuelModal\[data-asset-choice-modal\] \{\s*--asset-picker-max-width: var\(--fuel-recording-width\);/);
  assert.match(styles, /@container fuelEntry \(max-width: 35rem\)[^]*?\.accountFuelModal \{[^}]*width: 100% !important;/);
});

test('entry steps have question headings and payment skips only on request', () => {
  const copy = sliceBetween(client, 'const FUEL_SLIP_PAGE_COPY', 'type ReportFormat');
  const issueCopy = sliceBetween(storage, 'const issueQuestions', 'type MissingEntryDraft');
  const [slips, issues] = vm.runInNewContext(ts.transpileModule(copy + issueCopy + '\n;[FUEL_SLIP_PAGE_COPY, issueQuestions];', {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText);
  assert.equal(Object.keys(slips).length, 8);
  assert.equal(Object.keys(issues).length, 6);
  assert.equal(issues.review, undefined);
  assert.equal(issues.balance, 'Should this fuel be deducted from the tank balance?');
  assert.equal(slips.confirm.question, undefined);
  assert.equal(slips.payment.question, 'Add slip or payment details?');
  for (const [step, {question}] of Object.entries(slips)) if (step !== 'confirm') assert.match(question, /\?$/);
  for (const question of Object.values(issues)) assert.match(question, /\?$/);
  for (const step of ['levels', 'activity', 'context']) assert.equal(issues[step], slips[step].question);
  const choice = sliceBetween(client, 'const hasPaymentDetails =', 'const slipHeading =');
  const showChoice = (fuelSlipDraft, paymentExpanded = false, fuelSlipFormPage = 'payment') =>
    vm.runInNewContext(choice + '\nshowPaymentChoice;', {fuelSlipDraft, paymentExpanded, fuelSlipFormPage});
  assert.equal(showChoice({}), true);
  assert.equal(showChoice({}, true), false);
  assert.equal(showChoice({}, false, 'context'), false);
  assert.equal(showChoice({documentTime:'10:30'}), true);
  for (const field of ['cardLast4', 'slipNumber', 'transactionNumber', 'paymentMethod', 'cardType']) {
    assert.equal(showChoice({[field]: '1234'}), false);
  }
  assert.match(slipModal, /showPaymentChoice \? null/);
  assert.match(shell, /paymentOptions && <small>Optional<\/small>/);
  assert.match(slipModal, /paymentOptions=\{showPaymentChoice\}/);
  assert.match(client, /Yes, add details<\/strong>Slip number or card details/);
  assert.match(client, /onClick=\{handleFuelSlipNextPage\}>\s*<StorageFieldIcon kind="location" \/>[^]*?No, skip this step/);
});

test('fuel slip references ignore separators without bypassing the other filters', () => {
  const source = sliceBetween(client, 'function matchesFuelSlipManagerFilters(', 'function getFuelSlipYearOptions(');
  const matches = vm.runInNewContext(ts.transpileModule(source + '\nmatchesFuelSlipManagerFilters;', {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText, {fuelSlipSearchText: () => 'hilux', fuelSlipYearKey: () => '2026'});
  const filters = { targetKey: 'all', capture: 'all', month: 'all', year: 'all' };
  const slip = { slipNumber: 'QA2012-B3', transactionNumber: 'ST / 123' };
  for (const term of ['qa2012b3', 'qa2012 b3', 'st123', 'hilux']) assert.ok(matches(slip, filters, term));
  for (const term of ['-', 'qa2012b4', 'b3st']) assert.equal(matches(slip, filters, term), false);
  assert.equal(matches(slip, {...filters, year: '2025'}, 'qa2012b3'), false);
});

test('fuel slip date formats digits while keeping calendar validation', () => {
  const date = read('components/DateInput.tsx');
  const code = sliceBetween(date, 'function dateKey(', 'function CalendarSelect(').replace('export function', 'function') +
    sliceBetween(date, '  function editDate(', '  const selected = isoValue');
  let text, iso;
  const edit = vm.runInNewContext(ts.transpileModule(code + '\neditDate;', {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText, {autoSlashes: true, input: {}, setText: v => text = v, emit: v => iso = v, validity: () => ''});
  for (const digit of '25122026') edit((text || '') + digit);
  assert.equal(text, '25/12/2026');
  assert.equal(iso, '2026-12-25');
  edit('31022026');
  assert.equal(iso, '');
  edit('29/02/2024');
  assert.equal(iso, '2024-02-29');
});

test('review allows direct corrections without skipping save validation', () => {
  assert.match(client, /setFuelSlipFormPage\(fuelSlipNeedsReview\(slip\) \? 'details' : 'confirm'\)/);
  const summary = sliceBetween(client, 'function renderFuelSlipConfirmation()', 'function renderFuelSlipReviewLink()');
  for (const page of ['details','levels','extra','activity','context','payment','attachment'])
    assert.ok(summary.includes("editSection('" + page + "')"));
  assert.doesNotMatch(summary, /documentTime\.slice/);
  for (const key of ['slipNumber','transactionNumber','paymentMethod','cardType','cardLast4'])
    assert.ok(summary.includes('draft.' + key));
  assert.match(client, /if \(!slipGuide.validate\(\)\) return;\s*if \(fuelSlipFormPage === 'levels' && unchangedLevel && !\(await confirmFuelLevels\(\)\)\) return;\s*if \(sectionStart\)[^]*?handleFuelSlipStepSelect\('confirm'\)/);
  assert.match(client, /function handleFuelSlipSaveClick\(\)[^]*?getFuelSlipMissingFields\(/);
});

test('fuel exits dismiss the whole flow while Back keeps its own navigation', () => {
  const exit = sliceBetween(client, 'function exitFuelFlow()', 'function dismissModal()');
  assert.match(exit, /isSaving \|\| isExtractingFuelSlip \|\| isUploadingFuelEvidence/);
  assert.match(exit, /if \(slipDirty\)[^]*?showModal\(\);\s*return;/);
  assert.match(slipModal, /Keep editing[^]*?finishFuelExit\(\);[^]*?Discard/);
  assert.match(exit, /costLedgerEntry.onClose\(\)/);
  assert.match(exit, /closeModal\(\)/);
  assert.doesNotMatch(exit, /handleFuelSlipFormBack|setModalMode/);
  assert.match(slipModal, /onClose=\{exitFuelFlow\}/);
  assert.match(slipModal, /onClick=\{handleFuelSlipFormBack\}/);
  assert.match(uploadModal, /onClick=\{exitFuelFlow\} aria-label="Close"/);
  assert.match(client, /<SavedAssetPicker[\s\S]*?onExit=\{exitFuelFlow\}/);
  assert.match(storage, /<RecordingWizard[\s\S]*?onClose=\{onExit\}/);
  assert.match(client, /id="storage-editor-title"[\s\S]*?onClick=\{historyPage \? dismissModal : exitFuelFlow\}/);
  const finish = sliceBetween(client, 'function closeFuelSlipFlow(', 'function clearSearch()');
  assert.match(finish, /fuelSlipExtractionRequestRef.current \+= 1;\s*setIsExtractingFuelSlip\(false\)/);
});

test('tank guidance covers only the visible fields and validates before saving', () => {
  const source = sliceBetween(client, 'function tankFieldErrors(', 'function formatTankNumber(');
  const validate = vm.runInNewContext(ts.transpileModule(source + '\ntankFieldErrors;', {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText);
  const tank = { name: 'Yard', capacityLitres: '100', currentLitres: '', pin: '0123' };
  const fields = (...args) => Object.keys(validate(...args));
  assert.deepEqual(fields({ ...tank, name: '  ', capacityLitres: 'a', reorderLevelLitres: '-1' }, true, false, null, ''), ['name', 'capacityLitres', 'reorderLevelLitres']);
  assert.deepEqual(fields({ ...tank, pin: '' }, true, false, null, ''), []);
  assert.deepEqual(fields({ ...tank, reorderLevelLitres: '101' }, true, false, null, ''), ['reorderLevelLitres']);
  assert.deepEqual(fields({ ...tank, reorderLevelLitres: '100' }, false, false, null, ''), []);
  assert.deepEqual(fields({ ...tank, pin: 'xyz', currentLitres: '110' }, true, true, null, ''), ['reading', 'pin', 'confirmPin']);
  assert.deepEqual(fields(tank, true, true, null, '1234'), ['confirmPin']);
  assert.deepEqual(fields(tank, true, true, null, '0123'), []);
  assert.deepEqual(fields(tank, false, true, { reading: '', reason: '' }, ''), ['reading', 'reason']);
  assert.deepEqual(fields(tank, false, true, { reading: '0', reason: 'Other', explanation: ' ' }, ''), ['explanation']);
  assert.deepEqual(fields(tank, false, true, { reading: '0', reason: 'Physical dip reading' }, ''), []);
});

test('past use requires an explicit balance decision and accepts zero meter readings and N/A', () => {
  const source = sliceBetween(storage, 'function parseNumber(', 'export function ManageFuelStorageChoiceModal(') +
    sliceBetween(storage, '  function validateStep(', '  const guide = useFuelGuidance(');
  const context = { draft: { usageMetric: 'km', operatorName: '', usageReading: '0' }, treatment: '', insufficient: false, currentAfterDeduction: -1 };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const fields = step => Object.keys(context.validateStep(step));
  assert.deepEqual(fields('usage'), ['operatorName']);
  context.draft = { usageMetric: 'none', operatorNotApplicable: true, usageReading: '' };
  assert.deepEqual(fields('usage'), []);
  context.draft.workAreaText = '   ';
  context.draft.note = 'Notes cannot replace the location';
  assert.deepEqual(fields('context'), ['workAreaText']);
  context.draft.workAreaText = 'Field 3';
  assert.deepEqual(fields('context'), []);
  assert.deepEqual(fields('balance'), ['treatment']);
  context.treatment = 'not_yet_reflected';
  context.insufficient = true;
  assert.deepEqual(fields('balance'), ['treatment']);
  context.insufficient = false;
  assert.deepEqual(fields('balance'), []);
});

test('guidance moves from the first missing field to the action and clears errors as fields are fixed', () => {
  const source = read('components/FuelGuidance.tsx');
  let focused = '';
  let index = 0;
  const state = [];
  const idle = {};
  let pending;
  const context = {
    exports: {},
    require(name) {
      if (name === 'react') return {
        useId: () => 'entry-',
        useRef: () => idle,
        useEffect() {},
        useState(initial) {
          const key = index++;
          if (!(key in state)) state[key] = initial;
          return [state[key], value => { state[key] = typeof value === 'function' ? value(state[key]) : value; }];
        },
      };
      if (name === 'react/jsx-runtime') return { jsx: (tag, props) => ({ tag, ...props }) };
      if (name === './FuelGuidance.module.css') return { default: { next: 'next', invalid: 'invalid', attention: 'pulse', hint: 'hint' } };
      throw new Error(name);
    },
    setTimeout(run) { pending = run; return 1; },
    clearTimeout() { pending = undefined; },
    requestAnimationFrame: run => run(),
    document: { querySelector: selector => ({ matches: () => true, closest: () => null, focus: () => { focused = selector; }, scrollIntoView() {} }) },
  };
  vm.runInNewContext(ts.transpileModule(source, { fileName: 'FuelGuidance.tsx', compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  } }).outputText, context);
  const guide = (...args) => { index = 0; return context.exports.useFuelGuidance(...args); };
  const missing = { litres: 'Enter litres.', pin: 'Enter a PIN.' };
  const initial = guide(missing);
  assert.equal(initial.field('litres').className, 'next');
  assert.equal(initial.field('pin').className, undefined);
  assert.equal(initial.hint('pin'), null);
  assert.equal(initial.action, '');
  assert.equal(initial.validate(), false);
  assert.equal(focused, '[data-fuel-control="entry-litres"]');
  const failed = guide(missing);
  for (const key of Object.keys(missing)) {
    assert.equal(failed.field(key).className, key === 'litres' ? 'invalid pulse' : 'invalid');
    assert.equal(failed.field(key)['aria-invalid'], true);
    assert.equal(failed.field(key)['aria-describedby'], failed.hint(key).id);
    assert.equal(failed.hint(key).children, missing[key]);
  }
  const corrected = guide({ pin: missing.pin });
  assert.equal(corrected.hint('litres'), null);
  assert.equal(corrected.field('pin').className, 'invalid pulse');
  assert.equal(guide({}).action, 'next');
  assert.equal(guide({}).validate(), true);
  assert.equal(guide({ pin: missing.pin }).field('pin').className, 'next');

  const purchase = { supplierName: true, documentDate: true, litres: true };
  const required = { supplierName: 'Enter a supplier.', documentDate: 'Enter a date.' };
  const blank = guide(required, false, purchase);
  assert.equal(blank.field('supplierName').className, 'next');
  assert.equal(blank.field('litres').className, undefined);
  blank.field('supplierName').onBlurCapture();
  assert.equal(guide(required, false, purchase).field('supplierName').className, 'next');
  assert.equal(guide(required, false, purchase).validate(), false);
  assert.equal(guide(required, false, purchase).field('supplierName').className, 'invalid pulse');
  assert.equal(guide({ documentDate: required.documentDate }, false, purchase).field('documentDate').className, 'invalid pulse');
  guide({}).reset();
  const amount = guide({ totalAmount: 'Enter a price or total.' }, false, { pricePerLitre: true, totalAmount: true });
  assert.equal(amount.field('pricePerLitre').className, 'next');
  amount.field('pricePerLitre').onInput({currentTarget:{matches:()=>true}});
  assert.equal(guide({}).action, '');
  pending();
  assert.equal(guide({}).action, 'next');
  assert.equal(guide({}, false, { paymentMethod: true }).validate(), true, 'prompts do not make optional fields mandatory');

  const areaError = { workAreaText: 'Enter a work area.' };
  const note = guide(areaError).field('note');
  note.onFocusCapture();
  note.onInput({ currentTarget: { matches: () => true } });
  assert.equal(guide(areaError).action, '');
  pending();
  assert.equal(guide(areaError).action, '');
  assert.equal(guide(areaError).field('workAreaText').className, 'next');
  assert.equal(guide(areaError).validate(), false);
  assert.equal(focused, '[data-fuel-control="entry-workAreaText"]');
  guide({}).reset();

  const choice = guide({ treatment: 'Choose a balance action.' });
  assert.equal(choice.field('treatment', '', { choice: true }).className, undefined);
  assert.equal(choice.validate(), false);
  const invalidChoice = guide({ treatment: 'Choose a balance action.' });
  assert.equal(invalidChoice.field('treatment', '', { choice: true }).className, undefined);
  assert.equal(invalidChoice.hint('treatment').children, 'Choose a balance action.');
  invalidChoice.reset();

  guide({}).reject('litres', 'Only 10 L will fit.');
  assert.equal(guide({}).hint('litres').children, 'Only 10 L will fit.');
  assert.equal(guide({}).action, '');
  guide({}).clearRejection('litres');
  assert.equal(guide({}).hint('litres'), null);
});

test('a tank refill counts only the amount added by this slip correction', () => {
  const tank = { capacityLitres: 1000, currentLitres: 200 };
  assert.equal(recording.refillCapacityError(tank, 800), undefined);
  assert.match(recording.refillCapacityError(tank, 850), /800 L/);
  assert.equal(recording.refillCapacityError(tank, 850, 50), undefined);
  assert.match(recording.refillCapacityError(tank, 1001, 300), /will fit/);
  assert.equal(recording.refillCapacityError({ ...tank, capacityLitres: null }, 2000), undefined);
  assert.equal(recording.refillCapacityError({capacityLitres: 0.3, currentLitres: 0.2}, 0.1), undefined);
  assert.match(recording.refillCapacityError({capacityLitres: 0.3, currentLitres: 0.2}, 0.101), /will fit/);
});

test('fuel guidance is attached to the next input and never to whole pickers or Skip', () => {
  assert.match(client, /<input .*slipGuide.field\('supplierName'\).*placeholder="Supplier name"/);
  assert.match(client, /browseProps=\{slipGuide.field\('file'\)\}/);
  assert.match(client, /optionalPageEmpty .*\? '' : slipGuide.action/);
  assert.doesNotMatch(client + storage, /(?:choicesClassName|listClassName|nextClassName)=\{fuelNext|Grid\} .*fuelNext|assetList\} .*fuelNext/);
  assert.doesNotMatch(storage, /Location and notes · Optional|>Skip<|'Skip'/);
  assert.doesNotMatch(client, /isTankPurchase|filteredFuelSlipStorages|storageTargetRow/);
});

test('every purchase requires a supplier and an asset fill also requires a work area, including during review', () => {
  const source = sliceBetween(client, 'function hasFuelSlipPositiveNumber(', 'function getFuelSlipMissingFieldPage(');
  const context = { parseFuelSlipDecimal: numberExports.parseFuelSlipDecimal, levelErrors: recording.levelErrors };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const draft = {
    supplierName: '  ', workAreaText: '  ', note: 'A note', documentDate: '2026-12-16',
    fuelType: 'Diesel', litres: '20', totalAmount: '420', usageNotApplicable: true,
    assetFuelPercentBefore: '20', assetFuelPercentAfter: '75', operatorNotApplicable: true, activityText: 'Delivery',
  };
  const missing = (target, values = {}) => Array.from(context.getFuelSlipMissingFields({ ...draft, ...values }, target, 'km', true));
  assert.deepEqual(missing('asset'), ['supplierName', 'workAreaText']);
  assert.deepEqual(missing('asset', { supplierName: 'Garage' }), ['workAreaText']);
  assert.deepEqual(missing('asset', { workAreaText: 'Route 62' }), ['supplierName']);
  assert.deepEqual(missing('asset', { supplierName: 'Garage', workAreaText: 'Route 62' }), []);
  assert.deepEqual(missing('storage_tank'), ['supplierName']);
  assert.deepEqual(missing('storage_tank', { supplierName: 'Garage' }), []);
  assert.equal(stepExports.pageForField('supplierName'), 'details');
  assert.equal(stepExports.pageForField('workAreaText'), 'context');
  assert.match(client, /slipGuide.hint\('supplierName'\)/);
  assert.match(read('app/fuel/recording-fields.tsx'), /guide.hint\('workAreaText'\)/);
});

test('fuel cues persist until the next action, with a steady outline for reduced motion', () => {
  const css = read('components/FuelGuidance.module.css');
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(css, /\.next:not\(:disabled\) \{ animation: fuelCue [^;]+ infinite;/);
  assert.match(css, /\.invalid\.attention \{ animation: fuelCue [^;]+ infinite;/);
  assert.doesNotMatch(css, /transform:|opacity:/);
});

test('storage links select the storage view and unchanged fuel levels can be confirmed', () => {
  const insights = read('app/fuel/FuelAssetInsights.tsx');
  assert.doesNotMatch(insights, /Review entries|Hide review|Edit slip|Edit fuel use/);
  assert.doesNotMatch(insights, /Compare recorded times|Add the missing time/);
  assert.doesNotMatch(insights, /Same-day fills with an unclear order/);
  assert.match(client, /<StorageFillReview key=/);
  assert.match(client, /confirmedLevel.current === unchangedLevel/);
  assert.match(client, /Edit levels<[^]*Continue anyway</);
  assert.equal((client.match(/await confirmFuelLevels\(\)/g) || []).length, 3);
});

test('meter corrections focus the right input and clear stale server errors on edits', () => {
  const review = sliceBetween(client, 'function openFuelSlipReview(', "setFuelSlipPickerSearch('')");
  assert.match(review, /savedSlipDraft\.current = draft/);
  assert.match(review, /hours \? 'hourMeterReading' : 'odometerReading'/);
  assert.match(review, /correctionFocus\.current = field/);
  assert.match(client, /error\.field === 'usageReading'[\s\S]*?setFuelSlipFormPage\(getFuelSlipMissingFieldPage\(field\)\);\s*slipGuide\.reject\(field, error\.message\)/);
  const change = sliceBetween(client, 'function setFuelSlipField<', 'function setFuelSlipNumericField');
  assert.match(change, /'documentDate', 'odometerReading', 'hourMeterReading', 'usageNotApplicable'[\s\S]*?clearRejection\('odometerReading', 'hourMeterReading'\)/);
  assert.equal(client.split("setFuelSlipField('usageNotApplicable', !fuelSlipDraft.usageNotApplicable)").length - 1, 2);
});

test('storage history and downloads choose the tank once before opening the flow', () => {
  const first = { id: 'one' };
  const second = { id: 'two' };
  const run = (storages, activeTank, action) => {
    const calls = [];
    const context = {
      storages, activeTank, desktop: { allow: () => true },
      showHistory: (_, id) => calls.push(id),
      openStorageReport: tank => calls.push(tank?.id ?? 'all'),
      setModalMode: mode => calls.push(mode),
      setNotice: notice => calls.push(notice.tone),
    };
    const code = sliceBetween(client, 'function openReportModal()', 'function openExclusionsModal(');
    vm.runInNewContext(code + action + '()', context);
    return calls;
  };
  assert.match(client, /onClick=\{\(\) => showHistory\(true, storage.id\)\}/);
  assert.doesNotMatch(client, /onClick=\{openHistory\}/);
  assert.deepEqual(run([first], null, 'openReportModal'), ['one']);
  assert.deepEqual(run([first, second], null, 'openReportModal'), ['pick-report']);
  assert.deepEqual(run([first, second], second, 'openReportModal'), ['two']);
});

test('tank cards use issue quantities, signed stock corrections and meter units', () => {
  const history = read('app/fuel/StorageMovements.tsx');
  const helpers = sliceBetween(history, 'function quantity(', 'export function StorageHistory(');
  const context = {};
  vm.runInNewContext(ts.transpileModule(helpers, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  assert.equal(context.quantity({eventType:'asset_issue', litres:45}), 45);
  assert.equal(context.quantity({eventType:'stock_in', litres:500}), 500);
  assert.equal(context.quantity({eventType:'adjustment', storageLevelBefore:50, storageLevelAfter:42}), -8);
  assert.equal(context.quantity({eventType:'dip', storageLevelAfter:42}), 42);
  for (const unit of ['hours','km']) {
    assert.equal(context.reading({assetUsageMetric:unit, assetUsageReading:123}), '123 '+unit);
  }
  assert.equal(context.reading({assetUsageReading:null}), '');
  assert.equal(context.reference({id:'abcdefgh-1234',evidenceReference:'QA-1'}), 'QA-1');
  assert.equal(context.reference({id:'abcdefgh-1234'}), 'ABCDEFGH');
});

test('fuel history and specific reports share a searchable tank list', () => {
  const picker = sliceBetween(client, 'function TankPicker(', 'function StorageViewIcon(');
  assert.match(picker, /label="All storage units"[\s\S]*?choose\(null\)/);
  assert.match(picker, /label="Specific storage unit"[\s\S]*?setSpecific\(true\)/);
  assert.doesNotMatch(picker, /tanks.length >|All storage tanks/);
  assert.match(picker, /type="search"[\s\S]*?registerPicker.registerRows[\s\S]*?choose\(tank\)/);
  const source = sliceBetween(client, 'function matchesSearch(', 'function fuelSlipAssetDetail(')
    + sliceBetween(client, 'function formatFuelType(', 'function formatCurrency(');
  const {outputText} = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2020}});
  const tank = {name:'Bowser', locationLabel:'North Field', fuelType:'diesel', publicFuelStorageCode:'TK-99'};
  for (const query of ['bowser', ' FIELD ', 'Diesel', 'tk-99', 'petrol']) {
    assert.equal(vm.runInNewContext(outputText + 'matchesSearch(tank, query)', {tank, query}), query !== 'petrol');
  }
});

test('delivery uses the slip wizard with optional evidence and editable confirmation', () => {
  const source = read('app/fuel/DeliveryWizard.tsx');
  assert.match(source, /<RecordingWizard[\s\S]*?<RecordingProgress[^>]+count=\{3\}/);
  for (const control of ['styles.purchaseCard', 'CaptureUploadDropzone', 'styles.slipPurchase', 'styles.slipReviewGrid', 'Cancel edit', 'Return to review', 'Skip']) {
    assert.ok(source.includes(control), control);
  }
  assert.match(source, /if \(review\)[\s\S]*?save\(\{date,supplier,litres:values.quantity,total:values.total,note\},proof\)/);
});

test('delivery costs recalculate without changing litres and enforce tank capacity', () => {
  const source = sliceBetween(read('app/fuel/DeliveryWizard.tsx'), 'const litres =', 'export default function DeliveryWizard');
  const context = {exports:{},calculatePurchaseValue:numberExports.calculatePurchaseValue};
  vm.runInNewContext(ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
  const amounts = context.exports.deliveryAmounts;
  const result = amounts('500','pricePerLitre','19,83',7000,8000);
  assert.equal(result.total,'9915.00');
  assert.equal(result.after,7500);
  assert.equal(amounts('500','totalAmount','9 915,00',7000,8000).price,'19.83');
  assert.equal(amounts('250','totalAmount','9915',7000,8000).price,'39.66');
  assert.equal(amounts('1000','totalAmount','',7000,8000).volumeError,undefined);
  assert.ok(amounts('1000,001','totalAmount','',7000,8000).volumeError);
  assert.equal(amounts('0.001','pricePerLitre','',0,null).total,'');
  assert.equal(amounts('1 250','pricePerLitre','19.83',0,null).after,1250);
  for (const value of ['0','-1','2x','0.0001']) {
    assert.ok(amounts(value,'totalAmount','',0,null).volumeError);
    assert.ok(amounts('500','totalAmount',value,0,null).costError);
  }
});

test('owner tank actions are grouped and restricted scan options stay separate', () => {
  const source = sliceBetween(storage, 'export function ManageFuelStorageChoiceModal(', 'export function MissingFuelEntryModal(');
  const context = {
    exports:{}, React, useRef:()=>({current:null}), useEffect:()=>{},
    useAssetFlowTransition:ms=>({start:(_,label,run)=>{assert.equal(ms,250); feedback.push(label); run();}}), WholeRowGrid:'div',
    styles:{}, choice:{}, capture:{}, accountStyles:{}, dialog:{}, formatLitres:String,
    GearIcon:'svg', FuelPumpIcon:'svg', GaugeIcon:'svg', IconBase:'svg',
  };
  vm.runInNewContext(ts.transpileModule(source, {
    fileName:'tank.tsx', compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.React},
  }).outputText,context);
  const feedback = [];
  const actions = [];
  const record = name => () => actions.push(name);
  const render = page => {
    const menu = page === 'main' ? {reading:record('reading'),qr:record('qr'),pin:record('pin'),archive:record('confirm')} : undefined;
    const element = context.exports.ManageFuelStorageChoiceModal({
      storage:{name:'Main Tank',currentLitres:500,capacityLitres:1000}, menu,
      scanActions:page === 'scan' ? {issue:true, reading:record('reading')} : undefined, fuelTypeLabel:'Diesel',
      onClose:record('close'),onManage:record('details'),onAdjust:record('adjust'),onMissingEntry:record('issue'),
    });
    const labels = [];
    const tones = [];
    function visit(node) {
      if (!React.isValidElement(node)) return;
      if (menu) assert.notEqual(node.type, 'footer');
      if (node.type==='button' && node.props['data-tone']) {
        tones.push(node.props['data-tone']);
        labels.push(node.props.children[1].props.children);
        node.props.onClick({currentTarget:{}});
      }
      React.Children.forEach(node.props.children,visit);
    }
    visit(element);
    if (menu) assert.deepEqual(tones, ['sage','green','orange','blue','purple','red']);
    return labels;
  };
  assert.deepEqual(render('main'),['Tank Details','Record Physical Reading','Adjust Stock','QR Code','QR PIN','Archive Tank']);
  assert.deepEqual(render(),['Tank Details','Record fuel use','Adjust Stock']);
  assert.deepEqual(render('scan'),['Record Fuel Use','Record Physical Reading']);
  assert.deepEqual(feedback,['QR Code','QR PIN','Archive Tank']);
  assert.deepEqual(actions,['details','reading','adjust','qr','pin','confirm','details','issue','adjust','issue','reading']);
});

test('tank selection reuses the register layout and row styling for both paths', () => {
  const picker = sliceBetween(client, 'function TankPicker(', 'function StorageViewIcon(');
  for (const name of ['Choose Storage Tank','registerStyles.changeRegisterModal','registerStyles.changeRegisterSearchWrap',
    'registerPicker.registerRows','<RegisterPickerRow','selected={lastTank===tank.id}']) assert.ok(picker.includes(name),name);
});

test('owner opens a tank with one action and sees its current balance above filtered history', () => {
  const card = sliceBetween(client,'{canViewHistory ? <button','</button> : <>');
  assert.match(card, /styles.openTank/);
  assert.doesNotMatch(card, /Record Fuel Use|Manage/);
  assert.match(client, /<TankBalance storage=\{activeTank\} history/);
  assert.doesNotMatch(client, /No low level set|Low at /);
  const history = read('app/fuel/StorageMovements.tsx');
  assert.match(history,/Search fuel history[\s\S]*?\{balance\}[\s\S]*?Current fuel history view/);
  assert.match(history,/item.eventType==='stock_in' && .*evidenceFileUrl/);
  assert.doesNotMatch(history,/No file/);
  assert.match(styles,/\.unitActions \.openTank/);
  // A lift on hover causes repeated enter/leave events at the bottom edge.
  assert.doesNotMatch(styles, /\.storageCard(?:\[data-open-tank\])?:hover\s*\{[^}]*transform\s*:/);
  assert.match(styles, /\.openTank:focus-visible span/);
  // The shared button tilt changes the containing block of the stretched target.
  const openTank = styles.match(/\.storageCard\[data-open-tank\] \.unitActions \.openTank\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(openTank, /animation:\s*none;/);
  assert.match(openTank, /--action-hover-shadow:\s*none;/);
  assert.match(openTank, /--action-hover-outline:\s*transparent;/);
});

test('storage feedback follows the wizard step and stays out of fuel slips', () => {
  assert.match(shell, /const storageStep = id === 'missing-fuel' \|\| id === 'storage-delivery' \|\| id === 'storage-movements'/);
  assert.match(shell, /storageStep && <StepFeedback key=\{step\}/);
  assert.match(read('app/fuel/FuelBatch.tsx'), /!slips && <StepFeedback key=\{stage\}/);
  assert.match(read('components/FuelReportOptions.tsx'), /stepFeedback=\{!slips\}/);
});

test('storage history filters by asset, movement, year, month and inclusive dates', () => {
  const history=read('app/fuel/StorageMovements.tsx');
  const context=loadTs('lib/fuel-history-filters.ts');
  assert.match(history,/matchesMovement\(item,filters,term,assetNames\)/);
  const row={assetId:'tractor',eventType:'asset_issue',issueDate:'2026-01-31'};
  const filters={asset:'tractor',kind:'asset_issue',year:'2026',month:'1',from:'',to:''};
  assert.equal(context.matchesMovement(row,filters),true);
  for (const change of [{asset:'truck'},{kind:'stock_in'},{year:'2025'},{month:'12'},{from:'2026-02-01'},{to:'2026-01-30'}])
    assert.equal(context.matchesMovement(row,{...filters,...change}),false);
  const all={asset:'all',kind:'all',year:'all',month:'all',from:row.issueDate,to:row.issueDate};
  assert.equal(context.matchesMovement({...row,assetId:'',eventType:'stock_in'},all),true);
  for (const eventType of ['asset_issue','stock_in','adjustment','dip','opening_balance']) {
    const stock={...all,kind:'stock_readings'};
    assert.equal(context.matchesMovement({...row,eventType},stock),['adjustment','dip','opening_balance'].includes(eventType));
  }
});

test('history and slips share Manage and grouped details while storage requires permanent deletion confirmation',()=>{
  const history=read('app/fuel/StorageMovements.tsx');
  for (const source of [client,history]) {
    assert.match(source,/<FuelManageMenu/);
    assert.match(source,/detailLayout.detailsGrid/);
    assert.match(source,/detailLayout.detailGroup/);
    assert.match(source,/<FilterFlow/);
  }
  assert.match(history,/editable\(item\) && <button/);
  assert.match(history,/role="alertdialog"/);
  for (const ui of [history,client]) assert.match(ui,/Yes, delete/);
  assert.match(history,/preview:!remove/);
});

test('Fuel slip details keep nine fields and show the recorded meter units', () => {
  const grid = sliceBetween(sharedResults, 'Fuel slip details</h4>', '{ownerInsights && slip.assetId');
  assert.equal(grid.match(/detailLayout.detailGroup/g)?.length, 3);
  assert.equal(grid.match(/<small>/g)?.length, 9);
  for (const label of ['Fuel levels', 'Operator', 'Activity', 'Location', 'Payment method', 'Slip reference', 'Last updated']) {
    assert.ok(grid.includes(label + '</small>'));
  }
  const source = sliceBetween(client, 'function fuelSlipReading(', 'function formatPercent(');
  const context = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const reading = context.fuelSlipReading;
  assert.equal(reading({ hourMeterReading: 7700 }).value.replace(/\s/g, ' '), '7 700 h');
  assert.equal(reading({ odometerReading: 0 }).value, '0 km');
  assert.equal(reading({ odometerReading: 12, hourMeterReading: 3 }).value, '12 km · 3 h');
  assert.equal(reading({}, 'km').label, 'Kilometres');
  assert.equal(reading({}, 'hours').label, 'Hours');
  assert.equal(reading({}).value, 'Not recorded');
  assert.equal(reading({ usageNotApplicable: true, hourMeterReading: 1 }).value, 'N/A');
});

test('Storage history matches the slip summary and groups readings without losing tank information', () => {
  const history = read('app/fuel/StorageMovements.tsx');
  assert.match(history, /styles.slipLedgerFuel.*styles.slipPurchaseSummary/);
  const source = sliceBetween(read('lib/fuel-history-filters.ts'), 'const names =', 'export const allMovements')
    + sliceBetween(history,'const litres =', 'const today =')
    + sliceBetween(history,'function reference(', 'function entrySource(')
    + sliceBetween(history,'function MovementDetails(', 'function DeleteMovement(');
  const context = {React, styles:{}, detailLayout:{detailGroup:'group'}, FuelSlipDetailIcon:()=>null, StorageFieldIcon:()=>null};
  vm.runInNewContext(ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React}}).outputText,context);
  const render = item => renderToStaticMarkup(React.createElement(context.MovementDetails, {
    asset:'Tractor', item:{id:'b5804772',eventType:'asset_issue',...item},
  }));
  const hours = render({assetUsageMetric:'hours',assetUsageReading:8600,assetFuelPercentBefore:0,assetFuelPercentAfter:100,
    operatorName:'Operator A',activityText:'Plough',workAreaText:'Main yard',tankBalanceTreatment:'already_reflected'});
  const groups = hours.split('class="group"').slice(1);
  assert.deepEqual(groups.map(group=>group.match(/<small>/g).length),[3,3,3]);
  assert.match(groups[0], /Tractor.*Hours.*8\s600 hours.*0% → 100%/);
  assert.match(groups[1], /Operator A.*Plough.*Main yard/);
  assert.match(groups[2], /Already deducted.*B5804772.*Recorded/);
  assert.match(render({assetUsageMetric:'km',assetUsageReading:0}),/Kilometres.*0 km.*Fuel levels.*Not recorded/);
  assert.match(render({assetUsageMetric:'percentage',assetUsageReading:15}),/15%/);
  const delivery = render({eventType:'stock_in',fuelSlipSupplierName:'Garage',storageLevelBefore:0,storageLevelAfter:50,totalAmount:0});
  assert.match(delivery,/Garage.*0 L → 50 L.*R0,00/);
  for (const eventType of ['opening_balance','dip','adjustment']) {
    const html = render({eventType,storageLevelAfter:0,note:'Verified'});
    assert.doesNotMatch(html,/Fuel levels|Operator|Kilometres/);
    assert.match(html,/Tank balance.*0 L.*Verified/);
  }
});

test('the consumption explanation shows the recorded readings and the correct rate formula', () => {
  const source = read('app/fuel/FuelAssetInsights.tsx');
  const context = {React, styles:{}};
  vm.runInNewContext(ts.transpileModule(sliceBetween(source,'const number =','type Check =') +
    sliceBetween(source,'function ConsumptionHelp(', 'export function FuelAssetInsights'), {
    compilerOptions:{target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React},
  }).outputText,context);
  for (const metric of ['hours','km']) {
    const m = {metric,litres:5,usage:10,average:metric==='km'?50:0.5,cost:null,readings:[{startReading:120,endReading:130}]};
    const html = renderToStaticMarkup(React.createElement(context.ConsumptionHelp,{data:{metrics:[m]},metric}));
    assert.match(html,/120 → 130/);
    assert.match(html,metric==='km'?/10 km × 100 = 50,00 L\/100 km/:/10 hours = 0,50 L\/hour/);
    assert.match(html,/missing or zero/);
    assert.doesNotMatch(html,/<details open/);
  }
});

test('fuel use edits preload the original issue and preview only the change to stock', () => {
  const context = {};
  const source = sliceBetween(storage, 'function draftFromIssue(', 'export function MissingFuelEntryModal');
  vm.runInNewContext(ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
  const row = {issueDate:'2026-07-10', litres:60, current:7000, assetFuelPercentBefore:0, assetFuelPercentAfter:100,
    assetUsageReading:0, assetUsageMetric:'hours', operatorName:'Kuyler', activityText:'Plough', workAreaText:'Main tank',
    note:'North field', tankBalanceTreatment:'not_yet_reflected'};
  assert.deepEqual({...context.draftFromIssue(row,{})}, {
    issueDate:row.issueDate, litres:'60', assetFuelPercentBefore:'0', assetFuelPercentAfter:'100',
    usageReading:'0', usageMetric:'hours', operatorName:'Kuyler', operatorNotApplicable:false,
    activityText:'Plough', workAreaText:'Main tank', note:'North field',
  });
  const na = context.draftFromIssue({...row, assetUsageReading:null, operatorName:'N/A'}, {});
  assert.equal(na.operatorNotApplicable,true);
  assert.equal(na.usageMetric,'none');
  assert.equal(context.draftFromIssue({...row,assetUsageMetric:'km'},{}).usageMetric,'km');
  assert.equal(context.editBalance(row,65,row.tankBalanceTreatment),6995);
  assert.equal(context.editBalance(row,60,row.tankBalanceTreatment),7000);
  assert.equal(context.editBalance(row,60,'already_reflected'),7060);
  assert.equal(context.editBalance({...row,anchored:true},65,row.tankBalanceTreatment),7000);
});

test('fuel consumption shows the calculation without a fill browser and keeps quality checks off the card', () => {
  const source = read('app/fuel/FuelAssetInsights.tsx');
  const context = {React, styles:{}, useState:React.useState, useRef:React.useRef, useEffect:React.useEffect};
  vm.runInNewContext(ts.transpileModule(sliceBetween(source,'const number =','export function FuelAssetInsights').replace('export type','type'), {
    compilerOptions:{target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React},
  }).outputText,context);
  const hours = {metric:'hours',litres:2,usage:2,average:1,addedLitres:[1,1],cost:20,priced:2,intervals:2,
    readings:[{startReading:5011,endReading:5012},{startReading:5012,endReading:5013}]};
  const render = data => renderToStaticMarkup(React.createElement(context.ConsumptionSummary,{
    assetId:'test',metric:'hours',slips:[{id:'s',assetId:'test',recordStatus:'active'}],
    data:{checks:[],fills:[],metrics:[hours],...data},
  })).replaceAll('\u00a0',' ');
  const normal = render({});
  assert.match(normal,/5 011 → 5 013 hours/);
  assert.match(normal,/1 L \+ 1 L = 2 L/);
  assert.match(normal,/2 L ÷ 2 hours = 1,00 L\/hour/);
  assert.doesNotMatch(normal,/Review entries|Fill history|View .*fills|Reliable|capacity|<details open/);
  const waiting = render({waiting:2});
  assert.match(waiting,/Partial fills count/);
  assert.doesNotMatch(waiting,/Review entries/);
  const empty = render({metrics:[]});
  assert.match(empty,/Insufficient information/);
  assert.match(render({metrics:[],hasAnchor:true}),/Fill your tank to 100% again/);
  const incomplete=render({metrics:[],checks:[{field:'reading',reason:'Record kilometres'}]});
  assert.match(incomplete,/Insufficient information/);
  assert.doesNotMatch(incomplete,/Review entries|Record kilometres/);
  assert.doesNotMatch(render({checks:[{field:'totalAmount',slipId:'s'}]}),/Review entries/);
  assert.doesNotMatch(render({metrics:[{...hours,low:true}]}),/Review entries/);
  const gaps = render({metrics:[{...hours,metric:'km',usage:300,average:2/3,
    readings:[{startReading:100,endReading:200},{startReading:400,endReading:600}]}]});
  assert.match(gaps,/100 → 200 km/);
  assert.match(gaps,/400 → 600 km/);
  assert.doesNotMatch(gaps,/100 → 600/);
  assert.match(gaps,/300 km × 100 ≈ 0,67 L\/100 km/);
});

test('stock review shows the signed change between balances and keeps notes after the three details', () => {
  const source = sliceBetween(client, 'function formatTankNumber(', 'function LitresField(')
    + sliceBetween(client, 'function stockDifference(', 'function adjustmentErrors(')
    + sliceBetween(client, 'function adjustmentTime(', 'function TankPicker(');
  const context = { React, styles: {} };
  vm.runInNewContext(ts.transpileModule(source, {
    fileName: 'stock.tsx', compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText, context);
  for (const [reading, direction, difference] of [['6000','decrease','−1 000 L'], ['7500','increase','+500 L']]) {
    const html = renderToStaticMarkup(context.TankLevels({
      draft: {currentLitres: '7000', capacityLitres: '8000'},
      adjustment: {stage:'review', reading, reason:'Other', explanation:'Test note', person:'QA', measuredAt:'2026-12-28T05:36:00Z'},
    }));
    assert.ok(html.includes('data-direction="' + direction + '"'));
    assert.ok(html.includes(difference));
    assert.match(html, /Current stock.*7 000 L.*Adjustment.*New stock.*Reason.*Other.*Person responsible.*QA.*Date and time.*Notes.*Test note/);
    assert.doesNotMatch(html, /<svg/);
  }
});

test('both storage report formats total only matching history, including searches and date boundaries', async () => {
  const report=loadTs('lib/fuel-report.ts',{'./report-theme.ts':{},'./simple-xlsx.ts':{}});
  const row={storageId:'tank',eventType:'asset_issue',assetId:'tractor',issueDate:'2026-02-01',operatorName:'Alex',litres:12,id:'entry'};
  const events=[row,...[{issueDate:'2026-02-28'},{issueDate:'2026-03-01'},{assetId:'car'},{eventType:'stock_in'},
    {storageId:'other'},{operatorName:'Bob'},{adjustmentKind:'late_entry_balance_correction'}].map(change=>({...row,...change}))];
  const capture=options=>JSON.stringify(options);
  const {GET}=loadTs('app/api/fuel/report/route.ts',{
    'next/server':{NextResponse:Response},
    '../../../../lib/business-report-response':{meteredReport:result=>result},
    '../../../../lib/team-workspace-policy':{},
    '../../../../lib/owner-workspace-access':{
      resolveOwnerWorkspaceContext:()=>({ok:true,context:{ownerUserId:'owner'}}),
      filterFuelLedgerForWorkspace:(_,ledger)=>ledger,getWorkspaceAssetIds:()=>null,
    },
    '../../../../lib/fuel-ledger':{
      listFuelLedger:()=>({assets:[{id:'tractor',title:'Tractor'}]}),
      listFuelEventsForReport:()=>events,getFuelStorageById:()=>({name:'Tank',fuelType:'diesel'}),
    },
    '../../../../lib/account-profile':{getAccountProfile:()=>null},
    '../../../../lib/asset-registers':{getAssetRegisterReportLogoUrl:async()=>''},
    '../../../../lib/report-logo':{resolveReportLogoUrlForHtml:()=>''},
    '../../../../lib/simple-xlsx':{createXlsxWorkbook:rows=>Buffer.from(rows)},
    '../../../../lib/fuel-report':{...report,buildOwnerReportDetails:()=>({}),buildReportHtml:capture,buildFuelWorkbook:capture},
  });
  const nextUrl=new URL('https://example.org/api/fuel/report?history=1&storageId=tank&assetId=tractor&kind=asset_issue&from=2026-02-01&to=2026-02-28&q=ALEX');
  for (const format of ['pdf','xlsx']) {
    nextUrl.searchParams.set('format',format);
    const result=await GET({nextUrl,url:nextUrl.href});
    assert.equal(result.status,200);
    const data=await result.json();
    assert.deepEqual(data.events.map(e=>e.issueDate),['2026-02-01','2026-02-28']);
    assert.equal(data.totalIssued,24);
    assert.equal(data.totalStockIn,0);
    assert.match(data.xlsxUrl,/kind=asset_issue.*q=ALEX/);
  }
  nextUrl.searchParams.set('kind','invalid');
  assert.equal((await GET({nextUrl,url:nextUrl.href})).status,400);
});
