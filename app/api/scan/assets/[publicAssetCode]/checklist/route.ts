import { NextRequest, NextResponse } from 'next/server';
import { authorizePublicQrScanAccess } from '../../../../../../lib/scan-auth';
import { listAssetChecklistItems } from '../../../../../../lib/asset-checklist-db';

export const dynamic = 'force-dynamic';

// PIN access is read-only. Never use an asset or owner supplied in the query.
export async function GET(request: NextRequest, { params }: { params: { publicAssetCode: string } }) {
  const access = await authorizePublicQrScanAccess(request, params.publicAssetCode);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  if (access.permissions && !access.permissions.viewMaintenance) return NextResponse.json({ error: 'Checklist unavailable.' }, { status: 403 });
  const items = await listAssetChecklistItems(access.ownerUserId, access.asset.id);
  return NextResponse.json({ items }, { headers: { 'Cache-Control': 'private, no-store' } });
}
