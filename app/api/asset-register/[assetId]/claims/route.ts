import { NextRequest, NextResponse } from 'next/server';
import { claimRequest } from '../../../../../lib/claim-request';
import { getServerSession, isOwnerAppSession } from '../../../../../lib/auth-session';
import { getAssetRegisterAccountAccess } from '../../../../../lib/asset-register-account-access';
import { getAssetRegisterItemById } from '../../../../../lib/asset-register-db';

export const dynamic = 'force-dynamic';
type Context = { params: { assetId: string } };
const headers = { 'Cache-Control': 'private, no-store' };
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers });
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function scope(context: Context) {
  const session = await getServerSession({ requireActive: true });
  const { assetId } = await context.params;
  if (!session || isOwnerAppSession(session) || !(await getAssetRegisterAccountAccess(session)))
    return error('Sign in to your register.', 403);
  if (!uuid.test(assetId) || !(await getAssetRegisterItemById(session.user.id, assetId)))
    return error('Asset unavailable.', 404);
  return { keys: [session.user.id, assetId], actor: session.user };
}

function handle(request: NextRequest, context: Context) {
  return claimRequest(request, () => scope(context));
}
export { handle as GET, handle as PUT };
