const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const source = readFileSync('app/my-invoices/my-invoices-client.tsx', 'utf8');
const ast = ts.createSourceFile('client.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const pickerCode = ast.statements.filter(node => ts.isFunctionDeclaration(node)
  && ['assetSearchText', 'costAssetChoices'].includes(node.name?.text)).map(node => node.getText(ast)).join('\n');
const choices = vm.runInNewContext(ts.transpile(pickerCode) + '\ncostAssetChoices');
const rowIds = result => Array.from(result.rows, asset => asset.id);

test('cost editing pins the selection while retaining order, serial search and an honest empty result', () => {
  const assets = Object.freeze([
    { id: 'tractor', title: 'Tractor', serialNumber: 'ABC-123' },
    { id: 'truck', title: 'Truck' },
    { id: 'pivot', title: 'Zimmatic pivot' },
  ]);
  const edit = (query, id = 'pivot') => choices(assets, query, id, false, '');
  assert.deepEqual(rowIds(edit('')), ['pivot', 'tractor', 'truck']);
  assert.deepEqual(rowIds(edit('  abc-123 ')), ['pivot', 'tractor']);
  assert.deepEqual(rowIds(edit('ZIMMA')), ['pivot']);
  assert.equal(edit('ZIMMA').noMatches, false);
  assert.deepEqual(rowIds(edit('missing')), ['pivot']);
  assert.equal(edit('missing').noMatches, true);
  assert.deepEqual(rowIds(edit('', 'truck')), ['truck', 'tractor', 'pivot']);
  assert.deepEqual(rowIds(edit('truck', '')), ['truck']);
});

test('pinning never restores an unavailable or out-of-scope asset', () => {
  const assets = [{id: 'one', ownerUserId: 'farm'}, {id: 'two', ownerUserId: 'estate'}];
  for (const id of ['revoked', 'two']) {
    const result = choices(assets, '', id, true, 'farm');
    assert.equal(result.selected, undefined);
    assert.deepEqual(rowIds(result), ['one']);
  }
  assert.deepEqual(rowIds(choices(assets, '', 'one', true, '')), []);
  assert.equal(choices(assets, '', 'one', true, 'farm').selected.id, 'one');
});

function handlerSource(name) {
  let declaration;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) declaration = node.getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(declaration, `Missing handler: ${name}`);
  return declaration;
}

