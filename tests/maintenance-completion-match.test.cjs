const test = require('node:test');
const assert = require('node:assert/strict');
const { matchingSchedule } = require('./helpers/load-ts.cjs')('lib/maintenance-completion-match.ts');

const service = {id:'s', maintenanceType:'service', status:'upcoming'};
const checkup = {id:'c', maintenanceType:'checkup', status:'upcoming'};
const repair = {...service, id:'r', problemRepair:true};

test('recording work offers only the matching open schedule for the selected asset', () => {
  const history = [{...service, status:'done'}, {...checkup, status:'cancelled'}];
  const records = [...history, repair, service, checkup];
  assert.equal(matchingSchedule(records,'service'), service);
  assert.equal(matchingSchedule(records,'checkup'), checkup);
  assert.equal(matchingSchedule(history,'service'), undefined);
  assert.equal(matchingSchedule(history,'checkup'), undefined);
  assert.equal(matchingSchedule([service],'checkup'), undefined);
  assert.equal(matchingSchedule([], 'service'), undefined);
});

test('a repair and a regular service can never advance each other', () => {
  assert.equal(matchingSchedule([repair], 'service'), undefined);
  assert.equal(matchingSchedule([service,repair], 'service', true), undefined);
});
