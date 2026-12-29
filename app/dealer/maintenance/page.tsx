import { redirect } from 'next/navigation';
import { getAccountProfile } from '../../../lib/account-profile';
import { getServerSession } from '../../../lib/auth-session';
import { getDealerAppSession } from '../../../lib/dealer-app-session';
import { dealerRoleCan } from '../../../lib/dealer-app-access';
import MaintenanceLoadError from '../../../components/MaintenanceLoadError';
import { listInitialDealerTrackedAssets, maintenanceLoadFailed } from '../../../lib/dealer-maintenance-initial-load';
import DealerMaintenanceClient from './dealer-maintenance-client';
import dealerStyles from '../dealer.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const INITIAL_MAINTENANCE_BATCH_SIZE = 10;

export default async function DealerMaintenancePage({ searchParams }: { searchParams?: { open?: string } }) {
  const session = await getServerSession({ allowDealerApp: true });
  if (!session?.user?.id) redirect('/dealer/login');
  const dealerAppSession = await getDealerAppSession();
  if (dealerAppSession && !dealerRoleCan(dealerAppSession.role, 'maintenance')) redirect('/dealer');

  const initialOpenAccessId = String(searchParams?.open ?? '').trim() || null;
  const [profile, initialLoad] = await Promise.all([
    getAccountProfile({ id: session.user.id, name: session.user.name, email: session.user.email }),
    listInitialDealerTrackedAssets({
      dealerUserId: session.user.id,
      dealerEmail: session.user.email,
      limit: INITIAL_MAINTENANCE_BATCH_SIZE,
      openAccessId: initialOpenAccessId,
    }).catch(maintenanceLoadFailed),
  ]);
  if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') redirect('/dealer/login');

  return (
    <div className={`${dealerStyles.module} ${dealerStyles.maintenanceModule}`}>
      {initialLoad ? (
        <DealerMaintenanceClient
          initialAssets={initialLoad.assets}
          initialAssetsHaveMore={initialLoad.hasMore}
          initialOpenAccessId={initialOpenAccessId}
        />
      ) : <MaintenanceLoadError />}
    </div>
  );
}
