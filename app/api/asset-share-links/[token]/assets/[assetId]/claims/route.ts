import type { NextRequest } from 'next/server';
import { claimRequest } from '../../../../../../../lib/claim-request';
import { canUpdate, canView } from '../../../../../../../lib/asset-permissions';
import { registerShareAccess } from '../../../../../../../lib/register-share-access';
import { ExternalLeadAccessError } from '../../../../../../../lib/external-lead-access';

export const dynamic = 'force-dynamic';
type Context = { params: { token: string; assetId: string } };

function handle(request: NextRequest, context: Context) {
  return claimRequest(request, async () => {
    const { token, assetId } = await context.params;
    const write = request.method === 'PUT';
    const { owner, audience, lead, lock, user } = await registerShareAccess(
      token,
      assetId,
      write ? 'claims' : 'files',
      write,
    );
    if (audience !== 'Insurer') throw new ExternalLeadAccessError('Insurance share required.', 403);
    const selection = lead.details?.permissionSelection;
    if (!canView(selection, 'claims')) throw new ExternalLeadAccessError('Claims history was not shared.', 403);
    const canEdit = lead.details?.assetLinkAccess === 'allow-updating' &&
      !!lead.details.roleActions?.includes('claims') && canUpdate(selection, 'claims');
    // Existing links without a list retain their original recorded-claim grant.
    const claimFileIds=lead.details?.claimFileIds;
    return { keys: [owner, assetId], actor: user, canEdit, lock,
      claimFileIds:claimFileIds===undefined ? undefined : canView(selection,'documents') ? claimFileIds : [] };
  });
}
export { handle as GET, handle as PUT };
