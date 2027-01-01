"use client";
import { signupDiscovery } from '../../lib/discovery-client';

import { isAim4priceAdminEmail } from '../../lib/account-constants';
import { isEmailLogin } from '../../lib/team-access-policy';
import { adminAiReturnTo } from '../../lib/ai-connection/navigation';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';

import { PUBLIC_SIGNUP_OPTIONS, type PublicSignupAccountType } from '../../lib/account-type-options';
import { introducedByFields } from '../../lib/signup-introducer-options';
import { getNestedRecord, postAuth, useSignupPricing } from './signup-requests';
import CustomSelect from './signup-select';
import BusinessSignup from '../business/join/business-signup';
import OwnerSignup from './owner-signup';
import InstallAtAsset from '../../components/InstallAtAsset';
import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { refreshCachedHeaderSession } from '../../lib/header-session-cache';
import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import styles from './page.module.css';

type Mode = "signup" | "login" | "forgot";
type NoticeTone = "success" | "error" | "info";

type AuthNotice = {
  tone: NoticeTone;
  title: string;
  text: string;
} | null;

type LoginFormState = {
  email: string;
  password: string;
  rememberMe: boolean;
};

type ForgotFormState = {
  email: string;
};

const POST_LOGIN_REDIRECT = "/asset-register";

const initialLoginState: LoginFormState = {
  email: "",
  password: "",
  rememberMe: true,
};

const initialForgotState: ForgotFormState = {
  email: "",
};

function getModeFromHash(hash: string): Mode {
  const normalized = hash.replace("#", "").toLowerCase();

  if (normalized === "login" || normalized === "forgot") {
    return normalized;
  }

  return "signup";
}

function getSignupAccountTypeFromSearch(
  search: string,
): PublicSignupAccountType | null {
  const params = new URLSearchParams(search);
  const type = params.get("accountType") || (params.get("invite") ? "owner" : null);
  if (type === "business" || type === "dealer") return "business";
  return type === "owner" ? "owner" : null;
}

function extractRedirectUrl(payload: unknown): string | null {
  const record = getNestedRecord(payload);

  if (!record) {
    return null;
  }

  const dataRecord = getNestedRecord(record.data);
  const candidates = [
    record.url,
    record.redirectTo,
    record.redirectURL,
    record.location,
    dataRecord?.url,
    dataRecord?.redirectTo,
    dataRecord?.redirectURL,
    dataRecord?.location,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate;
    }
  }

  return null;
}

function getAbsoluteUrl(pathname: string) {
  if (typeof window === "undefined") {
    return pathname;
  }

  return new URL(pathname, window.location.origin).toString();
}

function getSafeReturnTo(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("returnTo");
  return value && value.startsWith("/") && !value.startsWith("//") && !/[\\\x00-\x20]/.test(value) ? value : null;
}

function getCallbackUrl(email?: string, preferredPath?: string) {
  return getAbsoluteUrl(
    isAim4priceAdminEmail(email)
      ? (adminAiReturnTo(preferredPath ?? getSafeReturnTo()) || "/admin")
      : (preferredPath ?? getSafeReturnTo() ?? POST_LOGIN_REDIRECT),
  );
}

function getResetPasswordUrl() {
  const returnTo = sharedEnquiryReturnTo(getSafeReturnTo());
  return getAbsoluteUrl("/reset-password" + (returnTo ? "?returnTo=" + encodeURIComponent(returnTo) : ""));
}

