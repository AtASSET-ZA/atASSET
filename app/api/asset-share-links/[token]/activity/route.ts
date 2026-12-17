import { unsharedBusinessDetails } from '../../../../../lib/register-paperwork';
import { NextRequest, NextResponse } from 'next/server';
import { financeExportVersion, markSharedAssetViewed, readLeadPage, recordReceivedLinkOpen } from '../../../../../lib/guest-leads';
import { externalLeadAccess } from '../../../../../lib/external-lead-access';
import { getServerSession } from '../../../../../lib/auth-session';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';
import {recordShareOpening} from '../../../../../lib/share-history-messages';
import { createHash } from 'node:crypto';
import { CreditLimitError, saveBusinessResult } from '../../../../../lib/business-credits';
import { canBusinessRead } from '../../../../../lib/business-accounts';

export async function DELETE(request: NextRequest, { params }: { params: { token: string } }) {
    if (!isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin))
        return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
    const assetId = request.nextUrl.searchParams.get('asset');
    const lead = await readLeadPage(params.token);
    if (!assetId || !lead || !lead.share.assets.some(asset => asset.assetId === assetId))
        return NextResponse.json({ error: 'Share unavailable.' }, { status: 404 });
    const { access, user } = await externalLeadAccess(lead);
    if (!user || !user.emailVerified || !['active', 'read-only'].includes(access) || !await canBusinessRead(user))
        return NextResponse.json({ error: 'Sign in with authorised Business access.' }, { status: 403 });
    try {
        const fingerprint = createHash('sha256').update(params.token).digest('hex');
        await saveBusinessResult(user.id, 'Remove received asset', db => db.query(
            `INSERT INTO shared_asset_views(account_id, token, asset_id, dismissed) VALUES ($1,$2,$3,true)
             ON CONFLICT (account_id, token, asset_id) DO UPDATE SET dismissed=true
             WHERE NOT shared_asset_views.dismissed`, [user.id, params.token, assetId]),
            result => result.rowCount ? `received-remove:${user.id}:${fingerprint}:${assetId}` : null);
    } catch (error) {
        if (error instanceof CreditLimitError)
            return NextResponse.json({ error: error.message }, { status: 402 });
        throw error;
    }
    return NextResponse.json({ ok: true });
}

export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest, { params }: {
    params: {
        token: string;
    };
}) {
    if (!isTrustedRequestOrigin(request.headers.get('origin'), request.nextUrl.origin))
        return NextResponse.json({ error: 'Invalid origin.' }, { status: 403 });
    const lead = await readLeadPage(params.token);
    if (!lead)
        return NextResponse.json({ error: 'Share unavailable.' }, { status: 404 });
    const { access, user } = await externalLeadAccess(lead);
    const opening = request.nextUrl.searchParams.get('opening') === '1';
    if (!user || !['active', 'read-only', 'owner'].includes(access))
        return NextResponse.json({ error: 'Sign in with authorised access.' }, { status: 403 });
    const selected = request.nextUrl.searchParams.get('asset');
    if (selected) {
        if (!lead.share.assets.some(asset => asset.assetId === selected)) return NextResponse.json({error:'Share unavailable.'},{status:404});
        await markSharedAssetViewed(user.id, params.token, selected);
        return NextResponse.json({ok:true});
    }
    if (access !== 'owner' && user.id !== lead.ownerId && lead.share.assets.length) {
        const session = await getServerSession({ requireActive:false, allowDealerApp:true, allowOwnerApp:true });
        if (!session || session.user.id !== user.id)
            return NextResponse.json({ error: 'Sign in again.' }, { status: 401 });
        const ids = lead.share.assets.flatMap(asset => asset.assetId ? [asset.assetId] : []);
        await recordReceivedLinkOpen(user, session.session.id, params.token, lead.ownerId, ids);
        if (opening && ids.length) await recordShareOpening([params.token],session,request.headers.get('x-share-visit'));
    }
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } });
}

/** Revalidate a displayed asset without recording an open or consuming credit. */
export async function HEAD(request: NextRequest, { params }: { params: { token: string } }) {
    const assetId = request.nextUrl.searchParams.get('asset');
    const lead = await readLeadPage(params.token);
    if (!lead || !lead.share.assets.some(asset => asset.assetId === assetId)) return new NextResponse(null, { status: 404 });
    const reports = request.nextUrl.searchParams.getAll('report');
    if (reports.some(id => !lead.reports.some(report => report.id === id))) return new NextResponse(null, {status:404});
    const { access, user, recipientProfile } = await externalLeadAccess(lead);
    if (!['active', 'read-only', 'owner'].includes(access)) {
        return new NextResponse(null, {status:403, headers:{'Cache-Control':'private, no-store'}});
    }
    const details = lead.details;
    if (details?.audience && ['Insurer','Financier','Accountant'].includes(details.audience) &&
        unsharedBusinessDetails(recipientProfile,details.audience)) {
        return new NextResponse(null,{status:403,headers:{'Cache-Control':'private, no-store'}});
    }
    // A recipient may still have an earlier card or export preview open after the
    // owner changed the allowed fields without replacing the link.
    const expectedView = details?.permissionSelection ? JSON.stringify(details.permissionSelection.view) : null;
    if (request.nextUrl.searchParams.get('permissionView') !== expectedView) {
        return new NextResponse(null,{status:409,headers:{'Cache-Control':'private, no-store'}});
    }
    const exportAudience = request.nextUrl.searchParams.get('exportAudience');
    if (exportAudience !== null && (!user || !details?.downloadReports || exportAudience !== details.audience ||
        unsharedBusinessDetails(recipientProfile,details.audience))) {
        return new NextResponse(null,{status:403,headers:{'Cache-Control':'private, no-store'}});
    }
    if (request.nextUrl.searchParams.has('accountingExport') && (!user || details?.audience!=='Accountant' || !details.downloadReports ||
        unsharedBusinessDetails(recipientProfile,details.audience))) return new NextResponse(null,{status:403});
    const financeVersion=request.nextUrl.searchParams.get('financeExport');
    if (financeVersion!==null && (!user || details?.audience!=='Financier' || !details.downloadReports ||
        financeVersion!==financeExportVersion(details,lead.share.assets.find(asset=>asset.assetId===assetId)!.photoUrls))) {
        return new NextResponse(null,{status:403,headers:{'Cache-Control':'private, no-store'}});
    }
    if (request.nextUrl.searchParams.get('licenceExport') === '1' &&
        (!user || details?.audience !== 'Licence renewal partner' || !details.downloadReports)) {
        return new NextResponse(null, {status:403, headers:{'Cache-Control':'private, no-store'}});
    }
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
}
