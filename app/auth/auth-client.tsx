"use client";
import { LEGAL_VERSION } from '../../lib/legal-version';
import { signupDiscovery } from '../../lib/discovery-client';

import { isAim4priceAdminEmail } from '../../lib/account-constants';
import { isEmailLogin } from '../../lib/team-access-policy';
import { adminAiReturnTo } from '../../lib/ai-connection/navigation';
import { sharedEnquiryReturnTo } from '../../lib/external-share-permissions';

import { money, type BillingPlan } from "../../lib/billing-shared";
import { readEstimate } from "../../lib/subscription-estimate";
import { businessOffers, rand } from "../../lib/hosting-pricing";
import JourneyNavigation from "../journey-navigation";
import BusinessSummary from "./signup-estimate";
import PackageSignup, { packageReturnHref } from "./package-signup";
import panel from "./owner-signup.module.css";
import OwnerSignup from "./owner-signup";
import InstallAtAsset from '../../components/InstallAtAsset';
import DropdownOverlay from '../../components/DropdownOverlay';
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { refreshCachedHeaderSession } from "../../lib/header-session-cache";
import { isMiddlemanAccountSubtype } from "../../lib/middleman-account";
import styles from "./page.module.css";

import { introducedByFields, introducedByOptions, type SignupIntroducedByOption } from '../../lib/signup-introducer-options';
import SignupVerification from '../../components/SignupVerification';
import BusinessSignup from "../business/join/business-signup";

import { PUBLIC_SIGNUP_OPTIONS, SIGNUP_ACCOUNT_SUBTYPE_OPTIONS, type PublicSignupAccountType, type SignupAccountSubtype } from "../../lib/account-type-options";

type Mode = "signup" | "login" | "forgot";
type SignupStep = 1 | 2 | 3;

type SignupProvince =
  | ""
  | "Eastern Cape"
  | "Free State"
  | "Gauteng"
  | "KwaZulu-Natal"
  | "Limpopo"
  | "Mpumalanga"
  | "Northern Cape"
  | "North West"
  | "Western Cape";
type NoticeTone = "success" | "error" | "info";

type SelectOption<T extends string> = {
  value: T;
  label: string;
};

type AuthNotice = {
  tone: NoticeTone;
  title: string;
  text: string;
} | null;

const SIGNUP_STEPS = [
  { step: 1, id: "signup-step-workspace", title: "Create your account", text: "Let's personalise your workspace." },
  { step: 2, id: "signup-step-details", title: "Your details", text: "Tell us how to reach you and where you’re based." },
  { step: 3, id: "signup-step-account", title: "Secure your account", text: "Add your login details to finish signing up." },
] as const;

type SignupFormState = {
  accountType: PublicSignupAccountType | "";
  accountSubtype: SignupAccountSubtype | "";
  introducedByOption: SignupIntroducedByOption;
  introducedByName: string;
  province: SignupProvince;
  townCity: string;
  directoryParticipation: boolean;
  name: string;
  businessName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
};

type LoginFormState = {
  email: string;
  password: string;
  rememberMe: boolean;
};

type ForgotFormState = {
  email: string;
};

const AUTH_BASE_PATH = "/api/auth";
const POST_LOGIN_REDIRECT = "/asset-register";


const PROVINCE_OPTIONS: Array<SelectOption<Exclude<SignupProvince, "">>> = [
  { value: "Eastern Cape", label: "Eastern Cape" },
  { value: "Free State", label: "Free State" },
  { value: "Gauteng", label: "Gauteng" },
  { value: "KwaZulu-Natal", label: "KwaZulu-Natal" },
  { value: "Limpopo", label: "Limpopo" },
  { value: "Mpumalanga", label: "Mpumalanga" },
  { value: "Northern Cape", label: "Northern Cape" },
  { value: "North West", label: "North West" },
  { value: "Western Cape", label: "Western Cape" },
];

