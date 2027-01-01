import { LEGAL_VERSION } from '../../../../lib/legal-version';
import { contactNumberError, isSignupContactNumber } from '../../../../lib/signup-contact';
import { SIGNUP_ACCOUNT_SUBTYPE_OPTIONS } from "../../../../lib/account-type-options";
import { isMiddlemanAccountSubtype } from "../../../../lib/middleman-account";
import { isSupportedSignupAccountType } from "../../../../lib/retired-workspaces";
import { BillingError, signupTerms, validateSignupBilling } from "../../../../lib/billing";
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "../../../../lib/auth";
import { withSignupWorkspaceInput } from "../../../../lib/signup-workspace-context";

export const runtime = "nodejs";

const authHandlers = toNextJsHandler(auth);

export const GET = authHandlers.GET;

export async function POST(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "");

  if (pathname.endsWith("/change-email")) {
    const input = await request.clone().json().catch(() => null);
    if (input?.confirmation !== 'CHANGE EMAIL') {
      return Response.json({ message: 'Type CHANGE EMAIL to confirm.' }, { status: 400 });
    }
    // A signup left open in another tab must never change a later session's email.
    if (input.signupUserId !== undefined) {
      const session = await auth.api.getSession({ headers: request.headers });
      if (!session?.user || session.user.id !== input.signupUserId || session.user.emailVerified !== false) {
        return Response.json({ message: 'Sign in again to review your email address.' }, { status: 403 });
      }
    }
  }

  if (!pathname.endsWith("/sign-up/email")) {
    return authHandlers.POST(request);
  }

  const signupInput = await request.clone().json().catch(() => null);

  try {
    if (!isSupportedSignupAccountType(signupInput?.accountType) || isMiddlemanAccountSubtype(signupInput?.accountSubtype)) {
      return Response.json({ message: 'Choose an Owner or Business account.' }, { status: 400 });
    }
    const publicType = String(signupInput?.accountType ?? 'owner').trim().toLowerCase();
    const choice = signupInput?.signupPlan;
    const quickOwner = signupInput?.ownerQuickSignup === true;
    if (quickOwner) {
      if (signupInput.accountType !== 'owner' || !['free', 'paid'].includes(choice)
          || typeof signupInput.name !== 'string' || !signupInput.name.trim() || signupInput.acceptedTerms !== true) {
        throw new BillingError('Enter your name, choose an Owner plan and accept the terms.');
      }
      if (choice === 'paid' && (typeof signupInput.planKey !== 'string'
          || !/^owner-band-[1-3]-(monthly|annual)$/.test(signupInput.planKey))) {
        throw new BillingError('Choose an available Owner package.');
      }
      signupInput.accountSubtype ??= 'other-owner';
    }
    if (choice != null && !['free','paid'].includes(choice)) return Response.json({message:'Choose a signup plan.'},{status:400});
    if (choice != null) {
      const type: unknown = signupInput?.accountType;
      if ((type !== 'owner' && type !== 'business') ||
          !SIGNUP_ACCOUNT_SUBTYPE_OPTIONS[type].some(option => option.value === signupInput.accountSubtype)) {
        return Response.json({ message: 'Select your account type and industry.' }, { status: 400 });
      }
    }
    const ownerTrial = publicType === 'owner' && choice === 'free';
    const accountType = publicType === 'business' && choice === 'paid' ? 'dealer' : publicType;
    if (publicType === 'business' && (typeof signupInput.businessName !== 'string' || !signupInput.businessName.trim() || signupInput.businessName.length > 200 || signupInput.acceptedTerms !== true)) {
      return Response.json({ message: 'Enter your business name and accept the terms.' }, { status: 400 });
    }
    // Team invitations have no phone field. Other Business entries, including
    // “Other Business” (also a contributor), must supply a usable contact.
    const teamJoin = choice === 'free' && signupInput.accountSubtype === 'contributor' && signupInput.callbackURL === '/team';
    const noTeamPhone = teamJoin && (signupInput.phone == null || signupInput.phone === '');
    if (publicType === 'business' && !noTeamPhone && !isSignupContactNumber(signupInput.phone)) {
      return Response.json({ message: contactNumberError }, { status: 400 });
    }
    const accountAccess = ownerTrial ? 'trial' : accountType === 'business' || (choice == null && signupInput?.accountAccess === 'free') ? 'free' : 'desktop';
    if (accountAccess === 'free' && accountType !== 'business') {
      return Response.json({message:'Free sharing is available for Business accounts only.'},{status:400});
    }
    if (signupInput?.acceptedTerms !== true || signupInput.legalVersion !== LEGAL_VERSION) {
      return Response.json({ message: 'Refresh and review the current Terms of Service and Privacy Policy.' }, { status: 400 });
    }
    const billingSignup = accountAccess !== 'desktop' ? null : await validateSignupBilling({ ...signupInput, accountType });
    if (choice === 'paid' && !billingSignup) throw new BillingError('This paid plan is unavailable. Refresh to review the available plans.');
    for (const audience of ['owner', 'business'] as const) {
      const field = `${audience}Estimate` as const;
      const code = signupInput?.[field];
      if (code == null) continue;
      const { readEstimate } = await import('../../../../lib/subscription-estimate');
      const estimate = typeof code === 'string' ? readEstimate(code) : null;
      if (choice !== 'paid' || publicType !== audience || !billingSignup || estimate?.audience !== audience
          || estimate.offer !== billingSignup.plan.key || estimate.offer === 'owner-enterprise') {
        throw new BillingError('Review the help requested for your ' + (audience === 'owner' ? 'Owner' : 'Business') + ' package.');
      }
      // Keep the request with the signup job. Only the server-priced plan is invoiced.
      if (estimate.services.length) billingSignup[field] = code;
    }
    const terms=choice==='free'?await signupTerms():null;
    if(terms && Number(signupInput.termsVersion)!==terms.version)throw new BillingError('Free signup terms have changed. Refresh to review them.');
    return await withSignupWorkspaceInput({ ...signupInput, accountType, accountAccess, billingSignup, signupTerms:terms }, () => authHandlers.POST(request));
  } catch (error) {
    if (error instanceof BillingError) return Response.json({ message: error.message }, { status: 400 });
    console.error("Signup billing preparation failed", error);
    return Response.json({ message: "Account setup could not finish. Please retry or contact atASSET." }, { status: 503 });
  }
}
