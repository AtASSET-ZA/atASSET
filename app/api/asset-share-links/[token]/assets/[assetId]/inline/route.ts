import {randomUUID} from 'node:crypto';
import type {NextRequest} from 'next/server';
import {assetFieldRules} from '../../../../../../../lib/asset-field-rules';
import {setAssetHistoryActor} from '../../../../../../../lib/asset-history-schema';
import {canUpdate, type PermissionSelection} from '../../../../../../../lib/asset-permissions';
import {getAssetRegisterItemById,prepareAssetRegisterRevaluation,updateSharedAssetDetails,withAssetInputTransaction} from '../../../../../../../lib/asset-register-db';
import {businessBody,businessError,businessJson,requireBusinessOrigin} from '../../../../../../../lib/business-network-api';
import {ExternalLeadAccessError} from '../../../../../../../lib/external-lead-access';
import {licenceApplies} from '../../../../../../../lib/licence-share-readiness';
import {checkOriginal,InlineEditError,parseInlineEdit,savePaperworkField} from '../../../../../../../lib/owner-inline-edit';
import type {OwnerInlineField} from '../../../../../../../lib/owner-inline-fields';
import {allowedPaperworkField} from '../../../../../../../lib/paperwork-permissions';
import {specialistSection} from '../../../../../../../lib/register-audience-report';
import {actionFields,PaperworkValidationError,type Audience} from '../../../../../../../lib/register-paperwork';
import {lockLinkedPaperwork} from '../../../../../../../lib/register-paperwork-db';
import {registerShareAccess} from '../../../../../../../lib/register-share-access';
import {ensureSharedAssetActivity,recordSharedAssetActivity} from '../../../../../../../lib/shared-asset-activity';
import {assetOwnership,ownershipGrant} from '../../../../../../../lib/shared-ownership';
import {ensureSharingFoundation,recordSharingUsage} from '../../../../../../../lib/sharing-foundation';

export const dynamic='force-dynamic';
type Context={params:{token:string;assetId:string}};

function grantFor(field:OwnerInlineField, audience:Audience, actions:string[], selection?:PermissionSelection) {
  const section=specialistSection[audience];
  if (!section) return;
  const licence=section==='license';
  if (field==='serialNumber') {
    if (!canUpdate(selection,'identity')) return;
    if (licence && actions.includes('assetIdentity')) return 'assetIdentity';
    return selection || section==='finance' || licence ? 'serialNumber' : undefined;
  }
  if (field==='registeredOwner' || field==='engineNumber') {
    const category=licence ? (field==='registeredOwner' ? 'ownership' : 'registration') : 'identity';
    if (!canUpdate(selection,category)) return;
    if (selection && (section==='insurance' || section==='accounting') && actions.includes('serialNumber')) return 'serialNumber';
    return ownershipGrant(audience,field,actions);
  }
  if (allowedPaperworkField(selection,section,field)) return actions.find(action=>actionFields(section,action).includes(field));
}

export async function POST(request:NextRequest,{params:{token,assetId}}:Context) {
  try {
    requireBusinessOrigin(request);
    const edit=parseInlineEdit(await businessBody(request,4096));
    if (!edit) return businessJson({error:'Enter a valid single-line value. To remove a value, open the full editor.'},400);
    const {field,value}=edit;
    const {owner,user,section,lock}=await registerShareAccess(token,assetId,
      (audience,granted,selection)=>grantFor(field,audience,granted,selection),true);
    if (!section) throw new ExternalLeadAccessError('Permission required.',403);
    const identity=field==='serialNumber' || field==='registeredOwner' || field==='engineNumber';
    await prepareAssetRegisterRevaluation();
    if (identity) await Promise.all([ensureSharedAssetActivity(),ensureSharingFoundation()]);
    await withAssetInputTransaction(async db=>{
      if (!identity) await lockLinkedPaperwork(db,owner,section);
      const row=await db.query("SELECT kind FROM asset_register_items WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE",[owner,assetId]);
      if (!row.rowCount) throw new ExternalLeadAccessError('Asset unavailable.',404);
      await lock(db);
      const actorName=user.name || user.email;
      await setAssetHistoryActor(db,user.id,actorName,'Shared link');
      if (!identity) {
        if (section==='accounting' || (section==='license' && !licenceApplies(row.rows[0].kind)))
          throw new ExternalLeadAccessError('This detail does not apply to this asset.',403);
        // The single-field save checks applicability, stale data and linked records.
        // No other fields or private answers are accepted or returned.
        await savePaperworkField(db,owner,user.id,assetId,section,edit);
        return;
      }
      const item=await getAssetRegisterItemById(owner,assetId,db);
      if (!item) throw new ExternalLeadAccessError('Asset unavailable.',404);
      const before=field==='serialNumber' ? (assetFieldRules(item.kind,item.specsJson).serial ? item.serialNumber : undefined)
        : assetOwnership(item)[field];
      if (before===undefined) throw new ExternalLeadAccessError('This detail does not apply to this asset.',403);
      if (!checkOriginal(before,edit)) return;
      await updateSharedAssetDetails(db,owner,assetId,{[field]:value});
      const id=randomUUID();
      await recordSharedAssetActivity(db,{id,ownerId:owner,assetId,actorId:user.id,actorName,action:'Asset details updated',
        before:{[field]:before},after:{[field]:value}});
      await recordSharingUsage({accountId:user.id,actorId:user.id,assetId,token,metric:'contribution',eventKey:'details:'+id},db);
    });
    return businessJson({ok:true});
  } catch (error) {
    if (error instanceof ExternalLeadAccessError) return businessJson({error:error.message},error.status);
    if (error instanceof InlineEditError) return businessJson({error:error.message.startsWith('Open Update asset')
      ? 'This change needs the full editor. Click the detail once to review it.' : error.message},error.status);
    if (error instanceof PaperworkValidationError) return businessJson({error:error.message},400);
    return businessError(error);
  }
}