function run(name, initial, args = [], helpers = []) {
  let declaration = [name, ...helpers].map(handlerSource).join('\n');
  const state = {...initial};
  const context = {...initial, args};
  if (name === 'confirmBudgetAssetPicker') {
    // Compile only the picker rules and handler, excluding intervening JSX.
    const start = source.indexOf('const availableBudgetIds =');
    declaration = source.slice(start, source.indexOf('function confirmBudgetAssetPicker()', start)) + declaration;
    Object.assign(context, {
      useMemo: fn => fn(), originalBudgetAssets: [], editingBudget: null,
      budgetSelectedAssetIds: [], requiresGroup: false, keepExistingScope: false, groupBudget: false, budgetReviewEdit: null,
      budgetAssets: ['tractor', 'truck'].map(id => ({ id })), ...initial,
    });
  }
  for (const setter of declaration.match(/\bset[A-Z]\w+/g) ?? []) {
    const key = setter[3].toLowerCase() + setter.slice(4);
    context[setter] = value => { state[key] = typeof value === 'function' ? value(state[key]) : value; };
  }
  vm.runInNewContext(ts.transpile(declaration + `\n${name}(...args);`), context);
  return state;
}
test('budget confirmation skips limit type only for a single asset', () => {
  for (const ids of [['tractor'], ['tractor', 'truck']]) {
    const result = run('confirmBudgetAssetPicker', {editingBudgetId:null, budgetPickerAssetIds:ids, budgetDraft:{}, budgetWizardStep:0});
    assert.equal(result.budgetWizardStep, ids.length === 1 ? 2 : 1);
    assert.deepEqual(result.budgetSelectedAssetIds, ids);
    assert.equal(result.budgetDraft.assetId, ids[0]);
  }
});
test('returning from a shared draft to one asset releases the old group total', () => {
  const result = run('confirmBudgetAssetPicker', {
    editingBudgetId: null, budgetPickerAssetIds: ['truck'], budgetWizardStep: 0,
    groupBudget: true, budgetDraft: {amount: '50 000', manualAmount: true, reviewed: {amount: '50 000'}},
  });
  assert.equal(result.budgetWizardStep, 2);
  assert.equal(result.groupBudget, false);
  assert.equal(result.budgetDraft.amount, '');
  assert.equal(result.budgetDraft.manualAmount, false);
  assert.equal(result.budgetDraft.reviewed, undefined);
});
test('adding another asset keeps a manual limit with the original asset only', () => {
  const result = run('confirmBudgetAssetPicker', {
    editingBudgetId: null, budgetPickerAssetIds: ['truck', 'tractor'], budgetWizardStep: 0,
    budgetSelectedAssetIds: ['tractor'], budgetDraft: { amount: '1 250', manualAmount: true },
  });
  assert.equal(result.budgetWizardStep, 1);
  assert.deepEqual({...result.budgetDraft.individualAmounts}, {tractor:'1 250'});
  assert.equal(result.budgetDraft.manualAmount, false);
  assert.equal(result.budgetDraft.amount, '');
});
test('empty selections never advance or clear the current selection', () => {
  for (const [name, initial, step] of [
    ['confirmBudgetAssetPicker', {editingBudgetId:null, budgetPickerAssetIds:[], budgetWizardStep:0}, 'budgetWizardStep'],
    ['confirmRecurringAssetPicker', {recurringPickerAssetIds:[], recurringWizardStep:1}, 'recurringWizardStep'],
  ]) assert.equal(run(name, initial)[step], initial[step]);
});
test('recurring costs keep all selected assets through category selection and into details', () => {
  const ids = ['tractor', 'truck'];
  const picked = run('confirmRecurringAssetPicker', {
    recurringPickerAssetIds: ids, recurringAssetPickerOpen: true, recurringWizardStep: 1,
  });
  assert.equal(picked.flow, 'category');
  assert.equal(picked.recurringAssetPickerOpen, false);
  assert.deepEqual(picked.recurringAssetIds, ids);

  const details = run('chooseCostCategory', {
    ...picked, captureMethod: 'recurring', changingCategory: false, desktop: {workspace: null},
    recurringGuide: {reset() {}}, recurringDraftStartedRef: {current: true},
    recurringDraft: {category: '', description: 'Fleet cover'},
  }, ['insurance'], ['startRecurringCommitment']);
  assert.equal(details.flow, 'recurring');
  assert.equal(details.recurringWizardStep, 3);
  assert.deepEqual(details.recurringAssetIds, ids);
  assert.equal(details.recurringDraft.category, 'insurance');
  assert.equal(details.recurringDraft.description, 'Fleet cover');
});

