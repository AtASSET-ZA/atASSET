import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const client = readFileSync(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8');

test('the register VAT selector updates the total and every asset card', () => {
  assert.match(
    client,
    /function handleRegisterValueVatModeChange\(nextMode: 'excluded' \| 'included'\) \{\s*setRegisterValueVatMode\(nextMode\);\s*setReplacementValueVatMode\(nextMode\);\s*setAssetValueVatModes\(\{\}\);/,
  );
  assert.match(client, /assetValueVatModes\[asset\.id\] \?\? registerValueVatMode/);
  assert.match(client, /summaryValueInclVat\(Number\(asset\.value \|\| 0\)\)/);
  assert.equal((client.match(/disposedMode \? 'excluded' : 'included'/g) ?? []).length, 2);
  assert.equal((client.match(/onChange=\{included => handleRegisterValueVatModeChange\(included \? 'included' : 'excluded'\)\}/g) ?? []).length,2);
});

test('asset quick actions retain the original side rail', () => {
  assert.match(client, /<article[\s\S]*?styles\.assetSideActions[\s\S]*?aria-label=\{`Actions for/);
  assert.doesNotMatch(client, /styles\.sharedCardFooter/);
  assert.match(styles, /\.assetSideActions \{[\s\S]*?left: calc\(0rem - clamp/);
});

test('asset and umbrella prices retain independent VAT controls', () => {
  assert.match(client, /<CardVatToggle included=\{assetValueVatMode === 'included'\}/);
  assert.doesNotMatch(client, /<AssetPriceSwitch/);
  const groupCard = readFileSync(new URL('../components/asset-register/RegisterGroupCard.tsx', import.meta.url), 'utf8');
  assert.match(client, /vatIncluded=\{groupValueVatMode === 'included'\} onToggleVat=\{\(\) => handleAssetGroupValueVatToggle\(group.id\)\}/);
  assert.match(groupCard, /<CardVatToggle included=\{vatIncluded\} onToggle=\{onToggleVat\}/);
  assert.match(client, /assetGroupValueVatModes\[group.id\] \?\? registerValueVatMode/);
  assert.match(client, /setAssetGroupValueVatModes\(\{\}\)/);
  const toggle = readFileSync(new URL('../components/CardVatToggle.tsx', import.meta.url),'utf8');
  assert.match(toggle, /aria-pressed=\{included\}/);
  assert.match(toggle, /included \? '‹' : '›'/);
});

test('the Register value selector continues to match Replacement value', () => {
  assert.doesNotMatch(client, /Show all asset values as/);
  assert.match(client, /<PricingVatToggle label="VAT display for all asset values"/);
  assert.match(client, /<PricingVatToggle label="Replacement value VAT display"/);
});
