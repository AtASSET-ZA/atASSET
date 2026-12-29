import { getAccountProfile } from '../../../../lib/account-profile';
import { listAssetRegisters } from '../../../../lib/asset-registers';
import { kindOf } from '../../../../lib/register-choice';
import { isMiddlemanAccountSubtype } from '../../../../lib/middleman-account';
import { getAssetRegisterItemsByRefs, listAssetRegisterItemsForRegisters, listAssetRegisterItems } from '../../../../lib/asset-register-db';
import { withRealisticSellingAssessments } from '../../../../lib/realistic-selling-assessments';
import { NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { getDealerAppSession } from '../../../../lib/dealer-app-session';
import { dealerRoleCan } from '../../../../lib/dealer-app-access';
import { assetToAdvertSource } from '../../../../lib/advert-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getServerSession({allowBusinessWorkspace:true,  allowDealerApp: true, allowOwnerApp: true });
  if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Please sign in.' }, { status: 401 });
  const [profile, dealer] = await Promise.all([
    getAccountProfile(session.user,{businessToolsFor:session}),
    getDealerAppSession(),
  ]);
  if (profile.accountType !== 'dealer' || isMiddlemanAccountSubtype(profile.accountSubtype) || profile.accountStatus !== 'active' || (dealer && (!dealerRoleCan(dealer.role, 'ad_studio') || !dealerRoleCan(dealer.role, 'inventory')))) {
    return NextResponse.json({ ok: false, error: 'Asset Register access is required to import an asset. You can still start manually.' }, { status: 403 });
  }
  try {
    const params = new URL(request.url).searchParams;
    const scope = params.get('scope');
    const userId = session.user.id;
    const headers = { 'Cache-Control': 'private, no-store' };
    if (scope !== null) {
      const registers = await listAssetRegisters(userId);
      if (scope === 'registers') {
        return NextResponse.json({ ok: true, registers: registers.map(register => ({
          id: register.id, name: register.businessName, kind: kindOf(register), count: register.assetCount,
        })) }, { headers });
      }
      const registerId = params.get('registerId');
      const allowed = registers.filter(register => kindOf(register) === scope &&
        (scope === 'business' || register.id === registerId));
      const names = new Map(allowed.map(register => [register.id, register.businessName]));
      const missing = () => NextResponse.json({ ok: false, error: 'This selection is no longer available. Go back and try again.' }, { status: 404, headers });
      if (!allowed.length && scope !== 'business') return missing();

      const assetId = params.get('assetId');
      if (assetId !== null) {
        if (!registerId || !names.has(registerId) || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(assetId)) return missing();
        const [asset] = await getAssetRegisterItemsByRefs([{ userId, assetId }], true);
        if (!asset || asset.registerId !== registerId) return missing();
        const [assessed] = await withRealisticSellingAssessments([asset]);
        return NextResponse.json({ ok: true, asset: assetToAdvertSource(assessed) }, { headers });
      }

      const items = await listAssetRegisterItemsForRegisters(userId, [...names.keys()]);
      return NextResponse.json({ ok: true, choices: items.flatMap(item =>
        item.registerId && names.has(item.registerId) ? [{
          id: item.id, registerId: item.registerId, client: names.get(item.registerId),
          title: item.marketplaceTitle || item.title || [item.brandName, item.modelName].filter(Boolean).join(' ') || 'Untitled asset',
          detail: item.yearModel ? String(item.yearModel) : '',
          serialNumber: item.serialNumber, registrationNumber: item.licenseRegistrationNumber,
        }] : []) }, { headers });
    }
    const assets = await withRealisticSellingAssessments(await listAssetRegisterItems(session.user.id));
    return NextResponse.json({ ok: true, assets: assets.map(assetToAdvertSource) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Advert Studio assets failed', error);
    return NextResponse.json({ ok: false, error: 'Could not load assets. You can still start manually.' }, { status: 500 });
  }
}
