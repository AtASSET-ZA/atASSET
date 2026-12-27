import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('owner and shared registers have filters without the retired Summary flow', () => {
  const owner = read('app/asset-register/asset-register-client.tsx');
  const shared = read('components/asset-register/SharedRegisterWorkspace.tsx');
  for (const source of [owner, shared]) {
    assert.match(source, /action="filters"/);
    assert.doesNotMatch(source, /action="summary"|SummaryDialog|\bPartnerSummary|openSummaryModal|SummaryJump|setDialog\('summary'\)|OwnerSummaryRecord/);
  }
  assert.match(owner, /action="download"[\s\S]*?setScopeAction\('download'\)/);
  assert.match(owner, /<RegisterScope[\s\S]*?onSelect=\{chooseRegisterScope\}/);
  assert.match(owner, /function chooseRegisterScope[\s\S]*?setRegisterSelection\(selection\)[\s\S]*?if \(desktopAccess\) openExportModal\(\);\s*else setAudiencePickerOpen\(true\)/);
  assert.match(owner, /downloadTriggerRef.current\?\.focus/);
  assert.match(owner, /openExportModal\(audience\)/);
  assert.doesNotMatch(read('components/AssetPaperworkFields.tsx'), /onReturnToSummary|Back to summary/);
  assert.doesNotMatch(read('components/asset-register/SharedAssetCards.tsx'), /SummaryJump/);
});

test('register downloads retain all six recipient options', () => {
  const picker = read('components/RegisterAudienceReport.tsx');
  assert.doesNotMatch(picker, /summarise|SummaryDialog|\bPartnerSummary/);
  for (const name of ['Owner','Insurer','Financier','Accountant','Dealer','Licence renewal partner']) {
    assert.ok(picker.includes("id: '" + name + "'"));
  }
});