export default function AuthClient({businessSignup=false,initialBusinessType,initialEmail,returnTo,sender,tankScan,assetScan}:{assetScan?:string;tankScan?:string;sender?:string|null;businessSignup?:boolean;initialBusinessType?:string;initialEmail?:string;returnTo?:string|null} = {}) {
  const pricing = useSignupPricing();
  const [mode, setMode] = useState<Mode>("signup");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [account, setAccount] = useState<PublicSignupAccountType | ''>('');
  const [offer, setOffer] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<string>();
  const [service, setService] = useState<string | null>(null);
  const [loginForm, setLoginForm] = useState<LoginFormState>(initialLoginState);
  const [forgotForm, setForgotForm] =
    useState<ForgotFormState>(initialForgotState);
  const [notice, setNotice] = useState<AuthNotice>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function resetAccount() {
    setAccount('');
    setOffer(null);
    setService(null);
    setEstimate(undefined);
    setNotice(null);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const type = getSignupAccountTypeFromSearch(window.location.search);
    if (type && !businessSignup) {
      setAccount(type);
      setOffer(params.get('offer'));
      setEstimate(params.get('estimate') || undefined);
      setService(params.get('service'));
    }

    const syncModeFromHash = () => {
      setMode(getModeFromHash(window.location.hash));
      setNotice(null);
    };

    syncModeFromHash();
    const url = new URL(window.location.href);
    if (url.searchParams.get("passwordReset") === "complete" && getModeFromHash(url.hash) === "login") {
      setNotice({ tone: "success", title: "Password reset", text: "Sign in with your new password." });
      url.searchParams.delete("passwordReset");
      window.history.replaceState(window.history.state, "", url);
    }
    window.addEventListener("hashchange", syncModeFromHash);

    return () => window.removeEventListener("hashchange", syncModeFromHash);
  }, []);

  const copy = useMemo(() => {
    if (mode === "signup") {
      return { title: "Create your account", text: "Choose your account type.", action: "Continue" };
    }
    if (mode === "forgot") {
      return {
        title: "Reset your password",
        text: "Enter your account email and atASSET will send a reset link if the account exists.",
        action: "Send reset email",
      };
    }

    return {
      title: "Welcome back",
      text: "Log in to access your atASSET account and workspace.",
      action: "Log in",
    };
  }, [mode]);

  const updateHashAndMode = (nextMode: Mode) => {
    if (isSubmitting) {
      return;
    }

    setMode(nextMode);
    setNotice(null);

    if (typeof window !== "undefined") {
      const nextHash = `#${nextMode}`;
      if (window.location.hash !== nextHash) {
        const oldURL = window.location.href;
        window.history.replaceState(window.history.state, "", nextHash);
        // replaceState keeps one history entry but does not notify the phone canvas.
        window.dispatchEvent(new HashChangeEvent("hashchange", {oldURL, newURL: window.location.href}));
      }
    }
  };

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    const email = loginForm.email.trim();

    if (!email || !loginForm.password) {
      setNotice({
        tone: "error",
        title: "Missing information",
        text: "Enter your email address or username and password before logging in.",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      if (!isEmailLogin(email)) {
        const response = await fetch('/api/team-login', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: email, password: loginForm.password, rememberMe: loginForm.rememberMe }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to log in.');
        const scan = assetScan || tankScan;
        window.location.assign(scan ? scan + '?resume=1' : '/team');
        return;
      }
      const payload = await postAuth("/sign-in/email", {
        email,
        password: loginForm.password,
        rememberMe: loginForm.rememberMe,
        callbackURL: getCallbackUrl(email),
      });

      const authRedirectUrl = tankScan ? tankScan + '?resume=1' : extractRedirectUrl(payload) ?? POST_LOGIN_REDIRECT;
      const authenticatedSession = await refreshCachedHeaderSession().catch(() => null);
      const isMiddlemanSession = authenticatedSession?.accountType === "dealer"
        && isMiddlemanAccountSubtype(authenticatedSession.accountSubtype);
      const partnerWorkspaceUrl = isMiddlemanSession
        ? getAbsoluteUrl("/my-showroom")
        : authenticatedSession?.accountType === "licensing"
          ? getAbsoluteUrl("/")
          : getAbsoluteUrl("/leads");
      const sharingHome = authenticatedSession?.accountType === "business" ? "/business"
        : authenticatedSession?.sharingPlan === "free" && authenticatedSession.accountType !== "owner" ? "/shared-enquiries"
        : null;
      const redirectUrl = assetScan ? assetScan + '?resume=1' : tankScan ? authRedirectUrl : sharingHome ? getAbsoluteUrl(sharedEnquiryReturnTo(getSafeReturnTo()) || sharingHome) :
        !getSafeReturnTo() &&
        !isAim4priceAdminEmail(email) &&
        (authenticatedSession?.accountType === "dealer" ||
          authenticatedSession?.accountType === "licensing")
          ? partnerWorkspaceUrl
          : authRedirectUrl;

      setNotice({
        tone: "success",
        title: "Login successful",
        text: "Redirecting to your account area.",
      });

      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          window.location.assign(redirectUrl);
        }, 250);
      }
    } catch (error) {
      setNotice({
        tone: "error",
        title: "Unable to log in",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    const email = forgotForm.email.trim();

    if (!email) {
      setNotice({
        tone: "error",
        title: "Email required",
        text: "Enter the email address linked to the atASSET account.",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      await postAuth("/request-password-reset", {
        email,
        redirectTo: getResetPasswordUrl(),
      });

      setForgotForm(initialForgotState);
      setNotice({
        tone: "success",
        title: "Reset email sent",
        text: "If the account exists, atASSET has sent a password reset link to that email address.",
      });
    } catch (error) {
      setNotice({
        tone: "error",
        title: "Unable to send reset email",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const scanTarget = assetScan || tankScan;
  const exitHref = scanTarget ? scanTarget + '?resume=1' : '/';

  if (mode === 'signup' && (businessSignup || account === 'business')) {
    return <BusinessSignup pricing={pricing} initialEmail={initialEmail} initialBusinessType={initialBusinessType}
      initialOffer={businessSignup ? 'free' : offer} initialEstimate={estimate} service={service}
      onPackageChange={(nextOffer, code) => { setOffer(nextOffer); setEstimate(code); }}
      sender={sender} invited={businessSignup} exitHref={exitHref} onBack={resetAccount}
      returnTo={sharedEnquiryReturnTo(returnTo) || sharedEnquiryReturnTo(getSafeReturnTo())}/>;
  }
  if (mode === 'signup' && account === 'owner') {
    const destination = sharedEnquiryReturnTo(returnTo) || sharedEnquiryReturnTo(getSafeReturnTo()) || '/asset-register';
    return <OwnerSignup {...pricing} initialOffer={offer} estimate={offer ? estimate : undefined}
      initialEmail={initialEmail} exitHref={exitHref} destination={destination} onBack={resetAccount}
      create={fields => postAuth('/sign-up/email', {
        ...fields,
        ownerInvite: new URLSearchParams(window.location.search).get('invite'),
        ...introducedByFields(sender ? 'sender' : 'direct', '', sender),
        discovery: signupDiscovery(),
        callbackURL: getCallbackUrl(fields.email, destination),
      })}
      verify={email => postAuth('/send-verification-email', {email, callbackURL: destination})}
    />;
  }

  const content = (
    <>
            <div className={styles.modeRail} aria-label="Authentication mode">
              <button
                type="button"
                onClick={() => updateHashAndMode("signup")}
                className={`${styles.modeButton} ${mode === "signup" ? styles.modeButtonActive : ""}`}
                aria-pressed={mode === "signup"}
              >
                Sign up
              </button>

              <button
                type="button"
                onClick={() => updateHashAndMode("login")}
                className={`${styles.modeButton} ${mode === "login" ? styles.modeButtonActive : ""}`}
                aria-pressed={mode === "login"}
              >
                Login
              </button>
            </div>
            <div className={styles.authHeader}>
              <h1 id="auth-heading" className={styles.authTitle}>{copy.title}</h1>
              <p className={styles.authText}>{copy.text}</p>
            </div>

            {notice && mode !== "signup" ? (
              <div
                className={`${styles.notice} ${
                  notice.tone === "success"
                    ? styles.noticeSuccess
                    : notice.tone === "info"
                      ? styles.noticeInfo
                      : styles.noticeError
                }`}
                role={notice.tone === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                <strong className={styles.noticeTitle}>{notice.title}</strong>
                <span className={styles.noticeText}>{notice.text}</span>
              </div>
            ) : null}

            {mode === "signup" && (
              <div className={styles.form}>
                <div className={styles.field}>
                  <span className={styles.label}>Account type</span>
                  <CustomSelect<PublicSignupAccountType> name="accountType" value={account}
                    ariaLabel="What would you like to use atASSET for?" placeholder="Select your account type"
                    options={PUBLIC_SIGNUP_OPTIONS} onChange={setAccount}/>
                </div>
              </div>
            )}

            {mode === "login" ? (
              <form
                className={styles.form}
                onSubmit={handleLoginSubmit}
                noValidate
              >
                <label className={styles.field}>
                  <span className={styles.label}>Email address or username</span>
                  <input
                    type="text"
                    name="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Email address or desktop username"
                    className={styles.input}
                    value={loginForm.email}
                    onChange={(event) =>
                      setLoginForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>

                <label className={styles.field}>
                  <div className={styles.labelRow}>
                    <span className={styles.label}>Password</span>
                    <button
                      type="button"
                      className={styles.inlineTextButton}
                      onClick={() => {
                        if (loginForm.email.trim() && !isEmailLogin(loginForm.email)) {
                          setNotice({ tone: "info", title: "Desktop password", text: "Ask your business owner to reset your desktop password." });
                        } else updateHashAndMode("forgot");
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>

                  <div className={styles.passwordWrap}>
                    <input
                      type={showLoginPassword ? "text" : "password"}
                      name="password"
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className={`${styles.input} ${styles.passwordInput}`}
                      value={loginForm.password}
                      onChange={(event) =>
                        setLoginForm((current) => ({
                          ...current,
                          password: event.target.value,
                        }))
                      }
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowLoginPassword((current) => !current)
                      }
                      className={styles.passwordToggle}
                      aria-label={
                        showLoginPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showLoginPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </label>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={loginForm.rememberMe}
                    onChange={(event) =>
                      setLoginForm((current) => ({
                        ...current,
                        rememberMe: event.target.checked,
                      }))
                    }
                  />
                  <span>Keep me signed in on this device.</span>
                </label>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Logging in..." : copy.action}
                </button>
                {assetScan && <a className={styles.installButton} href={assetScan + '?pin=1&resume=1'}>Use asset PIN instead</a>}
                {tankScan && <a className={styles.installButton} href={tankScan + '?pin=1&resume=1'}>Use fuel PIN instead</a>}
                <InstallAtAsset
                  label="Download the atASSET app"
                  buttonClassName={styles.installButton}
                  icon={
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3v12m-5-5 5 5 5-5M3 15v5a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-5" />
                    </svg>
                  }
                />
              </form>
            ) : null}

            {mode === "forgot" ? (
              <form
                className={styles.form}
                onSubmit={handleForgotSubmit}
                noValidate
              >
                <label className={styles.field}>
                  <span className={styles.label}>Email address</span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    placeholder="name@example.com"
                    className={styles.input}
                    value={forgotForm.email}
                    onChange={(event) =>
                      setForgotForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>

                <button
                  type="submit"
                  className={styles.primaryButton}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Sending reset email..." : copy.action}
                </button>
              </form>
            ) : null}

    </>
  );

  return (
    <main className={styles.page} data-public-photo="auth">
      <div className={styles.shell}>
        <div className={styles.topBar}>
          <Link href={exitHref} className={styles.homeLink}>
            {assetScan ? "Back to asset access" : tankScan ? "Back to tank access" : "Back to home"}
          </Link>
        </div>

        <section className={styles.frame}>
          <section
            className={styles.authCard}
            aria-labelledby="auth-heading"
            aria-busy={isSubmitting}
          >
            {content}
          </section>
        </section>
      </div>
    </main>
  );
}
