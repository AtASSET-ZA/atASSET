import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const client = read('app/my-invoices/my-invoices-client.tsx');
const styles = read('app/my-invoices/page.module.css');
const assetRegisterClient = read('app/asset-register/asset-register-client.tsx');
const assetRegisterStyles = read('app/asset-register/page.module.css');
const fuelClient = read('app/fuel/fuel-client.tsx');
const fuelStyles = read('app/fuel/page.module.css');
const notifications = read('lib/notifications.ts');

const modalStart = client.indexOf('{budgetModalOpen ?');
const modalEnd = client.indexOf('{budgetDeleteCandidate ?', modalStart);
const budgetModal = client.slice(modalStart, modalEnd);

test('spending budget uses a guided five-step flow with a dedicated period step', () => {
  assert.ok(modalStart >= 0 && modalEnd > modalStart, 'budget modal should be present');
  assert.match(client, /type BudgetWizardStep = 0 \| 1 \| 2 \| 3 \| 4 \| 5/);
  assert.match(client, /const \[budgetWizardStep, setBudgetWizardStep\]/);
  assert.doesNotMatch(budgetModal, /styles\.invoiceDropWizardProgress/);
  assert.match(budgetModal, /styles\.invoiceDropCodeModal/);
  assert.match(budgetModal, /styles\.invoiceDropWizardPanel/);
  assert.match(budgetModal, /Which costs should count towards this budget\?/);
  assert.match(budgetModal, /When should the spending limit reset/);
  assert.match(budgetModal, /Set a limit for each asset and choose when to get a warning/);
  assert.match(budgetModal, /Review budget/);
  assert.match(budgetModal, /onClick=\{continueBudgetWizard\}/);
  assert.match(budgetModal, /goBackBudgetWizard/);
  assert.doesNotMatch(budgetModal, /Asset scope|Limit &amp; alert|Budget coverage|Choose budget scope/);
});

test('coverage uses the Fuel Ledger saved-asset picker design with multi-select', () => {
  for (const picker of [fuelClient, budgetModal]) {
    assert.match(picker, /data-asset-choice-modal="true"/);
    assert.match(picker, /data-asset-choice-toolbar="true"/);
    assert.match(picker, /data-asset-choice-row="true"/);
  }
  assert.match(budgetModal, /<h2 id="budget-scope-picker-title">{editingBudgetId \? 'Edit budget assets' : 'Choose assets'}<\/h2>/);
  assert.match(budgetModal, /styles\.pickerToolbar/);
  assert.match(budgetModal, /styles\.budgetAssetPickerToolbar/);
  assert.match(budgetModal, /filteredBudgetAssets/);
  assert.match(budgetModal, /budgetPickerAssetIds\.includes\(asset\.id\)/);
  assert.match(budgetModal, /toggleBudgetPickerAsset\(asset\.id\)/);
  assert.match(budgetModal, /`Select all shown \(\$\{filteredBudgetAssets\.length\}\)`/);
  assert.match(budgetModal, /toggleAllFilteredBudgetAssets/);
  assert.match(budgetModal, /styles\.budgetSelectAllButton/);
  assert.match(budgetModal, /pickerStyles\.multi/);
  assert.match(budgetModal, /data-asset-choice-selected=\{isSelected \? 'true' : undefined\}/);
  assert.equal(
    (budgetModal.match(/data-asset-choice-selected=/g) ?? []).length,
    1,
    'budget asset rows should declare their selected-state attribute once',
  );
  assert.match(budgetModal, /data-asset-choice-action="primary"\s+data-step-action="primary"\s+onClick=\{confirmBudgetAssetPicker\}/);
  assert.match(styles, /\.budgetAssetPickerToolbar\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto auto;/);
  assert.match(styles, /\.budgetAssetChoice\s*\{[^}]*justify-content:\s*flex-end;/);
  assert.match(styles, /\.budgetAssetPickerFooter\s*\{[^}]*margin:\s*0 clamp\(1\.25rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 2\.4\), 2rem\);/);
  assert.match(fuelStyles, /\.fuelSlipFlowBackdrop \.exclusionPickerToolbar\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\) auto auto;/);
  assert.doesNotMatch(budgetModal, /role="radiogroup" aria-label="Budget scope"/);
  assert.doesNotMatch(budgetModal, /<strong>All assets<\/strong>|<strong>One asset<\/strong>/);
  assert.doesNotMatch(budgetModal, /budgetAssetSearchField|<SearchIcon aria-hidden="true" \/>/);
  assert.doesNotMatch(budgetModal, /<select\b/);
});

