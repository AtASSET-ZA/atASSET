import { NextRequest, NextResponse } from 'next/server';
import { getAssetRegisterAccountAccess } from '../../../../../lib/asset-register-account-access';
import { getServerSession, isAdminSupportSession } from '../../../../../lib/auth-session';
import { InlineEditError, parseInlineEdit, saveInlineEdit } from '../../../../../lib/owner-inline-edit';
import { isTrustedRequestOrigin } from '../../../../../lib/trusted-request-origin';

export const dynamic = 'force-dynamic';
type Context = { params: { assetId: string } };
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function PATCH(request: NextRequest, context: Context) {
  const { origin, searchParams } = request.nextUrl;
  if (!isTrustedRequestOrigin(request.headers.get('origin'), origin) || searchParams.toString()) {
    return reply({ ok: false, error: 'Editing unavailable.' }, 403);
  }
  const session = await getServerSession({ requireActive: true });
  if (!session?.user?.id) return reply({ ok: false, error: 'Sign in to your register.' }, 401);
  const access = await getAssetRegisterAccountAccess(session);
  if (access?.accountType !== 'owner') return reply({ ok: false, error: 'Editing unavailable.' }, 403);

  const { assetId } = await context.params;
  const edit = parseInlineEdit(await request.json().catch(() => null));
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(assetId) || !edit) {
    return reply({ ok: false, error: 'Enter a valid single-line value. To remove a value, open Update asset.' }, 400);
  }
  try {
    const actor = isAdminSupportSession(session)
      ? { id: session.adminSupport.adminUserId, name: `Admin: ${session.adminSupport.adminEmail}` }
      : { id: session.user.id, name: session.user.name || session.user.email };
    const item = await saveInlineEdit(session.user.id, actor, assetId.toLowerCase(), edit);
    return reply({ ok: true, item });
  } catch (error) {
    if (error instanceof InlineEditError) return reply({ ok: false, error: error.message }, error.status);
    return reply({ ok: false, error: 'Could not save this change. Please try again.' }, 503);
  }
}
