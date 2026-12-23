import { NextResponse } from 'next/server';
import { getServerSession } from '../../../../lib/auth-session';
import { getAccountProfile } from '../../../../lib/account-profile';
import { getAssetRegisterAccountAccess } from '../../../../lib/asset-register-account-access';
import { workspaceRole } from '../../../../lib/workspace-navigation';
import { listReceivedSharedEnquiries } from '../../../../lib/guest-leads';
import { ensurePartnerAccessTables } from '../../../../lib/partner-access';
import { ensureDealerMaintenanceTrackerTables } from '../../../../lib/dealer-maintenance-tracker';
import { getDb } from '../../../../lib/db';

import { listAssetRegisters } from '../../../../lib/asset-registers';
import { listAssetRegisterItemsForRegisters } from '../../../../lib/asset-register-db';
import { assetDisplayFacts, assetDetailLine, registerAssetDetailLine } from '../../../../lib/asset-display-details';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const registers = new URL(request.url).searchParams.get('source') === 'registers';
  const session = await getServerSession({ allowBusinessWorkspace: true });
  if (!session?.user) return NextResponse.json({ error: 'Sign in to choose a client asset.' }, { status: 401 });
  const profile = await getAccountProfile(session.user);
  if (workspaceRole(profile.accountType, profile.accountSubtype) !== 'business' || !await getAssetRegisterAccountAccess(session)) {
    return NextResponse.json({ error: 'Business account required.' }, { status: 403 });
  }
  await Promise.all([ensurePartnerAccessTables(), ensureDealerMaintenanceTrackerTables()]);
  const [shares, leads, managed] = await Promise.all([
    listReceivedSharedEnquiries({ documentUploadsOnly: true }),
    getDb().query<{id:string; asset_id:string; title:string; client:string; serial:string; registration:string; is_register:boolean}>(`
      SELECT DISTINCT ON (asset.id) lead.id, asset.id AS asset_id, asset.title,
        to_jsonb(asset)->>'serial_number' AS serial, to_jsonb(asset)->>'license_registration_number' AS registration,
        (jsonb_typeof(r.snapshot->'assets') = 'array' AND coalesce(r.snapshot->>'snapshotType','') <> 'asset_group'
          AND coalesce(r.snapshot->>'groupId','') = '') AS is_register,
        coalesce(nullif(lead.owner_contact_name,''), nullif(profile.business_name,''), nullif(profile.display_name,''), 'Client') AS client
      FROM asset_leads lead
      CROSS JOIN LATERAL (SELECT coalesce(lead.included_sections_json->'registerSnapshot',lead.asset_snapshot_json->'registerSnapshot') AS snapshot) r
      JOIN dealer_maintenance_access grant_row ON grant_row.asset_register_item_id = lead.asset_register_item_id
        AND grant_row.owner_user_id = lead.owner_user_id AND grant_row.dealer_user_id = lead.partner_user_id
      JOIN asset_register_items asset ON asset.id = lead.asset_register_item_id AND asset.user_id = lead.owner_user_id
      LEFT JOIN account_profiles profile ON profile.user_id = lead.owner_user_id
      WHERE lead.partner_user_id = $1 AND lead.owner_user_id <> $1 AND lead.included_sections_json->>'recipientRemovedAt' IS NULL AND grant_row.is_active AND grant_row.can_add_documents
        AND coalesce(to_jsonb(asset)->>'lifecycle_state','active') = 'active'
      ORDER BY asset.id, lead.created_at DESC, lead.id
    `,[session.user.id]),
    registers ? listAssetRegisters(session.user.id) : [],
  ]);
  const options: Array<{id:string; title:string; client:string; serialNumber?:string; registrationNumber?:string; detail?:string; endpoint?:string}> = [];
  for (const share of shares) {
    if (share.register !== registers) continue;
    const client = [share.sender || 'Client', registers && share.title].filter(Boolean).join(' · ');
    for (const asset of share.assets) {
      if (!asset.id) continue;
      options.push({
        id: asset.id, title: asset.title, client, serialNumber: asset.serial,
        detail: assetDetailLine(assetDisplayFacts(asset)), registrationNumber: asset.registrationNumber,
        endpoint: `/api/asset-share-links/${share.token}/assets/${asset.id}/documents`,
      });
    }
  }
  for (const lead of leads.rows) {
    if (Boolean(lead.is_register) !== registers) continue;
    options.push({
      id: lead.asset_id, title: lead.title || 'Shared asset', client: lead.client,
      serialNumber: lead.serial, registrationNumber: lead.registration, endpoint: `/api/asset-leads/${lead.id}/documents`,
    });
  }
  // Managed registers use the account's normal Vault upload route.
  const clients = new Map(managed.filter(r => !r.isPrimary && r.userId === session.user.id).map(r => [r.id, r.businessName || 'Client register']));
  if (clients.size) {
    const items = await listAssetRegisterItemsForRegisters(session.user.id, [...clients.keys()]);
    for (const item of items) {
      const client = item.registerId && clients.get(item.registerId);
      if (!client || item.userId !== session.user.id) continue;
      options.push({
        id: item.id, title: item.title, client, serialNumber: item.serialNumber,
        registrationNumber: item.licenseRegistrationNumber, detail: registerAssetDetailLine(item),
      });
    }
  }
  const unique = new Map(options.map(option => [option.id, option]));
  const assets = [...unique.values()].sort((a,b) => a.client.localeCompare(b.client) || a.title.localeCompare(b.title));
  return NextResponse.json({ assets }, { headers: { 'Cache-Control': 'private, no-store' } });
}
