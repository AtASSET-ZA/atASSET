const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function loadFunction(file, start, end, dependencies) {
  const source = fs.readFileSync(file, 'utf8');
  const code = ts.transpileModule(source.slice(source.indexOf(start), source.indexOf(end)), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(dependencies), `${code}; return ${start.match(/function (\w+)/)[1]};`)(...Object.values(dependencies));
}

for (const choice of [true, false, undefined]) {
  test(`quick completion preserves repeat choice ${choice}`, async () => {
    let saved;
    const save = loadFunction('app/api/maintenance/[maintenanceId]/complete/route.ts', 'async function saveCompletedMaintenance(', 'function parseType(', {
      getAssetMaintenanceRecordById: async () => ({ status: 'upcoming', assetId: 'asset', maintenanceType: 'service' }),
      unknownMaintenanceCompletionNote: () => 'Details not supplied',
      completeAssetMaintenanceRecord: async (owner, id, input, guard) => { saved = { owner, id, input, guard }; return saved; },
    });
    await save('owner', 'record', { quickComplete: true, confirmedComplete: true, continueSchedule: choice }, 'Owner');
    assert.equal(saved.input.continueSchedule, choice);
    assert.equal(saved.owner, 'owner');
    assert.equal(saved.guard.allowUnknownDetails, true);
    await assert.rejects(save('owner', 'record', { quickComplete: true, continueSchedule: choice }, 'Owner'), /COMPLETION_CONFIRMATION_REQUIRED/);
  });
}

test('cancelled records are a separate report group, never scheduled work', () => {
  const group = loadFunction('lib/asset-maintenance-report.ts', 'function groupRecords(', 'function recordTitle(', {});
  const cancelled = { id: 'cancelled', status: 'cancelled', computedStatus: 'cancelled' };
  const groups = group([cancelled, { id: 'open', status: 'upcoming', computedStatus: 'upcoming' }]);
  assert.deepEqual(groups.find(g => g.key === 'cancelled').records, [cancelled]);
  assert.deepEqual(groups.find(g => g.key === 'scheduled').records.map(r => r.id), ['open']);
});

test('quick completion resets the positive switch and submits its value directly', () => {
  const client = fs.readFileSync('app/maintenance/maintenance-client.tsx', 'utf8');
  assert.match(client, /function openQuickClear[^}]*setScheduleNext\(true\)/);
  assert.match(client, /role="switch" checked=\{scheduleNext\}.*setScheduleNext\(event.target.checked\)/);
  assert.match(client, /quickComplete: true,\s+continueSchedule: scheduleNext/);
  assert.match(client, /recordPendingQuickClear.recurringEnabled && <label/);
  assert.match(client, /Last confirmed reading[\s\S]*?formatUsage\(recordPendingQuickClear.currentUsage/);
});

test('usage previews compare the target, current reading and reminder without rounding drift', () => {
  const source = fs.readFileSync('app/maintenance/usage-preview.ts', 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const preview = new Function('exports', outputText + ';return exports.usagePreview;')({});
  assert.deepEqual(preview(2850, 2802, '100'), { remaining: 48, reminder: 2750 });
  assert.deepEqual(preview(2850, 2802, '25'), { remaining: 48, reminder: 2825 });
  assert.deepEqual(preview(20000, 20005, '0'), { remaining: -5, reminder: 20000 });
  assert.deepEqual(preview(51.1, 51, '0.05'), { remaining: 0.1, reminder: 51.05 });
  assert.deepEqual(preview(50, null, ''), { remaining: null, reminder: null });
  assert.deepEqual(preview(0, 0, '0'), { remaining: 0, reminder: 0 });
  assert.equal(preview(null, 30, '10'), null);
  assert.equal(preview(-5, 30, '10'), null);
});

test('repeat preview starts at the completion reading and handles missing readings and date schedules', () => {
  const {nextMaintenancePreview} = require('./helpers/load-ts.cjs')('lib/maintenance-units.ts');
  const summary = (record, quickReading='', canUpdate=true) => {
    const desktop={can:()=>canUpdate};
    const client='app/maintenance/maintenance-client.tsx';
    const quickReadingError=loadFunction(client,'function quickReadingError(', 'function quickPreview(', {quickReading,scheduleNext:true,desktop});
    return loadFunction(
      client, 'function quickPreview(', 'async function quickCompleteMaintenance(',
      {quickReading, quickReadingError, desktop, nextMaintenancePreview, todayInputDate:()=> '2026-12-27', typeLabel:s=>s}
    )(record);
  };
  for (const maintenanceType of ['service','checkup']) {
    const record = {maintenanceType,triggerType:'usage',currentUsage:2802,dueUsage:2850,recurringEnabled:true,recurringIntervalValue:250,recurringIntervalUnit:'hours',usageMetric:'hours'};
    assert.equal(summary(record), `Next ${maintenanceType} due at 3\u00a0052 machine hours.`);
    assert.equal(summary({...record,currentUsage:0}), `Next ${maintenanceType} due at 250 machine hours.`);
    assert.match(summary({...record,currentUsage:null}), /Confirm/);
    const stale={...record,readingWarning:'Unknown date'};
    assert.match(summary(stale),/Confirm/);
    assert.match(summary(stale,'3260',false),/Confirm/);
    assert.match(summary(stale,'2700'),/Confirm/);
    assert.equal(summary(stale,'3260'), `Next ${maintenanceType} due at 3\u00a0510 machine hours.`);
    assert.equal(summary({...record,triggerType:'date',recurringIntervalValue:1,recurringIntervalUnit:'days'}), `Next ${maintenanceType} due on 28 December 2026.`);
  }
});

test('calendar alerts and renewal previews use calendar months with end-of-month clamping',()=>{
  const {addDateInterval,nextMaintenancePreview}=require('./helpers/load-ts.cjs')('lib/maintenance-units.ts');
  assert.equal(addDateInterval('2028-03-31',-1,'months'),'2028-02-29');
  assert.equal(addDateInterval('2027-03-31',-1,'months'),'2027-02-28');
  assert.equal(addDateInterval('2027-01-02',-2,'weeks'),'2026-12-19');
  const job={triggerType:'usage',usageMetric:'hours',calendarLimit:{months:12},recurringIntervalValue:250,recurringIntervalUnit:'hours'};
  assert.equal(nextMaintenancePreview(job,'2024-02-29',110),'Next due at 360 machine hours or on 28 February 2025, whichever comes first.');
  assert.match(nextMaintenancePreview(job,'2024-02-29',null),/Confirm/);
  assert.equal(nextMaintenancePreview({triggerType:'date',dueDate:'2027-01-31',recurringIntervalValue:1,recurringIntervalUnit:'months'},'2027-01-10',null),'Next due on 28 February 2027.');
});
