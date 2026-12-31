'use client';

import { AssetShowcase, type ShowcaseAsset } from './home-artwork';
import { useHomeScroll } from './use-home-scroll';
import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import HomeRoleSelector from './home-role-selector';
import HomeTour, { ownerSlides } from './home-owner-tour';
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
const steps = [
  ...opening, ...owner, ...packages, ...dealer, 'dealer-paid', 'service-providers',
  ...insurance, 'insurance-paid', ...licensing, 'licensing-paid', ...finance, 'finance-paid',
  ...accounting, 'accounting-paid',
];

const businessAudiences = ['dealer', 'insurance', 'licensing', 'finance', 'accounting'] as const;
const packageDescriptions: Record<typeof businessAudiences[number], string> = {
  dealer: 'Both packages let you manage stock, track maintenance and publish adverts.',
  insurance: 'Both packages let you review cover, premiums and claims on assets your clients share.',
  licensing: 'Both packages let you track licence renewals and manage shared vehicle documents.',
  finance: 'Both packages let you manage finance agreements and track outstanding balances on shared assets.',
  accounting: 'Both packages let you review purchases, depreciation and book values on shared assets.',
};
const tours = {
  owner: { slides: ownerSlides, path: owner, label: 'Owner previews', back: 'choose-role' },
  dealer: { slides: dealerSlides, path: dealer, label: 'Dealer previews', back: 'choose-role' },
  insurance: { slides: insuranceSlides, path: insurance, label: 'Insurance previews', back: 'service-providers' },
  licensing: { slides: licensingSlides, path: licensing, label: 'Licensing previews', back: 'service-providers' },
  finance: { slides: financeSlides, path: finance, label: 'Finance previews', back: 'service-providers' },
  accounting: { slides: accountingSlides, path: accounting, label: 'Accounting previews', back: 'service-providers' },
};

function Welcome({ children }: { children: ReactNode }) {
  return (
    <section className={styles.welcome} data-compact-phone-actions aria-labelledby="home-hero-title">
      <div className={styles.introduction}>
        <h1 id="home-hero-title">Give every physical<br />asset a digital home.</h1>
        <p>Bringing asset owners and service providers together <br />to simplify how assets are valued, managed and maintained.</p>
        <p className={styles.benefit}>Save time and money. Make more informed decisions.</p>
        <svg className={styles.branches} viewBox="0 0 600 103" preserveAspectRatio="none" aria-hidden="true">
          <path pathLength="1" d="M300 11V31Q300 52 280 52H166Q146 52 146 72V103" />
          <path pathLength="1" d="M300 11V31Q300 52 320 52H434Q454 52 454 72V103" />
          <line x1="300" x2="300" y1="11" y2="11.1" stroke="var(--branch)" strokeWidth="12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className={styles.actions}>
          <Link href="/valuation">Value my asset</Link>
          <a className={styles.exploreAction} href="#choose-role">Explore atASSET</a>
        </div>
        <Link href="/pricing" className={styles.subscriptions}>
          View subscriptions
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h15m-6-6 6 6-6 6" />
          </svg>
        </Link>
      </div>
      {children}
    </section>
  );
}

