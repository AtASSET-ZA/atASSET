import { accountTankScan } from '../../../../../../lib/tank-scan-location';
import { NextRequest, NextResponse } from 'next/server';
import { recordFuelBatch, FuelDuplicateError, FuelFieldError, listFuelLedger, recordMissingFuelAssetIssue } from '../../../../../../lib/fuel-ledger';
import {
  assertWorkspaceAssetAccess,
  filterFuelLedgerForWorkspace,
  resolveOwnerWorkspaceContext,
} from '../../../../../../lib/owner-workspace-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: { storageId: string } };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;
  const workspace = resolved.context;

  let payload: Record<string, unknown> = {};
  let evidenceFile: File | null = null;
  const files = new Map<number, File>();

  try {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawPayload = formData.get('payload');
      if (typeof rawPayload !== 'string') throw new Error('Missing entry details were not supplied.');
      payload = JSON.parse(rawPayload) as Record<string, unknown>;
      if ('rows' in payload) {
        let bytes = 0;
        for (const [key, file] of formData.entries()) {
          if (key === 'payload') continue;
          const index = Number(key);
          if (!Array.isArray(payload.rows) || !/^(0|[1-9]\d*)$/.test(key) ||
              index >= payload.rows.length || files.has(index) || typeof file === 'string' || !file.size)
            throw Error('Attach one photo or PDF per storage entry.');
          bytes += file.size;
          if (bytes > 25 * 1024 * 1024) throw Error('Use up to 25 MB of attachments per batch.');
          files.set(index, file);
        }
      }
      const candidate = formData.get('evidence');
      evidenceFile = candidate instanceof File && candidate.size > 0 ? candidate : null;
    } else {
      const body = await request.json();
      payload = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    }
  } catch (error) {
    return NextResponse.json({ ok: false, error: errorMessage(error, 'Enter valid missing fuel entry details.') }, { status: 400 });
  }

  try {
    if ('rows' in payload) {
      if (workspace.team || accountTankScan(request)) throw Error('Use the main Fuel Storage page for bulk entries.');
      await recordFuelBatch({
        userId: workspace.ownerUserId, storageId: context.params.storageId,
        addedByName: workspace.actorName, addedByEmail: workspace.actorEmail,
      }, payload.rows as import('../../../../../../lib/fuel-sheet').FuelRow[], String(payload.batchId), payload.confirmDuplicates === true, files);
      return NextResponse.json({ ok: true });
    }
    await assertWorkspaceAssetAccess(workspace, payload.assetId);
    const result = await recordMissingFuelAssetIssue({
      ...payload,
      historicalDisposalEntry: !workspace.team && !accountTankScan(request) && payload.historicalDisposalEntry === true,
      userId: workspace.ownerUserId,
      addedByName: workspace.actorName,
      addedByEmail: workspace.actorEmail,
      storageId: context.params.storageId,
      evidenceFile,
    }, accountTankScan(request));
    const ledger = await filterFuelLedgerForWorkspace(
      workspace,
      await listFuelLedger(workspace.ownerUserId),
    );
    return NextResponse.json({ ok: true, ...result, ...ledger, message: 'Missing fuel entry saved' });
  } catch (error) {
    return NextResponse.json({
      ok: false, error: errorMessage(error, 'Failed to save the missing fuel entry.'),
      duplicate: error instanceof FuelDuplicateError,
      field: error instanceof FuelFieldError ? error.field : undefined,
    }, { status: 400 });
  }
}
