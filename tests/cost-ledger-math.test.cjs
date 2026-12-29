const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const ts = require('typescript');
const math = {};
require('node:vm').runInNewContext(ts.transpile(readFileSync('lib/cost-ledger-math.ts','utf8'),
  {module: ts.ModuleKind.CommonJS}), {exports:math});

test('derive only the missing invoice amount, keep explicit overrides', () => {
  const all = {subtotalExVat:'1 000,10',vatAmount:'150.02',totalIncVat:'1150.12'};
  for (const key of Object.keys(all)) {
    const changed = key === 'vatAmount' ? 'subtotalExVat' : 'vatAmount';
    const result = math.completeAmounts({...all,[key]:''},changed,null);
    assert.equal(result.target,key);
    assert.equal(result.value,all[key].replace(' ','').replace(',','.'));
    assert.equal(math.completeAmounts(all,key,key).target,null);
  }
  assert.equal(math.completeAmounts(all,'vatAmount',null).target,null);
  assert.equal(math.completeAmounts({...all,vatAmount:'0'},'vatAmount','totalIncVat').value,'1000.10');
  assert.equal(math.completeAmounts({...all,vatAmount:'',totalIncVat:'1'},'totalIncVat',null).target,null);
});