test('budget coverage uses its own complete asset list, independent of fuel exclusions', () => {
  const budgetAssetSelectors = client.slice(
    client.indexOf('const selectedBudgetAsset = useMemo'),
    client.indexOf('const filteredCostBudgets = useMemo'),
  );
  const createBudget = client.slice(
    client.indexOf('function openCreateBudget('),
    client.indexOf('function openEditBudget('),
  );

  assert.match(client, /const \[budgetAssets, setBudgetAssets\] = useState<AssetOption\[]>\(\[\]\)/);
  assert.match(client, /assets\?: AssetOption\[]/);
  assert.match(budgetAssetSelectors, /budgetAssets\.find/);
  assert.match(budgetAssetSelectors, /budgetAssets\.filter/);
  assert.match(budgetAssetSelectors, /if \(!editingBudgetId\) return matches/);
  assert.match(createBudget, /budgetAssets\.some/);
  assert.match(budgetModal, /Add a saved asset to create a budget/);
  assert.doesNotMatch(budgetAssetSelectors, /workUseExcluded|fuel_asset_exclusions/);
});

test('cost categories have a dedicated slide before selecting the period', () => {
  const categoriesStart = budgetModal.indexOf('<OwnershipReportCategories');
  const periodStart = budgetModal.indexOf('aria-labelledby="budget-period-title"');
  const limitStart = budgetModal.indexOf('htmlFor="budget-limit-amount"');
  assert.ok(categoriesStart > 0 && periodStart > categoriesStart && limitStart > periodStart);
  const categoryStep = budgetModal.slice(categoriesStart, periodStart);
  const periodStep = budgetModal.slice(periodStart, limitStart);
  assert.match(categoryStep, /<OwnershipReportCategories categoryColours pulseToggles/);
  assert.match(categoryStep, /Which costs should count towards this budget/);
  assert.match(categoryStep, /selected=\{budgetDraft\.categories\}/);
  assert.match(budgetModal, /budgetWizardStep === 2 && !budgetDraft\.categories\.length/);
  assert.match(categoryStep, /headingRef=\{budgetWizardStepHeadingRef\}/);
  assert.doesNotMatch(categoryStep, /<details|Budget reset period/);
  assert.doesNotMatch(periodStep, /costCategories\.map/);
  assert.match(periodStep, /When should the spending limit reset/);
  assert.match(periodStep, /role="group" aria-label="Budget reset period"/);
  assert.match(periodStep, /styles\.budgetWizardPeriodChoices/);
  assert.match(periodStep, /styles\.budgetWizardPeriodChoiceActive/);
  assert.match(periodStep, /Resets on the first day of each month\./);
  assert.match(periodStep, /Resets on 1 January each year\./);
  assert.match(styles, /\.downloadModal\.budgetWizardModal\s*\{[^}]*width:\s*min\(1280px, 100%\) !important;/);
  assert.match(styles, /\.budgetWizardPeriodChoices\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(budgetModal, /styles\.budgetWizardProgressConnector/);
  assertNoWebsiteReflow(styles);
});

test('cost editing returns to review, but still checks for period conflicts and supports cancellation', () => {
  const functions = client.slice(client.indexOf('function continueBudgetWizard()'), client.indexOf('async function saveCostBudget()'));
  const code = ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const original = { categories: ['all'], period: 'monthly', includeFuelSlipCosts: true };
  function navigate({ step = 2, editing = true, conflict = false, back = false, assetId = 'a' } = {}) {
    const result = { step };
    const values = {
      budgetWizardStep: step, budgetBeforeCostEdit: editing ? original : null,
      budgetDraft: { ...original, categories: ['fuel'], assetId }, groupBudget: false,
      budgetSelectedAssetIds: assetId === 'all' ? [] : [assetId],
      budgetPeriodUnavailableAssetIds: new Set(conflict ? ['a'] : []),
      budgetUnavailableAllPeriods: new Set(conflict ? ['monthly'] : []),
      setBudgetWizardStep: value => result.step = value, setBudgetFormError: text => result.error = text,
      setBudgetBeforeCostEdit: value => result.snapshot = value, setBudgetDraft: draft => result.draft = draft,
    };
    new Function(...Object.keys(values), code + (back ? ';goBackBudgetWizard();' : ';continueBudgetWizard();'))(...Object.values(values));
    return result;
  }
  assert.equal(navigate({ editing: false }).step, 3);
  assert.equal(navigate({ editing: false, step: 3 }).step, 4);
  assert.deepEqual(navigate(), { step: 5, error: '', snapshot: null });
  assert.deepEqual(navigate({ back: true }), { step: 5, error: '', snapshot: null, draft: original });
  for (const assetId of ['a', 'all']) {
    const result = navigate({ conflict: true, assetId });
    assert.equal(result.step, 3);
    assert.match(result.error, /already/);
  }
});

test('limit validation happens before review and the review preserves every choice', () => {
  assert.match(client, /!Number\.isFinite\(budgetAmountValue\) \|\| budgetAmountValue < 1/);
  assert.match(client, /const budgetLimitIsValid = !budgetLimitError/);
  assert.match(client, /budgetWarningValue >= 1/);
  assert.match(client, /budgetWarningValue <= 99/);
  assert.match(client, /if \(!budgetLimitIsValid\)[\s\S]*?setBudgetFormError/);
  assert.match(budgetModal, /budgetMoneyInput[\s\S]*?id="budget-limit-amount"[\s\S]*?<PricingVatToggle[\s\S]*?<BudgetWarningInput/);
  assert.match(budgetModal, /role="status" aria-atomic="true"/);
  assert.match(budgetModal, /'Monthly budget' : 'Annual budget'/);
  assert.match(budgetModal, /Warning at \{budgetWarningValue\}%/);
  assert.match(budgetModal, /All costs and fuel slips included/);
  assert.match(budgetModal, /All costs except fuel slips/);
  assert.match(budgetModal, /categorySummary\(budgetDraft.categories\)/);
  assert.match(budgetModal, /budgetCountsFuel && \(budgetDraft.includeFuelSlipCosts/);
  assert.match(budgetModal, /setBudgetBeforeCostEdit\(budgetDraft\);\s+setBudgetWizardStep\(2\);\s+\}\}>Edit costs/);
  for (const value of ['warning', 'remaining']) {
    assert.equal(budgetModal.split(`budgetPreview.${value}`).length - 1, 2, 'preview and review use the same ' + value);
  }
});

