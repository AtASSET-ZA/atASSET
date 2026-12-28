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

test('shares reconcile to a single payment including odd cents and reordered assets', () => {
  const ids = ['c','a','b'];
  assert.equal(math.paymentShares(ids,10,undefined),null);
  assert.equal(math.paymentShares(ids,10,'unallocated'),null);
  assert.deepEqual([...math.paymentShares(ids,10,'equal')],[334,333,333]);
  const input = {a:'1,25',b:'2.75',c:'6'};
  assert.deepEqual([...math.paymentShares(ids,10,'individual',input)],[600,125,275]);
  for (const b of ['-2.75','2.76','2.750','',undefined]) {
    assert.throws(() => math.paymentShares(ids,10,'individual',{...input,b}));
  }
});
