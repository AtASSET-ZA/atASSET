import { sharingPlan } from '../../lib/sharing-foundation';
import { getAccountProfile } from '../../lib/account-profile';
import { redirect } from "next/navigation";
import { getAccountAccess } from "../../lib/account-access";
import { getAnyServerSession } from "../../lib/auth-session";
import { getBillingSuspension } from "../../lib/billing-suspension";
import { pendingOwnerInvoice } from '../../lib/owner-signup-support';
import { pendingBusinessSignup } from '../../lib/billing';
import { getBillingEmailPreference } from '../../lib/billing-preferences';
import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';
import BusinessPending from './BusinessPending';
import PendingAccessClient from "./PendingAccessClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function PendingPaymentPage({ searchParams }: {
  searchParams?: { verification?: string; returnTo?: string };
}) {
  const returnTo = sharedEnquiryReturnTo(searchParams?.returnTo);
  const query = returnTo ? '?returnTo=' + encodeURIComponent(returnTo) : '';
  const session = await getAnyServerSession();

  if (!session?.user?.id) {
    redirect('/auth' + query + '#login');
  }

  const access = await getAccountAccess(session.user);
  const profile = await getAccountProfile(session.user);
  if (profile.accountStatus !== 'suspended' && await sharingPlan(session.user.id, profile.accountType) === 'free') redirect('/upgrade-account');

  if (profile.trialEndsAt && !access.isActive && access.status!=='suspended') redirect('/account/owner-trial');
  if (access.isAdmin) redirect('/admin');

  // An admin may activate the business before the user has verified their inbox.
  if (profile.accountType === 'dealer' && (access.status === 'pending_payment' ||
      (access.isActive && !session.user.emailVerified && !isMiddlemanAccountSubtype(profile.accountSubtype)))) {
    const signup = await pendingBusinessSignup(session.user.id);
    if (signup) {
      const { accountEmail, billingEmail } = await getBillingEmailPreference(session.user.id);
      return <BusinessPending {...signup} businessName={profile.businessName} userId={session.user.id}
        email={accountEmail} invoiceEmail={billingEmail} verified={session.user.emailVerified}
        verificationFailed={searchParams?.verification === 'failed'} returnTo={returnTo}/>;
    }
  }

  if (access.isActive) {
    if (profile.accountType === 'dealer') {
      redirect(isMiddlemanAccountSubtype(profile.accountSubtype) ? '/my-showroom' : returnTo || '/leads');
    }
    redirect('/asset-register');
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
