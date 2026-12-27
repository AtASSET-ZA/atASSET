const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const {transferMessage} = load('lib/transfer-instructions.ts');
test('copied transfer message includes the complete identifier, code, local expiry and recipient instructions', () => {
  const receipt = {assetTitle:'Test tractor',assetIdentifierLabel:'Asset ID',assetIdentifier:'A'.repeat(32),
    expiresAtIso:'2027-01-25T23:30:00Z',transferCode:'TEST-0000-0000-0000', transferReason:'sold'};
  const message = transferMessage(receipt);
  assert.ok(message.includes('Test tractor'));
  assert.ok(message.includes('Asset ID: '+receipt.assetIdentifier));
  assert.ok(message.includes('Transfer code: '+receipt.transferCode+'\n'));
  assert.match(message,/26 January 2027/);
  assert.match(message,/Account → Claim or send an asset → Receive an asset/);
  const dealer = transferMessage({...receipt,transferReason:'traded_in',assetIdentifierLabel:'Serial / VIN',assetIdentifier:'AB 22'});
  assert.match(dealer,/Dealer or Supplier inventory/);
  assert.match(dealer,/Serial \/ VIN: AB 22/);
});
