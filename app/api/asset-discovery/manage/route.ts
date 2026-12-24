import { aliasesForTypes } from "../../../../lib/discovery-search";
import { NextResponse } from "next/server";
import { getServerSession } from "../../../../lib/auth-session";
import { getAccountProfile } from "../../../../lib/account-profile";
import { validChange } from "../../../../lib/discovery-listing";
import {
  changeDiscoveryListings,
  getAssetDiscoveryBrowseAccess,
  listPendingAssetDiscoveryEnquiriesForOwner,
  ownDiscoveryAssets,
} from "../../../../lib/asset-discovery";

export const dynamic = "force-dynamic";

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function manage(request?: Request, inboxOnly = false) {
  try {
    const session = await getServerSession({
      allowBusinessWorkspace: !request,
      allowBusiness: Boolean(request),
      allowOwnerApp: true,
    });
    if (!session?.user?.id) return failure("Sign in to manage Discovery.", 401);
    const profile = await getAccountProfile(session.user, {
      businessToolsFor: session,
    });
    if (
      profile.accountStatus !== "active" ||
      !["owner", "dealer", "business"].includes(profile.accountType)
    )
      return failure("An active owner or business account is required.", 403);
    const userId = session.user.id;
    if (request) {
      const change: unknown = await request.json().catch(() => null);
      if (!validChange(change))
        return failure("Check your selection and settings.", 400);
      if (!(await changeDiscoveryListings(userId, change)))
        return failure(
          "Check Discovery participation and refresh your asset selection.",
          409,
        );
      return NextResponse.json({ ok: true });
    }
    if (inboxOnly) {
      const enquiries = await listPendingAssetDiscoveryEnquiriesForOwner(userId, true);
      return NextResponse.json({ enquiries }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const { participationEnabled } = await getAssetDiscoveryBrowseAccess({
      userId,
      accountType: profile.accountType,
    });
    const [assets, enquiries] = await Promise.all([
      ownDiscoveryAssets(userId),
      listPendingAssetDiscoveryEnquiriesForOwner(userId, true),
    ]);
    return NextResponse.json(
      { participationEnabled, assets, aliases: aliasesForTypes(assets.map(asset => asset.type)), enquiries, owner: profile.accountType === "owner" },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Discovery management failed", error);
    return failure(
      "Could not load or save Discovery settings. Please try again.",
      500,
    );
  }
}

export function GET(request: Request) {
  return manage(undefined, new URL(request.url).searchParams.get("inbox") === "1");
}
export function PATCH(request: Request) {
  return manage(request);
}
