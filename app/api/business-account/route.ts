import { NextRequest } from 'next/server';
import { getServerSession, isAdminSupportSession } from '../../../lib/auth-session';
import { getAccountProfile } from '../../../lib/account-profile';
import { saveBusinessDetails } from '../../../lib/business-accounts';
import { businessBody, businessError, businessJson, requireBusinessOrigin } from '../../../lib/business-network-api';
export const runtime = 'nodejs';
export async function PATCH(request: NextRequest) {
    try {
        requireBusinessOrigin(request);
        const session = await getServerSession({ requireActive: false });
        if (!session?.user || !['business','dealer'].includes((await getAccountProfile(session.user)).accountType))
            return businessJson({ error: 'Business account required.' }, 403);
        const body = await businessBody(request, 3_100_000);
        if (body.shareArchivedAdverts !== undefined && isAdminSupportSession(session))
            return businessJson({ error: 'Only the advertiser can change archive sharing.' }, 403);
        const { useBusinessEmail } = body;
        if (useBusinessEmail !== undefined) {
            if (isAdminSupportSession(session))
                return businessJson({ error: 'Only the account holder can change billing.' }, 403);
            const { validBillingChoice } = await import('../../../lib/billing-preferences');
            if (body.editProfile !== true || !validBillingChoice(useBusinessEmail, body.marketplaceEmail))
                return businessJson({ error: 'Choose a valid billing email.' }, 400);
        }
        await saveBusinessDetails(session.user.id, body, useBusinessEmail);
        return businessJson({ ok: true, profile: await getAccountProfile(session.user) });
    }
    catch (e) {
        return businessError(e);
    }
}
