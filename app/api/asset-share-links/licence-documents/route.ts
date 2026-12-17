import {NextRequest} from 'next/server';
import {getServerSession} from '../../../../lib/auth-session';
import {getAssetRegisterAccountAccess} from '../../../../lib/asset-register-account-access';
import {getAssetRegisterItemsByRefs} from '../../../../lib/asset-register-db';
import {parseShareAssetIds} from '../../../../lib/asset-share-snapshot';
import {businessBody,businessError,businessJson,requireBusinessOrigin} from '../../../../lib/business-network-api';
import {eligibleShareDocuments} from '../../../../lib/register-share-documents';

export async function POST(request:NextRequest) {
  const session=await getServerSession({requireActive:true,allowOwnerApp:true,allowDealerApp:true});
  if (!session || !await getAssetRegisterAccountAccess(session)) return businessJson({error:'Sign in to share assets.'},403);
  try {
    requireBusinessOrigin(request);
    const {assetIds,audience='Licence renewal partner'}=await businessBody(request);
    if(audience!=='Dealer' && audience!=='Licence renewal partner' && audience!=='Accountant' && audience!=='Financier' && audience!=='Insurer') return businessJson({error:'Choose a valid share audience.'},400);
    const ids=parseShareAssetIds(assetIds);
    const owner=session.user.id;
    const assets=await getAssetRegisterItemsByRefs(ids.map(assetId=>({assetId,userId:owner})),'available');
    const titles=new Map(assets.map(asset=>[asset.id,asset.title]));
    const documents=await eligibleShareDocuments(owner,[...titles.keys()],'Owner',undefined,assets);
    return businessJson({assets:assets.map(({id,title})=>({id,title})),documents:documents.map(doc=>({...doc,assetTitle:titles.get(doc.assetId)}))});
  } catch (error) {
    return businessError(error);
  }
}
