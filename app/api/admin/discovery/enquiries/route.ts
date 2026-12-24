import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiAccess } from "../../../../../lib/admin-api-access";
import { validEnquiryRange, enquiryReport, changeEnquiryControls, InvalidControl } from "../../../../../lib/admin-discovery-enquiries";

export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store"};

export async function GET(request:NextRequest) {
  const access = await requireAdminApiAccess();
  if (!access.ok) return access.response;
  const params = request.nextUrl.searchParams;
  const page = Number(params.get("page"));
  const from = params.get("from") || "";
  const to = params.get("to") || "";
  if (!validEnquiryRange(from,to)) return NextResponse.json({error:"Invalid date range."},{status:400,headers});
  const report = await enquiryReport(params.get("q") || "", params.get("status") || "",
    Number.isSafeInteger(page) && page>=0 && page<=1000000 ? page : 0, from, to, params.get("sender") || "");
  return NextResponse.json(report,{headers});
}

export async function PATCH(request:NextRequest) {
  const access = await requireAdminApiAccess();
  if (!access.ok) return access.response;
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return NextResponse.json({error:"Expected JSON."},{status:415,headers});
  try {
    await changeEnquiryControls(access.actor.userId,await request.json());
    return NextResponse.json({ok:true},{headers});
  } catch(error) {
    if (error instanceof InvalidControl || error instanceof SyntaxError)
      return NextResponse.json({error:error instanceof InvalidControl ? error.message : "Invalid JSON."},{status:400,headers});
    throw error;
  }
}
