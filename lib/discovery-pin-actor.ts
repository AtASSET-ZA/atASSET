import { isAdminSupportSession, isDealerAppSession, isOwnerAppSession, type getServerSession } from "./auth-session";
import { dealerRoleCan } from "./dealer-app-access";

export function discoveryPinActor(session: Awaited<ReturnType<typeof getServerSession>>) {
  if (!session || isAdminSupportSession(session)) return undefined;
  if (isDealerAppSession(session)) {
    return dealerRoleCan(session.dealerApp.role, "discovery") ? `dealer:${session.dealerApp.staffId}` : undefined;
  }
  if (isOwnerAppSession(session)) return `owner:${session.ownerApp.ownerAppUserId}`;
  return "account";
}