function CustomSelect<T extends string>({
  name,
  value,
  options,
  onChange,
  placeholder = "Select an option",
  ariaLabel,
  invalid,
}: {
  name: string;
  value: T | "";
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  placeholder?: string;
  ariaLabel?: string;
  invalid?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedOption = options.find((option) => option.value === value);
  const selectedIndex = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );
  const buttonId = `${name}-dropdown-button`;
  const listboxId = `${name}-dropdown-listbox`;

  const focusOption = (index: number) => {
    if (!options.length) {
      return;
    }

    const nextIndex = (index + options.length) % options.length;
    optionRefs.current[nextIndex]?.focus();
  };

  const openMenu = (focusIndex = selectedIndex) => {
    setIsOpen(true);
    window.requestAnimationFrame(() => focusOption(focusIndex));
  };

  const closeMenu = (restoreButtonFocus = false) => {
    setIsOpen(false);

    if (restoreButtonFocus) {
      buttonRef.current?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        rootRef.current &&
        !rootRef.current.contains(target) &&
        !document.getElementById(listboxId)?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenu(true);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleDocumentKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [isOpen, listboxId]);

  const commitChange = (nextValue: T) => {
    onChange(nextValue);
    closeMenu(true);
  };

  const handleButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu(selectedIndex);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(selectedOption ? selectedIndex : options.length - 1);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();

      if (isOpen) {
        closeMenu();
      } else {
        openMenu(selectedIndex);
      }
    }
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    nextValue: T,
    optionIndex: number,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      commitChange(nextValue);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(optionIndex + 1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(optionIndex - 1);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      focusOption(options.length - 1);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
    }

    if (event.key === "Tab") {
      closeMenu(true);
    }
  };

  return (
    <div
      ref={rootRef}
      className={`${styles.customSelect} ${isOpen ? styles.customSelectOpen : ""}`}
    >
      <input type="hidden" name={name} value={value} />
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        className={`${styles.customSelectButton} ${!selectedOption ? styles.customSelectPlaceholder : ""}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'signup-error-' + name : undefined}
        aria-controls={listboxId}
        aria-label={
          ariaLabel
            ? `${ariaLabel}: ${selectedOption?.label ?? placeholder}`
            : undefined
        }
        onClick={() => {
          if (isOpen) {
            closeMenu();
          } else {
            openMenu(selectedIndex);
          }
        }}
        onKeyDown={handleButtonKeyDown}
      >
        <span className={styles.customSelectButtonCopy}>
          {selectedOption?.label ?? placeholder}
        </span>
        <span className={styles.customSelectChevron} aria-hidden="true" />
      </button>

      {isOpen ? (
        <DropdownOverlay
          id={listboxId}
          anchorRef={buttonRef}
          gap={6}
          className={styles.customSelectMenu}
          role="listbox"
          aria-labelledby={buttonId}
        >
          {options.map((option, optionIndex) => {
            const isSelected = option.value === value;

            return (
              <button
                key={option.value}
                ref={(element) => {
                  optionRefs.current[optionIndex] = element;
                }}
                type="button"
                role="option"
                tabIndex={
                  isSelected || (!selectedOption && optionIndex === 0) ? 0 : -1
                }
                aria-selected={isSelected}
                className={`${styles.customSelectOption} ${
                  isSelected ? styles.customSelectOptionSelected : ""
                }`}
                onClick={() => commitChange(option.value)}
                onKeyDown={(event) =>
                  handleOptionKeyDown(event, option.value, optionIndex)
                }
              >
                <span>{option.label}</span>
                {isSelected ? (
                  <span className={styles.customSelectCheck} aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </DropdownOverlay>
      ) : null}
    </div>
  );
}

const signupDefaults: SignupFormState = {
  accountType: "",
  accountSubtype: "",
  introducedByOption: "",
  introducedByName: "",
  province: "",
  townCity: "",
  directoryParticipation: false,
  name: "",
  businessName: "",
  phone: "",
  email: "",
  password: "",
  confirmPassword: "",
  acceptTerms: false,
};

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

function getNestedRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

async function readResponsePayload(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return response.json().catch(() => null);
  }

  const text = await response.text().catch(() => "");
  return text.trim() ? { message: text } : null;
}

function extractErrorMessage(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) {
    return payload;
  }

  const record = getNestedRecord(payload);

  if (!record) {
    return null;
  }

  const errorRecord = getNestedRecord(record.error);
  const dataRecord = getNestedRecord(record.data);

  const candidates = [
    record.message,
    record.error,
    record.reason,
    errorRecord?.message,
    errorRecord?.error,
    dataRecord?.message,
    dataRecord?.error,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate;
    }
  }

  return null;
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

async function postAuth(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${AUTH_BASE_PATH}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(body),
  });

  const payload = await readResponsePayload(response);

  if (response.status === 404) {
    throw new Error(
      "Authentication backend not connected yet. Mount Better Auth at /api/auth and this page is ready.",
    );
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(payload) ??
        "Authentication request failed. Please try again.",
    );
  }

  return payload;
}

export default function AuthClient({businessSignup=false,initialBusinessType,initialEmail,returnTo,sender,tankScan,assetScan}:{assetScan?:string;tankScan?:string;sender?:string|null;businessSignup?:boolean;initialBusinessType?:string;initialEmail?:string;returnTo?:string|null} = {}) {
  const [createdBusinessEmail,setCreatedBusinessEmail]=useState('');
  const [verificationSent,setVerificationSent]=useState(false);
  async function sendBusinessVerification(email:string){
    await postAuth('/send-verification-email',{email,callbackURL:sharedEnquiryReturnTo(returnTo)||sharedEnquiryReturnTo(getSafeReturnTo())||(signupForm.accountType==='owner'?'/asset-register':'/business')});
    setVerificationSent(true);
  }
  const [terms,setTerms]=useState({trial_days:30,monthly_credits:500,version:0});
  const [billingPlans, setBillingPlans] = useState<BillingPlan[]>([]);
  const [billingHeld,setBillingHeld]=useState(false);
  const [billingPricingError, setBillingPricingError] = useState("");
  const [billing, setBilling] = useState({name:"",email:"",address:"",accepted:false});
  useEffect(() => {
    let active=true;
    fetch('/api/billing/plans', {cache:'no-store'}).then(async response => {
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.plans) || !data.terms?.version) throw Error(data.error);
      if (!active) return;
      setBillingHeld(data.billingHeld === true);
      setBillingPlans(data.plans);
      setTerms(data.terms);
    }).catch(() => {
      if (active) setBillingPricingError('Signup pricing could not be loaded. Refresh before creating an account.');
    });
    return()=>{active=false;};
  }, []);

  const [mode, setMode] = useState<Mode>("signup");
  const [signupStep, setSignupStep] = useState<SignupStep>(1);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const initialSignupState: SignupFormState = {
    ...signupDefaults,
    introducedByOption: sender ? 'sender' : '',
  };
  const [signupForm, setSignupForm] =
    useState<SignupFormState>(() => ({
      ...initialSignupState,
      ...(businessSignup ? {
        accountType: 'business' as const,
        accountSubtype: SIGNUP_ACCOUNT_SUBTYPE_OPTIONS.business.find(option => option.value === initialBusinessType)?.value ?? '',
        email: initialEmail || '',
        directoryParticipation: true,
      } : {}),
    }));
  const [signupPlan,setSignupPlan] = useState<"free" | "paid" | null>(null);
  const [planKey,setPlanKey]=useState('');
  const [estimateRequest, setEstimateRequest] = useState<{code: string; offer: string} | null>(null);
  const [businessOffer, setBusinessOffer] = useState<string | null>(null);
  const businessPackage = Boolean(businessOffer && signupForm.accountType === 'business' && mode === 'signup' && !businessSignup);
  const offers=billingPlans.filter(plan=>plan.accountType===signupForm.accountType);
  const published = businessOffers(offers);
  // Package links must never silently fall back to a different billing interval.
  const planOffer = businessPackage
    ? [published.monthly, published.annual].find(plan => plan?.key === businessOffer)
    : offers.find(plan => (plan.key ?? plan.accountType) === planKey) ?? offers.find(plan => plan.interval === 'monthly') ?? offers[0];
  const periodOffers=offers.filter(plan=>plan.interval===planOffer?.interval);
  const periods=(['monthly','annual','once'] as const).filter(period=>offers.some(plan=>plan.interval===period));

  function choosePeriod(period: BillingPlan['interval']) {
    const candidates=offers.filter(plan=>plan.interval===period);
    const tier=(plan: BillingPlan)=>plan.key?.replace(/-(monthly|annual)$/,'')??plan.accountType;
    const next=candidates.find(plan=>planOffer && tier(plan)===tier(planOffer))??candidates[0];
    if(next)setPlanKey(next.key??next.accountType);
  }
  const accountAccess = signupPlan === 'paid' ? 'desktop' : signupForm.accountType === 'owner' ? 'trial' : 'free';
  const [loginForm, setLoginForm] = useState<LoginFormState>(initialLoginState);
  const [forgotForm, setForgotForm] =
    useState<ForgotFormState>(initialForgotState);
  const [notice, setNotice] = useState<AuthNotice>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const signupFlowRef = useRef<HTMLDivElement | null>(null);
  const signupPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const requestedAccountType = getSignupAccountTypeFromSearch(
      window.location.search,
    );

    const params = new URLSearchParams(window.location.search);
    const requestedOffer = params.get('offer');
    const estimateCode = params.get('estimate');
    if (requestedAccountType === 'business' && !businessSignup) setBusinessOffer(requestedOffer);
    if (estimateCode && requestedOffer && requestedAccountType && !businessSignup) {
      setEstimateRequest({ code: estimateCode, offer: requestedOffer });
    }
    const service = params.get('service');
    // An editable suggestion only. Never infer an industry for owner sign-ups.
    const suggestedIndustry = requestedAccountType === 'business' && service
      ? SIGNUP_ACCOUNT_SUBTYPE_OPTIONS.business.find(option => option.value === service + '-services')?.value
      : undefined;
    if (requestedOffer === 'free' && requestedAccountType) setSignupPlan('free');
    if(requestedOffer && requestedOffer !== 'free' &&
        (requestedAccountType === 'owner' || /^(owner-band-[123]|business-standard)-(monthly|annual)$/.test(requestedOffer))){
      setPlanKey(requestedOffer);setSignupPlan('paid');
    }
    if (requestedAccountType) {
      setSignupForm((current) => ({
        ...current,
        accountType: requestedAccountType,
        accountSubtype: (current.accountType === requestedAccountType && current.accountSubtype) || suggestedIndustry || '',
      }));
    }

    const syncModeFromHash = () => {
      const nextMode = getModeFromHash(window.location.hash);
      setMode(nextMode);
      if (nextMode === "signup") {
        setAttempted(false);
        setSignupStep(1);
      }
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

  const currentStep = SIGNUP_STEPS[signupStep - 1];
  const [attempted, setAttempted] = useState(false);
  const copy = useMemo(() => {
    if (mode === "signup") {
      return {
        title: createdBusinessEmail ? "Check your email" : currentStep.title,
        text: createdBusinessEmail ? "" : currentStep.text,
        action: "Create my account",
      };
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
  }, [mode, currentStep, createdBusinessEmail]);

  const updateHashAndMode = (nextMode: Mode) => {
    if (isSubmitting) {
      return;
    }

    setMode(nextMode);
    setNotice(null);

    if (nextMode === "signup") {
      setAttempted(false);
      setSignupStep(1);
    }

    if (typeof window !== "undefined") {
      const nextHash = `#${nextMode}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    }
  };

  const scrollSignupFlowIntoView = (invalid = false) => {
    if (typeof window === "undefined") {
      return;
    }

    const previousFocus = document.activeElement;
    window.requestAnimationFrame(() => {
      // Validation must not move focus away from a field the user has already started editing.
      if (invalid && document.activeElement !== previousFocus && document.activeElement?.matches('input, textarea, select')
        && signupPanelRef.current?.contains(document.activeElement)) return;
      const field = invalid ? signupPanelRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled]), input:invalid, textarea:invalid') : null;
      if (field) {
        field.focus({preventScroll: true});
        field.scrollIntoView({block: 'center', behavior: 'instant'});
        return;
      }
      signupPanelRef.current?.focus({ preventScroll: true });
      if ((signupFlowRef.current?.getBoundingClientRect().top ?? 0) >= 0) return;
      signupFlowRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
  };

  const moveToSignupStep = (nextStep: SignupStep) => {
    setNotice(null);
    setAttempted(false);
    setSignupStep(nextStep);
    scrollSignupFlowIntoView();
  };

  const signupIssues = (step: SignupStep) => {
    const errors: Record<string, string> = {};
    const form = signupForm;
    if (step === 1) {
      if (!form.accountType) errors.accountType = 'Select your account type.';
      else if (!form.accountSubtype) errors.accountSubtype = 'Select your industry.';
      else if (!signupPlan || (signupPlan === 'paid' && !planOffer)) errors.signupPlan = 'Select a starting plan.';
    } else if (step === 2) {
      if (form.accountType === 'business' && !form.businessName.trim()) errors.businessName = 'Enter your business name.';
      if (!form.name.trim()) errors.name = 'Enter your full name.';
      if (!form.phone.trim()) errors.phone = 'Enter your contact number.';
      if (!form.introducedByOption) errors.introducedByOption = 'Choose how you heard about atASSET.';
      if (form.introducedByOption === 'other' && !form.introducedByName.trim()) errors.introducedByName = 'Enter a name or source.';
      if (!form.province) errors.province = 'Select your province.';
      if (!form.townCity.trim()) errors.townCity = 'Enter your town or city.';
    } else {
      if (accountAccess === 'desktop') {
        if (billingPricingError || !selectedBillingPlan) errors.price = billingPricingError || 'Select an available plan.';
        if (billing.email?.trim() && !isEmailLogin(billing.email)) errors.billingEmail = 'Enter a valid billing email address.';
        if (!billing.address.trim()) errors.address = 'Enter your billing address.';
        if (!billing.accepted) errors.accepted = 'Accept the price and billing interval.';
      }
      if (!isEmailLogin(form.email)) errors.email = 'Enter a valid email address.';
      if (form.password.length < 8) errors.password = 'Use at least 8 characters.';
      if (!form.confirmPassword) errors.confirmPassword = 'Confirm your password.';
      else if (form.password !== form.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
      if (!form.acceptTerms) errors.acceptTerms = 'Accept the terms and acknowledge the privacy policy.';
    }
    return errors;
  };

  const selectedBillingPlan = accountAccess === 'desktop' ? planOffer : undefined;
  // Business services are estimates only. Never include them in the invoice agreement.
  const estimate = selectedBillingPlan && estimateRequest && estimateRequest.offer === selectedBillingPlan.key
    ? readEstimate(estimateRequest.code, selectedBillingPlan.key) : null;
  const loadingPackage = terms.version === 0 && !billingPricingError;
  const invalidPackage = businessOffer !== 'free' && (!selectedBillingPlan || (estimateRequest && !estimate));
  const packageError = billingPricingError || (!loadingPackage && invalidPackage
    ? 'This package is unavailable. Go back to choose a Business package.' : '');
  const packageBlocked = businessPackage && (loadingPackage || Boolean(packageError));
  useEffect(()=>{setBilling(current=>({...current,accepted:false}));},[selectedBillingPlan?.key,selectedBillingPlan?.accountType,selectedBillingPlan?.version]);

  const industryLabel = signupForm.accountType === 'business'
    ? 'What does your business specialise in?' : 'Which best describes you?';
  const issues = signupIssues(signupStep);
  const stepReady = Object.keys(issues).length === 0;
  const showErrors = attempted && !stepReady;
  const passwordsMatch = signupForm.password.length >= 8 && signupForm.password === signupForm.confirmPassword;
  const errorProps = (key: string) => showErrors && issues[key]
    ? { 'aria-invalid': true, 'aria-describedby': 'signup-error-' + key } as const : {};
  const fieldError = (key: string) => showErrors && issues[key] ? (
    <span className={styles.fieldError} id={'signup-error-' + key} role="alert">{issues[key]}</span>
  ) : null;
  const validateSignupStep = (step: SignupStep) => {
    if (!Object.keys(signupIssues(step)).length) return true;
    setSignupStep(step);
    setAttempted(true);
    scrollSignupFlowIntoView(true);
    return false;
  };

  const handleSignupSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || createdBusinessEmail || packageBlocked) return;
    setNotice(null);

    if (signupStep < 3) {
      if (validateSignupStep(signupStep)) {
        moveToSignupStep((signupStep + 1) as SignupStep);
      }
      return;
    }

    for (const step of SIGNUP_STEPS.map(({ step }) => step)) {
      if (!validateSignupStep(step)) {
        return;
      }
    }

    const name = signupForm.name.trim();
    const phone = signupForm.phone.trim();
    const email = signupForm.email.trim();
    const introducedByName = signupForm.introducedByName.trim();
    const province = signupForm.province;
    const townCity = signupForm.townCity.trim();

    setIsSubmitting(true);

    try {
      const payload = await postAuth("/sign-up/email", {
        name,
        email,
        password: signupForm.password,
        ...(selectedBillingPlan ? {
          billingName: billing.name.trim() || name,
          billingEmail: billing.email.trim() || email,
          billingAddress: billing.address,
          billingAccepted: billing.accepted,
          planKey: selectedBillingPlan.key,
          billingPlanVersion: selectedBillingPlan.version,
          ...(estimate?.audience === 'business' && estimate.services.length && estimateRequest
            ? { businessEstimate: estimateRequest.code } : {}),
        } : {}),
        ownerInvite: signupForm.accountType === "owner" ? new URLSearchParams(window.location.search).get("invite") : null,
        termsVersion:terms.version,
        signupPlan,
        phone,
        businessName: signupForm.businessName.trim(),
        legalVersion: LEGAL_VERSION, acceptedTerms: signupForm.acceptTerms,
        accountType: signupForm.accountType,
        accountSubtype: signupForm.accountSubtype,
        accountAccess,
        province,
        townCity,
        partnerDirectoryEnabled:
          signupForm.accountType === "business" &&
          signupForm.directoryParticipation,
        ...introducedByFields(signupForm.introducedByOption, introducedByName, sender),
        callbackURL: getCallbackUrl(email),
        discovery: signupDiscovery(),
      });
      if(accountAccess !== 'desktop' || (signupForm.accountType==='owner' && new URLSearchParams(window.location.search).has('invite'))){
        setCreatedBusinessEmail(email);
        scrollSignupFlowIntoView();
        try{await sendBusinessVerification(email);}catch{
          setNotice({tone:'error',title:'Verification email not sent',text:'Your account was created. Please resend the verification email below.'});
        }
        return;
      }

      const redirectUrl = extractRedirectUrl(payload);

      setBilling({name:"",email:"",address:"",accepted:false});
      setSignupPlan(null);
      setPlanKey('');
      setAttempted(false);
      setBusinessOffer(null);
      setSignupForm(initialSignupState);
      setSignupStep(1);
      setNotice({
        tone: "success",
        title: "Account created",
        text: "Your account has been created and is awaiting payment/admin approval. You will not be able to use protected pages until atASSET activates the account.",
      });

      if (redirectUrl && typeof window !== "undefined") {
        window.setTimeout(() => {
          window.location.assign(redirectUrl);
        }, 350);
        return;
      }

      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          updateHashAndMode("login");
        }, 900);
      }
    } catch (error) {
      setNotice({
        tone: "error",
        title: "Unable to create account",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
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

  if (businessSignup && mode === 'signup') return <BusinessSignup sender={sender} returnTo={sharedEnquiryReturnTo(returnTo)||sharedEnquiryReturnTo(getSafeReturnTo())} initialEmail={initialEmail}/>;
  if (mode === 'signup' && signupForm.accountType === 'owner') {
    const destination = sharedEnquiryReturnTo(returnTo) || sharedEnquiryReturnTo(getSafeReturnTo()) || '/asset-register';
    return <OwnerSignup
      plans={billingPlans} terms={terms} held={billingHeld} pricingError={billingPricingError}
      initialOffer={signupPlan === 'paid' ? planKey : signupPlan}
      estimate={estimateRequest?.offer === planKey ? estimateRequest.code : undefined}
      initialEmail={initialEmail} exitHref={exitHref} destination={destination}
      onBack={() => {
        setSignupForm(initialSignupState);
        setSignupStep(1);
        setSignupPlan(null);
        setPlanKey('');
        setEstimateRequest(null);
        setAttempted(false);
        setNotice(null);
      }}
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
            {!businessPackage && <div className={styles.modeRail} aria-label="Authentication mode">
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
            </div>}

            {mode === 'signup' && !createdBusinessEmail && (
              <div className={styles.stepLines} role="progressbar" aria-label="Signup progress"
                aria-valuemin={1} aria-valuemax={3} aria-valuenow={signupStep} aria-valuetext={currentStep.title}>
                {SIGNUP_STEPS.map(({step}) => <span key={step} data-active={step <= signupStep} />)}
              </div>
            )}
            <div className={styles.authHeader}>
              <h1 id="auth-heading" className={businessPackage ? panel.title : styles.authTitle}>
                {businessPackage && signupStep === 1 && !createdBusinessEmail ? 'Create your Business account' : copy.title}
              </h1>
              {copy.text && !businessPackage && <p id={mode === "signup" ? currentStep.id : undefined} className={styles.authText}>{copy.text}</p>}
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

            {mode === "signup" && createdBusinessEmail ? (
              <SignupVerification email={createdBusinessEmail} sent={verificationSent} busy={isSubmitting}
                destination={sharedEnquiryReturnTo(returnTo)||sharedEnquiryReturnTo(getSafeReturnTo())||(signupForm.accountType==='owner'?'/asset-register':'/business')}
                message={notice?.text}
                resend={async () => {
                  setIsSubmitting(true);
                  setNotice(null);
                  try {
                    await sendBusinessVerification(createdBusinessEmail);
                    setNotice({tone:'success', title:'Email sent', text:'A new verification link has been sent.'});
                  } catch {
                    setNotice({tone:'error',title:'Unable to send email',text:'Please try resending the verification email.'});
                  } finally { setIsSubmitting(false); }
                }}
              />
            ) : mode === "signup" ? (
              <form
                className={`${styles.form} ${styles.signupForm} ${businessPackage ? panel.form : ''}`}
                data-business-signup-form={businessPackage || undefined}
                onSubmit={handleSignupSubmit}
                onInput={() => { if (notice) setNotice(null); }}
                data-errors={showErrors || undefined}
                data-guide={isSubmitting || notice?.tone === "success" ? undefined : stepReady ? 'submit' : signupStep !== 1 || showErrors ? undefined
                  : !signupForm.accountType ? 'type' : !signupForm.accountSubtype ? 'industry' : !signupPlan ? 'plan' : undefined}
                noValidate
              >
                <div className={styles.signupFlow}>
                  {notice ? (
                    <div
                      className={`${styles.notice} ${styles.signupNotice} ${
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

                  <div className={styles.signupWizardBody}>
                    {signupStep === 1 ? (
                      <section
                        ref={signupPanelRef}
                        tabIndex={-1}
                        className={`${styles.signupStepCard} ${styles.signupWizardPanel}`}
                        aria-labelledby={businessPackage ? 'auth-heading' : "signup-step-workspace"}
                      >
                        <div className={`${styles.signupFieldGrid} ${styles.workspaceGrid}`}>
                          {!businessPackage && <div className={styles.field}>
                            <span className={styles.label}>Account type</span>
                            <CustomSelect<PublicSignupAccountType>
                              name="accountType"
                              placeholder="Select your account type"
                              invalid={showErrors && !signupForm.accountType}
                              ariaLabel="What would you like to use atASSET for?"
                              value={signupForm.accountType}
                              options={PUBLIC_SIGNUP_OPTIONS}
                              onChange={(accountType) => {
                                if (accountType === signupForm.accountType) return;
                                setNotice(null);
                                setAttempted(false);
                                setSignupPlan(null);setPlanKey('');
                                setEstimateRequest(null);
                                setSignupForm((current) => ({
                                  ...current,
                                  accountType,
                                  accountSubtype: '',
                                  directoryParticipation:
                                    accountType === "business" && !getSafeReturnTo()?.startsWith("/parts/join?"),
                                }));
                              }}
                            />
                            {fieldError("accountType")}
                            {signupForm.accountType && <small>{signupForm.accountType === 'owner'
                              ? 'I own or manage assets.' : 'I provide products or services to asset owners.'}</small>}
                          </div>}

                          {signupForm.accountType && <>
                          <div className={styles.field}>
                            <span className={styles.label}>{industryLabel}</span>
                            <CustomSelect<SignupAccountSubtype>
                              name="accountSubtype"
                              placeholder="Select your industry"
                              invalid={showErrors && !signupForm.accountSubtype}
                              ariaLabel={industryLabel}
                              value={signupForm.accountSubtype}
                              options={SIGNUP_ACCOUNT_SUBTYPE_OPTIONS[signupForm.accountType]}
                              onChange={(nextAccountSubtype) => {
                                setNotice(null);
                                setAttempted(false);
                                setSignupForm(current => ({...current, accountSubtype: nextAccountSubtype}));
                              }}
                            />
                            {fieldError("accountSubtype")}
                            <small>Your workspace will be personalised based on your selection. You can customise it at any time.</small>
                          </div>

                          {signupForm.accountSubtype && <>
                          {!businessPackage && <fieldset id="signup-plan-controls" className={styles.planChoice}>
                            <legend className={styles.label}>Choose your starting plan</legend>
                            <div className={styles.planChoices}>
                              {(['free','paid'] as const).map(choice => <label key={choice} className={styles.checkboxRow}>
                                <input type="radio" name="signupPlan" required {...errorProps("signupPlan")} checked={signupPlan===choice} disabled={choice==='paid'&&!planOffer} onChange={()=>{setNotice(null);setSignupPlan(choice);}} />
                                <span>{choice==='free' ? signupForm.accountType==='owner' ? 'Start a '+terms.trial_days+'-day free trial' : 'Free · '+terms.monthly_credits+' credits per month' : planOffer ? 'Start with a paid plan' : 'Paid plan unavailable'}</span>
                              </label>)}
                            </div>
                            {fieldError("signupPlan")}
                            {billingPricingError && <p className={styles.pricingMessage} role="status">{billingPricingError}</p>}
                            {signupPlan==='paid' && planOffer && (
                              <div className={styles.paidOptions}>
                                <fieldset className={styles.billingPeriod}>
                                  <legend className={styles.label}>Billing frequency</legend>
                                  <div className={styles.periodSwitch}>
                                    {periods.map(period=>(
                                      <label key={period}>
                                        <input type="radio" name="billingFrequency" value={period}
                                          checked={planOffer.interval===period} onChange={()=>choosePeriod(period)} />
                                        <span>{period==='monthly'?'Monthly':period==='annual'?'Annual':'One-time'}</span>
                                      </label>
                                    ))}
                                  </div>
                                </fieldset>
                                <div className={styles.field}>
                                  <span className={styles.label}>Subscription plan</span>
                                  {periodOffers.length===1 ? (
                                    <strong className={styles.singlePlan}>{planOffer.description} · {money(planOffer.amountCents)}</strong>
                                  ) : (
                                    <CustomSelect name="subscriptionPlan" ariaLabel="Subscription plan"
                                      value={planOffer.key??planOffer.accountType}
                                      options={periodOffers.map(plan=>({value:plan.key??plan.accountType,label:plan.description+' · '+money(plan.amountCents)}))}
                                      onChange={setPlanKey} />
                                  )}
                                </div>
                              </div>
                            )}
                          </fieldset>}
                          {signupForm.accountType === "business" ? (
                            <label className={`${styles.checkboxRow} ${styles.signupFieldWide} ${styles.directoryChoice}`}>
                              <input
                                type="checkbox"
                                className={styles.checkbox}
                                checked={signupForm.directoryParticipation}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    directoryParticipation: event.target.checked,
                                  }))
                                }
                              />
                              <span>Show my business in the partner directory. You can change this later.</span>
                            </label>
                          ) : null}
                          </>}
                          </>}
                        </div>
                      </section>
                    ) : null}

                    {signupStep === 2 ? (
                      <section
                        ref={signupPanelRef}
                        tabIndex={-1}
                        className={`${styles.signupStepCard} ${styles.signupWizardPanel}`}
                        aria-labelledby={businessPackage ? 'auth-heading' : "signup-step-details"}
                      >
                        <div className={styles.signupFieldGrid}>
                          {signupForm.accountType==='business'&&<label className={`${styles.field} ${styles.signupFieldWide}`}><span className={styles.label}>Business name</span><input name="businessName" required {...errorProps("businessName")} autoComplete="organization" maxLength={200} className={styles.input} value={signupForm.businessName} onChange={e=>setSignupForm(current=>({...current,businessName:e.target.value}))}/>{fieldError("businessName")}</label>}
                          <label className={styles.field}>
                            <span className={styles.label}>Full name</span>
                            <input
                              type="text"
                              name="name" {...errorProps("name")} required
                              autoComplete="name"
                              placeholder="Enter your full name"
                              className={styles.input}
                              value={signupForm.name}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  name: event.target.value,
                                }))
                              }
                            />
                            {fieldError("name")}
                          </label>

                          <label className={styles.field}>
                            <span className={styles.label}>Contact number</span>
                            <input
                              type="tel"
                              name="phone" {...errorProps("phone")} required
                              autoComplete="tel"
                              inputMode="tel"
                              placeholder={businessPackage ? "Phone or WhatsApp" : "Phone or WhatsApp number"}
                              className={styles.input}
                              value={signupForm.phone}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  phone: event.target.value,
                                }))
                              }
                            />
                            {fieldError("phone")}
                          </label>

                          <div className={styles.field}>
                            <span className={styles.label}>
                              {businessPackage ? 'How did you find us?' : 'How did you hear about atASSET?'}
                            </span>
                            <CustomSelect
                              name="introducedByOption"
                              invalid={showErrors && !signupForm.introducedByOption}
                              ariaLabel="How did you hear about atASSET?"
                              value={signupForm.introducedByOption}
                              options={introducedByOptions(sender)}
                              placeholder="Choose one"
                              onChange={(value) => {
                                setNotice(null);
                                setSignupForm((current) => ({
                                  ...current,
                                  introducedByOption: value,
                                  introducedByName:
                                    value === "other" ? current.introducedByName : "",
                                }));
                              }}
                            />
                            {fieldError("introducedByOption")}
                          </div>

                          {signupForm.introducedByOption === "other" ? (
                            <label className={`${styles.field} ${styles.signupFieldWide}`}>
                              <span className={styles.label}>
                                Who referred you?
                              </span>
                              <input
                                type="text"
                                name="introducedByName" {...errorProps("introducedByName")}
                                autoComplete="off"
                                placeholder="Name, business, event, advert, or source"
                                className={styles.input}
                                value={signupForm.introducedByName}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    introducedByName: event.target.value,
                                  }))
                                }
                                required
                              />
                            {fieldError("introducedByName")}
                          </label>
                          ) : null}

                          <div className={styles.field}>
                            <span className={styles.label}>Province</span>
                            <CustomSelect
                              name="province"
                              invalid={showErrors && !signupForm.province}
                              ariaLabel="Province"
                              value={signupForm.province}
                              options={PROVINCE_OPTIONS}
                              placeholder="Choose province"
                              onChange={(province) => {
                                setNotice(null);
                                setSignupForm((current) => ({
                                  ...current,
                                  province,
                                }));
                              }}
                            />
                            {fieldError("province")}
                          </div>

                          <label className={`${styles.field} ${styles.signupFieldWide}`}>
                            <span className={styles.label}>Town or city</span>
                            <input
                              type="text"
                              name="townCity" {...errorProps("townCity")} required
                              autoComplete="address-level2"
                              placeholder="Example: Oudtshoorn"
                              className={styles.input}
                              value={signupForm.townCity}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  townCity: event.target.value,
                                }))
                              }
                            />
                            {fieldError("townCity")}
                          </label>
                        </div>
                      </section>
                    ) : null}

                    {signupStep === 3 ? (
                      <section
                        ref={signupPanelRef}
                        tabIndex={-1}
                        className={`${styles.signupStepCard} ${styles.signupWizardPanel}`}
                        aria-labelledby={businessPackage ? 'auth-heading' : "signup-step-account"}
                      >
                        {issues.price && <p role="alert">{issues.price}</p>}
                        {selectedBillingPlan ? <div className={styles.billingSignup}>
                          {!businessPackage && <>
                          <strong>{billingHeld ? 'Selected plan' : 'Your signup invoice'} · {money(selectedBillingPlan.amountCents)}</strong>
                          <p>{selectedBillingPlan.description} · {selectedBillingPlan.interval === 'once' ? 'One-time charge' : selectedBillingPlan.interval === 'monthly' ? 'Monthly' : 'Annual'} · No VAT applicable.</p>
                          {billingHeld ? <p>Billing is on hold. You won’t receive a signup invoice.</p> : <p>Payment due {selectedBillingPlan.dueDays === 0 ? 'on issue' : `within ${selectedBillingPlan.dueDays} days`}. Your invoice will be available in your account and emailed after signup.</p>}
                          </>}
                          <label>Billing name<input name="billingName" value={billing.name} placeholder={signupForm.name || 'Name or business name'} onChange={e=>setBilling({...billing,name:e.target.value})}/></label>
                          <label>Billing email<input name="billingEmail" type="email" {...errorProps("billingEmail")} value={billing.email} placeholder={signupForm.email || 'Same as account email'} onChange={e=>setBilling({...billing,email:e.target.value})}/>{fieldError("billingEmail")}</label>
                          <label>Billing address<textarea name="billingAddress" required {...errorProps("address")} value={billing.address} maxLength={600} onChange={e=>setBilling({...billing,address:e.target.value})}/>{fieldError("address")}</label>
                          <label><input name="billingAccepted" type="checkbox" required {...errorProps("accepted")} checked={billing.accepted} onChange={e=>setBilling({...billing,accepted:e.target.checked})}/>
                            {businessPackage
                              ? <span>I agree to pay {rand(selectedBillingPlan.amountCents)} per {selectedBillingPlan.interval === 'annual' ? 'year' : 'month'} for the software by invoice{billingHeld ? ' when billing starts' : ''}.</span>
                              : 'I agree to this price and billing interval. Recurring invoices start after my first payment.'}
                          </label>
                          {fieldError("accepted")}
                        </div> : null}
                        <div className={styles.signupFieldGrid}>
                          <label className={`${styles.field} ${styles.signupFieldWide}`}>
                            <span className={styles.label}>Email address</span>
                            <input
                              type="email"
                              name="email" {...errorProps("email")} required
                              autoComplete="email"
                              inputMode="email"
                              placeholder="name@example.com"
                              className={styles.input}
                              value={signupForm.email}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  email: event.target.value,
                                }))
                              }
                            />
                            {fieldError("email")}
                          </label>

                          <label className={styles.field}>
                            <div className={styles.labelRow}>
                              <span className={styles.label}>Password</span>
                              {!businessPackage && <span className={styles.helperText}>
                                Minimum 8 characters
                              </span>}
                            </div>

                            <div className={styles.passwordWrap}>
                              <input
                                type={showSignupPassword ? "text" : "password"}
                                name="password" {...errorProps("password")} required

                                aria-invalid={showErrors && Boolean(issues.password || (signupForm.confirmPassword && issues.confirmPassword))}
                                autoComplete="new-password"
                                minLength={8}
                                placeholder={businessPackage ? "At least 8 characters" : "Create a secure password"}
                                className={`${styles.input} ${styles.passwordInput}`}
                                value={signupForm.password}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    password: event.target.value,
                                  }))
                                }
                              />

                              <button
                                type="button"
                                onClick={() =>
                                  setShowSignupPassword((current) => !current)
                                }
                                className={styles.passwordToggle}
                                aria-label={
                                  showSignupPassword ? "Hide password" : "Show password"
                                }
                              >
                                {showSignupPassword ? "Hide" : "Show"}
                              </button>
                            </div>
                            {fieldError("password")}
                          </label>

                          <label className={styles.field}>
                            <span className={styles.label}>Confirm password</span>
                            <span className={styles.confirmWrap}>
                              <input
                                type={showSignupPassword ? "text" : "password"}
                                name="confirmPassword" {...errorProps("confirmPassword")} required
                                autoComplete="new-password"
                                minLength={8}
                                placeholder={businessPackage ? "Repeat password" : "Repeat your password"}
                                className={styles.input}
                                value={signupForm.confirmPassword}
                                onChange={(event) =>
                                  setSignupForm((current) => ({
                                    ...current,
                                    confirmPassword: event.target.value,
                                  }))
                                }
                              />
                              {passwordsMatch && <span className={styles.matchTick} role="img" aria-label="Passwords match">✓</span>}
                            </span>
                            {fieldError("confirmPassword")}
                          </label>

                          <label className={`${styles.checkboxRow} ${styles.signupFieldWide} ${styles.termsChoice}`}>
                            <input
                              type="checkbox"
                              className={styles.checkbox}
                              required
                              {...errorProps("acceptTerms")}
                              checked={signupForm.acceptTerms}
                              onChange={(event) =>
                                setSignupForm((current) => ({
                                  ...current,
                                  acceptTerms: event.target.checked,
                                }))
                              }
                            />
                            <span>
                              I agree to the <a href="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Service</a> and acknowledge the <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
                            </span>
                          </label>
                          {fieldError("acceptTerms")}
                        </div>
                      </section>
                    ) : null}
                  </div>
                </div>

                <div className={styles.signupFooter}>
                  <button
                    type="submit"
                    className={styles.primaryButton}
                    disabled={isSubmitting || packageBlocked}
                  >
                    {isSubmitting
                      ? "Creating account..."
                      : signupStep < 3
                        ? "Next"
                        : "Create my account"}
                  </button>
                  {!businessPackage && (signupStep === 1 ? (
                    <Link href="/" className={styles.secondaryButton}>
                      Cancel
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      data-local-step-style=""
                      onClick={() => moveToSignupStep((signupStep - 1) as SignupStep)}
                      disabled={isSubmitting}
                    >
                      Back
                    </button>
                  ))}
                </div>
              </form>
            ) : null}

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

  if (businessPackage) {
    const editHref = businessOffer === 'free' ? '/pricing?audience=free-business'
      : estimate?.editHref ?? '/pricing?audience=business';
    const navigation = createdBusinessEmail || exitHref !== '/'
      ? <JourneyNavigation backHref={exitHref} destination={exitHref === '/' ? 'home' : 'access'}/>
      : signupStep === 1
        ? <JourneyNavigation backHref={packageReturnHref(editHref)} destination="my package"/>
        : <JourneyNavigation destination={SIGNUP_STEPS[signupStep - 2].title}
            onBack={() => { if (!isSubmitting) moveToSignupStep((signupStep - 1) as SignupStep); }}/>;
    return <PackageSignup titleId="auth-heading" navigation={navigation} flowRef={signupFlowRef}>
      <div className={`${panel.account} ${styles.businessAccount}`} aria-busy={isSubmitting}>{content}</div>
      <BusinessSummary plan={selectedBillingPlan} estimate={estimate} credits={terms.monthly_credits}
        held={billingHeld} loading={loadingPackage} error={packageError}/>
    </PackageSignup>;
  }

  return (
    <main className={styles.page} data-public-photo="auth">
      <div className={styles.shell} ref={signupFlowRef}>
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
