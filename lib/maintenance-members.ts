import type { PoolClient } from 'pg';
import { getDb } from './db';
import { getAccountProfile } from './account-profile';
import { mapTeamGrant, teamIssuerAvailable } from './team-access';
import { ensureTeamAccessSchema } from './team-access-schema';
import { teamCanAccessAsset } from './team-access-policy';

// A grant, not an email address or a matching display name, identifies a team member.
export async function maintenanceMembers(ownerId:string, memberId?:string, client?:PoolClient) {
  await ensureTeamAccessSchema();
  if (!await teamIssuerAvailable(ownerId,await getAccountProfile({id:ownerId}))) return [];
  const result=await (client||getDb()).query(`SELECT g.* FROM team_access g
    WHERE owner_id=$1 AND status='active' AND (expires_at IS NULL OR expires_at>now())
    AND ($2::text IS NULL OR g.id::text=$2)
    AND (g.managed_login AND coalesce(g.username,'') NOT LIKE 'manager:%'
      OR NOT g.managed_login AND EXISTS (SELECT 1 FROM "user" u WHERE u.id=g.member_user_id AND lower(u.email)=g.email))
    ORDER BY display_name ${client?'FOR SHARE OF g':''}`,[ownerId,memberId??null]);
  return result.rows.map(mapTeamGrant).filter(g=>g.permissions.viewMaintenance);
}

export async function checkMaintenanceMember(ownerId:string, memberId:string, asset:{id:string;registerId?:string|null},client?:PoolClient) {
  const [member]=await maintenanceMembers(ownerId,memberId,client);
  if(!member || !teamCanAccessAsset(member,asset)) throw new Error('Select an active team member with maintenance access to this asset.');
  return member;
}
