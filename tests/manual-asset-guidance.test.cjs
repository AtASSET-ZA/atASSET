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

test('new acquisitions and existing assets use the same validation across all nine manual choices', () => {
  const fn = name => {
    const start = client.indexOf('function '+name+'(');
    assert.notEqual(start,-1,name);
    const indent = client.slice(client.lastIndexOf('\n',start)+1,start);
    return client.slice(start,client.indexOf('\n'+indent+'}',start)+indent.length+2);
  };
  const draft = client.slice(client.indexOf('const initialAssetDraft:'),client.indexOf('const initialAssetStatusDraft:'));
  const choose = client.slice(client.indexOf('onChoose={newlyAcquired => {')+'onChoose={'.length).split('}}\n')[0]+'}';
  const compiled = ts.transpile([
    draft, ...['createAcquisitionDraft','continueManualEntryFromAcquisitionChoice','selectManualAssetKind',
      'assetKindSupportsLicensing','parseMoneyInput','parseRegisterValueInput','parseUsageAmountInput','validateAssetDetailsDraft'].map(fn),
    'const choose = '+choose+';'
  ].join('\n'), {target:ts.ScriptTarget.ES2022});
  for (const acquired of [true,false]) for (const choice of ['equipment','vehicle','boat','property','tools','stock','livestock','manual','other']) {
    const kind = choice === 'livestock' ? 'stock' : choice;
    let acquisition, step, screen, row, notice;
    const fields = {
      assetFormKind:kind, editingAsset:null, hasManualAssetKindSelection:false,
      assetStatusDraft:{insuredValueExVat:''}, lifecycleToday:()=> '2026-12-24',
      licenceApplies:k=>['equipment','vehicle'].includes(k), setAssetStatusDraft(){},
      setNewAssetAcquisitionDraft:update=>{acquisition=update({acquisitionDate:'2026-12-24'});},
      setAcquisitionStep:v=>{screen=v;},setManualAssetStep:v=>{step=v;},
      setChoosingCustomType(){},setIsAssetModalOpen(){},setHasManualAssetKindSelection(){},setAssetDetailsPage(){},
      setAssetDraft:update=>{row=update(row);}, setNotice:v=>{notice=v;},
      showUsageHoursField:['vehicle','equipment','boat'].includes(kind),showPercentUsageField:false,showLifeWorkedPercentField:false,
      importPending:()=>false,getAssetSavedUsageReading:()=>null
    };
    const run = new Function(...Object.keys(fields),compiled+
      'let assetDraft = {...initialAssetDraft}; return {assetDraft,choose,advance:continueManualEntryFromAcquisitionChoice,select:selectManualAssetKind,validate:validateAssetDetailsDraft};')(...Object.values(fields));
    row=run.assetDraft;
    run.choose(acquired);
    assert.equal(acquisition.newlyAcquired, acquired);
    if(acquired){assert.equal(screen,'details'); run.advance();}
    assert.equal(step,1);
    run.select(choice,true,'Generator');
    Object.assign(run.assetDraft,row);
    assert.equal(step,2);
    assert.equal(row.kind,kind);
    if(choice==='livestock')assert.equal(row.stockAssetSubtype,'livestock');
    assert.equal(run.validate(true,'identity'),false);
    assert.match(notice.message,/title/);
    run.assetDraft.title='Sample '+choice;
    assert.equal(run.validate(true,'identity'),true);
    assert.equal(run.validate(true,'values'),false);
    run.assetDraft.value='10 000';
    assert.equal(run.validate(true,'values'),kind==='stock');
    if(kind!=='stock')run.assetDraft.replacementPrice='12 000';
    if(fields.showUsageHoursField)run.assetDraft.hours='0';
    assert.equal(run.validate(),true,choice);
  }
});

test('matching serial feedback belongs to the same visible identity page as the serial field', () => {
  const serial = client.indexOf('value={assetDraft.serialNumber}');
  const warning = client.indexOf('id="matching-register-serial"');
  assert.ok(serial > 0 && warning > serial);
  assert.match(client.slice(serial, warning), /aria-describedby=\{serialMatch \? 'matching-register-serial'/);
  // The paged dialog hides every direct child that lacks the current section.
  assert.match(client.slice(warning, client.indexOf('>',warning)), /data-details-section="identity"/);
});