const entryAssets = [{id:'tractor', ownerUserId:'owner'}];
function entryState() {
  return {
    manualOnly: false, desktop: {workspace: null, allow: () => true},
    dealerMode: true, dealerDefaults: {supplierName: 'Dealer'},
    pastAssetId: '', pastExpense: false, costEntryAssets: entryAssets, assets: entryAssets,
    sourceDraftsRef: {current: {}}, recurringDraftStartedRef: {current: false},
    derivedAmount: {current: null}, buildEmptyDraft: () => ({source: 'manual'}),
  };
}
test('client costs begin with asset selection, while valid deep links retain their asset', () => {
  assert.equal(run('openAddInvoiceModal', entryState()).flow, 'asset-first');
  assert.equal(run('openAddInvoiceModal', entryState(), ['unavailable']).flow, 'asset-first');
  const linked = run('openAddInvoiceModal', entryState(), ['tractor']);
  assert.equal(linked.flow, 'source-choice');
  assert.equal(linked.selectedAssetId, 'tractor');
  assert.equal(linked.assetLockedForFlow, true);
  const past = {...entryState(), dealerMode: false, pastAssetId: 'disposed'};
  assert.equal(run('openAddInvoiceModal', past, ['disposed']).selectedAssetId, 'disposed');
  assert.equal(run('openAddInvoiceModal', past, ['unavailable']).selectedAssetId, '');
});
test('selecting an eligible asset advances to method choice; unavailable IDs cannot advance', () => {
  const initial={flow:'asset-first', selectedAssetId:'', sourceDraftsRef:{current:{}}, costEntryAssets:entryAssets, buildDraftForAsset:(source,id)=>({source,id})};
  const selected=run('selectAssetAndContinue', initial, ['tractor']);
  assert.equal(selected.flow,'source-choice');
  assert.equal(selected.selectedAssetId,'tractor');
  assert.equal(selected.assetLockedForFlow,true);
  assert.equal(run('selectAssetAndContinue', initial, ['unavailable']).flow,'asset-first');
});
test('both capture methods keep the selected asset and reject missing or revoked selections', () => {
  for (const source of ['manual','automatic']) {
    const start = (selectedAssetId, overrides = {}) => run('startFlow', {
      ...entryState(), selectedAssetId, draft: {source: 'manual'},
      buildDraftForAsset: (source, id) => ({source, id}), ...overrides,
    }, [source]);
    const result = start('tractor');
    assert.equal(result.flow, source === 'manual' ? 'manual-form' : 'upload');
    assert.equal(result.selectedAssetId, 'tractor');
    assert.equal(result.draft.id, 'tractor');
    for (const id of ['', 'revoked']) assert.equal(start(id).flow, 'asset-first');
    const past = start('disposed', {dealerMode: false, pastExpense: true});
    assert.equal(past.selectedAssetId, 'disposed');
    assert.equal(past.draft.id, 'disposed');
    assert.equal(past.flow, result.flow);
  }
});

test('changing the selected asset clears attachments; reselecting it preserves the draft', () => {
  const initial={flow:'asset-first',selectedAssetId:'old',costEntryAssets:entryAssets,sourceDraftsRef:{current:{}},manualAttachment:'old.pdf',automaticUploadFile:'old.pdf',buildDraftForAsset:(source,id)=>({source,id})};
  const changed=run('selectAssetAndContinue',initial,['tractor']);
  assert.equal(changed.manualAttachment,null);
  assert.equal(changed.automaticUploadFile,null);
  const same=run('selectAssetAndContinue',{...initial,selectedAssetId:'tractor',draft:{totalIncVat:'1150'}},['tractor']);
  assert.equal(same.draft.totalIncVat,'1150');
  assert.equal(same.manualAttachment,'old.pdf');
});

test('review compares only supplied amounts, at cent precision, without changing the draft', () => {
  const declaration = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'reviewDiscrepancy');
  const check = vm.runInNewContext(ts.transpile(declaration.getText(ast)) + '\nreviewDiscrepancy');
  for (const [subtotalExVat, vatAmount, totalIncVat, expected] of [
    ['5', '5', '5', 10],
    ['0.10', '0.20', '0.30', null],
    ['1 234,56', '0,01', '1 234,56', 1234.57],
    ['1 234,56', '0,01', '1 234,57', null],
    ['0', '0', '5', 0],
    ['5', '', '10', null],
    ['', '2', '10', null],
    ['5', '1', '', null],
    ['5', 'invalid', '10', null],
  ]) {
    assert.equal(check(Object.freeze({subtotalExVat, vatAmount, totalIncVat})), expected);
  }
});

