import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const client = read('app/my-invoices/my-invoices-client.tsx');
const review = read('components/BudgetReview.tsx');
const styles = read('app/my-invoices/page.module.css');
const assetRegisterClient = read('app/asset-register/asset-register-client.tsx');
const assetRegisterStyles = read('app/asset-register/page.module.css');
const fuelClient = read('app/fuel/fuel-client.tsx');
const fuelStyles = read('app/fuel/page.module.css');
const notifications = read('lib/notifications.ts');

const modalStart = client.indexOf('{budgetModalOpen ?');
const modalEnd = client.indexOf('{budgetDeleteCandidate ?', modalStart);
const budgetModal = client.slice(modalStart, modalEnd);

test('Choose assets precedes four or five numbered budget steps', () => {
  assert.ok(modalStart >= 0 && modalEnd > modalStart, 'budget modal should be present');
  assert.match(client, /type BudgetWizardStep = 0 \| 1 \| 2 \| 3 \| 4 \| 5/);
  assert.match(client, /const \[budgetWizardStep, setBudgetWizardStep\]/);
  assert.doesNotMatch(budgetModal, /styles\.invoiceDropWizardProgress/);
  const picker = budgetModal.slice(0, budgetModal.indexOf('data-budget-choice='));
  assert.match(picker, /budgetWizardStep === 0/);
  assert.match(picker, /Choose assets/);
  assert.doesNotMatch(picker, /RecordingProgress|Each gets its own spending limit/);
  assert.equal((budgetModal.match(/<RecordingProgress /g) ?? []).length, 1);
  assert.match(budgetModal, /index=\{budgetWizardStep - firstBudgetStep\} count=\{6 - firstBudgetStep\}/);
  assert.match(budgetModal, /budgetWizardStep === 1 && \([\s\S]*?Separate limits/);
  assert.match(client, /const firstBudgetStep = editingBudgetId \|\| budgetSelectedAssetIds.length < 2 \? 2 : 1/);
  assert.match(client, /typeof requestedAssetId === 'string' && defaultAssetId \? 2 : 0/);
  assert.match(styles, /\.modalHeader\[data-budget-header\]\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto 2\.75rem/);
  assert.match(budgetModal, /styles\.invoiceDropCodeModal/);
  assert.match(budgetModal, /styles\.invoiceDropWizardPanel/);
  assert.match(budgetModal, /Which costs should count\?/);
  assert.match(budgetModal, /When should the spending limit reset/);
  assert.match(budgetModal, /sharedBudget \|\| separateLimits \? budgetScopeTitle : 'Check your details before saving.' : budgetContext/);
  assert.match(budgetModal, /periodName/);
  assert.match(budgetModal, /limitSummary.outstanding/);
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
  assert.match(categoryStep, /<OwnershipReportCategories categoryColours searchable specificOnly/);
  assert.match(categoryStep, /'All categories' : 'Specific categories'/);
  assert.match(client, /const fuelSlipsSwitch = budgetCountsFuel && \(\s*<TermsSwitch label="Include fuel slips"/);
  assert.match(categoryStep, /headingAction=\{fuelSlipsSwitch\}/);
  assert.match(categoryStep, /budgetCostHeading[\s\S]*?\{fuelSlipsSwitch\}[\s\S]*?budgetWizardPeriodChoices/);
  assert.doesNotMatch(categoryStep, /type="checkbox"/);
  assert.match(categoryStep, /Which costs should count/);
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
  assert.match(styles, /\.downloadModal\.budgetWizardModal\s*\{[^}]*width:\s*min\(1280px, var\(--website-dialog-reference-width, 100%\)\) !important;/);
  assert.match(styles, /\.budgetWizardPeriodChoices\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(budgetModal, /styles\.budgetWizardProgressConnector/);
  assertNoWebsiteReflow(styles);
});

test('cost editing returns to review, but still checks for period conflicts and supports cancellation', () => {
  const functions = client.slice(client.indexOf('function finishCostChoice('), client.indexOf('async function saveCostBudget()'));
  const code = ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const original = { categories: ['all'], period: 'monthly', registerId: '', includeFuelSlipCosts: true };
  function navigate({ step = 2, editing = true, conflict = false, back = false, assetId = 'a', specific = false, firstBudgetStep = 1 } = {}) {
    const result = { step };
    const values = {
      firstBudgetStep, editingBudgetId: editing ? 'existing' : null, budgetWizardStep: step, budgetSpecific: specific, budgetLimitIsValid: true,
      budgetReviewEdit: editing ? {draft: original, name: 'Group', picker: ['a', 'b']} : null,
      budgetDraft: { ...original, categories: ['fuel'], assetId }, groupBudget: false,
      budgetSelectedAssetIds: assetId === 'all' ? [] : [assetId],
      budgetCategoryFilter: ['fuel'],
      costBudgets: conflict ? [{ id: 'other', assetId: assetId === 'all' ? null : assetId, period: 'monthly', categories: ['fuel'] }] : [],
      setBudgetWizardStep: value => result.step = typeof value === 'function' ? value(step) : value, setBudgetFormError: text => result.error = text,
      setBudgetSpecific: value => result.specific = value, setGroupName: name => result.name = name,
      setBudgetPickerAssetIds: ids => result.ids = ids, setBudgetAssetSearch: value => result.search = value,
      setBudgetReviewEdit: value => result.snapshot = value, setBudgetDraft: draft => result.draft = draft,
    };
    new Function(...Object.keys(values), code + (back ? ';goBackBudgetWizard();' : ';continueBudgetWizard();'))(...Object.values(values));
    return result;
  }
  assert.equal(navigate({ editing: false, step: 1, back: true }).step, 0);
  assert.equal(navigate({ editing: false, step: 1 }).step, 2);
  assert.equal(navigate({ editing: false, step: 2, back: true }).step, 1);
  assert.equal(navigate({ editing: false, step: 2, firstBudgetStep: 2, back: true }).step, 0);
  assert.equal(navigate({ editing: false }).step, 3);
  assert.match(budgetModal, /setBudgetWizardStep\(budgetReviewEdit \? 5 : 4\)/);
  assert.deepEqual(navigate(), { step: 5, error: '', snapshot: null });
  assert.deepEqual(navigate({ back: true, specific: true }), {step: 2, error: '', specific: false});
  for (const step of [0, 2, 3, 4]) {
    assert.deepEqual(navigate({ step, back: true }), {
      step: 5, error: '', snapshot: null, draft: original, name: 'Group', ids: ['a', 'b'], search: '',
    });
  }
  assert.equal(navigate({step: 4}).step, 5);
  for (const assetId of ['a', 'all']) {
    const result = navigate({ conflict: true, assetId });
    assert.equal(result.step, 3);
    assert.match(result.error, /already/);
  }
});

test('limit validation happens before review and the review preserves every choice', () => {
  assert.match(client, /!Number\.isFinite\(budgetAmountValue\) \|\| budgetAmountValue < 1/);
  assert.match(client, /const budgetLimitIsValid = !budgetLimitError/);
  assert.match(client, /if \(!budgetLimitIsValid\)[\s\S]*?setBudgetFormError/);
  assert.match(budgetModal, /limitLabels[\s\S]*?<TermsSwitch label="Include VAT"[\s\S]*?budgetMoneyInput[\s\S]*?id="budget-limit-amount"/);
  assert.match(budgetModal, /role="status" aria-live="polite"/);
  assert.match(budgetModal, /<BudgetReview assets=\{selectedBudgetAssets\} scope=\{budgetScopeTitle\} period=\{periodName\}/);
  assert.match(budgetModal, /fuel=\{budgetCountsFuel \? budgetFuelOption.included : undefined\}/);
  assert.match(review, /Fuel slips \{fuel \? 'included' : 'excluded'/);
  assert.match(client, /included: budgetCountsFuel && budgetDraft.includeFuelSlipCosts/);
  assert.match(budgetModal, /categorySummary\(budgetDraft.categories, 'All categories'\)/);
  assert.match(budgetModal, /edit=\{editBudgetSection\}/);
  assert.match(review, /action\(0, count === 1 \? 'Edit asset' : 'Edit assets'\)/);
  for (const [step, label] of [[2, 'costs'], [3, 'period'], [4, 'limit & VAT']]) {
    assert.ok(review.includes(`action(${step}, 'Edit ${label}')`));
  }
  assert.doesNotMatch(budgetModal, /BudgetWarningInput|Warning at|Alert at/);
  assert.match(budgetModal, /Use suggestion/);
  assert.match(budgetModal, /id="budget-limit-amount"[\s\S]*?historyNote[\s\S]*?3 full months of spending history/);
  assert.match(budgetModal, /budgetAmountLabel\(budgetTotal\)/);
});

test('users can choose separate limits or one group budget', () => {
  assert.match(budgetModal, /Each asset has its own spending limit/);
  assert.match(budgetModal, /'Shared limit' : 'Separate limits'/);
  assert.match(budgetModal, /individualText\(asset.id\)/);
  assert.match(client, /amount: individual && assetId \? individualText\(assetId\) : limitText/);

  assert.doesNotMatch(budgetModal, /Whole register|registerChoice|registers\.map|Choose umbrella/i);
  assert.match(client, /budgetDraft.registerId \? budgetRegisterName/);
  assert.match(review, /<summary>[\s\S]*?assetLine\(assets\[0\]\)[\s\S]*?assets.slice[\s\S]*?assetLine\(asset\)/);
  assert.match(review, /money\(perAsset\(asset.id\)\)/);
  assert.match(client, /assetIdsToSave: Array<string \| null> = groupBudget \? \[null\] : editingBudgetId[\s\S]*?: budgetSelectedAssetIds;/);
});

test('separate limits keep fill and totals outside the scrolling asset list', () => {
  const rows = budgetModal.slice(budgetModal.indexOf('className={styles.budgetLimitGrid}'), budgetModal.indexOf('id="budget-limit-amount"'));
  assert.match(rows, /<AssetDetailIcon kind="cube"/);
  assert.doesNotMatch(rows, /serialNumber|budgetAssetReference|FillBlanks|liveBudgetTotal/);
  assert.match(budgetModal, /<FillBlanks[\s\S]*?limitSummary.empty.map[\s\S]*?styles.budgetLimitGrid[\s\S]*?styles.liveBudgetTotal/);
  assert.match(styles, /\[data-individual-limits\] .budgetLimitPanel > .budgetLimitGrid\s*\{[^}]*overflow-y: auto/);
});

test('multi-asset creation saves one independently editable budget per selected asset', () => {
  assert.match(client, /const assetIdsToSave: Array<string \| null>/);
  assert.match(client, /Promise\.all\(assetIdsToSave\.map\(async \(assetId\) =>/);
  assert.match(client, /method: editingBudgetId \? 'PATCH' : 'POST'/);
  assert.match(client, /setBudgetSelectedAssetIds\(remainingAssetIds\)/);
  assert.match(client, /spending budgets created/);
});

test('existing limits and manual edits win over suggestions', () => {
  assert.match(client, /automatic = !editingBudgetId && !budgetDraft.manualAmount/);
  assert.match(client, /manualAmount: true, amount/);
  assert.doesNotMatch(client, /budgetWarningValue|warningPercent/);
  assert.doesNotMatch(notifications + assetRegisterClient + assetRegisterStyles, /listOwnerCostBudgetNotifications|assetCardBudgetWarning/);
});

test('budget errors target the first invalid field only after an unsuccessful attempt', () => {
  const validation = client.slice(client.indexOf('  const budgetLimitError ='), client.indexOf('  const budgetPulse ='));
  const field = new Function('budgetDraft', 'groupName', 'groupBudget', 'budgetFormError', 'budgetWizardStep',
    "const individual = false, budgetAmountValue = Number(budgetDraft.amount.replaceAll(' ',''));" + validation + '\nreturn invalidBudgetField;');
  const draft = { amount: '' };
  assert.equal(field(draft, '', true, '', 4), null);
  assert.equal(field(draft, '', true, 'Missing', 4), 'name');
  assert.equal(field(draft, '', false, 'Missing', 4), 'amount');
  assert.equal(field({ ...draft, amount: '0' }, 'Group', true, 'Invalid', 4), 'amount');
  assert.equal(field({ amount: '50 000' }, '', false, '', 4), null);
  assert.equal(field(draft, '', true, 'Conflict', 3), null);
});

test('a missing selected asset blocks navigation and a stale review returns to the picker before any write', async () => {
  const selection = client.slice(client.indexOf('  const availableBudgetIds ='), client.indexOf('  function confirmBudgetAssetPicker()'));
  const validate = new Function('budgetAssets', 'budgetPickerAssetIds', 'requiresGroup', 'keepExistingScope',
    'editingBudgetId', 'originalBudgetAssets', 'useMemo', selection + '\nreturn {validAssetSelection, missingBudgetIds, hasMoreBudgetAssets};');
  const assets = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const evaluate = ids => validate(assets, ids, true, false, 'group', ['a','b','gone'], fn => fn());
  assert.deepEqual(evaluate(['a','b','gone']), {validAssetSelection:false, missingBudgetIds:['gone'], hasMoreBudgetAssets:true});
  assert.equal(evaluate(['a']).validAssetSelection, false);
  assert.equal(evaluate(['a','b']).validAssetSelection, true);
  const body = client.slice(client.indexOf('  async function saveCostBudget()'), client.indexOf('  function askToDeleteBudget('));
  const code = ts.transpileModule(body, {compilerOptions:{target: ts.ScriptTarget.ES2022}}).outputText;
  const state = {};
  const vars = {
    budgetWizardStep:5, budgetSaving:false, budgetSelectedAssetIds:['a','gone'], availableBudgetIds:new Set(['a']),
    setBudgetPickerAssetIds: ids => state.ids = ids, setBudgetWizardStep: step => state.step = step,
    setBudgetAssetSearch: query => state.query = query,
  };
  await new Function(...Object.keys(vars), code + ';return saveCostBudget()')(...Object.values(vars));
  assert.deepEqual(state, {ids:['a','gone'], step:0, query:''});
});
