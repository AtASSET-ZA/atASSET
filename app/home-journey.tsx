'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import HomeRoleSelector from './home-role-selector';
import HomeOwnerTour from './home-owner-tour';
import HomeOwnerPackages from './home-owner-packages';
import styles from './home-journey.module.css';

const tour = [
  'owner-asset-register', 'owner-asset-values', 'owner-costs-budgets',
  'owner-fuel', 'owner-maintenance', 'owner-paperwork', 'owner-integrations',
];
const packages = ['owner-essentials', 'owner-growth', 'owner-professional', 'owner-enterprise'];
const steps = ['welcome', 'choose-role', ...tour, 'owner-packages'];

function Welcome() {
  return (
    <section className={styles.welcome} aria-labelledby="home-hero-title">
      <div className={styles.introduction}>
        <strong>Welcome to atASSET</strong>
        <h1 id="home-hero-title">Give every physical<br />asset a digital home.</h1>
        <p>Bringing asset owners and service providers together to simplify how assets are valued, managed and maintained.</p>
        <p>Enhanced by integrations like AI, accounting and GPS tracking.</p>
        <p className={styles.benefit}>Save time and money. Make more informed decisions.</p>
        <svg className={styles.branches} viewBox="0 0 600 103" preserveAspectRatio="none" aria-hidden="true">
          <path d="M300 11V31Q300 52 280 52H166Q146 52 146 72V103 M300 31Q300 52 320 52H434Q454 52 454 72V103" />
          <circle cx="300" cy="11" r="8" />
        </svg>
        <div className={styles.actions}>
          <Link href="/valuation">Value my asset</Link>
          <a href="#choose-role">Explore atASSET</a>
        </div>
      </div>
      <Image priority className={styles.hilux} src="/home/digital-hilux.webp" width={886} height={814}
        alt="A Toyota Hilux becoming a digital record of its value, paperwork and maintenance." />
    </section>
  );
}

export default function HomeJourney({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [step, setStep] = useState('welcome');
  const stage = useRef<HTMLDivElement>(null);
  const initial = useRef(true);
  const tourIndex = tour.indexOf(step);
  const plan = packages.indexOf(step);
  const previous = plan !== -1 ? 'owner-packages' : steps[steps.indexOf(step) - 1];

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
    if (initial.current && step === 'welcome') return;
    initial.current = false;
    window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    const target = stage.current?.querySelector('h1') ?? stage.current;
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }, [step]);

  // Keep every step bookmarkable. A direct link must also have a safe Back destination.
  function navigate(next: string, back = false) {
    if (back && window.history.state?.homeFrom === next) {
      window.history.back();
      return;
    }
    const hash = next === 'welcome' ? '' : '#' + next;
    const url = window.location.pathname + window.location.search + hash;
    if (back) window.history.replaceState({}, '', url);
    else window.history.pushState({ homeFrom: step }, '', url);
    setStep(next);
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
    <div className={styles.home} onClickCapture={followLink}>
      {children}
      <div className={styles.stage} data-home-step={step} ref={stage}>
        {previous && (
          <button className={styles.back} type="button" data-local-step-style onClick={() => navigate(previous, true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12h17M12 4l-8 8 8 8" stroke="currentColor" strokeWidth="2.7" fill="none" />
            </svg>
            Back
          </button>
        )}
        {step === 'welcome' && <Welcome />}
        {step === 'choose-role' && <HomeRoleSelector />}
        {tourIndex !== -1 && <HomeOwnerTour index={tourIndex} onNext={() => navigate(tour[tourIndex + 1] ?? 'owner-packages')} />}
        {(step === 'owner-packages' || plan !== -1) && (
          <HomeOwnerPackages plan={plan === -1 ? null : plan} onSelect={index => navigate(packages[index])} signedIn={signedIn} />
        )}
      </div>
    </div>
  );
}
