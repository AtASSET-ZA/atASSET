'use client';

import { useEffect, useRef, useState } from 'react';
import JourneyNavigation from '../journey-navigation';
import home from '../home-journey.module.css';
import styles from './pricing.module.css';
import OwnerPackages from './owner-packages';
import SubscriptionChoices from './subscription-choices';
import BusinessScreens, { type BusinessStep } from './business-screens';
import { readEstimate, type PackageEstimate } from '../../lib/subscription-estimate';
import type { BillingPlan } from '../../lib/billing-shared';
import { pricingAudience, type PricingAudience } from '../../lib/subscription-options';

type PricingProps = {
  signedIn?: boolean;
  initialAudience?: PricingAudience | null;
  offers?: BillingPlan[];
  trialDays?: number;
  billingHeld?: boolean;
  freeBusinessCredits?: number;
};

const businessSteps = {
  'business-packages': 'packages', 'free-business': 'free', business: 'paid', 'business-hosting': 'hosting',
} as const;

export default function PricingContent({ signedIn = false, initialAudience = null, freeBusinessCredits, offers = [], trialDays, billingHeld }: PricingProps) {
  const surface = useRef<HTMLDivElement>(null);
  const returningBusiness = useRef<{ to: PricingAudience | null; code?: string } | null>(null);
  const [audience, setAudience] = useState<PricingAudience | null>(initialAudience);
  const [source, setSource] = useState<string | null>(null);
  const [service, setService] = useState<string>();
  const [businessCode, setBusinessCode] = useState<string>();
  const [resume, setResume] = useState<PackageEstimate | null>(null);
  const [ownerPlan, setOwnerPlan] = useState<number | null>(null);

  // Keep a separate history entry for each screen, not each edit to a package.
  useEffect(() => {
    function restore(event?: PopStateEvent) {
      const params = new URLSearchParams(window.location.search);
      setSource(params.get('from'));
      setService(params.get('service') ?? undefined);
      const target = pricingAudience(params.get('audience') ?? undefined) ?? (event ? null : initialAudience);
      let saved = readEstimate(params.get('resume'));
      // Signup can return to a plan using just ?resume= without an explicit audience.
      const screen = target === 'business-hosting' && saved?.audience !== 'owner' ? target : saved?.audience ?? target;
      const pending = returningBusiness.current;
      returningBusiness.current = null;
      if (pending && pending.to === screen) {
        if (screen === 'business' && pending.code) {
          params.set('resume', pending.code);
          saved = readEstimate(pending.code);
        }
        const url = new URL(window.location.href);
        url.search = params.toString();
        window.history.replaceState({ ...window.history.state, businessEstimate: pending.code }, '', url);
      }
      const browsing = screen === 'business-packages' || screen === 'free-business';
      const code = browsing && !saved ? window.history.state?.businessEstimate : params.get('resume');
      setBusinessCode(typeof code === 'string' && readEstimate(code)?.audience === 'business' ? code : undefined);
      setResume(saved?.audience === 'owner' ? saved : null);
      setOwnerPlan(saved?.audience === 'owner' ? saved.band : null);
      setAudience(screen);
    }
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [initialAudience]);

  // The homepage owns its scroll track. Only reset the standalone journey.
  useEffect(() => {
    if (audience === 'owner') return;
    const heading = surface.current?.querySelector('h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [audience]);

  function showOwner(code?: string, edit = false) {
    const url = new URL(window.location.href);
    url.searchParams.set('audience', 'owner');
    if (code) url.searchParams.set('resume', code);
    else url.searchParams.delete('resume');
    if (edit) window.history.replaceState(window.history.state, '', url);
    else window.history.pushState({ ownerFrom: audience === 'owner' ? 'ranges' : 'subscriptions' }, '', url);
    const saved = readEstimate(code);
    setResume(saved);
    setOwnerPlan(saved?.band ?? null);
    setAudience('owner');
  }
  function ownerBack() {
    const url = new URL(window.location.href);
    url.searchParams.delete('resume');
    if (ownerPlan !== null) {
      // Keep the chosen help and billing interval when changing only the asset count.
      setOwnerPlan(null);
      url.searchParams.set('audience', 'owner');
    } else {
      setResume(null);
      setAudience(null);
      url.searchParams.delete('audience');
    }
    window.history.replaceState(window.history.state, '', url);
  }

  function showBusiness(step: BusinessStep | null, code?: string, replace = false) {
    const next = step === 'paid' ? 'business' : step === 'free' ? 'free-business'
      : step === 'hosting' ? 'business-hosting' : step === 'packages' ? 'business-packages' : null;
    if (replace && next !== audience && window.history.state?.businessFrom === next) {
      // Return to the actual parent page, keeping its own Back destination.
      returningBusiness.current = { to: next, code };
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('audience', next);
    else url.searchParams.delete('audience');
    if (code && (step === 'paid' || step === 'hosting')) url.searchParams.set('resume', code);
    else url.searchParams.delete('resume');
    const state = { businessEstimate: code };
    if (replace) window.history.replaceState({ ...window.history.state, ...state }, '', url);
    else window.history.pushState({ ...state, businessFrom: audience }, '', url);
    setBusinessCode(code);
    setAudience(next);
  }

  const step = audience && audience !== 'owner' ? businessSteps[audience] : null;
  const backTo = step === 'hosting' ? 'Paid Business' : step === 'packages' ? 'Subscriptions' : 'Business Packages';
  function businessBack() {
    if (step === 'packages') showBusiness(null, undefined, true);
    else showBusiness(step === 'hosting' ? 'paid' : 'packages', businessCode, true);
  }

  const origin = source === 'services' || source === 'explore' ? source : undefined;
  const navigation = step ? <JourneyNavigation destination={backTo} onBack={businessBack}/> : null;
  const business = step && <BusinessScreens step={step} offers={offers} credits={freeBusinessCredits}
    signedIn={signedIn} origin={origin} service={service} code={businessCode} onSelect={showBusiness}/>;

  return <div ref={surface} className={`${home.home} ${styles.surface}`} data-subscriptions data-compact-phone-actions>
    {audience === 'owner' ? <div className={home.stage}>
      <JourneyNavigation destination="Subscriptions" changeRange={ownerPlan !== null} onBack={ownerBack}/>
      <OwnerPackages standalone origin={origin} key={ownerPlan ?? 'ranges'} offers={offers} plan={ownerPlan}
        signedIn={signedIn} trialDays={trialDays} billingHeld={billingHeld} resume={resume} onChange={code => showOwner(code, true)}
        onSelect={(_, code) => showOwner(code)}/>
    </div> : step ? (
      step === 'packages' ? <>{navigation}{business}</> : <div className={home.stage}>{navigation}{business}</div>
    ) : <>
      <JourneyNavigation destination={source === 'services' ? 'Service Providers' : source === 'explore' ? 'Explore' : 'Home'}
        onBack={() => window.location.assign(source === 'services' ? '/#service-providers' : source === 'explore' ? '/#choose-role' : '/')}/>
      <SubscriptionChoices business={false} offers={offers} credits={freeBusinessCredits} trialDays={trialDays}
        onSelect={next => next === 'owner' ? showOwner() : showBusiness('packages')}/>
    </>}
  </div>;
}