test('users can choose separate limits or one group budget', () => {
  assert.match(budgetModal, /Each gets its own spending limit/);
  assert.doesNotMatch(budgetModal, /Whole register|registerChoice|registers\.map|Choose umbrella/i);
  assert.match(budgetModal, /'Group budget amount' : sharedBudget \? 'Shared budget' : 'Budget per asset'/);
  assert.match(client, /budgetDraft.registerId \? budgetRegisterName/);
  assert.match(budgetModal, /\{budgetScopeTitle\}/);
  assert.match(budgetModal, /View \{selectedBudgetAssets.length\} assets/);
  assert.match(budgetModal, /' · Shared limit' : selectedBudgetAssets.length > 1 \? ' · Per asset'/);
  assert.match(client, /assetIdsToSave: Array<string \| null> = groupBudget \? \[null\] : editingBudgetId[\s\S]*?: budgetSelectedAssetIds;/);
});

test('multi-asset creation saves one independently editable budget per selected asset', () => {
  assert.match(client, /const assetIdsToSave: Array<string \| null>/);
  assert.match(client, /Promise\.all\(assetIdsToSave\.map\(async \(assetId\) =>/);
  assert.match(client, /method: editingBudgetId \? 'PATCH' : 'POST'/);
  assert.match(client, /setBudgetSelectedAssetIds\(remainingAssetIds\)/);
  assert.match(client, /spending budgets created/);
});

test('warning-level asset budget cards and notifications are red priority alerts', () => {
  assert.match(client, /data-budget-status=\{budget\.status\}/);
  assert.match(client, /budget\.status === 'warning'[\s\S]*?'budgetCardWarning'/);
  assert.match(styles, /\.budgetCardWarning\s*\{[^}]*--budget-accent:\s*#b42318;[^}]*--budget-accent-soft:\s*#fff0ef;/);
  assert.match(styles, /\.budgetCardWarning\.budgetCardFocused/);

  assert.match(assetRegisterClient, /ownerFetch\('\/api\/my-invoices\/budgets'/);
  assert.match(assetRegisterClient, /costBudgetStatusByAssetId\[asset\.id\]/);
  assert.match(assetRegisterClient, /styles\.assetCardBudgetWarning/);
  assert.match(assetRegisterClient, /data-cost-budget-status=\{costBudgetStatus \|\| undefined\}/);
  assert.match(assetRegisterClient, /Budget warning/);
  assert.match(assetRegisterStyles, /\.page \.assetCardBudgetWarning\s*\{[^}]*#b42318/);
  assert.match(assetRegisterStyles, /\.badgeBudgetWarning\s*\{/);

  const budgetNotifications = notifications.slice(
    notifications.indexOf('async function listOwnerCostBudgetNotifications'),
    notifications.indexOf('function correctionActor'),
  );
  assert.match(budgetNotifications, /tone: 'warning'/);
  assert.match(budgetNotifications, /priority: true/);
});


test('budget errors target the first invalid field only after an unsuccessful attempt', () => {
  const validation = client.slice(client.indexOf('  const budgetAmountValue ='), client.indexOf('  const budgetPulse ='));
  const field = new Function('budgetDraft', 'groupName', 'groupBudget', 'budgetFormError', 'budgetWizardStep',
    validation + '\nreturn invalidBudgetField;');
  const draft = { amount: '', warningPercent: '' };
  assert.equal(field(draft, '', true, '', 4), null);
  assert.equal(field(draft, '', true, 'Missing', 4), 'name');
  assert.equal(field(draft, '', false, 'Missing', 4), 'amount');
  assert.equal(field({ ...draft, amount: '0' }, 'Group', true, 'Invalid', 4), 'amount');
  assert.equal(field({ amount: '50 000', warningPercent: '100' }, '', false, 'Invalid', 4), 'warning');
  assert.equal(field({ amount: '50 000', warningPercent: '80' }, '', false, '', 4), null);
  assert.equal(field(draft, '', true, 'Conflict', 3), null);
});
