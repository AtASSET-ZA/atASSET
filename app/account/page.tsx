import { ownerPublishedRate } from '../../lib/hosting-pricing';
import { getOwnerBillingSummary, isAccountBillingHeld, listBillingPlans } from '../../lib/billing';
import { canManageTeamAccess } from '../../lib/team-access';
import {getBusinessCredits} from '../../components/BusinessCredits';
import { readBusinessAccount } from '../../lib/business-accounts';
import { sharingPlan } from '../../lib/sharing-foundation';
import { getAnyServerSession, isAdminSupportSession } from '../../lib/auth-session';
import { redirect } from 'next/navigation';
import { getAccountProfile, getAccountScanPinStatus } from "../../lib/account-profile";
import { getAccountStorageUsage } from "../../lib/admin-storage-usage";
import { countActiveRegisterAssets } from "../../lib/asset-registers";
import { requireActivePageAccess } from "../../lib/account-access";
import { getManagedTeamActor } from "../../lib/team-login";
import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import AccountClient from "./account-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function sharedAccountPage(user: NonNullable<Awaited<ReturnType<typeof getAnyServerSession>>>["user"], profile: Awaited<ReturnType<typeof getAccountProfile>>, canManageDesktopUsers: boolean, canEditSignInSettings = true) {
  const businessAccount = profile.accountType === 'business' || (profile.accountType === 'dealer' && !isMiddlemanAccountSubtype(profile.accountSubtype));
  const [business, credits, storageUsage, assetCount] = await Promise.all([
    profile.accountType === 'business' ? readBusinessAccount(user) : null,
    businessAccount ? getBusinessCredits(user.id) : null,
    getAccountStorageUsage(user.id),
    businessAccount ? countActiveRegisterAssets(user.id) : undefined,
  ]);
  const subscription = credits ? {
    allowance: credits.workspace.monthly_allowance, reward: credits.workspace.referral_reward,
    fullAccess: Boolean(credits.workspace.desktop || credits.workspace.paid_since), paidSince: credits.workspace.paid_since ? new Date(credits.workspace.paid_since).toISOString() : null, pending: Boolean(credits.workspace.upgrade_requested_at), owner: credits.workspace.role==='owner', remaining: Math.max(0,credits.balance.limit-credits.balance.used-credits.balance.held), limit:credits.balance.limit } : businessAccount ? { paidSince:null, pending:false, owner:false, remaining:null, limit:null } : undefined;
  const initialProfile = business?.review.website ? { ...profile, websiteUrl: business.review.website } : profile;
  const personalInvite = profile.inviteId ? 'account-' + profile.inviteId : undefined;
  const invite = credits?.workspace.owner_invite_id || personalInvite;
  const inviteLink = invite ? '/auth?accountType=owner&invite=' + invite + '#signup' : undefined;
  return <AccountClient assetCount={assetCount} storageUsage={storageUsage} inviteLink={inviteLink} canManageDesktopUsers={canManageDesktopUsers} initialProfile={initialProfile} sharedAccount canEditSignInSettings={canEditSignInSettings} directoryEmailVerified={user.emailVerified === true} subscription={subscription} />;
}

export default async function AccountPage() {
  const signedIn = await getAnyServerSession();
  if (!signedIn?.user && await getManagedTeamActor()) redirect("/team/access");
  const canManageDesktopUsers = signedIn?.user ? await canManageTeamAccess() : false;
  if (signedIn?.user) {
    const profile = await getAccountProfile(signedIn.user);
    if (profile.accountType === 'business' || await sharingPlan(signedIn.user.id, profile.accountType) === 'free') {
      if (profile.accountStatus !== 'active') redirect('/pending-payment');
      return sharedAccountPage(signedIn.user, profile, canManageDesktopUsers);
    }
  }
  const { session } = await requireActivePageAccess();
  const profile = await getAccountProfile(session.user);
  if (session.user.id !== signedIn?.user.id && (profile.accountType === 'business' || await sharingPlan(session.user.id, profile.accountType) === 'free')) {
    if (profile.accountStatus !== 'active') redirect('/pending-payment');
    return sharedAccountPage(session.user, profile, false, false);
  }
  const fullBusiness = profile.accountType === 'dealer' && !isMiddlemanAccountSubtype(profile.accountSubtype);
  const [scanPinStatus, storageUsage, assetCount, billingDetails] = await Promise.all([
    getAccountScanPinStatus(session.user.id),
    getAccountStorageUsage(session.user.id),
    profile.accountType === 'owner' || fullBusiness ? countActiveRegisterAssets(session.user.id) : undefined,
    profile.accountType === 'owner' && !profile.trialEndsAt
      ? Promise.all([getOwnerBillingSummary(session.user.id), isAccountBillingHeld(session.user.id), listBillingPlans(true).catch(() => [])])
          .then(([summary, held, offers]) => ({ ...summary, held, offers }))
      : undefined,
  ]);

  const ownerBilling = billingDetails ? {
    interval: billingDetails.interval,
    manualInvoice: billingDetails.manualInvoice,
    held: billingDetails.held,
    publishedRate: ownerPublishedRate(billingDetails.offers, assetCount),
  } : undefined;
  const subscription = fullBusiness ? { fullAccess:true, paidSince:null, pending:false, owner:true, remaining:0, limit:0 } : undefined;
  const workspaceInvite = fullBusiness ? (await getBusinessCredits(session.user.id))?.workspace.owner_invite_id : null;
  const invite = workspaceInvite || (profile.inviteId ? 'account-' + profile.inviteId : undefined);
  return <AccountClient assetCount={assetCount} storageUsage={storageUsage} ownerBilling={ownerBilling} inviteLink={invite ? '/auth?accountType=owner&invite='+invite+'#signup' : undefined} subscription={subscription} showAccounting={profile.accountType === 'owner' && !isAdminSupportSession(session)} canManageDesktopUsers={canManageDesktopUsers} initialProfile={profile} initialScanPinStatus={scanPinStatus} />;
}
