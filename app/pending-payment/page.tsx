import { sharingPlan } from '../../lib/sharing-foundation';
import { getAccountProfile } from '../../lib/account-profile';
import { redirect } from "next/navigation";
import { getAccountAccess } from "../../lib/account-access";
import { getAnyServerSession } from "../../lib/auth-session";
import { getBillingSuspension } from "../../lib/billing-suspension";
import { pendingOwnerInvoice } from '../../lib/owner-signup-support';
import PendingAccessClient from "./PendingAccessClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function PendingPaymentPage() {
  const session = await getAnyServerSession();

  if (!session?.user?.id) {
    redirect("/auth#login");
  }

  const access = await getAccountAccess(session.user);
  const profile = await getAccountProfile(session.user);
  if (profile.accountStatus !== 'suspended' && await sharingPlan(session.user.id, profile.accountType) === 'free') redirect('/upgrade-account');

  if (profile.trialEndsAt && !access.isActive && access.status!=='suspended') redirect('/account/owner-trial');
  if (access.isActive) {
    redirect(access.isAdmin ? "/admin" : "/asset-register");
  }

  return (
    <PendingAccessClient
      ownerInvoice={profile.accountType === 'owner' && access.status !== 'suspended'
        ? await pendingOwnerInvoice(session.user.id) : null}
      suspension={access.status === "suspended" ? await getBillingSuspension(session.user.id) : null}
      email={session.user.email ?? ""}
      statusLabel={access.statusLabel}
      isSuspended={access.status === "suspended"}
    />
  );
}
