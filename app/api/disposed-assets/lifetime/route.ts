import {getServerSession} from '../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../lib/asset-register-account-access';
import {lifetimeData} from '../../../../lib/disposal-report-db';

export async function POST(request:Request) {
  const session = await getServerSession({allowBusinessWorkspace:true,requireActive:true});
  if (!session || !await getAssetRegisterAccountAccess(session)) return new Response(null,{status:403});
  const ids = await request.json().catch(()=>null);
  if (!Array.isArray(ids) || !ids.length || ids.length>200 ||
    ids.some(id=>typeof id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))) {
    return new Response(null,{status:400});
  }
  const data = await lifetimeData(session.user.id,ids);
  return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
