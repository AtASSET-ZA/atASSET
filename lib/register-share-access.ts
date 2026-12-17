import {canUpdate, type PermissionSelection} from './asset-permissions';
import {financierActions} from './financier-permissions';
import {shareLifecycleSql} from './asset-share-links';
import type {PoolClient} from 'pg';
import {readLeadPage} from './guest-leads';
import {externalLeadAccess,ExternalLeadAccessError} from './external-lead-access';
import {actionFields,licenceShareActions,unsharedBusinessDetails,type Audience} from './register-paperwork';
import {specialistSection} from './register-audience-report';

// Check the current grant under the same database lock as the write. A
// category can change without affecting the coarse action (e.g. "cover").
function sameSelection(before?: PermissionSelection, current?: PermissionSelection) {
  if (!before || !current) return before === current;
  return (['view', 'update'] as const).every(column =>
    Array.isArray(current[column]) && current[column].length === before[column].length &&
      before[column].every(key => current[column].includes(key)));
}

// A single field can be granted through different actions on each kind of link.
// Resolve that action against the very same lead we check and lock for the write.
type ShareAction = string | ((audience:Audience, granted:string[], selection?:PermissionSelection)=>string|undefined);
export async function registerShareAccess(token:string,id:string,requested:ShareAction, requireUpdate=false) {
  const lead=await readLeadPage(token);
  const audience=lead?.details?.audience;
  if(!lead || !audience || !lead.share.assets.some(asset=>asset.assetId===id))throw new ExternalLeadAccessError('Share unavailable.',404);
  const {user,access,recipientProfile}=await externalLeadAccess(lead);
  if (specialistSection[audience] && unsharedBusinessDetails(recipientProfile,audience)) throw new ExternalLeadAccessError('These asset details were not shared.',403);
  const granted = audience==='Licence renewal partner' && !lead.details?.permissionSelection ? licenceShareActions(lead.details?.roleActions) : lead.details?.roleActions ?? [];
  const selection=lead.details?.permissionSelection;
  const action=typeof requested==='string' ? requested : requested(audience,granted,selection);
  if (!action) throw new ExternalLeadAccessError('Permission required.',403);
  if (action==='history') throw new ExternalLeadAccessError('History is available to the asset owner.',403);
  if(!user || !['active','owner','read-only'].includes(access) || (access==='read-only' && action!=='files'))throw new ExternalLeadAccessError('Sign in to use this action.',403);
  if (requireUpdate && (access==='read-only' || lead.details?.assetLinkAccess==='view-only')) throw new ExternalLeadAccessError('This share is view only.',403);
  const board = action==='accountingPaperwork';
  const category = action==='addPhotos' ? 'photos' : action==='upload' ? 'documents' :
    action==='location' ? 'location' : action==='claims' ? 'claims' :
    ['serialNumber','yearModel','updateAsset'].includes(action) ? 'identity' : '';
  if (category && !canUpdate(selection,category)) throw new ExternalLeadAccessError('Permission required.',403);
  const required = board ? granted.filter(key=>actionFields('accounting',key).length>0)
    : audience==='Licence renewal partner' && action==='updateAsset' ? ['assetIdentity','yearModel'] : [action];
  if(board && (audience!=='Accountant' || !required.length))throw new ExternalLeadAccessError('Accounting permission required.',403);
  if(action!=='files' && !required.every(key=>granted.includes(key)))throw new ExternalLeadAccessError('Permission required.',403);
  const lock=async(db:PoolClient, memberIds = [id])=>{
    const asset=await db.query(`SELECT id FROM asset_register_items a WHERE id=$1::uuid AND user_id=$2
      AND EXISTS (SELECT 1 FROM asset_share_links s WHERE s.token=$3 AND s.user_id=a.user_id AND s.revoked_at IS NULL AND ${shareLifecycleSql('s.disposed')}) FOR SHARE`,[id,lead.ownerId,token]);
    if (!asset.rowCount) throw new ExternalLeadAccessError('Asset unavailable.',403);
    if (user.id!==lead.ownerId && (await (await import('./received-grants')).currentSourceAssets(user,lead.ownerId,token,memberIds,db)).length!==memberIds.length) throw new ExternalLeadAccessError('Share permissions changed.',403);
    const result=await db.query(`SELECT token,umbrella_id,lead_details FROM asset_share_links WHERE token=$1 AND user_id=$2 AND revoked_at IS NULL
      AND NOT ($6=ANY(removed_recipient_ids)) AND lead_details->>'audience'=$3 AND ($4='files' OR $3='Financier' OR lead_details->'roleActions' ?& $7::text[]
        OR ($3='Licence renewal partner' AND $4 IN ('assetIdentity','yearModel','updateAsset') AND lead_details->'roleActions' ? 'updateAsset'))
      AND (umbrella_id IS NOT NULL OR $5::uuid[] <@ asset_ids) FOR SHARE`,[token,lead.ownerId,audience,action,memberIds,user.id,required]);
    if(!result.rowCount || (requireUpdate && result.rows[0].lead_details?.assetLinkAccess==='view-only'))
      throw new ExternalLeadAccessError('Permission changed.',403);
    if (!sameSelection(selection,result.rows[0].lead_details?.permissionSelection))
      throw new ExternalLeadAccessError('Permissions changed. Reopen the asset.',403);
    if ((action==='files' || action==='claims') &&
        JSON.stringify(lead.details?.claimFileIds)!==JSON.stringify(result.rows[0].lead_details?.claimFileIds))
      throw new ExternalLeadAccessError('Claim attachments changed. Reopen the asset.',403);
    if (action==='files') {
      const current=result.rows[0].lead_details;
      const access=audience==='Insurer' ? 'insuranceFileAccess' : 'accountingFileAccess';
      if (lead.details?.linkedDocuments!==current?.linkedDocuments || lead.details?.[access]!==current?.[access] || JSON.stringify(lead.details?.documentIds)!==JSON.stringify(current?.documentIds))
        throw new ExternalLeadAccessError('Shared files changed. Reopen the asset.',403);
    }
    if(audience==='Financier' && action!=='files' && !required.every(key=>financierActions(result.rows[0].lead_details).includes(key)))
      throw new ExternalLeadAccessError('Permission changed.',403);
    if((audience==='Financier' || audience==='Insurer') && result.rows[0].lead_details?.assetLinkAccess!==lead.details?.assetLinkAccess)
      throw new ExternalLeadAccessError('Access changed. Reopen the asset.',403);
    if(audience==='Financier' && (result.rows[0].lead_details?.includeFinanceFigures ?? true)!==(lead.details?.includeFinanceFigures ?? true))
      throw new ExternalLeadAccessError('Finance permissions changed. Reopen the asset.',403);
    if(result.rows[0].umbrella_id && (await db.query('SELECT asset_id FROM asset_group_members WHERE group_id=$1 AND asset_id=ANY($2::uuid[]) FOR SHARE',[result.rows[0].umbrella_id,memberIds])).rowCount!==memberIds.length)throw new ExternalLeadAccessError('Asset unavailable.',403);
  };
  return {lead,owner:lead.ownerId,user,audience,section:specialistSection[audience],lock};
}

type IdentityAction='serialNumber'|'addPhotos'|'updateAsset'|'assetIdentity'|'yearModel';

export async function specialistIdentityAccess(token:string,id:string,action:IdentityAction) {
  const scope = await registerShareAccess(token,id,action,true);
  const scopedIdentity = scope.lead.details?.permissionSelection && ['Insurer','Accountant'].includes(scope.audience)
    && (action==='serialNumber' || action==='addPhotos');
  if (!scopedIdentity && scope.audience !== 'Licence renewal partner' && scope.audience!=='Financier' && !(scope.audience==='Accountant' && action==='addPhotos')) throw new ExternalLeadAccessError('Asset identity permission required.',403);
  return {...scope, assetId:id};
}

export async function licenceIdentityAccess(token:string,id:string,action:IdentityAction) {
  const scope=await specialistIdentityAccess(token,id,action);
  if (scope.audience!=='Licence renewal partner') throw new ExternalLeadAccessError('Licence share required.',403);
  return scope;
}
