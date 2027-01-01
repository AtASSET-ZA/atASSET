'use client';

import { type ComponentProps, useState } from 'react';
import { PackageOffers } from './home-package-options';
import OwnerPackages from './pricing/owner-packages';
import { readEstimate } from '../lib/subscription-estimate';

type Props = {
  plan: number | null;
  onSelect: (index: number, code: string) => void;
  rangeEstimate?: string;
  signedIn: boolean;
};

export default function HomeOwnerPackages(props: Props) {
  return <PackageOffers audience="owner">{(offers, trialDays, billingHeld) =>
    <HomeOptions key={props.plan ?? 'ranges'} {...props} offers={offers} trialDays={trialDays} billingHeld={billingHeld}/>
  }</PackageOffers>;
}

// Only restore this history entry. A new visit should still start with self-service.
function HomeOptions(props: Props & Pick<ComponentProps<typeof OwnerPackages>, 'offers' | 'trialDays' | 'billingHeld'>) {
  // PackageOffers renders this child only after its client-side price request resolves.
  const [resume, setResume] = useState(() => typeof window === 'undefined' ? null : readEstimate(window.history.state?.ownerEstimate));
  return <OwnerPackages {...props} resume={props.plan === null ? readEstimate(props.rangeEstimate) : resume} onChange={code => {
    window.history.replaceState({ ...window.history.state, ownerEstimate: code }, '');
    setResume(readEstimate(code));
  }}/>;
}
