import { NextResponse } from 'next/server';
import { listBudgetCostEntries } from '../../../../../../lib/cost-budgets';
import { getOwnerAppAccess, ownerAppCan } from '../../../../../../lib/owner-app-access';
import { getWorkspaceAssetIds, resolveOwnerWorkspaceContext } from '../../../../../../lib/owner-workspace-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store, max-age=0' };
const errorResponse = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status, headers });

export async function GET(request: Request, { params }: { params: { budgetId: string } }) {
  const resolved = await resolveOwnerWorkspaceContext(request, { ledger: 'cost' });
  if (!resolved.ok) return resolved.response;
  const { ownerUserId, team } = resolved.context;
  const query = new URL(request.url).searchParams;
  const assetId = query.get('assetId');
  const page = Number(query.get('page') ?? '1');
  if (!assetId || !Number.isSafeInteger(page) || page < 1) {
    return errorResponse('Choose a valid asset and page.', 400);
  }
  try {
    let allowedIds: readonly string[] | null;
    if (team) {
      const permissions = team.grant.permissions;
      if (!permissions.viewBudgets || !permissions.viewCosts || !permissions.viewFuelCosts) {
        return errorResponse('Cost details are unavailable.', 403);
      }
      allowedIds = Array.from(await getWorkspaceAssetIds(resolved.context) ?? []);
    } else {
      const access = await getOwnerAppAccess();
      if (query.has('desktopMembershipId') || !access || access.ownerUserId !== ownerUserId || !ownerAppCan(access, 'manage_finance')) {
        return errorResponse('Cost details are unavailable.', 403);
      }
      allowedIds = access.assetScope === 'all' ? null : access.accessibleAssetIds;
    }
    const result = await listBudgetCostEntries(ownerUserId, params.budgetId, assetId, page, allowedIds, query.get('category') ?? '');
    if (!result) return errorResponse('This budget or asset is unavailable.', 404);
    if ((query.has('periodKey') && result.periodKey !== query.get('periodKey'))
      || (query.has('revision') && String(result.revision) !== query.get('revision'))) {
      return errorResponse('The budget has changed. Refresh to see the latest costs.', 409);
    }
    return NextResponse.json({ ok: true, entries: result.entries, total: result.total, pageSize: result.pageSize, hasMore: result.hasMore }, { headers });
  } catch (error) {
    console.error('Unable to load budget cost entries.', error);
    return errorResponse('Could not load cost entries. Please try again.', 500);
  }
}
