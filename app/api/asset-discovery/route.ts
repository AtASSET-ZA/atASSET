import { discoveryPinActor } from "../../../lib/discovery-pin-actor";
import { getAccountProfile } from '../../../lib/account-profile';
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "../../../lib/auth-session";
import {
  createAssetDiscoveryEnquiry,
  getAssetDiscoveryBrowseAccess,
  getPublicAssetDiscoveryBrowseAccess,
  listAssetDiscoveryAssets,
  listPublicAssetDiscoveryAssets,
} from "../../../lib/asset-discovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CreateBody = {
  assetId?: unknown;
  message?: unknown;
  showMessageBeforeApproval?: unknown;
};

function unauthorized() {
  return NextResponse.json(
    { ok: false, error: "You must be signed in." },
    { status: 401 },
  );
}

function forbidden() {
  return NextResponse.json(
    {
      ok: false,
      error: "Discovery is available to active owner, dealer, supplier and licence renewal accounts.",
    },
    { status: 403 },
  );
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function positiveIntParam(value: string | null, fallback: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0
    ? Math.trunc(numeric)
    : fallback;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim()
    ? error.message
    : fallback;
}

export async function GET(request: NextRequest) {
  const session = await getServerSession({allowBusinessWorkspace:true,
    allowDealerApp: true,
    allowOwnerApp: true,
  });

  try {
    const { searchParams } = request.nextUrl;
    const commonFilters = {
      interest: searchParams.get("interest") || undefined,
      minYear: searchParams.get("minYear") || undefined,
      maxYear: searchParams.get("maxYear") || undefined,
      condition: searchParams.get("condition") || undefined,
      search: searchParams.get("search") ?? undefined,
      province: searchParams.get("province") ?? undefined,
      type: searchParams.get("type") ?? undefined,
      focusAssetId: searchParams.get("focusAssetId") ?? undefined,
      page: positiveIntParam(searchParams.get("page"), 1),
      pageSize: positiveIntParam(searchParams.get("pageSize"), 10),
    };

    if (session?.user?.id) {
      const profile = await getAccountProfile(session.user,{businessToolsFor:session});
      const permittedAccount = ["dealer", "owner"].includes(
        profile.accountType,
      );

      if (permittedAccount && profile.accountStatus === "active") {
        const access = await getAssetDiscoveryBrowseAccess({
          userId: session.user.id,
          accountType: profile.accountType,
        });

        if (!access.canBrowse) {
          return NextResponse.json({
            ok: true,
            access,
            assets: [],
            provinceOptions: [],
            typeOptions: [],
            summary: { totalAssets: 0, typeCount: 0, provinceCount: 0, dueSoonCount: 0, overdueCount: 0 },
            pagination: {
              page: 1,
              pageSize: 10,
              totalItems: 0,
              totalPages: 1,
              rangeStart: 0,
              rangeEnd: 0,
              hasPreviousPage: false,
              hasNextPage: false,
            },
          });
        }

        const result = await listAssetDiscoveryAssets({
          viewerUserId: session.user.id,
          pinActor: discoveryPinActor(session),
          pinned: searchParams.get("pinned") === "1",
          viewerAccountType: profile.accountType,
          ...commonFilters,
          renewalTiming: searchParams.get("renewalTiming") ?? undefined,
          enquiryStatus: searchParams.get("status") ?? undefined,
        });

        return NextResponse.json({ ok: true, access, ...result }, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
      }
    }

    const access = getPublicAssetDiscoveryBrowseAccess();
    const result = await listPublicAssetDiscoveryAssets(commonFilters);
    return NextResponse.json({ ok: true, access, ...result });
  } catch (error) {
    console.error("asset-discovery GET failed", error);
    return NextResponse.json(
      { ok: false, error: "Failed to load Discovery." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession({allowBusinessWorkspace:true,
    allowDealerApp: true,
    allowOwnerApp: true,
  });

  if (!session?.user?.id) return unauthorized();

  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Send a valid enquiry." },
      { status: 400 },
    );
  }

  try {
    const profile = await getAccountProfile(session.user,{businessToolsFor:session});

    if (!["dealer", "owner"].includes(profile.accountType)) {
      return forbidden();
    }

    const enquiry = await createAssetDiscoveryEnquiry({
      requesterUserId: session.user.id,
      requesterAccountType: profile.accountType as "owner" | "dealer",
      assetId: asText(body.assetId),
      message: asText(body.message),
      showMessageBeforeApproval: body.showMessageBeforeApproval === true,
    });

    return NextResponse.json({ ok: true, enquiry });
  } catch (error) {
    console.error("asset-discovery POST failed", error);
    const message = errorMessage(error, "Failed to send enquiry.");
    const status = message.startsWith("Discovery enquiries suspended") ? 403
      : message.startsWith("Enquiry limit reached") ? 429
      : message.includes("not available")
      ? 404
      : message.includes("again after") || message.includes("pending")
        ? 409
        : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
