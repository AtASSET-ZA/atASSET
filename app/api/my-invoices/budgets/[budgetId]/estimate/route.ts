import {NextResponse} from 'next/server';
import {getOwnerAppAccess, ownerAppCan, ownerAppCanAccessAsset} from '../../../../../../lib/owner-app-access';
import {getDesktopScope} from '../../../../../../lib/desktop-workspace';
import {resolveOwnerWorkspaceContext,getWorkspaceAssetIds} from '../../../../../../lib/owner-workspace-access';
import {listCostBudgetsWithProgress, membershipEstimate} from '../../../../../../lib/cost-budgets';

export const runtime='nodejs';

// Read-only preview. Reuse the saved filters, never caller-supplied owner or spending figures.
export async function POST(request: Request,{params}:{params:{budgetId:string}}) {
  const unavailable=()=>NextResponse.json({amount:null},{status:403});
  const body = await request.json().catch(()=>null);
  const ids:unknown = body?.ids;
  if(!Array.isArray(ids) || !ids.length || ids.length>10000 || ids.some(id=>typeof id!=='string')) return unavailable();
  let owner:string, allowed:(id:string)=>boolean;
  const desktop=await getDesktopScope(new URL(request.url).searchParams.get('desktopMembershipId') || undefined);
  if(desktop) {
    const auth=await resolveOwnerWorkspaceContext(request);
    if(!auth.ok) return auth.response;
    const scope=await getWorkspaceAssetIds(auth.context);
    if(!scope || !desktop.grant.permissions.manageBudgets) return unavailable();
    owner=auth.context.ownerUserId;
    allowed=id=>scope.has(id);
  } else {
    const access=await getOwnerAppAccess();
    if(!access || !ownerAppCan(access,'manage_finance')) return unavailable();
    owner=access.ownerUserId;
    allowed=id=>ownerAppCanAccessAsset(access,id);
  }
  if(!ids.every(allowed)) return unavailable();
  const budgets=await listCostBudgetsWithProgress(owner,{recordAlerts:false});
  const budget=budgets.find(b=>b.id===params.budgetId);
  if(!budget || budget.revision!==body.revision || (budget.assetId && !allowed(budget.assetId))
    || budget.groupAssetIds?.some(id=>!allowed(id))) return unavailable();
  const amount=await membershipEstimate(owner,budget,ids);
  return NextResponse.json({amount},{headers:{'Cache-Control':'private, no-store'}});
}
