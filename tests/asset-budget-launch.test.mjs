import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../app/my-invoices/my-invoices-client.tsx', import.meta.url), 'utf8');
const start = source.indexOf('  useEffect(() => {\n    if (!budgetsPage || !canManageBudgets');
const end = source.indexOf('\n  useEffect(', start+5);
const code = ts.transpileModule(source.slice(start,end), {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
function launch(budgets, assets = [{id:'a'}], loading = false) {
  const calls=[];
  new Function('useEffect','budgetsPage','canManageBudgets','budgetsLoading','budgetLoadError','budgetLaunchAssetId','routeSearchParams','handledAssetBudgetLaunch','budgetAssets','costBudgets','setNotice','openEditBudget','openCreateBudget','assetBudgetLaunchActive','budgetLaunchReturnTo',code)(
    fn=>fn(),true,true,loading,'','a',new URLSearchParams('budgetAction=open'),{current:''},assets,budgets,
    notice=>calls.push(['notice',notice.tone]),budget=>calls.push(['edit',budget.id]),id=>calls.push(['create',id]),{current:false},'/asset-register?assetId=a&mapAction=manage',
  );return calls;
}
test('no asset budget opens creation with that asset selected',()=>assert.deepEqual(launch([{id:'overall',assetId:null}]),[['create','a']]));
test('on-track budget opens management instead of creating a duplicate',()=>assert.deepEqual(launch([{id:'monthly',assetId:'a',status:'on_track'}]),[['edit','monthly']]));
test('multiple periods remain on the asset-scoped budget list',()=>assert.deepEqual(launch([{id:'m',assetId:'a'},{id:'y',assetId:'a'}]),[]));
test('unknown assets cannot open the create flow',()=>assert.deepEqual(launch([],[]),[['notice','error']]));
test('budget launch waits until saved budgets have loaded',()=>assert.deepEqual(launch([],undefined,true),[]));

const closeStart = source.indexOf('  function resetBudgetWizard()');
const closeEnd = source.indexOf('  function continueBudgetWizard()', closeStart);
const closeCode = ts.transpileModule(source.slice(closeStart, closeEnd), {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const returnPath = '/asset-register?assetId=a&mapAction=manage';

function dismissBudget({ step = 1, editing = false, launched = false, manager = false, saving = false, dirty = false } = {}) {
  const effects = {};
  const values = {
    budgetDirty: dirty,
    budgetDiscardRef: { current: { showModal: () => { effects.ask = true; }, close() {} } },
    budgetSaving: saving, budgetWizardStep: step, editingBudgetId: editing ? 'budget' : null,
    budgetReviewEdit: editing ? { draft: {amount: '500'}, name: 'Group', picker: ['a','b'] } : null,
    budgetDeleteReturnFocusRef: { current: false },
    budgetManagerOpen: manager, closeBudgetManager: () => { effects.managerClosed = true; },
    assetBudgetLaunchActive: { current: launched }, budgetLaunchReturnTo: returnPath,
    window: { location: { assign: path => { effects.destination = path; } } },
    buildEmptyCostBudgetDraft: () => ({ amount: '' }),
  };
  for (const field of ['BudgetModalOpen', 'BudgetReviewEdit', 'BudgetSpecific', 'GroupBudget', 'GroupName',
    'OriginalBudgetAssets', 'ShowMoreBudgetAssets', 'BudgetAssetSearch', 'BudgetSelectedAssetIds',
    'BudgetPickerAssetIds', 'BudgetWizardStep', 'EditingBudgetId', 'BudgetDraft', 'BudgetFormError']) {
    values['set' + field] = value => { effects[field] = value; };
  }
  new Function(...Object.keys(values), closeCode + ';closeBudgetModal();')(...Object.values(values));
  assert.equal(values.assetBudgetLaunchActive.current, launched && (saving || dirty));
  return effects;
}

test('both budget exits and Escape dismiss the wizard, while the footer keeps a separate Back action', () => {
  assert.equal((source.match(/onClick=\{closeBudgetModal\} disabled=\{budgetSaving\} aria-label="Close budget"/g) ?? []).length, 2);
  assert.match(source, /if \(event.key === 'Escape' && !budgetSaving\) \{\s*event.preventDefault\(\);\s*closeBudgetModal\(\);/);
  assert.match(source, /onClick=\{editingBudgetId && !budgetReviewEdit \? closeBudgetModal : goBackBudgetWizard\}/);
  assert.match(source, /onClick=\{budgetWizardStep === 0 \? closeBudgetModal : goBackBudgetWizard\}/);
});

test('dirty budgets ask before closing without leaving the asset or losing edits', () => {
  for (const step of [1, 2, 3, 4, 5]) {
    assert.deepEqual(dismissBudget({ step, dirty: true, launched: true }), { ask: true });
    assert.deepEqual(dismissBudget({ step, dirty: true, editing: true }), { ask: true });
    assert.deepEqual(dismissBudget({ step, dirty: true, saving: true }), {});
  }
});

test('clean budgets can exit every step without saving', () => {
  for (const step of [0, 1, 2, 3, 4, 5]) {
    for (const editing of step ? [false, true] : [false]) {
      assert.deepEqual(dismissBudget({ step, editing }), {
        BudgetModalOpen: false, BudgetReviewEdit: null, BudgetSpecific: false, GroupBudget: false, GroupName: '',
        OriginalBudgetAssets: [], ShowMoreBudgetAssets: false, BudgetAssetSearch: '',
        BudgetSelectedAssetIds: [], BudgetPickerAssetIds: [], BudgetWizardStep: 1,
        EditingBudgetId: null, BudgetDraft: { amount: '' }, BudgetFormError: '',
      });
    }
  }
});

test('asset-launched budgets return directly to Manage from every step', () => {
  for (const step of [0, 1, 2, 3, 4, 5]) {
    assert.equal(dismissBudget({ launched: true, step }).destination, returnPath);
    assert.equal(dismissBudget({ launched: true, step, editing: true }).destination, returnPath);
  }
});

test('exit dismisses the ledger manager too, and saving blocks all dismissal', () => {
  assert.equal(dismissBudget({ manager: true, step: 5 }).managerClosed, true);
  assert.deepEqual(dismissBudget({ saving: true, step: 5, launched: true }), {});
  assert.deepEqual(dismissBudget({ saving: true, step: 5, manager: true }), {});
});