test('review asset changes stay local until confirmed and respect scoped picker results', () => {
  const draft = Object.freeze({supplierName:'Supplier', totalIncVat:'1150', usageMetric:'km', usageReading:'9200', notes:'Kept'});
  const initial = {
    selectedAssetId:'truck', manualOnly:false, manualCostReviewOpen:true, isSaving:false, canChangeReviewAsset:true,
    draft, manualAttachment:{name:'invoice.pdf'},
  };
  const picker = run('chooseReviewAsset', initial);
  assert.equal(picker.flow, 'review-asset');
  assert.equal(picker.reviewAssetId, 'truck');
  assert.equal(picker.selectedAssetId, 'truck');
  assert.equal(run('chooseReviewAsset', {...initial, canChangeReviewAsset:false}).flow, undefined);
  let returned = 0;
  const confirm = (selected, options = {}) => run('confirmReviewAsset', {
    ...picker, changingReviewAsset:true, pickerChoices:{selected}, returnToCostForm:() => returned++, ...options,
  });
  const car = {id:'car', usageMetric:'km'};
  assert.equal(confirm(undefined).selectedAssetId, 'truck');
  assert.equal(confirm(car, {canChangeReviewAsset:false}).selectedAssetId, 'truck');
  assert.equal(returned, 0);
  const sameUnit = confirm(car);
  assert.equal(sameUnit.selectedAssetId, 'car');
  assert.equal(sameUnit.draft, draft);
  assert.equal(sameUnit.manualAttachment, initial.manualAttachment);
  const tractor = confirm({id:'tractor',usageMetric:'hours'});
  assert.deepEqual({...tractor.draft}, {...draft, usageReading:'', usageMetric:'hours'});
  assert.equal(tractor.manualAttachment, initial.manualAttachment);
  assert.equal(returned, 2);
});

test('Back from review retains the draft and attachment', () => {
  const draft = {supplierName:'Farm', usageReading:'180', totalIncVat:'115'};
  const manualAttachment = {name:'invoice.pdf'};
  const state = run('goBackManualCostWizard', {
    manualSteps:['details','usage','work','attachment','confirm'], manualIndex:4,
    manualCostWizardStep:'confirm', draft, manualAttachment,
  });
  assert.equal(state.manualCostWizardStep, 'attachment');
  assert.equal(state.draft, draft);
  assert.equal(state.manualAttachment, manualAttachment);
});

test('category search matches names, descriptions and related keywords', () => {
  const categories = {};
  vm.runInNewContext(ts.transpile(readFileSync('lib/cost-categories.ts', 'utf8'), {module: ts.ModuleKind.CommonJS}), {exports: categories});
  const keywords = ast.statements.find(node => ts.isVariableStatement(node)
    && node.declarationList.declarations.some(item => item.name.getText(ast) === 'categoryKeywords'));
  assert.ok(keywords, 'Category search keywords must be present');
  const searchCode = [keywords.getText(ast), handlerSource('matchesCostCategory')].join('\n');
  const matches = vm.runInNewContext(ts.transpile(searchCode) + '\nmatchesCostCategory');
  const results = term => Array.from(categories.costCategories.filter(c => matches(c, term)), c => c.value);
  assert.equal(results(' ').length, 16);
  for (const [term, value] of [[' GPS ', 'tracking'], ['diesel', 'fuel'], ['breakdown', 'repair'], ['premium', 'insurance'], ['tire', 'tyres']]) {
    assert.deepEqual(results(term), [value]);
  }
  assert.deepEqual(results('impossible category'), []);
});

test('asset changes never silently relabel an existing reading', () => {
  const code = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'draftFromInvoice').getText(ast);
  const draft = vm.runInNewContext(ts.transpile(code) + '\ndraftFromInvoice', {
    formatInvoiceMoneyInput: String, formatMoneyWithCents: String, formatInvoiceUsageInput: String,
  });
  const invoice = {assetId: 'a', usageMetric: 'km', usageReading: 0};
  const asset = {id: 'a', usageMetric: 'hours'};
  assert.equal(draft(invoice, asset).usageMetric, 'km');
  assert.equal(draft(invoice, asset).usageReading, '0');
  assert.equal(draft({...invoice, usageReading: null}, asset).usageMetric, 'hours');
  assert.equal(draft(invoice, {...asset, id: 'b'}).usageReading, '');
  assert.equal(draft(invoice, {id: 'b'}).usageMetric, 'none');
});

test('expanded cost details show the recorded VAT-inclusive total', () => {
  assert.match(source, /costCardStyles\.detailTotal[^\n]*Total incl\. VAT<\/dt><dd>\{formatMoney\(invoice\.totalIncVat\)\}/);
});

