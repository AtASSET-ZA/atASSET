import type {NextRequest} from 'next/server';
import {getServerSession} from '../../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../../lib/asset-register-account-access';
import {getDb} from '../../../../../lib/db';
import {listUnifiedAssetHistory} from '../../../../../lib/asset-history';

export const dynamic = 'force-dynamic';

// A seller may read their own disposal log after a claim, never the live asset.
export async function GET(request: NextRequest, {params}: {params:{eventId:string}}) {
  const session = await getServerSession({allowBusinessWorkspace:true});
  if (!session || !await getAssetRegisterAccountAccess(session)) return new Response(null,{status:403});
  const owner = session.user.id;
  const {rows:[receipt]} = await getDb().query<{id:string;title:string;serialNumber:string}>(`
    SELECT asset_register_item_id AS id, asset_snapshot_json->>'title' AS title,
      asset_snapshot_json->>'serialNumber' AS "serialNumber"
    FROM asset_lifecycle_events WHERE owner_user_id=$1 AND id::text=$2
      AND event_type='disposed' AND transfer_status='claimed'`, [owner,params.eventId]);
  if (!receipt?.id) return new Response(null,{status:404});
  const query = request.nextUrl.searchParams;
  const options = {owner:true, receiptOnly:true, recordCorrections:false, category:query.get('category') || undefined};
  if (query.get('format')==='pdf') {
    const {assetHistoryPdfResponse} = await import('../../../../../lib/asset-history-report');
    return assetHistoryPdfResponse(request,owner,receipt,options);
  }
  return Response.json(await listUnifiedAssetHistory(owner,receipt.id,{...options,before:query.get('before') || undefined}),
    {headers:{'Cache-Control':'private, no-store'}});
}
