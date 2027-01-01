import type { ReactNode, Ref } from 'react';
import AppHeader from '../../components/AppHeader';
import { useDefaultBackground } from '../../components/BackgroundToggle';
import styles from './owner-signup.module.css';

// Keep only pricing context on the way back. Never copy invite tokens or login details.
export function packageReturnHref(href: string) {
  if (typeof window === 'undefined') return href;
  const params = new URLSearchParams(window.location.search);
  const url = new URL(href, window.location.origin);
  const from = params.get('from');
  const service = params.get('service');
  if (from === 'explore' || from === 'services') url.searchParams.set('from', from);
  if (service && /^[a-z-]{1,48}$/.test(service)) url.searchParams.set('service', service);
  return url.pathname + url.search;
}

type Props = {
  navigation: ReactNode;
  titleId: string;
  children: ReactNode;
  flowRef?: Ref<HTMLDivElement>;
};

export default function PackageSignup({ navigation, titleId, children, flowRef }: Props) {
  useDefaultBackground('light');
  return <main className={styles.page}>
    <AppHeader active="none" signupHref="#signup" loginHref="#login"/>
    <div className={styles.shell} ref={flowRef}>
      {navigation}
      <section className={styles.panel} aria-labelledby={titleId}>
        {children}
      </section>
    </div>
  </main>;
}
