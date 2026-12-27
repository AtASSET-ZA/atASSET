import { NextRequest, NextResponse } from 'next/server';
import { authorizePublicQrScanAccess } from '../../../../../../lib/scan-auth';
import { businessBody, requireBusinessOrigin } from '../../../../../../lib/business-network-api';
import { getDesktopScope } from '../../../../../../lib/desktop-workspace';
import { teamWriteGuard } from '../../../../../../lib/team-write-guard';
import { limitBusinessAction } from '../../../../../../lib/business-network';
import { getFuelWorkChoices } from '../../../../../../lib/fuel-work-choices';
import {
  FuelDuplicateError, FuelFieldError, listFuelAssetsForUser, listScanFuelTanks,
  recordMissingFuelAssetIssue, saveFuelSlipTransaction,
} from '../../../../../../lib/fuel-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

// The existing QR session grants entry on this one asset. Never return ledger
// history, prices, tank QR codes or credentials, or accept existing records.
export async function POST(request: NextRequest, { params }: { params: { publicAssetCode: string } }) {
  try { requireBusinessOrigin(request); } catch { return fail('Open the scan on atASSET.', 403); }
  const access = await authorizePublicQrScanAccess(request, params.publicAssetCode);
  if (!access.ok) return fail(access.error, access.status);
  const { asset, ownerUserId, permissions } = access;
  const source = request.nextUrl.searchParams.get('source');
  const action = request.nextUrl.searchParams.get('action');
  const pin = access.accessMode === 'scan_pin';
  if (!asset.canUpdateFuel || (source !== 'storage' && source !== 'slip')) return fail('Fuel entry unavailable.', 403);
  // Account slips continue through the existing workspace and upload APIs.
  if (!pin && (source !== 'storage' || access.accessMode !== 'website_account')) return fail('Use the account fuel form.', 403);
  if (permissions && !(permissions.viewFuel && permissions.viewFuelStorage && permissions.recordFuelIssues)) {
    return fail('Your account cannot record fuel from storage.', 403);
  }
  try {
    const target = (await listFuelAssetsForUser(ownerUserId)).find(item => item.id === asset.id);
    if (!target?.isActive || !target.canReceiveFuel || target.workUseExcluded) return fail('This asset is unavailable for fuel entry.', 403);
    const team = permissions ? await getDesktopScope() : null;
    if (permissions && (!team || team.grant.ownerId !== ownerUserId)) return fail('Access changed. Reopen the scan.', 403);
    const tanks = source === 'storage' ? await listScanFuelTanks(ownerUserId, team?.grant.fuelStorageIds) : [];
    if (action === 'load') {
      const { id, title, kind, equipmentFamilyKey, assetTypeLabel, brandName, modelName, hours, fuelPercent,
        canReceiveFuel, isActive, usageMetric, lifeWorkedPercent, workUseExcluded } = target;
      const work = await getFuelWorkChoices(ownerUserId);
      return NextResponse.json({ ok: true, storages: tanks, workChoices: work.choices, assets: [{
        id, title, kind, equipmentFamilyKey, assetTypeLabel, brandName, modelName, hours, fuelPercent,
        canReceiveFuel, isActive, usageMetric, lifeWorkedPercent, workUseExcluded,
      }] }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (action !== 'save') return fail('Unknown fuel action.');
    const body = await businessBody(request, 16000);
    if (body.assetId !== asset.id) return fail('Use the scanned asset.', 403);
    await limitBusinessAction('asset-fuel:' + asset.id, 60);
    const actor = pin ? 'Asset PIN' : access.accountName || 'Account';
    const { litres, operatorName, activityText, workAreaText, note, assetFuelPercentBefore, assetFuelPercentAfter } = body;
    const entry = { assetId: asset.id, litres, operatorName, activityText, workAreaText, note, assetFuelPercentBefore, assetFuelPercentAfter };
    if (source === 'storage') {
      const tank = tanks.find(item => item.id === body.storageId);
      if (!tank) return fail('Choose an available tank.', 403);
      const { issueDate, issueTime, issueTimeRecorded, usageMetric, usageReading, tankBalanceTreatment, idempotencyKey } = body;
      const guard = team ? teamWriteGuard({
        team, ownerUserId, actorUserId: team.actor.id, actorName: actor, actorEmail: team.actor.username || team.actor.email,
      }, 'recordFuelIssues', { assetId: asset.id, storageId: tank.id }) : undefined;
      await recordMissingFuelAssetIssue({ ...entry, confirmDuplicate:body.confirmDuplicate === true, userId: ownerUserId, addedByName: actor, storageId: tank.id,
        issueDate, issueTime, issueTimeRecorded, usageMetric, usageReading, tankBalanceTreatment, idempotencyKey,
      }, { assetPin: pin, guard });
    } else {
      if (body.targetType !== 'asset' || body.targetId !== asset.id || body.mode !== 'manual' ||
          body.id || body.fuelSlipId || body.slipId || body.uploadId || body.documentFileUrl || body.captureRequestId) {
        return fail('Enter a new manual slip for this asset.', 403);
      }
      const { supplierName, supplierVatNumber, slipNumber, transactionNumber, documentDate, documentTime,
        fuelType, pricePerLitre, totalAmount, vatAmount, vatIncluded, vatRate, paymentMethod, cardType, cardLast4,
        cardNumberMasked, merchantNumber, terminalNumber, siteNumber, usageNotApplicable, odometerReading,
        hourMeterReading, operatorNotApplicable } = body;
      await saveFuelSlipTransaction(ownerUserId, { ...entry, mode: 'manual', targetType: 'asset',
        confirmDuplicate: body.confirmDuplicate === true, targetId: asset.id, auditActorName: actor, supplierName, supplierVatNumber, slipNumber, transactionNumber,
        documentDate, documentTime, fuelType, pricePerLitre, totalAmount, vatAmount, vatIncluded, vatRate, paymentMethod,
        cardType, cardLast4, cardNumberMasked, merchantNumber, terminalNumber, siteNumber, usageNotApplicable,
        odometerReading, hourMeterReading, operatorNotApplicable,
      }, {}, 'scan_pin');
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof FuelDuplicateError) return NextResponse.json({ ok: false, duplicate: true, error: error.message }, { status: 409 });
    if (error instanceof FuelFieldError) return NextResponse.json({ ok: false, field: error.field, error: error.message }, { status: 400 });
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('Too many')) return fail('Too many entries. Please try again later.', 429);
    return fail(/^(Enter |Choose |The fuel |Fuel percentage|Insufficient |Work area |Usage reading)/.test(message)
      ? message : 'Unable to complete the fuel entry. Check the details and try again.');
  }
}
