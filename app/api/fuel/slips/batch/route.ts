import { NextResponse } from 'next/server';
import { resolveOwnerWorkspaceContext } from '../../../../../lib/owner-workspace-access';
import { teamWriteGuard } from '../../../../../lib/team-write-guard';
import { FuelDuplicateError, recordFuelSlipBatch, type SlipAttachment } from '../../../../../lib/fuel-ledger';
import { maxEntries } from '../../../../../lib/fuel-sheet';
import {
  createAssetRegisterUpload,
  deleteUnreferencedAssetRegisterUploads,
  ALLOWED_ASSET_REGISTER_IMAGE_TYPES,
} from '../../../../../lib/asset-register-uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;
  const workspace = resolved.context;
  if (workspace.team || request.headers.has('x-tank-scan') || request.headers.has('x-tank-location'))
    return NextResponse.json({ ok: false, error: 'Use the owner Fuel Slips page.' }, { status: 403 });
  const userId = workspace.ownerUserId;
  const uploadIds: string[] = [];
  let saved = false;
  try {
    const form = await request.formData();
    const { rows, batchId, confirmDuplicates } = JSON.parse(String(form.get('payload')));
    if (!Array.isArray(rows) || !rows.length || rows.length > maxEntries) throw Error('Invalid slip count.');
    const files = new Map<number, SlipAttachment>();
    let bytes = 0;
    for (const [key, file] of form.entries()) {
      if (key === 'payload') continue;
      const i = Number(key);
      if (
        !Number.isInteger(i) ||
        i < 0 ||
        i >= rows.length ||
        files.has(i) ||
        typeof file === 'string' ||
        !file.size ||
        !(ALLOWED_ASSET_REGISTER_IMAGE_TYPES.has(file.type) || file.type === 'application/pdf')
      )
        throw Error('Attach one photo or PDF per slip.');
      bytes += file.size;
      if (bytes > 25 * 1024 * 1024) throw Error('Keep attachments under 25 MB per batch.');
      const upload = await createAssetRegisterUpload({ userId, file, category: 'fuel-slip' });
      uploadIds.push(upload.id);
      files.set(i, {
        uploadId: upload.id,
        documentFileUrl: upload.url,
        originalFilename: upload.fileName,
        contentType: upload.contentType,
        byteSize: upload.byteSize,
      });
    }
    saved = await recordFuelSlipBatch(
      userId,
      {
        auditActorUserId: workspace.actorUserId,
        auditActorName: workspace.actorName,
        auditActorEmail: workspace.actorEmail,
      },
      rows,
      batchId,
      confirmDuplicates === true,
      () => teamWriteGuard(workspace, 'addFuel'),
      files,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        duplicate: error instanceof FuelDuplicateError,
        error: error instanceof Error ? error.message : 'Could not save slips.',
      },
      { status: 400 },
    );
  } finally {
    if (!saved && uploadIds.length)
      await deleteUnreferencedAssetRegisterUploads({ userId, uploadIds }).catch(() =>
        console.warn('Could not clean up unused slip uploads.'),
      );
  }
}
