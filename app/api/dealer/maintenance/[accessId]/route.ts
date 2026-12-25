import { getAccountProfile } from '../../../../../lib/account-profile';
import { dealerRoleCan } from '../../../../../lib/dealer-app-access';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import { NextResponse } from 'next/server';
import { getServerSession, isDealerAppSession } from '../../../../../lib/auth-session';
import {
  completeDealerTrackedMaintenance,
  getDealerTrackedAsset,
  recordDealerStandaloneMaintenance,
  revokeDealerMaintenanceTracking,
  updateDealerTrackedMaintenanceSchedule,
} from '../../../../../lib/dealer-maintenance-tracker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { accessId: string } }) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true });
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App login is required.' }, { status: 401 });
  }

  const profile = await getAccountProfile(session.user,{businessToolsFor:session});
  if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App access is not available.' }, { status: 403 });
  }

  try {
    const asset = await getDealerTrackedAsset(session.user.id, String(params.accessId ?? '').trim());
    if (!asset) {
      return NextResponse.json({ ok: false, error: 'This tracked asset is no longer available.' }, { status: 404 });
    }
    if (asset.permissions.canCreateMaintenanceSchedules && new URL(_request.url).searchParams.has('recipients')) {
      const {scheduleRecipients}=await import('../../../../../lib/dealer-schedule-recipients');
      const choices=await scheduleRecipients(session.user.id,asset.openMaintenanceRecords.map(r=>r.id));
      return NextResponse.json({ok:true,asset,...choices});
    }
    return NextResponse.json({ ok: true, asset });
  } catch (error) {
    console.error('Dealer tracked asset GET failed.', error);
    return NextResponse.json({ ok: false, error: 'Failed to load the tracked asset.' }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: { accessId: string } }) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true });
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier login is required.' }, { status: 401 });
  }

  if ((isDealerAppSession(session) && !dealerRoleCan(session.dealerApp.role, 'maintenance')) || !isTrustedRequestOrigin(request.headers.get('origin'), new URL(request.url).origin)) return NextResponse.json({ ok: false, error: 'Maintenance access is not available.' }, { status: 403 });
  const profile = await getAccountProfile(session.user,{businessToolsFor:session});
  if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier maintenance access is not available.' }, { status: 403 });
  }

  if(new URL(request.url).searchParams.get('evidence')==='1'){
    const asset=await getDealerTrackedAsset(session.user.id,params.accessId);
    if(!asset?.permissions.canAddMaintenance || !asset.permissions.canAddPhotos)
      return NextResponse.json({error:'Maintenance and photo permissions are required.'},{status:403});
    try{
      return await (await import('../../../../../lib/maintenance-evidence')).findingPhotos(request,session.user.id,asset.ownerUserId);
    }catch{return NextResponse.json({error:'Unable to attach photos. Choose up to three JPG, PNG or WEBP images under 5 MB each.'},{status:400});}
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid maintenance completion payload.' }, { status: 400 });
  }

  if(body?.action==='workshopReply'){
    const {workshopReply}=await import('../../../../../lib/workshop-response');
    const ok=await workshopReply(session.user.id,String(body.maintenanceId),body,{access:params.accessId,
      staff:isDealerAppSession(session)?session.dealerApp.staffId:undefined});
    return NextResponse.json({ok},{status:ok?200:409});
  }
  if(body?.action==='suggestForecast'||body?.action==='reviewForecast'){
    const asset=await getDealerTrackedAsset(session.user.id,params.accessId);
    if(!asset?.permissions.canCreateMaintenanceSchedules || !asset.permissions.canUpdateUsage || asset.sharedLink ||
       !['hours','km'].includes(asset.usageMetric)) return NextResponse.json({error:'Usage access required.'},{status:403});
    const {getDb}=await import('../../../../../lib/db');
    if(body.action==='reviewForecast'){
      const {loadMeasuredUsage}=await import('../../../../../lib/measured-usage');
      const rate=(await loadMeasuredUsage(getDb(),asset.ownerUserId,[{id:asset.assetId,usageMetric:asset.usageMetric}])).get(asset.assetId);
      const {confidence}=await import('../../../../../lib/usage-forecast');
      return NextResponse.json({trusted:rate && ['High','Medium'].includes(confidence(rate)),daily:rate?.daily,count:rate?.count,date:rate?.date});
    }
    const {proposeForecast}=await import('../../../../../lib/usage-forecast-store');
    const ok=await proposeForecast(getDb(),params.accessId,asset.ownerUserId,asset.assetId,session.user.id,
      profile.businessName || profile.displayName || session.user.name || 'Dealer',asset.usageMetric,body);
    return NextResponse.json({ok},{status:ok?200:400});
  }
  const maintenanceId = String(body.maintenanceId ?? '').trim();
  const maintenanceType = body.maintenanceType === 'checkup' || body.maintenanceType === 'service' ? body.maintenanceType : undefined;
  if (!maintenanceId && !(body.linkToScheduledMaintenance === false && maintenanceType)) {
    return NextResponse.json({ ok: false, error: 'Maintenance record id is required.' }, { status: 400 });
  }
  if (body.confirmedComplete !== true) {
    return NextResponse.json({ ok: false, error: 'Confirm that the maintenance has physically been completed.' }, { status: 400 });
  }

  const dealerName = profile.businessName || profile.displayName || session.user.name || 'Dealer or Supplier';
  const technicianName = String(body.completedBy ?? '').replace(/\s+/g, ' ').trim();

  try {
    if (body.continueSchedule !== undefined && typeof body.continueSchedule !== 'boolean') {
      return NextResponse.json({ ok: false, error: 'Choose whether to continue the schedule.' }, { status: 400 });
    }
    const completion = {
      continueSchedule: body.continueSchedule,
      completedAt: body.completedAt,
      completedUsage: body.completedUsage,
      completedNotes: body.completedNotes,
      maintenanceWork: body.maintenanceWork,
      completedBy: technicianName
        ? `${technicianName} · Dealer or Supplier entry by ${dealerName}`
        : `Dealer or Supplier entry by ${dealerName}`,
    };
    const result = body.linkToScheduledMaintenance === false
      ? await recordDealerStandaloneMaintenance({
          dealerUserId: session.user.id,
          accessId: String(params.accessId ?? '').trim(),
          maintenanceId,
          maintenanceType,
          completion,
          clientEventId: String(body.clientEventId ?? '').trim(),
        })
      : await completeDealerTrackedMaintenance({
          catchUp: body.quickComplete === true ? body.catchUp as import('../../../../../lib/maintenance-units').CompletionBatch : undefined,
          dealerUserId: session.user.id,
          accessId: String(params.accessId ?? '').trim(),
          maintenanceId,
          completion,
        });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'MAINTENANCE_USAGE_PERMISSION_REQUIRED') return NextResponse.json({ok:false,error:'The owner has not enabled usage updates. Refresh the asset before continuing.'},{status:403});
    if (code === 'MAINTENANCE_ADD_PERMISSION_REQUIRED') return NextResponse.json({ ok: false, error: 'The owner has not allowed recording maintenance.' }, { status: 403 });
    if (code === 'DEALER_MAINTENANCE_ACCESS_NOT_FOUND') {
      return NextResponse.json({ ok: false, error: 'This tracked asset is no longer available.' }, { status: 404 });
    }
    if (code === 'DEALER_MAINTENANCE_RECORD_NOT_FOUND' || code === 'MAINTENANCE_NOT_FOUND') {
      return NextResponse.json({ ok: false, error: 'This maintenance record is no longer available.' }, { status: 404 });
    }
    if (code === 'MAINTENANCE_SCHEDULE_PERMISSION_REQUIRED') return NextResponse.json({ ok: false, error: 'Scheduling permission is required to end a recurring schedule.' }, { status: 403 });
    if (code === 'COMPLETION_DATE_INVALID') {
      return NextResponse.json({ ok: false, error: 'Enter a valid completion date.' }, { status: 400 });
    }
    if (code === 'COMPLETION_DATE_IN_FUTURE') {
      return NextResponse.json({ ok: false, error: 'The completion date cannot be in the future.' }, { status: 400 });
    }
    if (code === 'COMPLETION_USAGE_LOWER_THAN_CURRENT') {
      return NextResponse.json({ ok: false, error: 'The completed usage reading cannot be lower than the current saved reading.' }, { status: 400 });
    }
    if (code === 'COMPLETION_USAGE_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Enter the final usage reading before completing this maintenance.' }, { status: 400 });
    }
    if (code === 'COMPLETION_DETAILS_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Select completed work or add notes/problems before saving.' }, { status: 400 });
    }
    if (code === 'COMPLETION_PERFORMER_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Enter who completed the maintenance.' }, { status: 400 });
    }
    if (code === 'COMPLETION_SERVICE_PROVIDER_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Enter the service company and mechanic before saving.' }, { status: 400 });
    }
    console.error('Dealer tracked maintenance completion failed.', error);
    return NextResponse.json({ ok: false, error: 'Failed to save the completed maintenance.' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: { accessId: string } }) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true });
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier login is required.' }, { status: 401 });
  }
  const profile = await getAccountProfile(session.user,{businessToolsFor:session});
  if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier maintenance access is not available.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid maintenance schedule.' }, { status: 400 });
  }
  if (!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin) ||
      (isDealerAppSession(session) && !dealerRoleCan(session.dealerApp.role,'maintenance')))
    return NextResponse.json({ok:false,error:'Maintenance access is not available.'},{status:403});
  const maintenanceId = String(body.maintenanceId ?? '').trim();
  if (!maintenanceId) {
    return NextResponse.json({ ok: false, error: 'Maintenance record id is required.' }, { status: 400 });
  }

  try {
    const result = await updateDealerTrackedMaintenanceSchedule({
      dealerUserId: session.user.id,
      accessId: String(params.accessId ?? '').trim(),
      maintenanceId,
      schedulerStaffId: isDealerAppSession(session) ? session.dealerApp.staffId : undefined,
      draft: body,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'DEALER_MAINTENANCE_ACCESS_NOT_FOUND') {
      return NextResponse.json({ ok: false, error: 'This tracked asset is no longer available.' }, { status: 404 });
    }
    if (code === 'DEALER_MAINTENANCE_RECORD_NOT_FOUND' || code === 'MAINTENANCE_NOT_FOUND') {
      return NextResponse.json({ ok: false, error: 'This maintenance schedule is no longer available.' }, { status: 404 });
    }
    if (code === 'MAINTENANCE_SCHEDULE_PERMISSION_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'The asset owner has not enabled scheduling by a dealer or supplier.' }, { status: 403 });
    }
    if (code === 'DUE_DATE_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Choose a valid due date.' }, { status: 400 });
    }
    if (code === 'DUE_USAGE_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Enter a valid usage target.' }, { status: 400 });
    }
    if (code === 'RECURRING_INTERVAL_REQUIRED') {
      return NextResponse.json({ ok: false, error: 'Enter a recurring interval.' }, { status: 400 });
    }
    if(code==='INVALID_DEALER_RECIPIENT') return NextResponse.json({ok:false,error:'Check the selected staff member and reminder email.'},{status:400});
    console.error('Dealer maintenance schedule PATCH failed.', error);
    return NextResponse.json({ ok: false, error: 'Failed to update the maintenance schedule.' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: { accessId: string } }) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true });
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App login is required.' }, { status: 401 });
  }

  const profile = await getAccountProfile(session.user,{businessToolsFor:session});
  if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App access is not available.' }, { status: 403 });
  }

  try {
    const accessId = String(params.accessId ?? '').trim();
    const asset = await getDealerTrackedAsset(session.user.id, accessId);
    if (!asset) {
      return NextResponse.json({ ok: false, error: 'This tracked asset is no longer available.' }, { status: 404 });
    }

    const revoked = await revokeDealerMaintenanceTracking({
      ownerUserId: asset.ownerUserId,
      assetId: asset.assetId,
      accessId: asset.accessId,
    });
    if (!revoked) {
      return NextResponse.json({ ok: false, error: 'This tracked asset is no longer available.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Dealer tracked asset DELETE failed.', error);
    return NextResponse.json({ ok: false, error: 'Failed to delete the tracked asset.' }, { status: 500 });
  }
}
