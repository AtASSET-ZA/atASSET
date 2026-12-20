import {isTrustedRequestOrigin} from '../../../../../lib/trusted-request-origin';
import { getAccountProfile } from '../../../../../lib/account-profile';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, isDealerAppSession } from '../../../../../lib/auth-session';
import {
  createDealerMaintenanceSchedule,
  getDealerTrackedAsset,
  listDealerMaintenanceScheduleProposals,
  type DealerMaintenanceScheduleProposalInput,
} from '../../../../../lib/dealer-maintenance-tracker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function activeDealer() {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true });
  if (!session?.user?.id) return {};
  const profile = await getAccountProfile(session.user,{businessToolsFor:session});
  return profile.accountType === 'dealer' && profile.accountStatus === 'active'
    ? {dealerUserId:session.user.id, staffId:isDealerAppSession(session) ? session.dealerApp.staffId : undefined}
    : {};
}

function proposalError(error: unknown): { message: string; status: number } {
  const code = error instanceof Error ? error.message : '';
  if (code === 'INVALID_DEALER_RECIPIENT') return {message:'Check the selected staff member and reminder email.',status:400};
  if (code === 'TRACKING_ACCESS_NOT_FOUND') {
    return { message: 'This Maintenance Tracker share is no longer active.', status: 404 };
  }
  if (code === 'MAINTENANCE_SCHEDULE_PERMISSION_REQUIRED') {
    return { message: 'The asset owner has not enabled scheduling by a dealer or supplier.', status: 403 };
  }
  if (code === 'LEAD_NOT_FOUND') {
    return { message: 'This shared lead is no longer available.', status: 404 };
  }
  if (code === 'ASSET_NOT_FOUND') {
    return { message: 'The tracked asset is no longer available.', status: 404 };
  }
  if (code === 'DUE_DATE_REQUIRED') {
    return { message: 'Choose a valid due date.', status: 400 };
  }
  if (code === 'DUE_USAGE_REQUIRED') {
    return { message: 'Enter a valid usage target.', status: 400 };
  }
  if (code === 'RECURRING_INTERVAL_REQUIRED') {
    return { message: 'Enter a recurring interval.', status: 400 };
  }
  if (code === 'MAINTENANCE_PROPOSAL_ALREADY_EXISTS') {
    return { message: 'A pending proposal already exists. Edit that proposal instead.', status: 409 };
  }
  if (code === 'MAINTENANCE_ALREADY_SCHEDULED') {
    return { message: 'This maintenance is already scheduled. Edit the active schedule instead.', status: 409 };
  }
  if (code === 'MAINTENANCE_PROPOSAL_NOT_FOUND') {
    return { message: 'This pending proposal is no longer available.', status: 404 };
  }
  return { message: 'The maintenance schedule could not be saved.', status: 500 };
}

export async function GET(request: NextRequest) {
  const {dealerUserId} = await activeDealer();
  if (!dealerUserId) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App login is required.' }, { status: 401 });
  }
  const accessId = String(request.nextUrl.searchParams.get('accessId') ?? '').trim();
  if (!accessId) {
    return NextResponse.json({ ok: false, error: 'Choose a tracked asset.' }, { status: 400 });
  }
  try {
    const proposals = await listDealerMaintenanceScheduleProposals({ dealerUserId, accessId });
    return NextResponse.json({ ok: true, proposals });
  } catch (error) {
    console.error('Dealer maintenance schedule proposals GET failed.', error);
    return NextResponse.json({ ok: false, error: 'Failed to load maintenance schedule proposals.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const {dealerUserId,staffId} = await activeDealer();
  if (!dealerUserId) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App login is required.' }, { status: 401 });
  }
  if (!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin))
    return NextResponse.json({ok:false,error:'Maintenance access is not available.'},{status:403});
  let draft: DealerMaintenanceScheduleProposalInput;
  try {
    draft = (await request.json()) as DealerMaintenanceScheduleProposalInput;
  } catch {
    return NextResponse.json({ ok: false, error: 'Send a valid maintenance schedule.' }, { status: 400 });
  }
  try {
    draft.schedulerStaffId=staffId;
    const created = await createDealerMaintenanceSchedule({ dealerUserId, draft });
    const asset = await getDealerTrackedAsset(dealerUserId, created.accessId);
    return NextResponse.json({ ok: true, asset, maintenanceRecordId: created.maintenanceRecordId });
  } catch (error) {
    const outcome = proposalError(error);
    if (outcome.status === 500) {
      console.error('Dealer maintenance schedule proposal POST failed.', error);
    }
    return NextResponse.json({ ok: false, error: outcome.message }, { status: outcome.status });
  }
}

export async function PATCH(request: NextRequest) {
  const {dealerUserId,staffId} = await activeDealer();
  if (!dealerUserId) {
    return NextResponse.json({ ok: false, error: 'Dealer or Supplier App login is required.' }, { status: 401 });
  }
  if (!isTrustedRequestOrigin(request.headers.get('origin'),new URL(request.url).origin))
    return NextResponse.json({ok:false,error:'Maintenance access is not available.'},{status:403});
  let draft: DealerMaintenanceScheduleProposalInput & { proposalId?: unknown };
  try {
    draft = (await request.json()) as DealerMaintenanceScheduleProposalInput & { proposalId?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Send a valid maintenance schedule.' }, { status: 400 });
  }
  const proposalId = String(draft.proposalId ?? '').trim();
  if (!proposalId) {
    return NextResponse.json({ ok: false, error: 'Choose the pending proposal to edit.' }, { status: 400 });
  }
  try {
    draft.schedulerStaffId=staffId;
    const created = await createDealerMaintenanceSchedule({ dealerUserId, proposalId, draft });
    const asset = await getDealerTrackedAsset(dealerUserId, created.accessId);
    return NextResponse.json({ ok: true, asset, maintenanceRecordId: created.maintenanceRecordId });
  } catch (error) {
    const outcome = proposalError(error);
    if (outcome.status === 500) {
      console.error('Dealer maintenance schedule proposal PATCH failed.', error);
    }
    return NextResponse.json({ ok: false, error: outcome.message }, { status: outcome.status });
  }
}
