import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const client = read('app/my-invoices/my-invoices-client.tsx');
const wizard = read('app/fuel/recording-wizard.tsx');
const fuelStyles = read('app/fuel/page.module.css');
const reviewStyles = read('app/my-invoices/cost-review.module.css');
const modalStart = client.indexOf('{formOpen ? (');
const modalEnd = client.indexOf('</RecordingWizard>', modalStart);
const costFormModal = client.slice(modalStart, modalEnd);
const uploadModal = client.slice(client.indexOf('{costUploadOpen ? ('), modalStart);

test('manual costs use progress based on the available steps', () => {
  assert.ok(modalStart >= 0 && modalEnd > modalStart, 'cost form modal should be present');
  assert.match(client, /manualCostSteps\(hasUsage \|\| usageStep, manualOnly\)/);
  assert.match(client, /const \[manualCostWizardStep, setManualCostWizardStep\]/);
  assert.doesNotMatch(costFormModal, /styles\.invoiceDropWizardProgress/);
  assert.match(costFormModal, /<RecordingWizard\s+id="cost-entry"/);
  assert.match(client, /flow === 'review' \? 'edit' : manualCostWizardStep/);
  assert.match(costFormModal, /<RecordingProgress index=\{manualIndex\} count=\{manualSteps.length\}/);
  assert.match(wizard, /styles\.fuelSlipWizardPanel/);
  assert.match(costFormModal, /Add the invoice details/);
  assert.match(costFormModal, /Describe the work/);
  assert.match(costFormModal, /Invoice or receipt · Optional/);
  assert.match(costFormModal, /onClick=\{continueManualCostWizard\}/);
  assert.match(costFormModal, /goBackManualCostWizard/);
});

