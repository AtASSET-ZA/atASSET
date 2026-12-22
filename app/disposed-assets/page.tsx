import { BusinessDisposedTab } from '../../components/asset-register/BusinessRegisterDialog';
import { redirect } from 'next/navigation';
import { requireActivePageAccess } from '../../lib/account-access';
import { getAssetRegisterAccountAccess } from '../../lib/asset-register-account-access';
import AssetRegisterClient from '../asset-register/asset-register-client';

export const metadata = { title: 'Disposed assets | atASSET' };

export default async function DisposedAssetsPage({searchParams}: {searchParams?: {scope?: string}}) {
  const {session} = await requireActivePageAccess({allowBusinessWorkspace:true});
  const access = await getAssetRegisterAccountAccess(session);
  if (!access) redirect('/account');
  if (access.accountType === 'dealer' && searchParams?.scope === 'business') return <BusinessDisposedTab />;
  return <AssetRegisterClient disposedMode meterBusinessCredits={Boolean(access.profile.meteredBusiness)} />;
}
