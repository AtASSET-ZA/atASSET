'use client';

import { AssetShowcase, type ShowcaseAsset } from './home-artwork';
import { assetNames, examples, previews } from './home-showcase';
import { useHomeScroll } from './use-home-scroll';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { PublicFeature } from '../lib/public-features';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import JourneyNavigation from './journey-navigation';
import HomeRoleSelector from './home-role-selector';
import HomeTour, { audienceNames, ownerSlides } from './home-owner-tour';
import ContactButton from './contact-us/contact-button';
import { dealerSlides } from './home-dealer-tour';
import { insuranceSlides } from './home-insurance-tour';
import { licensingSlides } from './home-licensing-tour';
import { financeSlides } from './home-finance-tour';
import { accountingSlides } from './home-accounting-tour';
import HomeBusinessPackages from './home-business-packages';
import HomeOwnerPackages from './home-owner-packages';
import styles from './home-journey.module.css';

const noScrollSteps: string[] = [];
const packages = ['owner-essentials', 'owner-growth', 'owner-professional', 'owner-enterprise'];
const opening = ['welcome', 'choose-role'];
const owner = [...ownerSlides.map(slide => slide.slug), 'owner-packages'];
const dealer = [...dealerSlides.map(slide => slide.slug), 'dealer-packages'];
const insurance = [...insuranceSlides.map(slide => slide.slug), 'insurance-packages'];
const licensing = [...licensingSlides.map(slide => slide.slug), 'licensing-packages'];
const finance = [...financeSlides.map(slide => slide.slug), 'finance-packages'];
const accounting = [...accountingSlides.map(slide => slide.slug), 'accounting-packages'];
const businessAudiences = ['dealer', 'insurance', 'licensing', 'finance', 'accounting'] as const;
const businessSteps = ['packages', 'free', 'paid', 'hosting'] as const;
const steps = [
  ...opening, ...owner, ...packages, ...dealer, 'service-providers',
  ...insurance, ...licensing, ...finance, ...accounting,
  ...businessAudiences.flatMap(name => businessSteps.slice(1).map(step => name + '-' + step)),
];

const tours = {
  owner: { slides: ownerSlides, path: owner, label: 'Owner previews', back: 'choose-role' },
  dealer: { slides: dealerSlides, path: dealer, label: 'Dealer previews', back: 'choose-role' },
  insurance: { slides: insuranceSlides, path: insurance, label: 'Insurance previews', back: 'service-providers' },
  licensing: { slides: licensingSlides, path: licensing, label: 'Licensing previews', back: 'service-providers' },
  finance: { slides: financeSlides, path: finance, label: 'Finance previews', back: 'service-providers' },
  accounting: { slides: accountingSlides, path: accounting, label: 'Accounting previews', back: 'service-providers' },
};

// Filter in product order, not in the order the four icons are drawn. Even
// the Hilux shortcut tour is distinct from the full tour's Hilux screenshots.
const assetTours = new Map(assetNames.map(asset => {
  const destinations = examples[asset].shortcuts.map(item => previews[item.destination].href);
  const slides = ownerSlides.filter(slide => destinations.includes('#' + slide.slug));
  return [asset, { slides, path: slides.map(slide => slide.slug) }];
}));
const assetTitles = { hilux: 'Toyota Hilux', shed: 'Steel Shed', laptop: 'Laptop', drill: 'Cordless Drill' };

type HomeLocation = { step: string; example?: ShowcaseAsset; from?: string; businessEstimate?: string };

function readLocation(initialStep: string): HomeLocation {
  const target = window.location.hash.slice(1);
  const step = steps.includes(target) ? target : initialStep;
  const requested = new URLSearchParams(window.location.search).get('tourAsset');
  const example = assetNames.find(name => name === requested &&
    (assetTours.get(name)?.path.includes(step) || step === 'owner-packages' || packages.includes(step)));
  const state = window.history.state;
  const from = state?.homeStep === step && steps.includes(state.homeFrom) ? state.homeFrom : undefined;
  const businessEstimate = state?.homeStep === step ? state.businessEstimate : undefined;
  return { step, example, from, businessEstimate };
}

