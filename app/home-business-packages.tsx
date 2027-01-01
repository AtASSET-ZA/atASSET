'use client';

import { type ComponentProps } from 'react';
import { PackageOffers } from './home-package-options';
import BusinessScreens from './pricing/business-screens';

type Props = Omit<ComponentProps<typeof BusinessScreens>, 'offers' | 'credits'>;

export default function HomeBusinessPackages(props: Props) {
  return <PackageOffers audience="business">{(offers, credits) =>
    <BusinessScreens {...props} offers={offers} credits={credits}/>
  }</PackageOffers>;
}
