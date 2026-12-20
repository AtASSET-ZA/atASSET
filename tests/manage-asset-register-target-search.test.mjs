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
  assert.match(client, /onClick=\{\(\) => void handleConfirmRemoveRegister\(\)\}[\s\S]*?deleteCandidateRegister\.assetCount > 0 &&\s*!deleteTargetRegisterId/);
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
