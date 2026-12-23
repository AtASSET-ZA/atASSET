import { NextRequest, NextResponse } from "next/server";
import { getAccountProfile } from "../../../../lib/account-profile";
import { getServerSession } from "../../../../lib/auth-session";
import { getAssetDiscoveryBrowseAccess, setAssetPin } from "../../../../lib/asset-discovery";
import { discoveryPinActor } from "../../../../lib/discovery-pin-actor";
import { setAdvertPin } from "../../../../lib/recent-marketplace-adverts";

function respond(status: number) {
  return NextResponse.json({ ok: status === 200 }, {
    status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}

export async function PUT(request: NextRequest) {
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site") return respond(403);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return respond(415);
    const session = await getServerSession({ allowBusinessWorkspace: true, allowDealerApp: true, allowOwnerApp: true });
    if (!session?.user?.id) return respond(401);
    const actor = discoveryPinActor(session);
    if (!actor) return respond(403);
    const { tab, id, pinned } = await request.json().catch(() => null) ?? {};
    if ((tab !== "assets" && tab !== "adverts") || typeof pinned !== "boolean" ||
        typeof id !== "string" || (tab === "assets" && id.startsWith("current:")) ||
        !/^(?:current:)?[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id)) return respond(400);

    const profile = await getAccountProfile(session.user, { businessToolsFor: session });
    if (!["owner", "dealer"].includes(profile.accountType) || profile.accountStatus !== "active") return respond(403);
    const userId = session.user.id;
    const change = { userId, actor, id, pinned };
    if (tab === "assets") {
      const access = await getAssetDiscoveryBrowseAccess({ userId, accountType: profile.accountType });
      if (!access.canBrowse) return respond(403);
      if (!await setAssetPin(change)) return respond(404);
    } else {
      if (!await setAdvertPin(change)) return respond(404);
    }
    return respond(200);
  } catch (error) {
    console.error("Discovery pin update failed", error);
    return respond(500);
  }
}
