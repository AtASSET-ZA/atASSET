import {NextRequest, NextResponse} from 'next/server';
import {accountTankScan} from '../../../../../../lib/tank-scan-location';
import {resolveOwnerWorkspaceContext} from '../../../../../../lib/owner-workspace-access';
import {FuelDuplicateError, storageHistory, changeStorageMovement} from '../../../../../../lib/fuel-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function movements(request: NextRequest, {params}: {params:{storageId:string}}) {
  const result = await resolveOwnerWorkspaceContext(request,{ledger:'fuel'});
  if (!result.ok) return result.response;
  if (result.context.team || accountTankScan(request)) {
    return NextResponse.json({error:'Open Fuel Storage as the owner.'},{status:403});
  }
  const userId = result.context.ownerUserId;
  try {
    if (request.method === 'GET') {
      return NextResponse.json({rows:await storageHistory(userId,params.storageId === 'all' ? null : params.storageId)});
    }
    const data = await request.formData();
    const proof = data.get('proof');
    await changeStorageMovement(userId,params.storageId,JSON.parse(String(data.get('movement'))),
      proof instanceof File && proof.size ? proof : null,
      {userId:result.context.actorUserId,name:result.context.actorName,email:result.context.actorEmail});
    return NextResponse.json({ok:true});
  } catch (error) {
    if (error instanceof FuelDuplicateError) return NextResponse.json({duplicate:true,error:error.message},{status:409});
    return NextResponse.json({error:error instanceof Error && !('code' in error) ? error.message : 'Could not complete this movement. Refresh history and try again.'},{status:400});
  }
}

export {movements as GET, movements as POST};
