import DocumentsClient from '../../documents/documents-client';
import {redirect} from 'next/navigation';
import {requireActivePageAccess} from '../../../lib/account-access';
import {getAssetRegisterAccountAccess} from '../../../lib/asset-register-account-access';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Disposed asset documents | atASSET'};

export default async function DisposedDocumentsPage({searchParams}:{searchParams?:{registerId?:string; assetId?:string}}) {
  const {session}=await requireActivePageAccess({allowBusinessWorkspace:true});
  if (!await getAssetRegisterAccountAccess(session)) redirect('/account');
  const registerId=String(searchParams?.registerId || '');
  const assetId = typeof searchParams?.assetId === 'string' ? searchParams.assetId : '';
  const selection: Record<string, string> = registerId ? {registerId} : {scope:'combined'};
  const returnTo = assetId ? '/disposed-assets?' + new URLSearchParams(selection) + '#asset-card-' + encodeURIComponent(assetId) : '';
  return <DocumentsClient key={registerId + ':' + assetId} disposedRegisterId={registerId} initialAssetId={assetId} initialReturnTo={returnTo}/>;
}
