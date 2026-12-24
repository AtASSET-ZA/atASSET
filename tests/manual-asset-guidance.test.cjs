const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const client = fs.readFileSync('app/asset-register/asset-register-client.tsx', 'utf8');
const source = fs.readFileSync('components/asset-register/useManualField.tsx', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
}).outputText;

// Drive the actual hook with an isolated state store and clock per input.
function mount(id, focused = []) {
  let values = [], index, active, cleanup, expire;
  const react = {
    useId: () => id,
    useState(initial) {
      const i = index++;
      return [values[i] ?? initial, next => { values[i] = next; }];
    },
    useEffect(effect, [next]) {
      if (next === active) return;
      cleanup?.();
      active = next;
      cleanup = effect();
    },
    jsx: (type, props) => ({type, props}),
    default: {target:'pulse', invalid:'invalid', error:'error'},
  };
  const clock = {
    setTimeout(callback, delay) { assert.equal(delay, 6000); expire = callback; return 1; },
    clearTimeout() { expire = undefined; },
  };
  const document = {getElementById: key => ({focus: () => focused.push(key), scrollIntoView() {}})};
  const api = {};
  new Function('require', 'exports', 'window', 'document', js)(() => react, api, clock, document);
  return {
    render(visible, value = '', problem = 'Required') {
      index = 0;
      return api.useManualField(visible, value, problem);
    },
    check: api.checkManualFields,
    expire: () => expire(),
  };
}

test('only empty, active required inputs pulse and each amount settles independently', () => {
  const current = mount('current'), replacement = mount('replacement');
  assert.equal(current.render(false).pulse, undefined);
  assert.equal(current.render(true).ring, 'pulse');
  assert.equal(replacement.render(true).ring, 'pulse');
  current.render(true).input.onInput();
  assert.equal(current.render(true).ring, '');
  assert.equal(replacement.render(true).ring, 'pulse');
  replacement.expire();
  assert.equal(replacement.render(true).ring, '');
  current.render(false);
  assert.equal(current.render(true, '250', '').ring, '');
  replacement.render(false);
  assert.equal(replacement.render(true).ring, 'pulse');
  assert.equal(mount('date').render(true, '2026-12-24', '').ring, '');
});

test('Next identifies both omissions, focuses the first, and clears each error on input', () => {
  const focused = [];
  const a = mount('a', focused), b = mount('b', focused);
  assert.equal(a.check(a.render(true), b.render(true, '0')), false);
  assert.deepEqual(focused, ['a']);
  for (const field of [a,b]) {
    const result = field.render(true);
    assert.equal(result.input['aria-invalid'], true);
    assert.equal(result.input['aria-describedby'], result.error.props.id);
    assert.equal(result.ring, 'invalid');
  }
  a.render(true).input.onInput();
  assert.equal(a.render(true, '1', '').error, null);
  assert.equal(a.check(a.render(true, '1', ''), b.render(true)), false);
  assert.deepEqual(focused, ['a','b']);
  assert.equal(a.check(a.render(true, '1', ''), b.render(false)), true);
});

test('Back and choosing the same type preserves answers for every manual option', () => {
  const start = client.indexOf('function selectManualAssetKind(');
  const end = client.indexOf('function changeAssetValuationHref', start);
  const fn = ts.transpile(client.slice(start, end), {target:ts.ScriptTarget.ES2022});
  for (const kind of ['equipment','vehicle','boat','property','tools','stock','livestock','manual','other']) {
    const assetDraft = {kind:kind === 'livestock' ? 'stock' : kind, stockAssetSubtype:kind === 'livestock' ? 'livestock' : '', customAssetType:'Device'};
    const steps = [];
    new Function('assetDraft','setAssetDetailsPage','setManualAssetStep',
      'const editingAsset = null, hasManualAssetKindSelection = true;' + fn + ';return selectManualAssetKind;'
    )(assetDraft, v=>steps.push(v), v=>steps.push(v))(kind, true, 'Device');
    assert.deepEqual(steps, ['identity', 2]);
  }
});
