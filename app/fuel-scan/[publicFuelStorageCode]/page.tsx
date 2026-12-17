import { notFound } from 'next/navigation';
import { getAnyServerSession } from '../../../lib/auth-session';
import { getDesktopScope } from '../../../lib/desktop-workspace';
import { getFuelStoragePublicPreview } from '../../../lib/fuel-ledger';
import { redirectAdminToAdmin } from '../../../lib/account-access';
import TankScan from './TankScan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FuelScanPageProps = {
  searchParams?: { assetId?: string; pin?: string; resume?: string };
  params: { publicFuelStorageCode: string };
};

export default async function FuelScanPage({ params, searchParams }: FuelScanPageProps) {
  await redirectAdminToAdmin();
  const code = params.publicFuelStorageCode.trim().toUpperCase();
  if (!/^FUEL-[A-Z0-9-]{1,100}$/.test(code)) notFound();
  const tank = await getFuelStoragePublicPreview(code);
  if (!tank || tank.status !== 'active') notFound();

  const desktop = await getDesktopScope();
  const user = (await getAnyServerSession())?.user;
  return <TankScan key={code} code={code} tankId={tank.id} name={tank.name}
    account={desktop?.grant.displayName || (user?.id ? user.name || user.email || 'Signed-in account' : '')}
    pinEnabled={tank.pinRequired} startPin={searchParams?.pin === '1'} resume={searchParams?.resume === '1'}
    assetId={typeof searchParams?.assetId === 'string' ? searchParams.assetId.trim().slice(0, 120) : ''} />;
}
