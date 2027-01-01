import { cache } from 'react';
import { listPublishedMarketplaceAssetListings } from '../../lib/marketplace-db';
import { searchableAdvert } from '../../lib/marketplace-search';
import PublicPageSchema from '../../components/PublicPageSchema';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import { isMiddlemanAccountSubtype } from '../../lib/middleman-account';
import type { Metadata } from 'next';
import { brandShareImage, configuredPublicSiteOrigin } from '../../lib/public-site-origin';
import { redirect } from 'next/navigation';
import { redirectAdminToAdmin } from '../../lib/account-access';
import { getAccountProfile } from '../../lib/account-profile';
import { getServerSession } from '../../lib/auth-session';
import {
  buildMarketplaceListingImageUrl,
  buildMarketplaceListingUrl,
  buildMarketplaceOgImageUrl,
  buildMarketplaceShareDescription,
  listingMatchesShareReference,
  formatMarketplaceSharePrice,
  getListingImages,
  listingDisplayTitle,
} from '../../lib/marketplace-share';
import MarketplaceClient from './marketplace-client';

type SearchParamValue = string | string[] | undefined;

export type MarketplacePageProps = {
  searchParams?: {
    brand?: SearchParamValue;
    model?: SearchParamValue;
    drive?: SearchParamValue;
    type?: SearchParamValue;
    query?: SearchParamValue;
    listing?: SearchParamValue;
    preview?: SearchParamValue;
  };
};

function pick(value: SearchParamValue): string {
  if (Array.isArray(value)) {
    return String(value[0] ?? '').trim();
  }

  return String(value ?? '').trim();
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Request-local only. Do not reuse a signed-in response or cache withdrawn stock.
const publicInventory = cache(async () => {
  try {
    return await listPublishedMarketplaceAssetListings({ viewerUserId: null, exposeContact: false });
  } catch (error) {
    console.error('Public inventory unavailable', error);
    return undefined;
  }
});

export async function generateMetadata({ searchParams }: MarketplacePageProps): Promise<Metadata> {
  const listingReference = pick(searchParams?.listing);
  const origin = configuredPublicSiteOrigin();
  const brandImage = brandShareImage(origin);
  const fallbackTitle = 'atASSET Marketplace';
  const fallbackDescription = 'Browse agricultural, construction and industrial machinery listings on atASSET.';

  if (!listingReference) {
    return publicPageMetadata(
      '/marketplace/browse',
      'Used Machinery & Equipment for Sale in South Africa',
      'Find used tractors, trucks and equipment for sale in South Africa. Filter by location and condition, compare asking prices and message sellers on WhatsApp.',
    );
  }

  const listing = (await publicInventory())?.find(item => listingMatchesShareReference(item, listingReference));

  if (!listing) {
    return {
      title: 'Marketplace listing',
      robots: { index: false, follow: true },
      description: fallbackDescription,
      openGraph: {
        title: fallbackTitle,
        description: fallbackDescription,
        images: [brandImage],
        url: new URL('/marketplace/browse', origin).toString(),
        siteName: 'atASSET',
        type: 'website',
      },
      twitter: {
        card: 'summary_large_image',
        title: fallbackTitle,
        description: fallbackDescription,
        images: [brandImage],
      },
    };
  }

  const listingTitle = listingDisplayTitle(listing);
  const price = formatMarketplaceSharePrice(listing);
  const title = `${listingTitle} - ${price}`;
  const description = buildMarketplaceShareDescription(listing);
  const listingUrl = buildMarketplaceListingUrl(origin, listing);
  const requestedPreviewMode = pick(searchParams?.preview);
  const socialListingUrl = requestedPreviewMode
    ? (() => {
        const url = new URL(listingUrl);
        url.searchParams.set('preview', requestedPreviewMode);
        return url.toString();
      })()
    : listingUrl;
  const listingHasPhotos = getListingImages(listing).length > 0;
  const generatedImageUrl = buildMarketplaceOgImageUrl(origin, listing);
  const primaryImageUrl = listingHasPhotos ? buildMarketplaceListingImageUrl(origin, listing) : generatedImageUrl;
  const openGraphImages = listingHasPhotos
    ? [
        {
          url: primaryImageUrl,
          width: 1200,
          height: 630,
          alt: `${listingTitle} photo`,
        },
        {
          url: generatedImageUrl,
          width: 1200,
          height: 630,
          alt: `${listingTitle} atASSET marketplace advert`,
        },
      ]
    : [
        {
          url: generatedImageUrl,
          width: 1200,
          height: 630,
          alt: `${listingTitle} atASSET marketplace advert`,
        },
      ];

  return {
    title,
    description,
    ...(!searchableAdvert(listing) ? { robots: { index: false, follow: true } } : {}),
    alternates: {
      canonical: listingUrl,
    },
    openGraph: {
      title,
      description,
      url: socialListingUrl,
      siteName: 'atASSET',
      type: 'website',
      images: openGraphImages,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [primaryImageUrl],
    },
  };
}

export default async function MarketplacePage({ searchParams }: MarketplacePageProps) {
  await redirectAdminToAdmin();

  const session = await getServerSession();
  let middlemanMode = false;
  let accountType = session?.user?.id ? 'owner' : 'public';

  if (session?.user?.id) {
    const profile = await getAccountProfile({
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    });

    accountType = profile.accountType;
    middlemanMode = isMiddlemanAccountSubtype(profile.accountSubtype);

    if (profile.accountType !== 'owner' && profile.accountType !== 'dealer') {
      redirect('/leads');
    }
  }

  const reference = pick(searchParams?.listing);
  const inventory = !session?.user?.id || reference ? await publicInventory() : undefined;
  const selected = reference && inventory?.find(item => listingMatchesShareReference(item, reference));
  const initialListings = session?.user?.id ? undefined : inventory?.slice(0, 24);
  if (selected && initialListings && !initialListings.includes(selected)) initialListings.push(selected);

  const origin = configuredPublicSiteOrigin();
  const product = selected && searchableAdvert(selected) ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listingDisplayTitle(selected),
    description: buildMarketplaceShareDescription(selected),
    url: buildMarketplaceListingUrl(origin, selected),
    ...(getListingImages(selected).length ? { image: buildMarketplaceListingImageUrl(origin, selected) } : {}),
    offers: {
      '@type': 'Offer', url: buildMarketplaceListingUrl(origin, selected),
      price: selected.askingPriceExVat, priceCurrency: 'ZAR',
      availability: 'https://schema.org/InStock',
      priceSpecification: { '@type': 'PriceSpecification', price: selected.askingPriceExVat,
        priceCurrency: 'ZAR', valueAddedTaxIncluded: false },
    },
  } : null;

  return (
    <>
      {product && <script type="application/ld+json" dangerouslySetInnerHTML={{
        __html: JSON.stringify(product).replace(/</g, '\\u003c'),
      }} />}
      <MarketplaceClient
        initialListings={initialListings}
        initialReference={reference}
        isSignedIn={Boolean(session?.user?.id)}
        accountType={accountType}
        middlemanMode={middlemanMode}
        initialFilters={{
          brand: pick(searchParams?.brand) || pick(searchParams?.query),
          model: pick(searchParams?.model),
          drive: pick(searchParams?.drive),
          type: pick(searchParams?.type),
        }}
      />
      {!pick(searchParams?.listing) && <PublicPageSchema path="/marketplace/browse" />}
    </>
  );
}
