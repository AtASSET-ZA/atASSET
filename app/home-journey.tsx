'use client';

import { Hilux } from './home-artwork';
import { useHomeScroll } from './use-home-scroll';
import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import HomeRoleSelector from './home-role-selector';
import HomeOwnerTour, { ownerPreviewTitles } from './home-owner-tour';
import HomeOwnerPackages from './home-owner-packages';
import styles from './home-journey.module.css';

const tour = [
  'owner-asset-register', 'owner-asset-values', 'owner-costs-budgets',
  'owner-fuel', 'owner-maintenance', 'owner-paperwork', 'owner-integrations',
];
const noScrollSteps: string[] = [];
const packages = ['owner-essentials', 'owner-growth', 'owner-professional', 'owner-enterprise'];
const opening = ['welcome', 'choose-role'];
const owner = [...tour, 'owner-packages'];
const steps = [...opening, ...owner];

function Welcome() {
  return (
    <section className={styles.welcome} data-compact-phone-actions aria-labelledby="home-hero-title">
      <div className={styles.introduction}>
        <strong>Welcome to atASSET</strong>
        <h1 id="home-hero-title">Give every physical<br />asset a digital home.</h1>
        <p>Bringing asset owners and service providers together to simplify how assets are valued, managed and maintained.</p>
        <p>Enhanced by integrations like AI, accounting and GPS tracking.</p>
        <p className={styles.benefit}>Save time and money. Make more informed decisions.</p>
        <svg className={styles.branches} viewBox="0 0 600 103" preserveAspectRatio="none" aria-hidden="true">
          <path pathLength="1" d="M300 11V31Q300 52 280 52H166Q146 52 146 72V103" />
          <path pathLength="1" d="M300 11V31Q300 52 320 52H434Q454 52 454 72V103" />
          <line x1="300" x2="300" y1="11" y2="11.1" stroke="var(--branch)" strokeWidth="12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className={styles.actions}>
          <Link href="/valuation">Value my asset</Link>
          <a href="#choose-role">Explore atASSET</a>
        </div>
      </div>
      <Hilux hero />
    </section>
  );
}

export default function HomeJourney({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [step, setStep] = useState('welcome');
  const stage = useRef<HTMLDivElement>(null);
  const last = useRef('welcome');
  const tourIndex = tour.indexOf(step);
  const plan = packages.indexOf(step);
  const previous = plan !== -1 ? 'owner-packages' : steps[steps.indexOf(step) - 1];

  const path = plan !== -1 ? noScrollSteps : opening.includes(step) ? opening : owner;
  const { home, rail } = useHomeScroll({ steps: path, index: Math.max(0, path.indexOf(step)), previous, navigate });

  useEffect(() => {
    const sync = () => {
      const target = window.location.hash.slice(1);
      setStep(steps.includes(target) || packages.includes(target) ? target : 'welcome');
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
    const order = [...steps, ...packages];
    const direction = order.indexOf(step) > order.indexOf(last.current) ? 1 : -1;
    last.current = step;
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
    if (back || scrolling) window.history.replaceState({}, '', url);
    else window.history.pushState({ homeFrom: step }, '', url);
    setStep(next);
  }

  function goBack() {
    // A Hilux shortcut opens a preview without stepping through the tour.
    const fromHilux = tourIndex !== -1 && window.history.state?.homeFrom === 'welcome';
    navigate(fromHilux ? 'welcome' : previous, true);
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
            <nav className={styles.progress} aria-label="Owner previews">
              {tour.map((slug, index) => (
                <a key={slug} href={'#' + slug} aria-label={ownerPreviewTitles[index]} aria-current={step === slug ? 'step' : undefined}>
                  <span>{ownerPreviewTitles[index]}</span>
                </a>
              ))}
            </nav>
          )}
          {step === 'welcome' && <Welcome />}
          {step === 'choose-role' && <HomeRoleSelector />}
          {tourIndex !== -1 && <HomeOwnerTour index={tourIndex} onNext={() => navigate(tour[tourIndex + 1] ?? 'owner-packages')} />}
          {(step === 'owner-packages' || plan !== -1) && (
            <HomeOwnerPackages plan={plan === -1 ? null : plan} onSelect={index => navigate(packages[index])} signedIn={signedIn} />
          )}
        </div>
      </div>
      <div ref={rail} aria-hidden="true" />
    </>
  );
}
