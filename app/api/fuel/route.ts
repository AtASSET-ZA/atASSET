import { NextRequest, NextResponse } from 'next/server';
import { fuelAssetInsights } from '../../../lib/fuel-report';
import { getFuelSlipTransactionById, createFuelStorage, listFuelLedger, listAssetFuelHistory } from '../../../lib/fuel-ledger';
import { filterFuelLedgerForWorkspace, resolveOwnerWorkspaceContext } from '../../../lib/owner-workspace-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FuelStorageCreateRequest = {
  name?: unknown;
  fuelType?: unknown;
  capacityLitres?: unknown;
  currentLitres?: unknown;
  reorderLevelLitres?: unknown;
  locationLabel?: unknown;
  notes?: unknown;
  pin?: unknown;
};

function unauthorized() {
  return NextResponse.json({ ok: false, error: 'You must be signed in.' }, { status: 401 });
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function GET(request: NextRequest) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;

  try {
    const assetId = request.nextUrl.searchParams.get('insightsAsset')?.trim();
    if (assetId) {
      // A partial tank history would give a misleading consumption rate.
      if (resolved.context.team) return NextResponse.json({ok:false}, {status:403});
      const slipId = request.nextUrl.searchParams.get('reviewSlip');
      const privateResponse = { headers: { 'Cache-Control': 'private, no-store' } };
      if (slipId) {
        const slip = await getFuelSlipTransactionById(resolved.context.ownerUserId, slipId);
        if (!slip || slip.targetType !== 'asset' || slip.assetId !== assetId)
          return NextResponse.json({ok:false}, {status:404});
        return NextResponse.json({slip}, privateResponse);
      }
      const fillDate = request.nextUrl.searchParams.get('fillDate');
      if (fillDate) {
        const start = Date.parse(fillDate + 'T00:00:00+02:00');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fillDate) || !Number.isFinite(start))
          return NextResponse.json({ok:false}, {status:400});
        const exclude = request.nextUrl.searchParams.get('excludeSlip');
        const fills = await listAssetFuelHistory(resolved.context.ownerUserId, assetId, {
          fromIso: new Date(start).toISOString(), toIso: new Date(start + 86400000).toISOString(),
        });
        return NextResponse.json({sameDay: fills.some(fill => fill.sourceType !== 'fuel_slip' || fill.fuelSlipId !== exclude)}, privateResponse);
      }
      const events = await listAssetFuelHistory(resolved.context.ownerUserId, assetId);
      const fillId = request.nextUrl.searchParams.get('storageFill');
      if (fillId) {
        const fill = events.find(e => e.id === fillId && e.assetId === assetId &&
          e.eventType === 'asset_issue' && e.sourceType !== 'fuel_slip');
        if (!fill) return NextResponse.json({ok:false}, {status:404});
        return NextResponse.json({
          storageId: fill.storageId, tank: fill.storageName, asset: fill.assetTitle,
          date: fill.isLateEntry ? fill.issueDate : fill.createdAtIso,
          time: fill.isLateEntry ? (fill.issueTimeRecorded ? fill.issueTime : '') : null,
          litres: fill.litres, operator: fill.operatorName, reading: fill.assetUsageReading,
          metric: fill.assetUsageMetric, level: fill.assetFuelPercentAfter,
        }, privateResponse);
      }
      return NextResponse.json(fuelAssetInsights(events), privateResponse);
    }
    const ledger = await filterFuelLedgerForWorkspace(
      resolved.context,
      await listFuelLedger(resolved.context.ownerUserId, { includeDisposed: !resolved.context.team, disposedAssetId: resolved.context.team ? undefined : request.nextUrl.searchParams.get('disposedAssetId') || undefined, assetInvoiceId: request.nextUrl.searchParams.get('invoiceId')?.trim() || undefined }),
    );
    return NextResponse.json({ ok: true, ...ledger });
  } catch (error) {
    console.error('fuel ledger load failed', error);
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to load Fuel Ledger.') },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'fuel' });
  if (!resolved.ok) return resolved.response;

  let body: FuelStorageCreateRequest;
  try {
    body = (await request.json()) as FuelStorageCreateRequest;
  } catch {
    return NextResponse.json({ ok: false, error: 'Enter valid fuel storage details.' }, { status: 400 });
  }

  if (resolved.context.team && body.pin) return NextResponse.json({ok:false,error:'Fuel PINs are managed by the account holder.'},{status:403});
  try {
    const storage = await createFuelStorage(resolved.context.ownerUserId, body);
    const ledger = await filterFuelLedgerForWorkspace(
      resolved.context,
      await listFuelLedger(resolved.context.ownerUserId),
    );

    return NextResponse.json({ ok: true, storage: resolved.context.team ? ledger.storages.find(tank=>tank.id===storage.id) : storage, ...ledger });
  } catch (error) {
    const message = errorMessage(error, 'Failed to create fuel storage.');
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
