import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authorizePublicQrScanAccess } from '../../../../../../lib/scan-auth';
import { saveScanAssetEvent } from '../../../../../../lib/scan-assets';
import { requireBusinessOrigin } from '../../../../../../lib/business-network-api';
import { limitBusinessAction } from '../../../../../../lib/business-network';
import { getDesktopScope } from '../../../../../../lib/desktop-workspace';
import { lockTeamScope, auditTeam } from '../../../../../../lib/team-access';
import { ensureAccountDocumentTables, insertAccountDocument, removeUnusedAccountDocumentUpload } from '../../../../../../lib/account-documents';
import { createAssetRegisterUpload, deleteUnreferencedAssetRegisterUploads, MAX_DOCUMENT_VAULT_UPLOAD_BYTES } from '../../../../../../lib/asset-register-uploads';

export const runtime = 'nodejs';

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

async function matchesType(file: File) {
  const bytes = Buffer.from(await file.slice(0, 12).arrayBuffer());
  switch (file.type) {
    case 'application/pdf': return /\.pdf$/i.test(file.name) && bytes.toString('latin1').startsWith('%PDF-');
    case 'image/png': return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
    case 'image/jpeg': return bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
    case 'image/webp': return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8) === 'WEBP';
    default: return false;
  }
}

// Only accept new bytes. No client-supplied owner, asset, upload ID or URL.
export async function POST(request: NextRequest, { params }: { params: { publicAssetCode: string } }) {
  try { requireBusinessOrigin(request); } catch { return fail('Open the scan on atASSET.', 403); }
  const access = await authorizePublicQrScanAccess(request, params.publicAssetCode);
  if (!access.ok) return fail(access.error, access.status);
  const { ownerUserId, asset, permissions } = access;
  if (permissions && !permissions.updateLocation) return fail('Location updates are disabled.', 403);
  const team = permissions ? await getDesktopScope() : null;
  if (permissions && team?.grant.ownerId !== ownerUserId) return fail('Reopen the scan.', 403);
  try { await limitBusinessAction('scan-files:' + asset.id, 30); }
  catch { return fail('Please wait before uploading again.', 429); }
  if (Number(request.headers.get('content-length')) > MAX_DOCUMENT_VAULT_UPLOAD_BYTES + 65536) return fail('Select up to 25 MB per upload.', 413);
  const form = await request.formData().catch(() => null);
  if (!form) return fail('Invalid file upload.');
  const files = form.getAll('files').filter((value): value is File => typeof value !== 'string');
  if (!files.length || files.length > 12 || files.reduce((n, f) => n + f.size, 0) > MAX_DOCUMENT_VAULT_UPLOAD_BYTES) return fail('Choose 1–12 files, up to 25 MB total.');
  const problem = form.get('problem');
  if (problem !== null) {
    if (typeof problem !== 'string' || !problem.trim() || problem.length > 1600) return fail('Enter a problem description of up to 1 600 characters.');
    if (permissions && !permissions.recordMaintenance) return fail('Problem reporting is disabled.', 403);
    if (files.some(file => !file.type.startsWith('image/'))) return fail('Only photos can be attached to a report.');
  }
  const requestId = String(form.get('requestId') || '');
  if (!/^[a-z0-9-]{16,80}$/i.test(requestId)) return fail('Invalid upload request.');
  const operatorName = (access.accountName || String(form.get('operatorName') || '')).trim().slice(0, 80);
  if (access.accessMode === 'scan_pin' && operatorName.length < 2) return fail('Enter your name.');
  const coordinate = (name: string) => Number(String(form.get(name) || '').trim() || 'NaN');
  const latitude = coordinate('latitude'), longitude = coordinate('longitude');
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return fail('Allow GPS access before saving.');
  const accuracy = coordinate('accuracy');
  for (const file of files) {
    if (permissions && !(file.type === 'application/pdf' ? permissions.uploadDocuments : permissions.uploadPhotos)) return fail('This file type is not enabled for your account.', 403);
    if (!file.size || !(await matchesType(file))) return fail('Choose valid JPG, PNG, WebP or PDF files.');
  }

  const photos: string[] = [];
  const docs: Awaited<ReturnType<typeof createAssetRegisterUpload>>[] = [];
  let linked = false;
  try {
    if (files.some(f => f.type === 'application/pdf')) await ensureAccountDocumentTables();
    for (const file of files) {
      const pdf = file.type === 'application/pdf';
      const upload = await createAssetRegisterUpload({ userId: ownerUserId, file, category: pdf ? 'account-document' : 'scan-photo' });
      if (pdf) docs.push(upload);
      else photos.push(upload.url);
    }
    const actions = (['uploadPhotos', 'uploadDocuments', 'updateLocation', 'recordMaintenance'] as const)
      .filter(key => key === 'uploadPhotos' ? photos.length : key === 'uploadDocuments' ? docs.length : key === 'recordMaintenance' ? Boolean(problem) : true);
    let inserted = false;
    await saveScanAssetEvent({
      publicAssetCode: params.publicAssetCode, assetId: asset.id, ownerUserId,
      actorType: access.accessMode === 'website_account' ? 'owner_session' : access.accessMode,
      operatorName, latitude, longitude, gpsAccuracyMeters: Number.isFinite(accuracy) ? accuracy : null,
      locationText: 'GPS ' + latitude.toFixed(6) + ', ' + longitude.toFixed(6),
      photoUrls: photos, clientEventId: (problem ? 'qr-problem:' : 'qr-files:') + requestId,
      note: problem ? 'Notes/Problems: ' + problem.trim() : docs.length ? 'PDF documents uploaded: ' + docs.length : null,
    }, {
      before: async client => {
        if (team) for (const key of actions) await lockTeamScope(client, team, asset.id, key);
      },
      after: async client => {
        for (const doc of docs) await insertAccountDocument(client, ownerUserId, randomUUID(), {
          assetIds: [asset.id], documentType: 'other', notes: 'Uploaded via asset QR by ' + operatorName,
          uploadId: doc.id, fileName: doc.fileName, contentType: doc.contentType, byteSize: doc.byteSize,
        });
        if (team) for (const key of actions) await auditTeam(client, team.actor, team.grant, key, asset.id);
        inserted = true;
      },
    });
    linked = inserted;
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'SCAN_PHOTO_CAPACITY') return fail('This asset has too few free photo slots. Remove some selected photos or contact the owner.');
    return fail('Could not save files. Check your access and retry.', 500);
  } finally {
    // A retried event may already be committed. Discard only unused new uploads.
    if (!linked) await Promise.allSettled([
      ...docs.map(doc => removeUnusedAccountDocumentUpload(ownerUserId, doc.id)),
      deleteUnreferencedAssetRegisterUploads({ userId: ownerUserId, uploadIds: photos }),
    ]);
  }
}
