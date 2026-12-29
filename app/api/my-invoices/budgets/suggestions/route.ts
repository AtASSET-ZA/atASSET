import { NextResponse } from 'next/server';
import { suggestCostBudgets } from '../../../../../lib/cost-budgets';
import { getOwnerAppAccess, ownerAppCan, ownerAppCanAccessAsset } from '../../../../../lib/owner-app-access';
import { getWorkspaceAssetIds, resolveOwnerWorkspaceContext } from '../../../../../lib/owner-workspace-access';

export const runtime = 'nodejs';

// Read-only. The client supplies filters, never an owner ID or expenditure totals.
export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const unavailable = (status: number) => NextResponse.json({ suggestions: [] }, { status, headers });
  const body = await request.json().catch(() => null);
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 10000 ||
      ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length ||
      typeof body.shared !== 'boolean' || typeof body.includeVat !== 'boolean' ||
      typeof body.includeFuelSlipCosts !== 'boolean') return unavailable(400);

  const auth = await resolveOwnerWorkspaceContext(request, { ledger: 'cost' });
  if (!auth.ok) return auth.response;
  const { team, ownerUserId } = auth.context;
  if (team) {
    const permissions = team.grant.permissions;
    if (!permissions.manageBudgets || !permissions.viewBudgets ||
        !permissions.viewCosts || !permissions.viewFuelCosts) return unavailable(403);
    const scope = await getWorkspaceAssetIds(auth.context);
    if (!scope || !ids.every(id => scope.has(id))) return unavailable(403);
  } else {
    const access = await getOwnerAppAccess();
    if (new URL(request.url).searchParams.has('desktopMembershipId') ||
        !access || access.ownerUserId !== ownerUserId || !ownerAppCan(access, 'manage_finance') ||
        !ids.every(id => ownerAppCanAccessAsset(access, id))) return unavailable(403);
  }
  try {
    const suggestions = await suggestCostBudgets(ownerUserId, ids, body.shared, body);
    return NextResponse.json({ suggestions }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('COST_BUDGET_')) return unavailable(400);
    console.error('Budget suggestion lookup failed', error);
    return unavailable(500);
  }
}
