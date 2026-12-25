const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const {maintenanceUnit} = require('./helpers/load-ts.cjs')('lib/maintenance-units.ts');
const source = fs.readFileSync('components/DesktopServiceModal.tsx', 'utf8');
const validator = source.slice(source.indexOf('  function stageError('), source.indexOf('  function nextStage('));
const code = ts.transpileModule(validator, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
function check(stage, overrides = {}) {
  const context = { findings: new Map(), workEditor: null, selectedItems: [], customItems: [], ownItem: '', notes: '', completedAt: '2026-09-16', today: '2026-09-16', actionName: 'service', completedUsage: '', canUpdateUsage: true, requiresUsageReading: false, metric: 'hours', unit: maintenanceUnit('hours'), maintenanceUnit, standalone: false, isSeparateCompletion: false, record: { currentUsage: 100 }, mode: 'serviced', inHouse: false, company: '', mechanic: '', copy: { companyLabel: 'Company', mechanicLabel: 'Mechanic' }, asksRecurrence: false, continueSchedule: null, ...overrides };
  return new Function(...Object.keys(context), code + ';return stageError(' + stage + ')')(...Object.values(context));
}
test('work stage requires a selected checklist or custom item', () => {
  assert.ok(check(1));
  for (const value of [{ selectedItems: ['Oil'] }, { customItems: ['Hose'], selectedItems: ['Hose'] }]) assert.equal(check(1, value), '');
  assert.ok(check(1, { notes: 'Repaired leak' }));
  assert.ok(check(1, { ownItem: 'Belt' }));
  assert.ok(check(1, { customItems: ['Hose'], selectedItems: [] }));
  assert.match(check(1, { selectedItems: ['Oil'], workEditor: 'oil:edit' }), /close the item editor/);
});
test('date stage rejects missing/future dates and missing/invalid required usage', () => {
  for (const value of [{ completedAt: '' }, { completedAt: 'invalid' }, { completedAt: '2027-01-01' }, { requiresUsageReading: true }, { completedUsage: '-1' }, { completedUsage: 'bad' }, { completedUsage: '99' }]) assert.ok(check(2, value));
  assert.match(check(2, { requiresUsageReading: true }), /final hour meter reading/);
  assert.match(check(2, { completedUsage: '99' }), /100 machine hours/);
  assert.equal(check(2, { completedUsage: '100', requiresUsageReading: true }), '');
  assert.equal(check(2, { completedAt:'2026-09-01',completedUsage:'80',requiresUsageReading:true }), '');
  assert.match(check(3,{canUpdateUsage:false,record:{triggerType:'usage',recurringEnabled:true,readingWarning:'Outdated'},mode:'checked',mechanic:'Alex'}),/owner/);
  assert.equal(check(2, { completedUsage: '50', isSeparateCompletion: true }), '');
  assert.equal(check(2, { completedUsage: '50', standalone: true }), '');
  assert.equal(check(2, { canUpdateUsage: false, completedUsage: '50' }), '');
  assert.equal(check(2), '');
});
test('person stage requires provider and mechanic except for in-house and checkup work', () => {
  assert.ok(check(3));
  assert.ok(check(3, { inHouse: true }));
  assert.equal(check(3, { inHouse: true, mechanic: 'Alex' }), '');
  assert.equal(check(3, { company: 'Workshop', mechanic: 'Alex' }), '');
  assert.equal(check(3, { mode: 'checked', mechanic: 'Alex' }), '');
});
test('recurrence stage requires an explicit choice and accepts both outcomes', () => {
  assert.ok(check(4, { asksRecurrence: true }));
  for (const continueSchedule of [true, false]) assert.equal(check(4, { asksRecurrence: true, continueSchedule }), '');
});

test('both completion flows bound percentages without limiting hours or km', () => {
  for (const mode of ['checked', 'serviced']) {
    for (const standalone of [true, false]) {
      const values = { mode, standalone, metric:'percentage', record:{currentUsage:70} };
      assert.match(check(2,{...values,completedUsage:'101'}), /between 0 and 100/);
      assert.equal(check(2,{...values,completedUsage:'100'}), '');
      for (const metric of ['hours','km']) assert.equal(check(2,{...values,metric,completedUsage:'101'}), '');
    }
  }
});

test('only selected problems need a description', () => {
  const findings = new Map([['Oil', {result:'problem',problem:'  '}]]);
  const draft = {mode:'checked', selectedItems:['Oil'], findings};
  assert.match(check(1,draft), /Describe each problem/);
  assert.match(check(1,{...draft,selectedItems:['Lights']}), /Choose All good or Problem found/);
  findings.set('Lights',{result:'good'});
  assert.equal(check(1,{...draft,selectedItems:['Lights']}),'');
  assert.match(check(1,{...draft,selectedItems:['Lights'],ownItem:'Hose'}), /extra check/);
  findings.set('Oil',{result:'problem',problem:'Oil leaking'});
  assert.equal(check(1,draft),'');
  findings.set('Oil',{result:'good'});
  assert.equal(check(1,draft),'');
});
