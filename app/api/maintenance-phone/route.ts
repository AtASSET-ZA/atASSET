import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAnyServerSession } from '../../../lib/auth-session';
import { getManagedTeamActor } from '../../../lib/team-login';
import { getAccountProfile } from '../../../lib/account-profile';
import { isTrustedNotificationRequest } from '../../../lib/notification-request-origin';
import { validatePushSubscription } from '../../../lib/push-policy';
import { getPushDevice, registerPushDevice, removePushDevice, pushKeys, pushPreferences, type PushIdentity } from '../../../lib/push-store';
import { websiteMaintenanceEvents } from '../../../lib/website-maintenance-push';

export const dynamic='force-dynamic';
const cookie='atasset_maintenance_device';
const json=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
async function viewer():Promise<PushIdentity|null>{
  const session=await getAnyServerSession();
  if(session?.user){
    const profile=await getAccountProfile(session.user);
    if(profile.accountStatus!=='active')return null;
    return {app:profile.accountType==='owner'?'owner':'dealer',accountId:session.user.id,memberId:'web:user:'+session.user.id,version:1};
  }
  const actor=await getManagedTeamActor();
  return actor?.managedGrantId?{app:'owner',accountId:actor.id,memberId:'web:managed:'+actor.managedGrantId,version:1}:null;
}
export async function GET(request:Request){
  const who=await viewer();
  if(!who)return json({ok:false},401);
  const device=await getPushDevice(who,cookies().get(cookie)?.value);
  const allowed=(await pushPreferences(who)).maintenance;
  const params=new URL(request.url).searchParams;
  if(params.has('event')){
    if(!allowed||!device?.enabled||device.id!==params.get('device'))return json({ok:false},403);
    const event=(await websiteMaintenanceEvents(who)).find(item=>item.id===params.get('event'));
    return event?json({ok:true,event}):json({ok:false},404);
  }
  return json({ok:true,viewer:who.memberId,allowed,enabled:Boolean(device?.enabled),publicKey:(await pushKeys()).public_key});
}
export async function POST(request:Request){
  if(!isTrustedNotificationRequest(request))return json({ok:false},403);
  const who=await viewer();
  if(!who)return json({ok:false},401);
  try{
    if(Number(request.headers.get('content-length'))>8192)return json({ok:false},413);
    const raw=await request.text();
    if(raw.length>8192)return json({ok:false},413);
    const body=JSON.parse(raw);
    if(body.viewer!==who.memberId)return json({ok:false},403);
    const previous=await getPushDevice(who,cookies().get(cookie)?.value);
    const response=json({ok:true});
    if(body.action==='disable'){
      if(previous)await removePushDevice(who.app,previous.id);
      response.cookies.delete(cookie);
    }else if(body.action==='enable' && (await pushPreferences(who)).maintenance){
      const id=await registerPushDevice(who,validatePushSubscription(body.subscription));
      if(previous)await removePushDevice(who.app,previous.id);
      response.cookies.set(cookie,id,{httpOnly:true,sameSite:'strict',path:'/',secure:process.env.NODE_ENV==='production',maxAge:31536000});
    }else return json({ok:false},400);
    return response;
  }catch{return json({ok:false},400);}
}