function backTitle(previous: string, asset: ShowcaseAsset) {
  if (previous === 'welcome') return assetTitles[asset];
  if (previous === 'choose-role') return 'Explore';
  if (previous === 'owner-packages') return 'Owner Packages';
  if (previous === 'service-providers') return 'Service Providers';
  if (previous.endsWith('-paid')) return 'Paid Business';
  if (previous.endsWith('-packages')) return 'Business packages';
  return Object.values(tours).flatMap(t => t.slides).find(slide => slide.slug === previous)?.title ?? 'Explore';
}

function Welcome({ children }: { children: ReactNode }) {
  return (
    <section className={styles.welcome} data-compact-phone-actions aria-labelledby="home-hero-title">
      <div className={styles.introduction}>
        <h1 id="home-hero-title">Give every physical<br />asset a digital home.</h1>
        <p>Track each asset’s costs, value and service history in one place. Choose who can view or update its record.</p>
        <p className={styles.benefit}>Save time and money. Make more informed decisions.</p>
        <svg className={styles.branches} viewBox="0 0 600 103" preserveAspectRatio="none" aria-hidden="true">
          <path pathLength="1" d="M300 11V31Q300 52 280 52H165.5Q145.5 52 145.5 72V103" />
          <path pathLength="1" d="M300 11V31Q300 52 320 52H434.5Q454.5 52 454.5 72V103" />
          <line x1="300" x2="300" y1="11" y2="11.1" stroke="var(--branch)" strokeWidth="12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className={styles.actions}>
          <a className={styles.exploreAction} href="#choose-role">Explore atASSET</a>
          <Link href="/valuation">Value my asset</Link>
        </div>
        <Link href="/pricing" className={styles.subscriptions}>
          View subscriptions
        </Link>
      </div>
      {children}
    </section>
  );
}

