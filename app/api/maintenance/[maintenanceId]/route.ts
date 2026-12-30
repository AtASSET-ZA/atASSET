import { maintenanceEntryDebit } from '../../../../lib/business-credits';
import { teamMaintenanceResponse } from '../../../../lib/team-maintenance';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import {
  cancelAssetMaintenanceRecord,
  changeCompletedMaintenance,
  listAssetMaintenanceData,
  updateAssetMaintenanceRecord,
  type AssetMaintenanceDraftInput,
} from '../../../../lib/asset-maintenance';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = {
  params: {
    maintenanceId?: string;
  };
};

type ErrorWithMessage = {
  message?: string;
};

function errorMessage(error: unknown): string {
  const message = typeof error === 'object' && error !== null ? (error as ErrorWithMessage).message : '';

  if (message === 'MAINTENANCE_NOT_FOUND') return 'The maintenance record could not be found.';
  if (message === 'FIELD_MANAGER_NOT_FOUND') return 'The selected Field Manager could not be found for this account.';
  if (message === 'DUE_DATE_REQUIRED') return 'Select a due date for date-based maintenance.';
  if (message === 'DUE_USAGE_REQUIRED') return 'Enter the next service or checkup usage target.';
  if (message === 'RECURRING_INTERVAL_REQUIRED') return 'Enter a recurring interval before saving recurring maintenance.';
  if (typeof message === 'string' && message.trim()) return message;

  return 'The maintenance record could not be updated.';
}

async function currentUserId() {
  const session = await getServerSession({ requireActive: true });
  return session?.user?.id ?? '';
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const desktop = await teamMaintenanceResponse(request, context.params.maintenanceId); if (desktop) return desktop;
  const userId = await currentUserId();
  const maintenanceId = context.params.maintenanceId ?? '';

  if (!userId) {
    return NextResponse.json({ ok: false, error: 'You must be signed in to update maintenance records.' }, { status: 401 });
  }

  if (!maintenanceId) {
    return NextResponse.json({ ok: false, error: 'Maintenance record id is required.' }, { status: 400 });
  }

  let body: AssetMaintenanceDraftInput & {action?: string; revision?:string; edit?: import('../../../../lib/maintenance-correction').CompletionEdit};

  try {
    body = (await request.json()) as AssetMaintenanceDraftInput;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid maintenance payload.' }, { status: 400 });
  }

  if(body && 'action' in body && body.action==='workshopReply'){
    const {isTrustedRequestOrigin}=await import('../../../../lib/trusted-request-origin');
    if(!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin))return NextResponse.json({ok:false},{status:403});
    const {workshopReply}=await import('../../../../lib/workshop-response');
    const ok=await workshopReply(userId,maintenanceId,{...body});
    return NextResponse.json({ok},{status:ok?200:409});
  }
  try {
    if (body.action === 'correctCompletion' || body.action === 'hideCompletion') {
      const {isTrustedRequestOrigin} = await import('../../../../lib/trusted-request-origin');
      if (!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin))
        return NextResponse.json({ok:false},{status:403});
      await changeCompletedMaintenance(userId,maintenanceId,
        {action:body.action,revision:body.revision || '',edit:body.edit},maintenanceEntryDebit(userId,true));
      return NextResponse.json({ok:true,...await listAssetMaintenanceData(userId,{}, {ownerRouting:true})});
    }
    const record = await updateAssetMaintenanceRecord(userId, maintenanceId, body, { ...maintenanceEntryDebit(userId,true), ownerRouting: true });
    const data = await listAssetMaintenanceData(userId, {}, { ownerRouting: true });
    return NextResponse.json({ ok: true, record, ...data });
  } catch (error) {
    console.error('atASSET Asset Maintenance PATCH failed.', error);
    const message = errorMessage(error);
    const status = message.includes('could not be found') ? 404 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const desktop = await teamMaintenanceResponse(_request, context.params.maintenanceId); if (desktop) return desktop;
  const userId = await currentUserId();
  const maintenanceId = context.params.maintenanceId ?? '';

  if (!userId) {
    return NextResponse.json({ ok: false, error: 'You must be signed in to delete maintenance records.' }, { status: 401 });
  }

  if (!maintenanceId) {
    return NextResponse.json({ ok: false, error: 'Maintenance record id is required.' }, { status: 400 });
  }

  try {
    const record = await cancelAssetMaintenanceRecord(userId, maintenanceId);
    const data = await listAssetMaintenanceData(userId, {}, { ownerRouting: true });
    return NextResponse.json({ ok: true, record, ...data });
  } catch (error) {
    console.error('atASSET Asset Maintenance DELETE failed.', error);
    const message = errorMessage(error);
    const status = message.includes('could not be found') ? 404 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
