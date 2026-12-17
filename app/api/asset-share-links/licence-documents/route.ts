import {NextRequest} from 'next/server';
import {getServerSession} from '../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../lib/asset-register-account-access';
import {getAssetRegisterItemsByRefs} from '../../../../lib/asset-register-db';
import {parseShareAssetIds} from '../../../../lib/asset-share-snapshot';
import {businessBody,businessError,businessJson,requireBusinessOrigin} from '../../../../lib/business-network-api';
import {getDb} from '../../../../lib/db';
import {ensureSharedAssetActivity} from '../../../../lib/shared-asset-activity';
import {recordedClaimFiles,eligibleShareDocuments} from '../../../../lib/register-share-documents';

export async function POST(request:NextRequest) {
  const session=await getServerSession({requireActive:true,allowOwnerApp:true,allowDealerApp:true});
  if (!session || !await getAssetRegisterAccountAccess(session)) return businessJson({error:'Sign in to share assets.'},403);
  try {
    requireBusinessOrigin(request);
    const {assetIds,includeClaims,audience='Licence renewal partner'}=await businessBody(request);
    if(audience!=='Dealer' && audience!=='Licence renewal partner' && audience!=='Accountant' && audience!=='Financier' && audience!=='Insurer') return businessJson({error:'Choose a valid share audience.'},400);
    const ids=parseShareAssetIds(assetIds);
    const owner=session.user.id;
    const assets=await getAssetRegisterItemsByRefs(ids.map(assetId=>({assetId,userId:owner})),'available');
    const labels=assets.map(({id,title,serialNumber,licenseRegistrationNumber},index)=>{
      const ref=serialNumber || licenseRegistrationNumber;
      return {id,title:assets.length>1 ? title+' · '+(ref || 'Asset '+(index+1)) : title};
    });
    const titles=new Map(labels.map(asset=>[asset.id,asset.title]));
    const owned=[...titles.keys()];
    const documents=await eligibleShareDocuments(owner,owned,'Owner',undefined,assets,true);
    const evidence=audience==='Insurer' && includeClaims===true ?
      (await recordedClaimFiles(owner,owned)).map(file=>({...file,id:'claim:'+file.id,
        preview:'/api/asset-register/'+file.assetId+'/claims?file='+file.id,fileName:file.title})) : [];
    await ensureSharedAssetActivity();
    const {rows}=await getDb().query(`SELECT after_data->>'documentId' AS id, actor_name
      FROM shared_asset_activity WHERE owner_id=$1 AND asset_id=ANY($2::uuid[])
      AND action='Document uploaded' AND actor_id<>$1`,[owner,owned]);
    const contributors=new Map(rows.map(row=>[row.id,row.actor_name]));
    return businessJson({assets:labels,documents:[...documents,...evidence].map(doc=>({
      ...doc,assetTitle:titles.get(doc.assetId),uploadedBy:contributors.get(doc.id)
    }))});
  } catch (error) {
    return businessError(error);
  }
}
