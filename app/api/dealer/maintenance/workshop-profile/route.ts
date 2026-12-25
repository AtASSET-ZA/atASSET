import {getServerSession,isDealerAppSession} from '../../../../../lib/auth-session';
import {getAccountProfile} from '../../../../../lib/account-profile';
import {dealerRoleCan} from '../../../../../lib/dealer-app-access';
import {scheduleRecipients} from '../../../../../lib/dealer-schedule-recipients';

export const dynamic='force-dynamic';
export async function GET(){
  const session=await getServerSession({allowBusinessWorkspace:true,allowDealerApp:true});
  if(!session?.user)return Response.json({}, {status:401});
  const profile=await getAccountProfile(session.user,{businessToolsFor:session});
  if(profile.accountType!=='dealer'||profile.accountStatus!=='active'||
      (isDealerAppSession(session)&&!dealerRoleCan(session.dealerApp.role,'maintenance')))
    return Response.json({}, {status:403});
  const {staff}=await scheduleRecipients(session.user.id,[]);
  const names=staff.filter(person=>!isDealerAppSession(session)||person.value===session.dealerApp.staffId)
    .map(person=>person.label);
  return Response.json({company:profile.businessName || profile.displayName, names},
    {headers:{'Cache-Control':'private, no-store'}});
}
