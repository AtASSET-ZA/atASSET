import type { PoolClient } from 'pg';
import { parseScheduleRouting } from './schedule-routing';
import { dealerRoleCan } from './dealer-app-access';
import { getDb } from './db';

export type DealerRecipient = {staffId:string; email:'off'|'dealer'|'custom'; address:string};

export async function scheduleRecipients(dealerId:string, recordIds:string[]) {
  const {listDealerStaff} = await import('./dealer-app');
  const staff = (await listDealerStaff(dealerId))
    .filter(person => person.isActive && dealerRoleCan(person.role,'maintenance'))
    .map(person => ({value:person.id,label:person.displayName}));
  const routes = await getDb().query(`SELECT record_id,routing FROM maintenance_schedule_routes
    WHERE record_id=ANY($1::uuid[]) AND routing->>'dealerId'=$2 AND routing->>'dealerManaged'='true'`,
    [recordIds,dealerId]);
  const recipients: Record<string,DealerRecipient> = {};
  for(const {record_id,routing} of routes.rows) {
    recipients[record_id]={staffId:routing.dealerStaffId || '', email:routing.email,address:routing.address};
  }
  return {staff,recipients};
}

export async function resolveDealerRecipient(client:PoolClient,dealerId:string,value:unknown) {
  const {staffId,email,address} = (value ?? {}) as Partial<DealerRecipient>;
  if(typeof staffId !== 'string' || !['off','dealer','custom'].includes(email || '') || (staffId && email==='dealer'))
    throw new Error('INVALID_DEALER_RECIPIENT');
  let routing;
  try {
    routing=parseScheduleRouting({manager:'dealer',dealerId,email,address});
  } catch {throw new Error('INVALID_DEALER_RECIPIENT');}
  const account = await client.query('SELECT name,email FROM "user" WHERE id=$1',[dealerId]);
  let name=account.rows[0]?.name || 'Dealer or supplier';
  if(staffId){
    const result=await client.query(`SELECT display_name,staff_role FROM dealer_app_staff
      WHERE dealer_user_id=$1 AND id::text=$2 AND is_active FOR SHARE`,[dealerId,staffId]);
    const staff=result.rows[0];
    if(!staff || !dealerRoleCan(staff.staff_role,'maintenance')) throw new Error('INVALID_DEALER_RECIPIENT');
    name=staff.display_name;
  }
  const confirm = email==='custom' && routing.address !== account.rows[0]?.email?.trim().toLowerCase();
  return {name,confirm,routing:{...routing,dealerManaged:true,dealerStaffId:staffId}};
}
