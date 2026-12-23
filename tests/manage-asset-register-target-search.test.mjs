import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const client = read("../app/asset-registers/asset-registers-client.tsx");
const picker = read("../components/asset-register/AddAssetRegisterPicker.tsx");

test("manage and delete offer the standard searchable register picker", () => {
  assert.match(client, /<AddAssetRegisterPicker[\s\S]*?deleteCandidateRegister \? deleteMoveTargets : moveRegisterOptions/);
  assert.match(client, /register\.id !== deleteCandidateRegister\.id/);
  assert.match(client, /selectedAssets\.some\(\(asset\) => asset\.registerId !== register\.id\)/);
  assert.match(client, /searchText: registerExportSearchText\(register\)/);
  assert.match(picker, /type="search"/);
  assert.match(picker, /pageOptions=valuationFlow \? visible\.slice\(currentPage\*pageSize,\(currentPage\+1\)\*pageSize\) : visible/);
  assert.match(picker, /pageOptions\.map\(option=><RegisterPickerRow/);
  assert.match(client, /onCreate=\{createRegister\}/);
});

test("choosing a delete destination returns to confirmation before deleting", () => {
  const onSelect = client.slice(client.indexOf("onSelect={(id) =>", client.indexOf("<AddAssetRegisterPicker")), client.indexOf("{isQrModalOpen && managedRegister ?"));
  assert.match(onSelect, /if \(deleteCandidateRegister\) \{\s*setDeleteTargetRegisterId\(id\);\s*closeMoveDialog\(\);/);
  assert.doesNotMatch(onSelect, /handleConfirmRemoveRegister|method: "DELETE"/);
  assert.match(onSelect, /setDeleteStep\("move"\)/);
  assert.match(client, /isFinalDelete && confirmation === "DELETE" && !removingRegisterId/);
  assert.match(client, /deleteStep !== "move" \|\| Boolean\(deleteDestination\)/);
  assert.match(client, /onClick=\{\(\) => void handleConfirmRemoveRegister\(\)\} disabled=\{!canDelete\}/);
  assert.match(client, /setDeleteStep\(deleteCount \? "choice" : "empty"\)/);
  assert.match(client, /colour="red"[^]*?label="Dispose assets"[^]*?setDeleteStep\("dispose"\)/);
  assert.match(client, /selectedAssets\.filter\(\(asset\) => asset\.registerId !== targetRegisterId\)/);
});

test("each QR download starts with an explicit label size choice", () => {
  assert.match(client, /async function openQrModal\(\)[\s\S]*?setQrLayout\(null\)/);
  const modal = client.slice(client.indexOf("{isQrModalOpen && managedRegister ?"), client.indexOf("{managedRegister && isEditDetailsModalOpen ?"));
  const [sizes, assets] = modal.split(/\) : \(\s*<>/);
  assert.match(sizes, /Which label size would you like to print\?[\s\S]*?\{!qrLayout \? \(/);
  assert.match(sizes, /colour="green"[\s\S]*?setQrLayout\("small-qr-25mm"\)/);
  assert.match(sizes, /colour="blue"[\s\S]*?setQrLayout\("full-labels-10-per-page"\)/);
  assert.doesNotMatch(sizes, /qrAssetToolbar|generateQrLabelsPdf/);
  assert.match(assets, /qrAssetToolbar[\s\S]*?qrAssetList/);
  assert.match(modal, /setQrLayout\(null\)[\s\S]*?Back/);
  assert.match(modal, /\{qrLayout && \(\s*<button[^>]*?data-asset-choice-action="primary"/);
  assert.match(client, /disabled=\{!qrLayout \|\| isLoadingQrAssets \|\| isGeneratingQrPdf \|\| !selectedQrAssetIds\.length\}/);
});

test("Next offers disposal only for a single asset and preserves the bulk move path", () => {

  assert.match(client, /onClick=\{continueWithSelection\}>\s*Next/);
  assert.match(client, /const singleAsset = selectedAssetIds.size === 1 && selectedAssets.length === 1/);
  assert.match(client, /if \(singleAsset\) setChoosingAssetAction\(true\);\s*else setIsChoosingDestination\(true\)/);
  assert.match(client, /if \(!singleAsset\?\.registerId \|\| !showAssetActions\) return;/);
  assert.match(client, /buildOpenHref\(singleAsset.registerId, registerBaseHref\)[\s\S]*?action=dispose&assetId=.*encodeURIComponent\(singleAsset.id\)/);
  const register = read("../app/asset-register/asset-register-client.tsx");
  assert.match(register, /focusAction === 'dispose' && canUseOwnerOnlyAssetActions && !disposedMode && !busyDeleteId\) \{\s*handleDeleteFromDialog\(matchingAsset\)/);
});

test("Manage separates Cost Ledger choices from asset selection", () => {
  const menu = client.slice(client.indexOf("{managedRegister && showManagePanel && !showMoveList"), client.indexOf("{managedRegister && showManagePanel && showMoveList"));
  assert.match(menu, /capture.cards/);
  assert.deepEqual([...menu.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match => match[1]),
    ["Edit register", "Download", "QR Codes", "Move assets"]);
  assert.match(menu, /setShowMoveList\(true\)/);
  assert.doesNotMatch(menu, /Search assets/);
  assert.match(client, /onClick=\{returnToManageMenu\}>Back/);
});

test("delete steps use standard register footer sizing", () => {
  const deletion = client.slice(client.indexOf('aria-labelledby="delete-register-title"'));
  assert.match(deletion, /className=\{styles.modalFooter\}/);
  assert.doesNotMatch(deletion, /data-asset-choice-footer/);
});
