import { NextRequest, NextResponse } from 'next/server';
import {
  FUEL_SCAN_COOKIE_NAME, applyFuelStorageSessionCookie, authorizeFuelStorageScanAccess, FuelFieldError, FuelDuplicateError,
  listFuelAssetsForUser, reconcileFuelStorageBalance, recordMissingFuelAssetIssue,
  updateFuelStorage, verifyFuelStoragePin, type FuelLedgerStorage,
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

// Only the fields displayed by the tank editor and balance wizard.
function tankView(tank: FuelLedgerStorage) {
  const { id, name, fuelType, capacityLitres, currentLitres, stockPercent, reorderLevelLitres,
    locationLabel, notes, status, balanceNeedsChecking, balanceVerificationStatus } = tank;
  return { id, name, fuelType, capacityLitres, currentLitres, stockPercent, reorderLevelLitres,
    locationLabel, notes, status, balanceNeedsChecking, balanceVerificationStatus };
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

    // Never infer account access from a PIN, or accept a caller-supplied tank or owner.
    const access = await authorizeFuelStorageScanAccess(request, code, { desktopTank: true });
    if (!access.ok) return fail(access.error, access.status);
    if (access.accessMode !== 'scan_pin' || !access.storage.pinUpdatedAtIso) return fail('Enter the tank PIN again.', 403);
    const { storage, ownerUserId } = access;
    const scan = { location, pinRevision: access.storage.pinUpdatedAtIso };
    const actor = { userId: ownerUserId, storageId: storage.id, addedByName: 'Tank PIN', addedByEmail: '' };

    if (action === 'load') {
      const [assets, work] = await Promise.all([listFuelAssetsForUser(ownerUserId), getFuelWorkChoices(ownerUserId)]);
      const eligible = await fuelScanSelectableAssets(access, assets);
      return NextResponse.json({ ok: true, storages: [tankView(storage)], workChoices: work.choices,
        assets: eligible.map(({ currentValue, selectedMethod, condition, workUseExclusionReason, ...asset }) => asset) });
    }
    const body = await businessBody(request, 16000);
    if (action === 'update') {
      const { name, fuelType, capacityLitres, currentLitres, expectedCurrentLitres, reorderLevelLitres, locationLabel, notes, auditReason } = body;
      if (currentLitres != null && expectedCurrentLitres == null) return fail('Refresh the tank before adjusting stock.');
      const updated = await updateFuelStorage(ownerUserId, storage.id, { name, fuelType, capacityLitres, currentLitres,
        expectedCurrentLitres, reorderLevelLitres, locationLabel, notes, auditReason,
        adjustmentPerson: body.adjustmentPerson, adjustmentNote: body.adjustmentNote, adjustmentAt: body.adjustmentAt,
        auditActorName: actor.addedByName }, scan);
      return NextResponse.json({ ok: true, storages: [tankView(updated)] });
    }
    if (action === 'missing-entry') {
      const eligible = await fuelScanSelectableAssets(access, await listFuelAssetsForUser(ownerUserId));
      if (!eligible.some(asset => asset.id === body.assetId)) return fail('Choose an available asset.', 403);
      const result = await recordMissingFuelAssetIssue({ ...body, ...actor, evidenceFile: null }, scan);
      return NextResponse.json({ ok: true, storages: [tankView(result.storage)], event: { id: result.event.id } });
    }
    if (action === 'reconcile') {
      const result = await reconcileFuelStorageBalance({ ...body, ...actor }, scan);
      return NextResponse.json({ ok: true, storages: [tankView(result.storage)] });
    }
    return fail('Unknown tank action.');
  } catch (error) {
    if (error instanceof FuelFieldError) return NextResponse.json({ ok: false, field: error.field, error: error.message }, { status: 400 });
    if (error instanceof FuelDuplicateError) return NextResponse.json({ok:false,duplicate:true,error:error.message},{status:409});
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('Too many')) return fail(message, 429);
    return fail(/^(Location|Choose |This |The |Enter |Name |Stock |Scan |Fuel |Refresh |A valid |Measured |Work |Asset |Usage |Current |Tank )/.test(message)
      ? message : 'Unable to complete this tank action. Check your details and try again.');
  }
}
