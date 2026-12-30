const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const load = require('./helpers/load-ts.cjs');
const {completionEdit,validatedCorrection} = load('lib/maintenance-correction.ts');
const {categories,selectedWork} = load('lib/maintenance-selection.ts');
const {workSummary, workKind, cardWork, cardTarget, cardUnits} = load('lib/maintenance-display.ts');
const original = {
  completedAtIso:'2026-11-05T23:30:00Z', completedUsage:15, assetUsageMetric:'hours',
  completedBy:'Chris · Dealer or Supplier entry by Workshop',
  completedNotes:'Repaired\nWork done: Replace seal\nCompany: Workshop\nMechanic: Chris\nProblem found — Tyres — Tear',
};
const edit = completionEdit(original);
const fix = (patch,record=original)=>validatedCorrection(record,{...edit,...patch},'2026-12-30');

test('Corrections retain local dates, attribution, findings and original precision',()=>{
  assert.equal(edit.date,'2026-11-06');
  assert.equal(edit.technician,'Chris');
  const next=fix({technician:'Sam',summary:'Seal replaced',usage:'0'});
  assert.equal(next.date,original.completedAtIso);
  assert.equal(next.usage,0);
  assert.equal(next.completedBy,'Sam · Dealer or Supplier entry by Workshop');
  assert.match(next.notes,/Mechanic: Sam/);
  assert.match(next.notes,/Problem found — Tyres — Tear/);
  assert.match(next.notes,/Work done: Replace seal/);
  assert.equal(workSummary({completedNotes:next.notes}),'Seal replaced');
  assert.equal(workKind({status:'done',completedNotes:next.notes,maintenanceType:'service'}),'repair');
});
test('A scan correction cannot rewrite its date or meter',()=>{
  const scan={...original,capturedViaScan:true};
  assert.throws(()=>fix({usage:'27'},scan));
  assert.throws(()=>fix({date:'2026-11-07'},scan));
  assert.equal(fix({note:'Fixed'},scan).usage,15);
});
test('Reject invalid, future, excessive and multiline corrections',()=>{
  for(const value of [{date:'2026-02-29'},{date:'2027-01-01'},{usage:'-1'},{usage:'NaN'},{usage:null},{note:'A\nServiced'},{summary:'a'.repeat(181)},{workshop:''}])
    assert.throws(()=>fix(value));
  assert.throws(()=>fix({usage:'101'},{...original,assetUsageMetric:'percentage'}));
  assert.equal(fix({usage:''}).usage,null);
});
test('The three work types keep custom task wording and a separate repair flag',()=>{
  const items=[{id:'a',label:'Fasteners'},{id:'b',label:'Hose no. 2'}];
  assert.deepEqual(Object.keys(categories).sort(),['checked','repaired','serviced']);
  for(const mode of Object.keys(categories)) {
    const work=selectedWork({mode,items});
    assert.equal(work.maintenanceType,mode==='checked'?'checkup':'service');
    assert.equal(work.problemRepair,mode==='repaired');
    assert.equal(work.notes,'Fasteners\nHose no. 2');
  }
});
test('The owner and workshop flows keep completion, repair, checklist and schedule paths distinct',()=>{
  const read=path=>readFileSync(path,'utf8');
  const repo=read('lib/asset-maintenance.ts');
  const changes=repo.slice(repo.indexOf('export async function changeCompletedMaintenance'),repo.indexOf('async function getActiveRecurringChild'));
  assert.match(changes,/change.revision !== previous.updatedAtIso/);
  assert.match(changes,/hidden_from_maintenance=true/);
  assert.match(changes,/completion_edits=coalesce/);
  assert.match(changes,/and status = 'upcoming'/);
  assert.doesNotMatch(changes,/delete from|set linked_cost_id|set maintenance_work/i);
  for(const path of ['lib/asset-maintenance.ts','lib/dealer-maintenance-tracker.ts']) {
    assert.match(read(path),/linked_problem_id IS NULL AND NOT is_repair/i);
  }
  for(const path of ['app/maintenance/maintenance-client.tsx','components/DealerMaintenanceTrackerClient.tsx']) {
    assert.match(read(path),/onRepair=/);
    assert.match(read(path),/initialTasks=/);
  }
  assert.doesNotMatch(read('components/DesktopServiceModal.tsx'),/updateFinding\(label, \{result:'good'/);
});

test('Card targets distinguish scheduled readings, dates and shared limits', () => {
  const job = {triggerType:'usage', dueUsage:3250, dueDate:null};
  assert.deepEqual(cardTarget(job, '3 250 machine hours', 'Every 250 machine hours'), {
    value:'Due at 3 250 hours', caption:'Every 250 hours',
  });
  assert.equal(cardUnits('1 machine hour remaining'), '1 hour remaining');
  assert.equal(cardUnits('2 166 machine hours overdue'), '2 166 hours overdue');
  assert.equal(cardTarget(job, '3 250 km', '').value, 'Due at 3 250 km');
  assert.equal(cardTarget(job, '80%', '').value, 'Due at 80%');
  const both = {...job, dueDate:'2027-01-10', calendarLimit:{months:6}};
  assert.deepEqual(cardTarget(both, '3 250 machine hours or 10 January 2027', ''), {
    value:'Due at 3 250 hours or 10 January 2027', caption:'Whichever comes first',
  });
  assert.equal(cardTarget({...both, dueUsage:null}, '10 January 2027', '').value, 'Due on 10 January 2027');
  assert.equal(cardTarget({...job, dueUsage:null}, 'Usage not shared', '').value, 'Usage not shared');
  assert.deepEqual(cardTarget({triggerType:'date',dueDate:both.dueDate}, '10 January 2027', 'Every month'),
    { value:'Due on 10 January 2027', caption:'Every month' });
});

test('Card work keeps the type separate from the completion summary', () => {
  const job = {status:'done', maintenanceType:'service', completedNotes:'Repaired\nRepair details: Bracket tightened'};
  assert.deepEqual(cardWork(job), {label:'Repair', summary:'Bracket tightened'});
  assert.deepEqual(cardWork({...job,status:'upcoming'}), {label:'Service', summary:''});
  assert.deepEqual(cardWork({...job,maintenanceType:'checkup',completedNotes:'Checked'}), {label:'Checkup', summary:''});
});
