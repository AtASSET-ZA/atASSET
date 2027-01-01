import type { BillingPlan } from '../../lib/billing-shared';
import { readEstimate } from '../../lib/subscription-estimate';
import SubscriptionChoices from './subscription-choices';
import BusinessPackage from './business-package';
import { FreeBusiness } from './free-business';

export type BusinessStep = 'packages' | 'free' | 'paid' | 'hosting';

type Props = {
  step: BusinessStep;
  offers: BillingPlan[];
  signedIn: boolean;
  credits?: number;
  audience?: string;
  service?: string;
  origin?: 'services' | 'explore';
  code?: string;
  onSelect: (step: BusinessStep, code?: string, replace?: boolean) => void;
};

// Both the product tours and Subscriptions use these screens and signup links.
export default function BusinessScreens({ step, offers, signedIn, credits, service, origin, audience, code, onSelect }: Props) {
  function signupHref(estimate?: string) {
    const offer = readEstimate(estimate)?.offer ?? 'free';
    const params = new URLSearchParams({ accountType: 'business', offer });
    if (service && ['accounting', 'insurance', 'licensing', 'finance'].includes(service)) params.set('service', service);
    if (origin) params.set('from', origin);
    if (estimate) params.set('estimate', estimate);
    return '/auth?' + params + '#signup';
  }
  if (step === 'packages') return <SubscriptionChoices business offers={offers} credits={credits}
    onSelect={next => onSelect(next, code)}/>;
  const compare = () => onSelect('packages', code, true);
  if (step === 'free') return <FreeBusiness credits={credits} signedIn={signedIn} signupHref={signupHref()} onCompare={compare}/>;
  return <BusinessPackage offers={offers} signedIn={signedIn} initial={readEstimate(code)}
    audience={audience ?? 'Paid Business'} hosting={step === 'hosting'} signupHref={signupHref}
    onHosting={value => onSelect('hosting', value)} onReturn={value => onSelect('paid', value, true)}
    onChange={value => onSelect('paid', value, true)} onCompare={compare}/>;
}
