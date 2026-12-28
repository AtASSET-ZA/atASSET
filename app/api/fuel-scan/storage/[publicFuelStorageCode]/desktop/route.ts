import { resolveOwnerWorkspaceContext, getWorkspaceAssetIds, type OwnerWorkspaceContext } from '../../../../../../lib/owner-workspace-access';
import { teamWriteGuard } from '../../../../../../lib/team-write-guard';
import { NextRequest, NextResponse } from 'next/server';
import {
  FUEL_SCAN_COOKIE_NAME, applyFuelStorageSessionCookie, authorizeFuelStorageScanAccess, FuelFieldError, FuelDuplicateError,
  listFuelAssetsForUser, recordScannedReading, recordMissingFuelAssetIssue,
  getFuelStorageByPublicCode, verifyFuelStoragePin, type FuelLedgerStorage,
} from '../../../../../../lib/fuel-ledger';
import { fuelScanSelectableAssets } from '../../../../../../lib/fuel-scan-assets';
import { getFuelWorkChoices } from '../../../../../../lib/fuel-work-choices';
import { requestScanLocation } from '../../../../../../lib/tank-scan-location';
import { businessBody, requireBusinessOrigin } from '../../../../../../lib/business-network-api';
import { limitBusinessAction } from '../../../../../../lib/business-network';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

function tankView({ id, name, fuelType, status, updatedAtIso }: FuelLedgerStorage) {
  return { id, name, fuelType, status, updatedAtIso };
}

export async function POST(request: NextRequest, { params }: { params: { publicFuelStorageCode: string } }) {
  const code = params.publicFuelStorageCode;
  const action = request.nextUrl.searchParams.get('action');
  try { requireBusinessOrigin(request); } catch { return fail('Open the scan on atASSET.', 403); }
  if (!/^FUEL-[A-Z0-9-]{1,100}$/.test(code)) return fail('Invalid tank code.');
  if (process.env.NODE_ENV === 'production' && !process.env.FUEL_SCAN_COOKIE_SECRET &&
      !process.env.SCAN_COOKIE_SECRET && !process.env.BETTER_AUTH_SECRET) return fail('PIN access is unavailable.', 503);
  try {
    if (action === 'finish') {
      const response = NextResponse.json({ ok: true });
      response.cookies.delete(FUEL_SCAN_COOKIE_NAME + '_tank');
      return response;
    }
    const location = requestScanLocation(request);
    if (action === 'unlock') {
      const { pin } = await businessBody(request, 256);
      const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
      await limitBusinessAction('tank-login:' + code + ':' + address, 20);
      const verified = await verifyFuelStoragePin(code, pin);
      if (!verified.ok) return fail(verified.error, verified.status);
      const response = NextResponse.json({ ok: true });
      applyFuelStorageSessionCookie(response, { ownerUserId: verified.ownerUserId, storageId: verified.storage.id,
        publicFuelStorageCode: code, pinUpdatedAtIso: verified.pinUpdatedAtIso }, true);
      return response;
    }

    let workspace: OwnerWorkspaceContext | undefined;
    let storage: FuelLedgerStorage;
    let pinRevision: string | undefined;
    if (request.headers.get('x-tank-access') === 'account') {
      // Use the same workspace and tank scope as the signed-in fuel list.
      const tank = await getFuelStorageByPublicCode(code);
      if (!tank || tank.status !== 'active') return fail('Tank unavailable.', 404);
      const url = new URL('/api/fuel', request.url);
      url.searchParams.set('storageId', tank.id);
      const resolved = await resolveOwnerWorkspaceContext(new Request(url, { headers: request.headers }), { ledger: 'fuel' });
      if (!resolved.ok) return resolved.response;
      workspace = resolved.context;
      if (workspace.ownerUserId !== tank.userId || (workspace.team && !workspace.team.grant.permissions.viewFuelStorage)) {
        return fail('Tank unavailable.', 403);
      }
      storage = tank;
    } else {
      const access = await authorizeFuelStorageScanAccess(request, code, { desktopTank: true });
      if (!access.ok) return fail(access.error, access.status);
      if (access.accessMode !== 'scan_pin' || !access.storage.pinUpdatedAtIso) return fail('Enter the tank PIN again.', 403);
      storage = access.storage;
      pinRevision = access.storage.pinUpdatedAtIso;
    }
    const ownerUserId = storage.userId;
    const permissions = workspace?.team?.grant.permissions;
    const actor = { userId: ownerUserId, storageId: storage.id,
      addedByName: workspace ? workspace.actorName || 'Signed-in operator' : 'Tank PIN', addedByEmail: workspace?.actorEmail || '' };
    async function selectableAssets() {
      const allowed = workspace ? await getWorkspaceAssetIds(workspace) : null;
      const eligible = await fuelScanSelectableAssets({ ownerUserId, accessMode: workspace ? 'account' : 'scan_pin' },
        await listFuelAssetsForUser(ownerUserId));
      return allowed ? eligible.filter(asset => allowed.has(asset.id)) : eligible;
    }
    if (action === 'load') {
      if (permissions && !permissions.recordFuelIssues && !permissions.refillFuel) return fail('No tank actions available.', 403);
      const [eligible, work] = await Promise.all([permissions && !permissions.recordFuelIssues ? [] : selectableAssets(), getFuelWorkChoices(ownerUserId)]);
      return NextResponse.json({ ok: true, storages: [tankView(storage)], workChoices: work.choices,
        assets: eligible.map(({ currentValue, selectedMethod, condition, workUseExclusionReason, ...asset }) => asset) });
    }
    if (action !== 'missing-entry' && action !== 'reading') return fail('Unavailable through tank QR access.', 403);
    const body = await businessBody(request, 16000);
    const permission = action === 'reading' ? 'refillFuel' : 'recordFuelIssues';
    if (permissions && !permissions[permission]) return fail('This action is unavailable for this login.', 403);
    const guard = workspace ? teamWriteGuard(workspace, permission, { storageId: storage.id,
      assetId: action === 'missing-entry' ? String(body.assetId) : undefined }) : undefined;
    const scan = { location, pinRevision, guard };
    if (action === 'reading') {
      const result = await recordScannedReading(storage, { ...actor, currentLitres: body.currentLitres,
        note: body.note, clientEventId: body.clientEventId, revision: body.revision }, scan);
      return NextResponse.json({ ok: true, storages: [tankView(result.storage)] });
    }
    if (!(await selectableAssets()).some(asset => asset.id === body.assetId)) return fail('Choose an available asset.', 403);
    const result = await recordMissingFuelAssetIssue({ ...body, ...actor, historicalDisposalEntry: false, evidenceFile: null }, scan);
    return NextResponse.json({ ok: true, storages: [tankView(result.storage)], event: { id: result.event.id } });
  } catch (error) {
    if (error instanceof FuelFieldError) return NextResponse.json({ ok: false, field: error.field, error: error.message }, { status: 400 });
    if (error instanceof FuelDuplicateError) return NextResponse.json({ok:false,duplicate:true,error:error.message},{status:409});
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('Too many')) return fail(message, 429);
    return fail(/^(Location|Choose |This |The |Enter |Name |Stock |Scan |Fuel |Refresh |A valid |Measured |Work |Asset |Usage |Current |Tank )/.test(message)
      ? message : 'Unable to complete this tank action. Check your details and try again.');
  }
}
