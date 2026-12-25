import { NextRequest, NextResponse } from 'next/server';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { getServerSession } from '../../../../lib/auth-session';
import { retryDatabaseRead } from '../../../../lib/database-read-retry';
import type { FacilityBalance } from '../../../../lib/finance-summary';
import { accountingView } from '../../../../lib/owner-view-accounting';
import { financeView } from '../../../../lib/owner-view-finance';
import { insuranceView } from '../../../../lib/owner-view-insurance';
import { licenceView } from '../../../../lib/owner-view-licence';
import type { OwnerViewSummary, SpecialistView } from '../../../../lib/owner-view-types';
import { localDay } from '../../../../lib/paperwork-review';
import { buildAudienceReport } from '../../../../lib/register-audience-data';
import type { AudienceReport, ReportRow } from '../../../../lib/register-audience-report';
import type { Audience } from '../../../../lib/register-paperwork';
import { isTrustedRequestOrigin } from '../../../../lib/trusted-request-origin';

type ViewDefinition = {
  audience: Audience;
  format: (row: ReportRow, today: string, facilities?: FacilityBalance[]) => OwnerViewSummary;
};
const views: Record<SpecialistView, ViewDefinition> = {
  insurance: { audience: 'Insurer', format: insuranceView },
  finance: { audience: 'Financier', format: financeView },
  accounting: { audience: 'Accountant', format: accountingView },
  licence: { audience: 'Licence renewal partner', format: licenceView },
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  if (!isTrustedRequestOrigin(request.headers.get('origin'), origin) ||
      searchParams.has('desktopMembershipId') || searchParams.has('accountantShareId') || searchParams.has('accountantRegisterId')) {
    return reply({ ok: false, error: 'Register view unavailable.' }, 403);
  }

  const session = await getServerSession({ requireActive: true });
  if (!session?.user?.id) return reply({ ok: false, error: 'Sign in to your register.' }, 401);
  const access = await getAssetRegisterAccountAccess(session);
  if (access?.accountType !== 'owner') return reply({ ok: false, error: 'Register view unavailable.' }, 403);

  const body = await request.json().catch(() => null);
  if (typeof body?.view !== 'string' || !Object.hasOwn(views, body.view) ||
      !Array.isArray(body.assetIds) || !body.assetIds.length || body.assetIds.length > 50 ||
      body.assetIds.some((id: unknown) => typeof id !== 'string' || !uuid.test(id))) {
    return reply({ ok: false, error: 'Invalid asset selection or view.' }, 400);
  }
  const view = body.view as SpecialistView;
  const { audience, format } = views[view];
  const ids = [...new Set<string>(body.assetIds.map((id: string) => id.toLowerCase()))];
  const today = localDay();
  try {
    // The owner-card report verifies the owner and requested lifecycle and orders rows by requested ID.
    const report: AudienceReport = await retryDatabaseRead(() =>
      buildAudienceReport(session.user.id, ids, audience, today, undefined, true, undefined, body.disposed === true));
    const items: Record<string, OwnerViewSummary> = {};
    ids.forEach((id, index) => {
      items[id] = format(report.rows[index], today, report.facilitiesByAsset?.[id]);
    });
    return reply({ ok: true, view, items });
  } catch (error) {
    if (error instanceof Error && error.message === 'Asset selection changed.') {
      return reply({ ok: false, error: 'Asset selection changed. Refresh the register.' }, 409);
    }
    return reply({ ok: false, error: 'Could not load this view. Please try again.' }, 503);
  }
}