test('ledger filters use inclusive dates, exact normalised supplier and the displayed category', () => {
  const helpers = ast.statements.filter(node=>ts.isFunctionDeclaration(node) &&
    ['supplierKey','matchesLedgerFilters','invoiceSearchText','ledgerCategory','formatMoney','formatReviewMoney','ledgerNumber'].includes(node.name?.text))
    .map(node=>node.getText(ast)).join('\n');
  const api = vm.runInNewContext(ts.transpile(helpers) + '\n({matchesLedgerFilters,invoiceSearchText,formatMoney})',{
    sourceLabel:()=>'',ownerStorageLabel:()=>'',costCategory:key=>key==='service'?{label:'Services',code:'MAIN'}:undefined,
  });
  const item = {supplierName:' Test   Farm ',source:'manual',invoiceDate:'2026-12-18',costCategory:'service'};
  const filter = {supplier:'test farm',source:'all',category:'service',range:true,from:'2026-12-18',to:'2026-12-20'};
  assert.match(api.invoiceSearchText(item), /services/);
  assert.equal(api.matchesLedgerFilters(item,filter),true);
  assert.equal(api.matchesLedgerFilters({...item, invoiceDate:'2026-12-20'},filter),true);
  for (const change of [{invoiceDate:null},{invoiceDate:'2026-12-21'},{invoiceDate:'2026-12-17'},
    {supplierName:'Test Farm Supplies'},{costCategory:'repair'}]) {
    assert.equal(api.matchesLedgerFilters({...item,...change},filter),false);
  }
  assert.equal(api.matchesLedgerFilters({...item,source:'fuel_slip'},{...filter,category:'fuel'}),true);
  assert.equal(api.matchesLedgerFilters(item,{...filter,source:'automatic'}),false);
  assert.equal(api.formatMoney(15496.25), 'R 15 496,25');
  assert.equal(api.formatMoney(6.5), 'R 6,50');
});

test('manual cost navigation preserves optional readings and skips unavailable steps both ways', () => {
  const code = ast.statements.filter(n => ts.isFunctionDeclaration(n) && ['manualCostSteps','usageAtCost'].includes(n.name?.text))
    .map(n => n.getText(ast)).join('\n');
  const {manualCostSteps, usageAtCost} = vm.runInNewContext(ts.transpile(code) + '\n({manualCostSteps,usageAtCost})');
  assert.equal(usageAtCost('service'), 'Usage at service');
  assert.equal(usageAtCost('repair'), 'Usage at repair');
  assert.equal(usageAtCost('other'), 'Usage at invoice date');
  for (const manualOnly of [true, false]) {
    for (const metric of ['none', 'hours', 'km', 'percentage']) {
      const steps = Array.from(manualCostSteps(metric !== 'none', manualOnly));
      assert.deepEqual(steps, ['details', ...(metric === 'none' ? [] : ['usage']), 'work', ...(manualOnly ? [] : ['attachment']), 'confirm']);
      for (const reading of ['', '0', '42']) {
        const draft = {usageMetric:metric, usageReading:reading};
        for (let i=0; i<steps.length-1; i++) {
          const initial = {draft, manualSteps:steps, manualIndex:i, manualCostWizardStep:steps[i], reviewReturn:false, costGuide:{validate:()=>true}};
          const forward = run('continueManualCostWizard',initial);
          assert.equal(forward.manualCostWizardStep, steps[i+1]);
          const back = run('goBackManualCostWizard',{...forward, manualIndex:i+1});
          assert.equal(back.manualCostWizardStep, steps[i]);
          assert.equal(back.draft.usageReading, reading);
        }
      }
    }
  }
  const edited = run('continueManualCostWizard', {
    manualSteps: manualCostSteps(true, false), manualIndex: 1, manualCostWizardStep: 'usage',
    reviewReturn: true, costGuide: {validate: () => true}, draft: {usageReading: '42'},
  });
  assert.equal(edited.manualCostWizardStep, 'confirm');
  assert.equal(edited.reviewReturn, false);
  assert.equal(edited.draft.usageReading, '42');
});
