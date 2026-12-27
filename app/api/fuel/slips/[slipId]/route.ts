import { teamWriteGuard } from '../../../../../lib/team-write-guard';
import { assertTeamFuelTarget } from '../../../../../lib/owner-workspace-access';
import { NextResponse } from 'next/server';
import { getFuelSlipTransactionById, FuelDuplicateError, FuelFieldError, listFuelLedger, saveFuelSlipTransaction, deleteFuelSlipTransaction } from '../../../../../lib/fuel-ledger';
import {
  assertWorkspaceAssetAccess,
  filterFuelLedgerForWorkspace,
  resolveOwnerWorkspaceContext,
} from '../../../../../lib/owner-workspace-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: {
    slipId: string;
  };
};

export async function PATCH(request: Request, context: RouteContext) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;
  const workspace = resolved.context;

  const slipId = context.params.slipId;
  if (!slipId) {
    return NextResponse.json({ ok: false, error: 'Fuel slip ID is required.' }, { status: 400 });
  }

  let payload: Record<string, unknown>;

  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid fuel slip update request.' }, { status: 400 });
  }

  try {
    const existing = await getFuelSlipTransactionById(workspace.ownerUserId, slipId);
    if (workspace.team && !existing) return NextResponse.json({ok:false,error:'Fuel entry unavailable.'},{status:404});
    if (existing) await assertTeamFuelTarget(workspace, existing);
    if (existing?.assetId) await assertWorkspaceAssetAccess(workspace, existing.assetId);
    await assertTeamFuelTarget(workspace, payload);
    if (payload.targetType !== 'asset' || payload.storageId) {
      return NextResponse.json({ok:false,error:'Choose an asset for this fuel slip.'},{status:400});
    }
    await assertWorkspaceAssetAccess(workspace, payload.assetId ?? payload.targetId);
    const result = await saveFuelSlipTransaction(workspace.ownerUserId, {
      ...payload,
      ...(workspace.team && existing ? {captureRequestId:undefined,offlineEventId:undefined,uploadId:existing.uploadId,documentFileUrl:existing.documentFileUrl,originalFilename:existing.originalFilename,contentType:existing.contentType,byteSize:existing.byteSize,updateAssetUsage:workspace.team.grant.permissions.updateUsage && payload.updateAssetUsage !== false,latitude:workspace.team.grant.permissions.updateLocation ? payload.latitude : existing.latitude,longitude:workspace.team.grant.permissions.updateLocation ? payload.longitude : existing.longitude,locationText:workspace.team.grant.permissions.updateLocation ? payload.locationText : existing.locationText} : {}),
      id: slipId,
      slipId,
      fuelSlipId: slipId,
      auditActorUserId: workspace.actorUserId,
      auditActorName: workspace.actorName,
      auditActorEmail: workspace.actorEmail,
    }, teamWriteGuard(workspace, 'editFuel', {assetId: String(payload.assetId || payload.targetId || ''),fuelSlipId:slipId}));
    const ledger = await filterFuelLedgerForWorkspace(
      workspace,
      await listFuelLedger(workspace.ownerUserId),
    );

    return NextResponse.json({
      ok: true,
      fuelSlip: workspace.team ? ledger.recentFuelSlips.find(slip => slip.id === result.fuelSlip.id) : result.fuelSlip,
      storage: workspace.team ? null : result.storage,
      event: workspace.team ? null : result.event,
      pendingReview: result.pendingReview,
      message: result.message,
      ...ledger,
      assets: ledger.assets,
    });
  } catch (error) {
    if (error instanceof FuelDuplicateError) return NextResponse.json({ ok: false, duplicate: true, error: error.message }, { status: 409 });
    console.error('atASSET fuel slip update failed.', error);
    return NextResponse.json(
      { ok: false, field: error instanceof FuelFieldError ? error.field : undefined, error: error instanceof Error ? error.message : 'The fuel slip could not be updated.' },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;
  const workspace = resolved.context;

  const slipId = context.params.slipId;
  if (!slipId) {
    return NextResponse.json({ ok: false, error: 'Fuel slip ID is required.' }, { status: 400 });
  }

  try {
    const existing = await getFuelSlipTransactionById(workspace.ownerUserId, slipId);
    if (workspace.team && !existing) return NextResponse.json({ok:false,error:'Fuel entry unavailable.'},{status:404});
    if (existing) await assertTeamFuelTarget(workspace, existing);
    if (existing?.assetId) await assertWorkspaceAssetAccess(workspace, existing.assetId);
    const payload = await request.json().catch(() => ({})) as Record<string, unknown>;
    if (payload?.permanent !== true) return NextResponse.json({ok:false,error:'Refresh and confirm permanent deletion.'},{status:400});
    await deleteFuelSlipTransaction(workspace.ownerUserId, slipId, {
      actor: {
        userId: workspace.actorUserId,
        name: workspace.actorName,
        email: workspace.actorEmail,
      },
    }, teamWriteGuard(workspace,'voidFuel',{fuelSlipId:slipId}));
    const ledger = await filterFuelLedgerForWorkspace(
      workspace,
      await listFuelLedger(workspace.ownerUserId),
    );

    return NextResponse.json({
      ok: true,
      message: 'Fuel slip permanently deleted.',
      ...ledger,
    });
  } catch (error) {
    console.error('atASSET fuel slip deletion failed.', error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'The fuel slip could not be deleted.' },
      { status: 400 },
    );
  }
}
