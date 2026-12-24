const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(() => dependencies, exports);
  return exports;
}

test('status words use the register filters independently of notes and keyword order', () => {
  const { registerQuery } = load('lib/register-search.ts');
  for (const status of ['insured', 'financed', 'licensed', 'mapped']) {
    assert.deepEqual(registerQuery(status).statuses, [status]);
    assert.deepEqual(registerQuery('not ' + status).statuses, ['not-' + status]);
    assert.deepEqual(registerQuery('un' + status).statuses, ['not-' + status]);
  }
  const query = registerQuery('6135b not insured trekker licenced');
  assert.deepEqual(query.statuses, ['not-insured', 'licensed']);
  assert.ok(query.matches('john deere tractor 6135b'));
  assert.ok(!query.matches('john deere tractor 6120'));
  assert.ok(!registerQuery('hours').matches('insured'));
});

test('scope honours identifiers even with duplicate titles and empty filters', () => {
  const { selectedRows, scopeLabel } = load('components/asset-register/RegisterScope.tsx');
  const rows = ['a', 'b'].map(id => ({ id, title: 'John Deere 6135B' }));
  assert.deepEqual(selectedRows(rows, { kind:'all' }), rows);
  for (const kind of ['filtered', 'selected']) {
    assert.deepEqual(selectedRows(rows, { kind, ids:[] }), []);
    const scope = { kind, ids:['b', 'b', 'gone'] };
    const result = selectedRows(rows, scope);
    assert.deepEqual(result, [rows[1]]);
    assert.ok(scopeLabel(scope, result.length).endsWith('(1)'));
  }
});

test('VAT rounds half rand ties correctly and applies once to the total', () => {
  const { summaryValueInclVat } = load('lib/register-vat.ts');
  assert.equal(summaryValueInclVat(50), 58);
  assert.equal(summaryValueInclVat(50 + 50), 115);
  const route = fs.readFileSync('app/api/asset-register/export/route.ts', 'utf8');
  for (const field of ['registerValue', 'insuredValue', 'replacementValue']) {
    assert.ok(route.includes('moneyInclVatTotal(' + field + 'Total(items))'));
    assert.ok(route.includes('ROUND(SUMIF(${countsInRegisterTotalRange},"Yes",${' + field + 'ExVatRange})*115/100,0)'));
  }
});

test('manual save rolls back a failed acquisition and replays only committed drafts', async () => {
  let ledger, fail = true;
  const items = [], history = [];
  const client = { query(sql, params) {
    if (sql.startsWith('INSERT INTO public.asset_creation_requests')) ledger = params[2];
    return { rows: sql.startsWith('SELECT asset_id') && ledger ? [{asset_id:ledger}] : [] };
  }};
  const { POST } = load('app/api/asset-register/route.ts', {
    NextResponse: {json:(data, init) => ({data, status:init?.status ?? 200})},
    getServerSession: () => ({user:{id:'owner'}}),
    resolveOwnerWorkspaceContext: () => ({ok:true, context:{ownerUserId:'owner'}}),
    getAssetRegisterAccountAccess: () => true, isAdminSupportSession: () => true,
    getAssetRegisterForUser: () => ({id:'r'}),
    ensureAssetLifecycleSchema() {}, prepareAssetRegisterRevaluation() {}, ensureCreditSchema() {},
    withDatabaseClient: (conn, run) => { assert.equal(conn, client); return run(); },
    async withAssetInputTransaction(run) {
      const size = items.length;
      try { return await run(client); }
      catch (error) { items.length = size; throw error; }
    },
    createManualAssetRegisterItem(owner, item, options) {
      assert.equal(options.client, client);
      items.push({...item, id:'a'});
      return items.at(-1);
    },
    getAssetRegisterItemById: () => items[0],
    recordManualAssetLifecycle(input) {
      if (fail) throw Error('ASSET_REGISTER_NOT_FOUND');
      history.push(input);
    },
    attachOpenAssetAlerts: (_, rows) => rows,
  });
  const save = newlyAcquired => POST({json:() => ({
    kind:'tools', title:'Tool set', value:50, replacementPriceExVat:100, registerId:'r',
    requestKey:'abcde123-4567-4000-8000-123456789abc', newlyAcquired,
    acquisitionAmountExVat:40, acquisitionDate:'2026-01-01', acquisitionNote:'Invoice',
  })});
  assert.equal((await save(true)).status, 404);
  assert.equal(items.length, 0);
  fail = false;
  assert.equal((await save(false)).status, 200);
  assert.equal((await save(false)).data.item.id, 'a');
  assert.equal(items.length, 1);
  assert.equal(history.length, 1);
  assert.equal(history[0].acquisitionAmountExVat, undefined);
  assert.equal(history[0].acquisitionDate, undefined);
  assert.equal(history[0].note, undefined);
});

test('only dialogs with a selection control require an explicit nonempty scope', () => {
  const element = (type, props) => ({type, props});
  const { default: dialog } = load('components/asset-register/ShareDestinationDialog.tsx', {
    useState: value => [value, () => {}], jsx: element, jsxs: element,
    AssetShareDestinationPicker: 'destination', default: {},
  });
  function disabled(props) {
    const body = dialog({kind:'register', ...props}).props.children;
    return body.props.children.find(child => child?.type === 'destination').props.disabled;
  }
  assert.equal(disabled({}), false);
  assert.equal(disabled({scopeControls: {}}), true);
  assert.equal(disabled({scopeControls: {}, assetIds:['a']}), false);
  assert.equal(disabled({disabled:true, assetIds:['a']}), true);
});
