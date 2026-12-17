import { redirect, notFound } from 'next/navigation';
import { getAnyServerSession } from '../../../lib/auth-session';
import { getDesktopScope } from '../../../lib/desktop-workspace';
import { getFuelStoragePublicPreview } from '../../../lib/fuel-ledger';
import { redirectAdminToAdmin } from '../../../lib/account-access';
import FuelScanClient from './fuel-scan-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FuelScanPageProps = {
  searchParams?: { assetId?: string; pin?: string };
  params: {
    publicFuelStorageCode: string;
  };
};

export default async function FuelScanPage({ params, searchParams }: FuelScanPageProps) {
  await redirectAdminToAdmin();

  const code = params.publicFuelStorageCode.trim().toUpperCase();
  const assetId = typeof searchParams?.assetId === 'string' ? searchParams.assetId.trim() : '';
  // Asset-specific issues and PIN operators have separate, limited permissions.
  if (assetId || searchParams?.pin === '1') {
    return <FuelScanClient publicFuelStorageCode={code} initialAssetId={assetId} />;
  }

  if (!/^FUEL-[A-Z0-9-]{1,100}$/.test(code)) notFound();
  const tank = await getFuelStoragePublicPreview(code);
  if (!tank || tank.status !== 'active') notFound();

  const desktop = await getDesktopScope();
  if (!desktop && !(await getAnyServerSession())?.user?.id) {
    redirect('/auth?returnTo=' + encodeURIComponent('/fuel-scan/' + code) + '#login');
  }

  // Team ledgers redact QR codes. Resolve the ID here, then match only
  // against the user's permission-filtered ledger on the normal fuel page.
  const query = new URLSearchParams({ view: 'storage', scannedTank: tank.id });
  if (desktop) query.set('desktopMembershipId', desktop.grant.id);
  redirect('/fuel?' + query);
}
