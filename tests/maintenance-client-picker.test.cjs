const { test } = require('node:test');
const assert = require('node:assert/strict');
const { maintenanceClients, pickerResults } = require('./helpers/load-ts.cjs')('lib/maintenance-client-picker.ts');

function asset(ownerUserId, serialNumber, permissions = { canAddMaintenance: true }) {
  return { ownerUserId, ownerName: 'Farm', assetTitle: 'Hilux', serialNumber, registrationNumber: 'CAW ' + serialNumber, permissions };
}

test('A single eligible client must still be selected before showing assets', () => {
  const reportOnly = asset('b', '5', { canViewMaintenanceReports: true });
  const clients = maintenanceClients([asset('a','1'), asset('a','2',{canCreateMaintenanceSchedules:true}), reportOnly]);
  assert.equal(clients.length, 1);
  const firstStep = pickerResults(clients, null, '');
  assert.equal(firstStep.client, undefined);
  assert.deepEqual(firstStep.visibleClients.map(item => item.id), ['a']);
  assert.deepEqual(firstStep.visibleAssets, []);
  assert.equal(pickerResults(clients, 'a', '').visibleAssets.length, 2);
  assert.deepEqual(maintenanceClients([reportOnly]), []);
});

test('Matching client names stay separate and search never crosses owners', () => {
  const clients = maintenanceClients([asset('a','1'), asset('b','2')]);
  assert.equal(pickerResults(clients, null, 'FARM').visibleClients.length, 2);
  assert.equal(pickerResults(clients, null, '').client, undefined);
  for (const query of [' hilux ', '1', 'caw 1']) {
    assert.deepEqual(pickerResults(clients, 'a', query).visibleAssets.map(a=>a.ownerUserId), ['a']);
  }
  assert.deepEqual(pickerResults(clients, 'a', '2').visibleAssets, []);
  assert.deepEqual(pickerResults(clients.slice(1), 'a', '').visibleAssets, []);
});