export default function HomeJourney({ signedIn, children, guide, initialStep = 'welcome' }: {
  signedIn: boolean; children: ReactNode; guide: ReactNode; initialStep?: PublicFeature['step'] | 'welcome';
}) {
  const router = useRouter();
  const [{ step, example, from, businessEstimate }, setLocation] = useState<HomeLocation>({ step: initialStep });
  const [asset, setAsset] = useState<ShowcaseAsset>('hilux');
  const [autoStart, setAutoStart] = useState(true);
  const [rangeEstimate, setRangeEstimate] = useState<string>();
  const returningBusiness = useRef<{ step: string; code?: string } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const openedOnExample = useRef(false);
  const last = useRef('welcome');
  const audience = businessAudiences.find(name => step.startsWith(name + '-')) ?? 'owner';
  const { label, back } = tours[audience];
  const { slides: tour, path: tourPath } = (example && assetTours.get(example)) || tours[audience];
  const businessStep = audience === 'owner' ? undefined : businessSteps.find(page => step === audience + '-' + page);
  const businessDetail = businessStep && businessStep !== 'packages';
  const selectingService = step === 'service-providers';
  const tourIndex = tour.findIndex(slide => slide.slug === step);
  const plan = packages.indexOf(step);
  const contactTopic = selectingService ? 'options for service providers' : tour[tourIndex]?.title;

  // Each audience has its own scroll track. Never scroll through the role
  // selector into a tour, or from one audience into the other.
  const choosing = selectingService || step === 'choose-role';
  const path = plan !== -1 || businessDetail || selectingService || (example && step === 'owner-packages') ? noScrollSteps :
    opening.includes(step) ? opening : tourPath;
  const index = path.indexOf(step);
  const fallback = businessStep === 'hosting' ? audience + '-paid' : plan !== -1 || businessDetail ? audience + '-packages' : selectingService ? 'choose-role' :
    example ? (step === 'owner-packages' ? tourPath[tourPath.length - 1] : 'welcome') :
    index === 0 && path === tourPath ? back : path[index - 1];
  const previous = step === 'welcome' ? undefined : from ?? fallback;
  const { home, rail } = useHomeScroll({ steps: path, index: Math.max(0, index), previous, navigate });

  useEffect(() => {
    openedOnExample.current = Boolean(readLocation(initialStep).example);
    const sync = () => {
      const location = readLocation(initialStep);
      const pending = returningBusiness.current;
      returningBusiness.current = null;
      if (pending?.step === location.step) {
        // Update the original entry without replacing the tour slide it came from.
        location.businessEstimate = pending.code;
        window.history.replaceState({ ...window.history.state, businessEstimate: pending.code }, '');
      }
      const saved = window.history.state?.homeAsset;
      // A restored landing entry can lose its custom state on a router
      // refresh. In that case keep the asset from the preview we just left.
      if (location.example) setAsset(location.example);
      else if (assetNames.includes(saved)) setAsset(saved);
      if (saved) setAutoStart(false);
      setLocation(location);
    };
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, [initialStep]);

  // When the router finishes restoring a page after a reload it can clear the
  // entry's custom state. Preserve the visit for native Forward and Back too.
  useEffect(() => {
    const restoredLanding = step === 'welcome' && !autoStart && !window.location.hash;
    const restoredStep = from && window.location.hash === '#' + step;
    if (!restoredLanding && !restoredStep) return;
    const current = window.history.state;
    if (!current?.homeStep) {
      window.history.replaceState({ ...current, homeStep: step, homeFrom: from, homeAsset: asset, businessEstimate }, '');
    }
  });

  useLayoutEffect(() => {
    if (step === last.current) return;
    const direction = steps.indexOf(step) > steps.indexOf(last.current) ? 1 : -1;
    last.current = step;
    // Returning from any preview must keep its asset still.
    if (step !== 'welcome') setAutoStart(false);
    const animations: Animation[] = [];
    if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      // Role and package cards have their own entrances. Keep the navigation
      // stationary and let the preview lead the text by a few frames.
      const panels = stage.current?.querySelectorAll('[data-tour-panel], [data-home-step="welcome"] > section');
      panels?.forEach((panel, index) => animations.push(panel.animate([
        { opacity: .18, translate: '0 ' + direction * 22 + 'px' },
        { opacity: 1, translate: '0 0' },
      ], { duration: 330, delay: index * 40, easing: 'cubic-bezier(.22,.8,.26,1)', fill: 'backwards' })));
    }
    const target = stage.current?.querySelector('h1') ?? stage.current;
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
    return () => animations.forEach(animation => animation.cancel());
  }, [step]);

  // Keep every step bookmarkable. A direct link must also have a safe Back destination.
  function navigate(next: string, { back, nextExample = example, ownerEstimate, businessCode, replace }: {
    back?: boolean; scrolling?: boolean; nextExample?: ShowcaseAsset | null; ownerEstimate?: string;
    businessCode?: string; replace?: boolean;
  } = {}) {
    if (step === next) {
      if (replace) {
        window.history.replaceState({ ...window.history.state, homeStep: step, businessEstimate: businessCode }, '');
        setLocation(readLocation(initialStep));
      }
      return;
    }
    // Only carry choices through the explicit Change asset range action.
    // Browser history still restores each visit independently.
    setRangeEstimate(back && plan !== -1 && next === 'owner-packages' ? window.history.state?.ownerEstimate : undefined);
    if ((back || replace) && from === next) {
      if (businessDetail) returningBusiness.current = { step: next, code: businessCode };
      window.history.back();
      return;
    }
    // A feature URL without a fragment always opens its own card. Leave
    // that document for the homepage when returning to the opening screen.
    if (next === 'welcome' && initialStep !== 'welcome') {
      if (back) router.replace('/');
      else router.push('/');
      return;
    }
    // Remember the landing selection without adding a visit.
    if (step === 'welcome') {
      window.history.replaceState({ ...window.history.state, homeStep: step, homeAsset: asset }, '');
    }
    const url = new URL(window.location.href);
    url.hash = next === initialStep ? '' : next;
    if (nextExample && next.startsWith('owner-')) url.searchParams.set('tourAsset', nextExample);
    else url.searchParams.delete('tourAsset');
    const state = { homeStep: next, homeAsset: asset, ownerEstimate, businessEstimate: businessCode };
    if (back || replace) window.history.replaceState(state, '', url);
    else window.history.pushState({ ...state, homeFrom: step }, '', url);
    setLocation(readLocation(initialStep));
  }

  function followLink(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const anchor = (event.target as Element).closest('a');
    const href = anchor?.getAttribute('href');
    if (!anchor || !href || anchor.target || anchor.closest('[data-journey-navigation]')) return;
    // Keep the selector as the return destination. Modified clicks and
    // non-JavaScript visits still follow the guide's public feature URL.
    const guideStep = anchor.closest<HTMLElement>('[data-guide-step]')?.dataset.guideStep;
    if (guideStep && steps.includes(guideStep)) {
      event.preventDefault();
      navigate(guideStep);
      return;
    }
    // Next's same-page Home/brand links can clear the fragment without firing hashchange.
    if (!event.defaultPrevented && href === '/' && step !== 'welcome' && (!window.location.search || example)) {
      event.preventDefault();
      navigate('welcome');
    } else if (href.startsWith('?tourAsset=') && step === 'welcome') {
      event.preventDefault();
      navigate(anchor.hash.slice(1), { nextExample: asset });
    } else if (href.startsWith('#') && steps.includes(href.slice(1))) {
      event.preventDefault();
      navigate(href.slice(1));
    } else if (openedOnExample.current && step.startsWith('owner-') && anchor.origin === window.location.origin &&
        anchor.pathname !== window.location.pathname && !anchor.hasAttribute('download')) {
      // After an example reload, entries from before the reload may have a
      // different router cache key. Use document navigation when leaving the
      // Owner journey so Back from Contact or signup restores the actual page.
      event.preventDefault();
      window.location.assign(anchor.href);
    }
  }

  return (
    <>
      <div>
        <div ref={home} id={tourIndex !== -1 ? step : undefined} className={styles.home} onClickCapture={followLink}>
          {children}
          <div className={styles.stage} data-home-step={step} ref={stage}>
            {previous && <JourneyNavigation changeRange={plan !== -1} destination={step === 'choose-role' && previous === 'welcome' ? 'Home' : backTitle(previous, asset)}
              onHome={() => navigate('welcome')} onBack={() => navigate(previous, { back: true, businessCode: businessDetail ? businessEstimate : undefined })} />}
            {tourIndex !== -1 && (
              <nav className={styles.progress} aria-label={label} style={{ '--active-step': tourIndex } as CSSProperties}>
                {tour.map(({ slug, title }) => (
                  <a key={slug} href={'#' + slug} aria-label={title} aria-current={step === slug ? 'step' : undefined}>
                    <span>{title}</span>
                  </a>
                ))}
              </nav>
            )}
            {step === 'welcome' && (
              <Welcome>
                <AssetShowcase asset={asset} onSelect={setAsset} autoStart={autoStart} />
              </Welcome>
            )}
            {choosing && <HomeRoleSelector key={step} services={selectingService}>{guide}</HomeRoleSelector>}
            {tourIndex !== -1 && (
              <HomeTour asset={example ?? 'hilux'} exampleName={example && assetTitles[example]}
                audience={audience} slides={tour} index={tourIndex}
                onPackages={() => navigate(audience + '-packages')}
                onNext={() => example && !tour[tourIndex + 1]
                  ? navigate(owner[0], { nextExample: null })
                  : navigate(path[index + 1])} />
            )}
            {audience !== 'owner' && businessStep && (
              <HomeBusinessPackages step={businessStep} signedIn={signedIn} code={businessEstimate}
                onSelect={(page, businessCode, replace) => navigate(audience + '-' + page, { businessCode, replace })}
                audience={audienceNames[audience]} service={audience === 'dealer' ? undefined : audience}/>
            )}
            {(step === 'owner-packages' || plan !== -1) && (
              <HomeOwnerPackages plan={plan === -1 ? null : plan} rangeEstimate={rangeEstimate}
                onSelect={(index, ownerEstimate) => navigate(packages[index], { ownerEstimate })} signedIn={signedIn} />
            )}
          </div>
        </div>
        <div ref={rail} aria-hidden="true" />
      </div>
      {!choosing && guide}
      {(opening.includes(step) || selectingService || tourIndex !== -1) && <ContactButton key={step} topic={contactTopic}
        audience={tourIndex !== -1 ? audienceNames[audience] : undefined} />}
    </>
  );
}
