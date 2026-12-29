import { parseRegisterKind } from '../../../../lib/register-choice';
import { redirect } from 'next/navigation';
import AssetRegistersClient from '../../../asset-registers/asset-registers-client';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { getServerSession } from '../../../../lib/auth-session';
import styles from '../inventory.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function DealerInventoryRegistersPage({ searchParams }: { searchParams?: { kind?: string } }) {
  const initialRegisterKind = parseRegisterKind(searchParams?.kind);
  const session = await getServerSession({ allowDealerApp: true });
  if (!session?.user?.id) redirect('/dealer/login');

  const access = await getAssetRegisterAccountAccess(session);
  if (!access || access.accountType !== 'dealer') redirect('/dealer');

  return (
    <div className={`${styles.page} ${styles.registersPage}`}>
      <AssetRegistersClient
        key={initialRegisterKind}
        initialRegisterKind={initialRegisterKind}
        businessRegisters
        showCombinedRegister={false}
        showAppHeader={false}
        registerBaseHref="/dealer/inventory"
      />
    </div>
  );
}
