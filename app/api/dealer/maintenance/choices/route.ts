import { NextResponse } from 'next/server';
import { getAccountProfile } from '../../../../../lib/account-profile';
import { getServerSession, isDealerAppSession } from '../../../../../lib/auth-session';
import { dealerRoleCan } from '../../../../../lib/dealer-app-access';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import { listMaintenanceChoices, resolveMaintenanceChoice } from '../../../../../lib/dealer-maintenance-sources';

export const dynamic = 'force-dynamic';

async function handle(request: Request) {
  const session = await getServerSession({ allowBusinessWorkspace: true, allowDealerApp: true });
  const denied = () => NextResponse.json({ error: 'Maintenance access is not available.' }, { status: 403 });
  if (!session?.user?.id) return denied();
  if (isDealerAppSession(session) && !dealerRoleCan(session.dealerApp.role, 'maintenance')) return denied();
  const profile = await getAccountProfile(session.user, { businessToolsFor: session });
  if (profile.accountType !== 'dealer' || profile.accountStatus !== 'active') return denied();
  const url = new URL(request.url);
  const source = url.searchParams.get('source');
  if (source !== 'all' && source !== 'own' && source !== 'shared' && source !== 'registers') return denied();
  const inventory = !isDealerAppSession(session) || dealerRoleCan(session.dealerApp.role, 'inventory');
  try {
    if (request.method === 'GET') {
      const choices = await listMaintenanceChoices({ viewer: session.user, source, inventory });
      return NextResponse.json({ choices }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (source === 'all' || !isTrustedRequestOrigin(request.headers.get('origin'), url.origin)) return denied();
    const body = await request.json().catch(() => null);
    if (typeof body?.assetId !== 'string' || typeof body.clientId !== 'string') return denied();
    const asset = await resolveMaintenanceChoice({ viewer: session.user, source, inventory }, body.assetId, body.clientId, body.registerOnly===true);
    if (!asset) return denied();
    return NextResponse.json({ asset });
  } catch (error) {
    console.error('Maintenance asset selection failed', error);
    return NextResponse.json({ error: 'Could not load maintenance assets. Please try again.' }, { status: 500 });
  }
}
export { handle as GET, handle as POST };