test('manual wizard validates the total and saves only from review', () => {
  assert.match(client, /function invoiceTotalError\(\)/);
  assert.match(client, /manualCostTotalValue <= 0/);
  assert.match(client, /Enter the total amount including VAT before continuing/);
  assert.match(client, /if \(!costGuide\.validate\(\)\) return;\s*const next = reviewReturn \? 'confirm' : manualSteps/);
  assert.match(client, /function handleInvoiceFormSubmit\(event: FormEvent<HTMLFormElement>\) \{\s*event\.preventDefault\(\);\s*if \(manualCostWizardOpen\) \{\s*if \(manualCostWizardStep !== 'confirm'\) continueManualCostWizard\(\);\s*return;\s*\}\s*if \(costGuide\.validate\(\)\) void saveInvoiceDraft\(\);/);
  assert.match(client, /async function saveInvoiceDraft\(\)[\s\S]*?if \(flow === 'manual-form' && manualCostWizardStep !== 'confirm'\)[\s\S]*?Review the cost record before saving/);
  assert.match(costFormModal, /usageStep && !draft.usageReading.trim\(\)/);
  assert.match(costFormModal, /usageTitle.*costReviewStyles.optional.*\(Optional\)/);
  assert.match(costFormModal, /onSubmit=\{handleInvoiceFormSubmit\}/);
  assert.match(costFormModal, /Skip for now/);
  assert.match(costFormModal, /manualCostWizardOpen \? \([\s\S]*?<button type="button"[^>]*onClick=\{\(\) => void saveInvoiceDraft\(\)\}[^>]*>[\s\S]*?Save cost/);
});

test('review preserves manual cost details with an optional attachment', () => {
  for (const label of [
    'Supplier',
    'Invoice number',
    'Invoice date',
    'Subtotal excl. VAT',
    'VAT amount',
    'Total incl. VAT',
    'Maintenance work',
    'Parts supplied',
    'Repair work',
    'Notes',
  ]) {
    assert.match(costFormModal, new RegExp(`<dt>${label}<\\/dt>`));
  }
  assert.match(costFormModal, /costReviewStyles\.visuallyHidden}>Asset<\/span>/);
  assert.doesNotMatch(costFormModal.slice(costFormModal.indexOf('<dl className={costReviewStyles.grid}>')), /<CostReviewIcon|<BudgetDetailIcon/);
  assert.match(costFormModal, /ManualCostAttachment/);
  assert.ok(costFormModal.includes("<dt>{usageTitle} {reviewEdit('usage'"));
  assert.ok(costFormModal.includes("reviewEdit('attachment', 'attachment')"));
  assert.ok(costFormModal.includes('manualAttachment?.name ?? uploadedDocument?.fileName'));
  assert.match(client, /maintenanceWorkDone: draft\.maintenanceWorkDone/);
  assert.match(client, /partsSupplied: draft\.partsSupplied/);
  assert.match(client, /repairWorkDone: draft\.repairWorkDone/);
});

test('entry and upload focus the dialog title and let open pickers handle Escape first', () => {
  assert.match(client, /if \(!formOpen && !costUploadOpen\) return/);
  assert.match(client, /costFormRef\.current\?\.querySelector\('h2'\)\?\.focus\(\{ preventScroll: true \}\)/);
  assert.match(client, /closest\('dialog\[open\]'\)[^\n]*return;\s*if \(event\.key === 'Escape' && !isSaving && !isExtracting\) \{\s*event\.preventDefault\(\);\s*finishModal\(\)/);
  assert.match(costFormModal, /role="alert">\{manualCostWizardError\}/);
  assert.match(wizard, /<h2 [^>]*tabIndex=\{-1\}>\{title\}<\/h2>/);
  assert.match(wizard, /<h3 className=\{styles\.activityQuestion\}>\{question\}/);
});

test('fuel guidance targets the date, currency input and active action without requiring optional data', () => {
  assert.match(client, /identityVisible && !draft\.invoiceDate/);
  assert.match(client, /supplierName: identityVisible && !draft\.supplierName\.trim\(\)/);
  assert.match(client, /invoiceDate: invoiceDateError,\s*totalIncVat: amountsVisible \? invoiceTotalError\(\)/);
  assert.match(client, /category: categoryVisible && !currentCategory/);
  assert.match(costFormModal, /costGuide\.hint\('supplierName'\)/);
  assert.match(costFormModal, /<DateInput \{\.\.\.costGuide\.field\('invoiceDate'\)\}/);
  assert.match(costFormModal, /costGuide\.hint\('invoiceDate'\)/);
  assert.match(client, /className: guidedTotal, \.\.\.totalControl \} = costGuide\.field\('totalIncVat', fuelStyles\.invoiceCurrencyInput\)/);
  assert.match(costFormModal, /<div className=\{totalCue\}>[\s\S]*?<input\s+\{\.\.\.totalControl\}\s+aria-required="true"/);
  assert.match(costFormModal, /costGuide\.hint\('totalIncVat'\)/);
  assert.match(client, /const costAction = .*costGuide\.action/);
  const actions = costFormModal.match(/<button [^>]*wizardStyles\.primaryAction[^>]*>/g) ?? [];
  assert.equal(actions.length, 3, 'Next, manual save and existing automatic record save');
  for (const action of actions) {
    assert.match(action, /costAction/);
  }
});

test('both drop zones open the file picker and automatic capture requires a valid file before notes', () => {
  const attachment = read('app/my-invoices/ManualCostAttachment.tsx');
  const dropzone = read('components/CaptureUploadDropzone.tsx');
  const dropzoneStyles = read('components/CaptureUploadDropzone.module.css');
  for (const source of [attachment, uploadModal]) {
    assert.match(source, /<CaptureUploadDropzone\s+clickableZone\b/);
  }
  assert.match(dropzone, /clickableZone \? styles\.clickableZone/);
  assert.match(dropzone, /onClick=\{\(\) => input\.current\?\.click\(\)\}/);
  assert.match(dropzoneStyles, /\.clickableZone:enabled::after\s*\{[^}]*position: absolute;[^}]*inset: 0;/);
  assert.match(uploadModal, /browseProps=\{costGuide\.field\('file'\)\}/);
  assert.match(uploadModal, /costGuide\.hint\('file'\)/);
  assert.match(uploadModal, /wizardStyles\.primaryAction.*costAction[^>]*onClick=\{continueCostUpload\}/);
  assert.match(client, /file: flow === 'upload' && captureUploadPage === 'files' && !automaticUploadFile/);
  assert.match(client, /function continueCostUpload\(\) \{\s*if \(!captureAllowance\.ready \|\| isExtracting \|\| !costGuide\.validate\(\)\) return;\s*if \(captureUploadPage === 'files'\) setCaptureUploadPage\('notes'\);\s*else void handleAutomaticExtract\(\);/);
});

test('manual costs use the responsive fuel field layout and a scrollable review above the footer', () => {
  assert.match(wizard, /data-fuel-recording/);
  assert.match(wizard, /styles\.manualFuelSlipModal.*styles\.accountFuelModal/);
  assert.match(fuelStyles, /--fuel-recording-width: 62rem/);
  assert.match(costFormModal, /fuelStyles\.formGrid/);
  assert.match(costFormModal, /fuelStyles\.fuelEntryLabel/);
  assert.match(costFormModal, /fuelStyles\.fuelEntryInput/);
  assert.match(fuelStyles, /@container fuelEntry \(max-width: 35rem\)[\s\S]*?\.accountFuelModal :is\(\.formGrid,[^{]*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(fuelStyles, /\[data-recording-step="confirm"\] > \.formModalScrollBody\s*\{[^}]*overflow-y: auto/);
  assert.match(reviewStyles, /\.work dd\s*\{[^}]*white-space: pre-wrap/);
  assert.match(reviewStyles, /@container fuelWizard \(max-width: 47\.5rem\)\s*\{\s*\.columns \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(wizard, /<\/section>\s*<\/div>\s*<div [^>]*wizardStyles\.footer/);
});


test('review keeps Back and Change asset with section edit shortcuts', () => {
  const review = costFormModal.slice(costFormModal.indexOf('className={costReviewStyles.stack}'));
  assert.doesNotMatch(review, /LinkedAssetIcon|assetIcon/);
  assert.match(review, /canChangeReviewAsset &&[\s\S]*?type="button"[^>]*onClick=\{chooseReviewAsset\}/);
  for (const step of ['details', 'usage', 'work', 'attachment']) assert.ok(review.includes(`reviewEdit('${step}'`));
  assert.ok(client.includes("reviewReturn ? 'confirm'"));

  assert.match(costFormModal, /goBackManualCostWizard\(\)[\s\S]*?>Back<\/button>/);
  assert.match(review, /formatCostDate\(draft.invoiceDate\)/);
  assert.match(review, /<summary>Work details<\/summary>/);
  assert.match(review, /discrepancy !== null &&[\s\S]*?role="status"[\s\S]*?formatReviewMoney\(discrepancy\)/);
  assert.match(client, /onCancel=\{changingReviewAsset \? returnToCostForm/);
});
