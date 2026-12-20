import {unsharedBusinessDetails} from './register-paperwork';
import {shareLifecycleSql} from './asset-share-links';
import type { PoolClient } from 'pg';
import { externalLeadAccess, leadAllows, ExternalLeadAccessError } from './external-lead-access';
import { readLeadPage } from './guest-leads';
import type { ExternalSharePermission } from './external-share-permissions';

// Operational links can only use actions belonging to their selected sections.
// Full exports and history combine sections that the owner may have withheld.
const operationalCategory: Partial<Record<ExternalSharePermission,string>> = {
  serialNumber:'identity', usage:'usage', condition:'usage', location:'location', addPhotos:'photos',
  marketPrice:'values', suggestValue:'values', replacementPrice:'values',
  addMaintenance:'maintenance', maintenanceSchedules:'maintenance', loggedProblems:'maintenance',
  maintenanceReports:'maintenance', viewParts:'parts', addParts:'parts', costOfOwnership:'costs',
  addCosts:'costs', documents:'documents', addDocuments:'documents',
};

export async function requireLiveSharedAsset(token: string, assetId: string, permission: ExternalSharePermission | 'reply', write = false, report?:'valuation'|'depreciation') {
  const lead = await readLeadPage(token);
  if (!lead || !lead.share.assets.some(asset => asset.assetId === assetId)) throw new ExternalLeadAccessError('This asset permission is no longer available.',403);
  const {access,user,business,recipientProfile,maintenanceStaff} = await externalLeadAccess(lead);
  if(maintenanceStaff && permission!=='reply' && operationalCategory[permission]==='maintenance' &&
     !(await import('./dealer-app-access')).dealerRoleCan(maintenanceStaff.role,'maintenance'))
    throw new ExternalLeadAccessError('Maintenance access is not available.',403);
  const selection = lead.details?.permissionSelection;
  if (selection && permission !== 'reply') {
    if (!write && permission==='loggedProblems') permission='maintenanceReports';
    const category=operationalCategory[permission];
    if (!category || !selection.view.includes(category) || !leadAllows(lead, permission) ||
        (write && (lead.details?.assetLinkAccess!=='allow-updating' || !selection.update.includes(category)))) {
      throw new ExternalLeadAccessError('This action was not shared.',403);
    }
  }
  const finance = lead.details?.audience==='Financier';
  const financeReport = finance && (report==='valuation'||report==='depreciation') && permission==='allReports' && !write && lead.details?.downloadReports &&
    lead.details.assetLinkAccess!=='view-only' && !unsharedBusinessDetails(recipientProfile,'Financier');
  if (finance && permission==='allReports' && !financeReport) throw new ExternalLeadAccessError('Report unavailable.',403);
  if (access !== 'owner' && !financeReport && !(permission === 'reply' ? lead.details?.allowReply === true : leadAllows(lead, permission))) throw new ExternalLeadAccessError('This action was not shared.',403);
  if (!user || !(write ? ['active','owner'].includes(access) : ['active','read-only','owner'].includes(access))) throw new ExternalLeadAccessError('Sign in with an authorised account.',403);
  if(business && write && permission!=='reply') await (await import('./business-credits')).ensureCreditSchema();
  return {lead,user,token,assetId,permission,business,...(maintenanceStaff ? {schedulerStaffId:maintenanceStaff.id} : {})};
}

/** Recheck the token and current umbrella membership inside any write transaction. */
export async function lockLiveSharedAsset(client: Pick<PoolClient,'query'>, scope: Omit<Awaited<ReturnType<typeof requireLiveSharedAsset>>, 'business'>) {
  const live = await client.query(`SELECT id FROM asset_register_items a WHERE id=$1::uuid AND user_id=$2
    AND EXISTS (SELECT 1 FROM asset_share_links s WHERE s.token=$3 AND s.user_id=a.user_id AND s.revoked_at IS NULL AND ${shareLifecycleSql('s.disposed')}) FOR SHARE`, [scope.assetId, scope.lead.ownerId,scope.token]);
  if (!live.rows.length) throw new ExternalLeadAccessError('This asset is no longer available.',403);
  if (scope.user.id!==scope.lead.ownerId && !(await (await import('./received-grants')).currentSourceAssets(scope.user,scope.lead.ownerId,scope.token,[scope.assetId],client)).length) throw new ExternalLeadAccessError('Share permissions changed.',403);
  const result = await client.query(`SELECT token, umbrella_id FROM asset_share_links s WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL
    AND NOT ($3=ANY(removed_recipient_ids))
    AND (lead_details->'permissionSelection') IS NOT DISTINCT FROM $7::jsonb
    AND ($7::jsonb IS NULL OR $5 IN ('reply','viewParts','maintenanceReports','costOfOwnership') OR lead_details->>'assetLinkAccess'='allow-updating')
    AND ($3=$2 OR ($5='reply' AND lead_details->>'allowReply'='true') OR ($5<>'reply' AND lead_details->'permissions'->>$5='true'))
    AND ($3=$2 OR (coalesce(lead_details->>'recipientUserId','')='' AND coalesce(lead_details->>'recipientEmail','')='' AND (lead_details->>'accessMode' IN ('signed-in','owner-approval') OR coalesce(lead_details->>'recipientWhatsApp','')<>'')) OR lead_details->>'recipientUserId'=$3 OR (coalesce(lead_details->>'recipientUserId','')='' AND lower(lead_details->>'recipientEmail')=lower($6)))
    AND ((umbrella_id IS NULL AND asset_ids @> ARRAY[$4::uuid]) OR (umbrella_id IS NOT NULL AND EXISTS(SELECT 1 FROM asset_groups g JOIN asset_group_members m ON m.group_id=g.id WHERE g.id=s.umbrella_id AND g.user_id=$2 AND m.asset_id=$4::uuid)))
    FOR SHARE`,[scope.token,scope.lead.ownerId,scope.user.id,scope.assetId,scope.permission,scope.user.email,JSON.stringify(scope.lead.details?.permissionSelection) ?? null]);
  if(!result.rows.length) throw new ExternalLeadAccessError('This asset permission is no longer available.',403);
  if (result.rows[0].umbrella_id) {
    const member = await client.query(`SELECT m.asset_id FROM asset_groups g JOIN asset_group_members m ON m.group_id=g.id WHERE g.id=$1 AND g.user_id=$2 AND m.asset_id=$3::uuid FOR SHARE OF g,m`,[result.rows[0].umbrella_id,scope.lead.ownerId,scope.assetId]);
    if (!member.rows.length) throw new ExternalLeadAccessError('This asset is no longer in the shared group.',403);
  }

}
