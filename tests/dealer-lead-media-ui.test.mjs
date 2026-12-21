import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
function read(repoPath) {
  const actual = path.join(root, repoPath);
  const fallback = path.join(root, 'validation', repoPath);
  return fs.readFileSync(fs.existsSync(actual) ? actual : fallback, 'utf8');
}

test('dealer lead management exposes QR and Photos in both dealer surfaces', () => {
  const leads = read('app/leads/leads-client.tsx');
  const dealerPage = read('app/dealer/leads/page.tsx');

  assert.match(leads, /isDealerLeadsMode = Boolean\(dealerAppMode \|\| dealerWorkspaceMode\)/);
  assert.match(leads, /<strong>QR code<\/strong>/);
  assert.match(leads, /<strong>Photos<\/strong>/);
  assert.match(leads, /openLeadQrModal\(managedLead\)/);
  assert.match(leads, /setContribution\(\{lead:managedLead,kind:'photos'\}\)/);
  assert.match(dealerPage, /<DealerLeadsClient/);
  assert.match(read('app/dealer/leads/dealer-leads-client.tsx'), /<LeadsClient[\s\S]*dealerAppMode/);
});

test('dealer QR reuses the owner QR experience and partner-scoped renderer', () => {
  const leads = read('app/leads/leads-client.tsx');
  const qrRoute = read('app/api/asset-register/qr/route.ts');

  const dialog = read('components/AssetQrDialog.tsx');
  assert.match(leads, /<AssetQrDialog\s+titleId="lead-asset-qr-title"/);
  assert.match(read('app/asset-register/asset-register-client.tsx'), /<AssetQrDialog\s+titleId="asset-qr-title"/);
  assert.match(read('app/fuel/fuel-client.tsx'), /<AssetQrDialog\s+titleId="fuel-qr-title"/);
  assert.match(dialog, /<QrCodePreview branded/);
  assert.match(dialog, /Scan to access this asset\. General or asset PIN required\./);
  assert.match(dialog, /Scan to access this tank\. Fuel PIN required\./);
  assert.match(dialog, /Print QR label[\s\S]*Download QR[\s\S]*Copy scan link/);
  assert.match(qrRoute, /getServerSession\(\{[^}]*allowDealerApp: true/);
  assert.match(qrRoute, /getAssetLeadForPartner/);
  assert.match(qrRoute, /lead\.assetRegisterItemId !== assetId/);
  assert.match(qrRoute, /getAssetRegisterItemById\(assetOwnerUserId, assetId\)/);
});

test('photo upload validates images and writes to the owner asset plus lead snapshot', () => {
  const picker = read('components/leads/SharedAssetContributionDialog.tsx');
  const route = read('app/api/asset-leads/[leadId]/media/route.ts');
  const api = read('lib/shared-asset-contributions-api.ts');
  const photos = read('lib/shared-asset-contributions.ts');

  assert.match(picker, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(picker, /form\.append\('files',file\)/);
  assert.match(route, /saveSharedContribution\(request,context.params,'photos'\)/);
  assert.match(api, /await addSharedPhotos\(target,files/);
  assert.match(photos, /getAssetLeadForPartner\(\{dealerUserId:user.id,leadId:target.leadId\}/);
  assert.match(photos, /contributionScope\(target,'addPhotos'\)/);
  assert.match(photos, /current.photos.length \+ files.length > 12/);
  assert.match(photos, /ALLOWED_ASSET_REGISTER_IMAGE_TYPES.has\(file.type\)/);
  assert.match(photos, /file.size > MAX_ASSET_REGISTER_UPLOAD_BYTES/);
  assert.match(photos, /createAssetRegisterUpload\(\{userId:scope.ownerId/);
  assert.match(photos, /appendSharedAssetPhotos\(client,scope.ownerId,scope.assetId/);
  assert.match(photos, /UPDATE asset_leads SET asset_snapshot_json=jsonb_set\(.*'\{photos\}'.*WHERE owner_user_id=\$1 AND asset_register_item_id=\$2/);
});
