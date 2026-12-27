import { isAdminSupportSession } from '../../lib/auth-session';
import { DisposedRegisters } from '../asset-registers/asset-registers-client';
import { disposalRegisterSummaries } from '../../lib/disposed-register';
import { BusinessDisposedTab } from '../../components/asset-register/BusinessRegisterDialog';
import { redirect } from 'next/navigation';
import { requireActivePageAccess } from '../../lib/account-access';
import { getAssetRegisterAccountAccess } from '../../lib/asset-register-account-access';
import AssetRegisterClient from '../asset-register/asset-register-client';

export const metadata = { title: 'Disposed assets | atASSET' };

export default async function DisposedAssetsPage({searchParams}: {searchParams?: {scope?: string; registerId?:string; assetId?:string; editUmbrella?:string}}) {
  const {session} = await requireActivePageAccess({allowBusinessWorkspace:true});
  const access = await getAssetRegisterAccountAccess(session);
  if (!access) redirect('/account');
  if (access.accountType === 'dealer' && searchParams?.scope === 'business') return <BusinessDisposedTab />;
  if (!searchParams?.registerId && !searchParams?.scope && !searchParams?.assetId && !searchParams?.editUmbrella) {
    return <DisposedRegisters registers={await disposalRegisterSummaries(session.user.id)} />;
  }
  return <AssetRegisterClient supportTarget={isAdminSupportSession(session) ? {id:session.user.id, email:session.user.email} : undefined} registerManagementHref="/disposed-assets" disposedMode meterBusinessCredits={Boolean(access.profile.meteredBusiness)} />;
}
