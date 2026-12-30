const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {scheduleSlides} = load('app/maintenance/schedule-steps.ts');
const {selectionIds, exactRecords, filterRecordsByPeriod, filterMaintenanceWork} = load('lib/maintenance-export.ts');

test('An owner doing the work skips staff, contact and PIN screens', () => {
  const self = {manager:'team', email:'owner'};
  assert.deepEqual(scheduleSlides(false, self), ['Due','Reminder','Repeat','Manager','Email reminder','Notes']);
  const staff = scheduleSlides(false, {...self, email:'off'}, true, false, true);
  assert.deepEqual(staff.slice(3), ['Manager','Assign to','Email reminder','Notes']);
  assert.deepEqual(scheduleSlides(true, self).slice(3), ['Assignment','Notes']);
});

test('The contact route controls business lookup and temporary PIN steps', () => {
  const emailOnly = {manager:'workshop',email:'custom'};
  const registered = {manager:'dealer',email:'dealer'};
  assert.deepEqual(scheduleSlides(false,emailOnly).slice(3),
    ['Manager','Contact method','Email reminder','Notes']);
  assert.deepEqual(scheduleSlides(false,registered,true,true).slice(3),
    ['Manager','Contact method','Dealer','Email reminder','Your temporary PIN','Notes']);
  assert.deepEqual(scheduleSlides(false,registered).slice(3),
    ['Manager','Contact method','Dealer','Email reminder','Notes']);
  assert.deepEqual(scheduleSlides(false,emailOnly,true,true).slice(-3),
    ['Email reminder','Your temporary PIN','Notes']);
  assert.ok(!scheduleSlides(false,registered,false,true).includes('Your temporary PIN'));
});

test('Filtered downloads cannot silently include extra, missing or duplicate records', () => {
  for (const raw of [null,'','{}','not json','[]','[""]','[null]','[1]','["  "]']) assert.equal(selectionIds(raw),null);
  const ids = selectionIds('["b","b"]');
  const a={id:'a'}, b={id:'b'};
  assert.deepEqual(exactRecords([a,b],ids), [b]);
  assert.equal(exactRecords([a],ids), null);
  assert.equal(exactRecords([b,b],ids), null);
});

test('Date filters use local completion or due dates and distinguish legacy repairs from services', () => {
  const repair = {id:'repair',status:'done',maintenanceType:'service',completedNotes:'Repaired\nTyre',completedAtIso:'2026-12-31T22:30:00Z'};
  const check = {id:'check',status:'upcoming',maintenanceType:'checkup',dueDate:'2026-12-31'};
  const service = {...repair,id:'service',completedNotes:'Serviced',completedAtIso:'2026-12-31T21:59:00Z'};
  const rows=[repair,check,service];
  assert.deepEqual(filterRecordsByPeriod(rows,2027,1),[repair]);
  assert.deepEqual(filterRecordsByPeriod(rows,2026,12),[check,service]);
  assert.deepEqual(filterMaintenanceWork(rows,'service'),[service]);
  assert.deepEqual(filterMaintenanceWork(rows,'repair'),[repair]);
  assert.deepEqual(filterMaintenanceWork(rows,'checkup'),[check]);
});

const grant = {assetId:'test',assetTitle:'TEST',ownerName:'Test Owner',ownerUserId:'owner',
  permissions:{canViewMaintenanceReports:true}};
const viewer = {id:'workshop'};
function workshop(direct,shared=[],rows=[]) {
  return load('lib/workshop-maintenance-export.ts',{
    './dealer-maintenance-tracker':{listDealerTrackedAssets:async id=>{assert.equal(id,viewer.id);return direct;}},
    './shared-maintenance-tracking':{includeSharedSchedules:async (actor,assets)=>{
      assert.equal(actor,viewer);
      return [...assets,...shared];
    }},
    './asset-maintenance':{listAssetMaintenanceData:async owner=>{
      assert.equal(owner,grant.ownerUserId);
      return {records:rows};
    }},
  }).workshopExport;
}
test('Dealer or supplier reports require live report permission on every requested asset', async () => {
  const ids = new Set(['test']);
  assert.equal(await workshop([])(viewer,ids,'all'),null);
  assert.equal(await workshop([grant])(viewer,new Set(['test','revoked']),'all'),null);
  assert.equal(await workshop([{...grant,permissions:{canCreateMaintenanceSchedules:true}}])(viewer,ids,'all'),null);
  const partsOnly = {...grant,sharedLink:{selection:{view:['parts']}}};
  assert.equal(await workshop([],[partsOnly])(viewer,ids,'all'),null);
});

test('A maintenance-only share hides readings, parts and private owner data in report rows', async () => {
  const row = {id:'a',assetId:'test',triggerType:'usage',status:'upcoming',dueUsage:230,assetUsageReading:200,
    sourcePhotoUrls:['test.jpg'],reportLinkDetails:'private',assetValue:900,sourceLatitude:10,completedNotes:'Service\nOil — Parts: Filter'};
  const limited={...grant,sharedLink:{selection:{view:['maintenance']}}};
  const result=await workshop([],[limited],[row,{...row,id:'b',assetId:'excluded'}])(viewer,new Set(['test']),'all');
  assert.equal(result.records.length,1);
  const [record]=result.records;
  assert.equal(record.assetTitle,'TEST');
  assert.equal(record.assetValue,0);
  assert.equal(record.assetUsageReading,null);
  assert.equal(record.dueUsage,null);
  assert.equal(record.reportLinkDetails,undefined);
  assert.equal(record.sourceLatitude,null);
  assert.deepEqual(record.sourcePhotoUrls,[]);
  assert.equal(record.completedNotes,'Service');
  assert.equal(row.dueUsage,230);
});
