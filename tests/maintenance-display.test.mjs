import test from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('../lib/maintenance-display.ts',import.meta.url),'utf8');
const {availableLimits,completionText} = await import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(source)));
const values = {days:'30', hours:'50', km:'500'};
test('done or empty lists drop all stale constraints',()=>{
  assert.deepEqual(availableLimits([],values).values,{days:'',hours:'',km:''});
});
test('show only usable thresholds for shared or private readings',()=>{
  const jobs=[{metric:'km',remaining:0},{date:'2027-01-01'},{metric:'hours',remaining:null}];
  assert.deepEqual(availableLimits(jobs,values).values,{days:'30',hours:'',km:'500'});
  assert.deepEqual(availableLimits([{metric:'hours',remaining:-7}],values).values,{days:'',hours:'50',km:''});
  assert.deepEqual(availableLimits([...jobs,{metric:'hours',remaining:22}],values).values,values);
});
test('simplify generated lists without inventing work or changing free text',()=>{
  assert.equal(completionText('Work done: Engine oil where fitted, Oil filter where fitted, Lights\nCheck belts where fitted'),
    'Work done: Engine oil, Oil filter, Lights\nCheck belts where fitted');
  assert.equal(completionText('Work done: Lights checked, where fitted (all good)'), 'Work done: Lights checked (all good)');
});
