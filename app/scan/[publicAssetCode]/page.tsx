import { redirectAdminToAdmin } from '../../../lib/account-access';
import { getServerSession } from '../../../lib/auth-session';
import { getDesktopScope, desktopWorkspace } from '../../../lib/desktop-workspace';
import { DesktopWorkspaceProvider } from '../../../components/DesktopWorkspace';
import ScanClient from './scan-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PageProps = {
  params: {
    publicAssetCode: string;
  };
};

export default async function ScanAssetPage({ params }: PageProps) {
  await redirectAdminToAdmin();

  const scope = await getDesktopScope();
  const user = scope ? null : (await getServerSession({ requireActive: true }))?.user;
  return (
    <DesktopWorkspaceProvider workspace={scope ? desktopWorkspace(scope) : null}>
      <ScanClient publicAssetCode={params.publicAssetCode ?? ''}
        accountName={scope?.grant.displayName || user?.name || user?.email || ''}
        desktopOwnerId={scope?.grant.ownerId || user?.id} />
    </DesktopWorkspaceProvider>
  );
}