export default function HomeJourney({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [step, setStep] = useState('welcome');
  const [asset, setAsset] = useState<ShowcaseAsset>('hilux');
  const [autoStart, setAutoStart] = useState(true);
  const stage = useRef<HTMLDivElement>(null);
  const last = useRef('welcome');
  // Only a direct Owner shortcut opts into the selected example. The standard
  // role tour always starts with the Hilux, independent of the welcome artwork.
  const [example, setExample] = useState<ShowcaseAsset>('hilux');
  const audience = businessAudiences.find(name => step.startsWith(name + '-')) ?? 'owner';
  const { slides: tour, path: tourPath, label, back } = tours[audience];
  const paid = step === audience + '-paid';
  const selectingService = step === 'service-providers';
  const tourIndex = tour.findIndex(slide => slide.slug === step);
  const plan = packages.indexOf(step);

  // Each audience has its own scroll track. Never scroll through the role
  // selector into a tour, or from one audience into the other.
  const path = plan !== -1 || paid || selectingService ? noScrollSteps :
    opening.includes(step) ? opening : tourPath;
  const index = path.indexOf(step);
  const previous = plan !== -1 || paid ? audience + '-packages' : selectingService ? 'choose-role' :
    index === 0 && path === tourPath ? back : path[index - 1];
  const { home, rail } = useHomeScroll({ steps: path, index: Math.max(0, index), previous, navigate });

  useEffect(() => {
    const sync = () => {
      const target = window.location.hash.slice(1);
      setExample(window.history.state?.homeExample ?? 'hilux');
      setStep(steps.includes(target) ? target : 'welcome');
    };
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  useEffect(() => {
    if (step === last.current) return;
    const direction = steps.indexOf(step) > steps.indexOf(last.current) ? 1 : -1;
    last.current = step;
    // Returning from any preview must keep its asset still.
    if (step !== 'welcome') setAutoStart(false);
    if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      const section = stage.current?.querySelector('section');
      section?.animate([
        { opacity: .2, transform: 'translateY(' + direction * 38 + 'px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 430, easing: 'cubic-bezier(.2,.75,.25,1)' });
    }
    const target = stage.current?.querySelector('h1') ?? stage.current;
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }, [step]);

  // Keep every step bookmarkable. A direct link must also have a safe Back destination.
  function navigate(next: string, back = false, scrolling = false) {
    if (step === next) return;
    if (back && window.history.state?.homeFrom === next) {
      window.history.back();
      return;
    }
    const hash = next === 'welcome' ? '' : '#' + next;
    const url = window.location.pathname + window.location.search + hash;
    const homeExample = next.startsWith('owner-') ? (step === 'welcome' ? asset : example) : 'hilux';
    setExample(homeExample);
    if (back || scrolling) window.history.replaceState({ homeExample }, '', url);
    else window.history.pushState({ homeFrom: step, homeExample }, '', url);
    setStep(next);
  }

  function goBack() {
    // Return to the selected asset when a shortcut opened the preview directly.
    const fromShowcase = audience === 'owner' && tourIndex !== -1 && window.history.state?.homeFrom === 'welcome';
    navigate(fromShowcase ? 'welcome' : previous, true);
  }

  function followLink(event: MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const anchor = (event.target as Element).closest('a');
    const href = anchor?.getAttribute('href');
    if (!href || anchor?.target) return;
    // Next's same-page Home/brand links can clear the fragment without firing hashchange.
    if (href === '/' && step !== 'welcome' && !window.location.search) {
      event.preventDefault();
      navigate('welcome');
    } else if (href.startsWith('#') && steps.includes(href.slice(1))) {
      event.preventDefault();
      navigate(href.slice(1));
    }
  }

  return (
    <>
      <div ref={home} className={styles.home} onClickCapture={followLink}>
        {children}
        <div className={styles.stage} data-home-step={step} ref={stage}>
          {previous && (
            <button className={styles.back} type="button" data-local-step-style onClick={goBack}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 12h17M12 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.7" fill="none" />
              </svg>
              Back
            </button>
          )}
          {tourIndex !== -1 && (
            <label className={styles.jump}>
              {label.replace(' previews', '')} · {tourIndex + 1} of {tour.length}
              <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
                <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2"/>
              </svg>
              <select aria-label={label} value={step} onChange={event => navigate(event.target.value)}>
                {tour.map(({ slug, title }) => <option key={slug} value={slug}>{title}</option>)}
              </select>
            </label>
          )}
          {tourIndex !== -1 && (
            <nav className={styles.progress} aria-label={label}>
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
          {step === 'choose-role' && <HomeRoleSelector />}
          {selectingService && <HomeRoleSelector services />}
          {tourIndex !== -1 && (
            <HomeTour asset={example} audience={audience} slides={tour} index={tourIndex} onNext={() => navigate(path[index + 1])} />
          )}
          {audience !== 'owner' && (step === audience + '-packages' || paid) && (
            <HomeBusinessPackages paid={paid} onSelect={() => navigate(audience + '-paid')} signedIn={signedIn}
              service={audience === 'dealer' ? undefined : audience} description={packageDescriptions[audience]} />
          )}
          {(step === 'owner-packages' || plan !== -1) && (
            <HomeOwnerPackages plan={plan === -1 ? null : plan} onSelect={index => navigate(packages[index])} signedIn={signedIn} />
          )}
        </div>
      </div>
      <div ref={rail} aria-hidden="true" />
    </>
  );
}
