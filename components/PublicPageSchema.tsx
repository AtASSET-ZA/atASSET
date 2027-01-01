import { ATASSET_CONTACT_EMAIL } from '../lib/email-brand';
import { publicFeatures, type PublicFeature } from '../lib/public-features';
import { homeDescription, homeFeatures } from '../lib/home-features';
import { publicSiteUrl } from '../lib/public-site-url';

const home = publicSiteUrl('/');
const publisher = { '@id': home + '#organization' };
const website = { '@id': home + '#website' };

const organization = {
  '@type': 'Organization', ...publisher, name: 'atASSET', url: home,
  logo: publicSiteUrl('/brand/atasset-icon.png'), areaServed: 'South Africa',
};
const site = { '@type': 'WebSite', ...website, name: 'atASSET', url: home, publisher, inLanguage: 'en-ZA' };
const software = {
  '@type': 'SoftwareApplication', '@id': home + '#software', name: 'atASSET', url: home, publisher,
  applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser', inLanguage: 'en-ZA',
};
const valuationUrl = publicSiteUrl('/valuation');

const labels = {
  '/': 'atASSET',
  '/valuation': 'Asset Valuation',
  '/marketplace': 'Marketplace',
  '/marketplace/browse': 'Browse Listings',
  '/asset-discovery': 'Asset Discovery',
  '/selling-fees': 'Asset Sale Fees',
  '/pricing': 'Subscriptions',
  '/about-us': 'About atASSET',
  '/contact-us': 'Contact Us',
  '/privacy-policy': 'Privacy Policy',
  '/terms-of-service': 'Terms of Service',
};

const services: Partial<Record<keyof typeof labels, string>> = {
  '/valuation': 'Machinery and vehicle valuation',
  '/selling-fees': 'Asset valuation, marketing and sale coordination',
};

export function FeatureSchema({ feature }: { feature: PublicFeature }) {
  const url = publicSiteUrl(feature.path);
  const card = homeFeatures[0].features.find(item => item.slug === feature.step);
  return <Graph graph={[{
    '@type': 'WebPage', '@id': url + '#webpage', url, name: feature.title,
    description: feature.description, inLanguage: 'en-ZA', isPartOf: website, publisher,
    primaryImageOfPage: { '@type': 'ImageObject', contentUrl: publicSiteUrl(feature.image), caption: card?.name },
    about: { ...software, screenshot: publicSiteUrl(feature.image), featureList: card?.name, audience: { '@type': 'Audience', audienceType: homeFeatures[0].audience } },
    ...(feature.step === 'owner-asset-values' && { relatedLink: valuationUrl }),
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: home },
        { '@type': 'ListItem', position: 2, name: feature.title, item: url },
      ],
    },
  }, organization, site]} />;
}

export default function PublicPageSchema({ path }: { path: keyof typeof labels }) {
  const url = publicSiteUrl(path);
  const graph: Record<string, unknown>[] = [];
  if (path === '/' || path === '/about-us' || path === '/contact-us') {
    graph.push({
      ...organization,
      ...(path === '/contact-us' && { email: ATASSET_CONTACT_EMAIL, telephone: '+27625721650' }),
      ...(path === '/about-us' && {
        founder: { '@type': 'Person', name: 'Kuyler Chris Geldenhuys', image: publicSiteUrl('/about/kuyler-geldenhuys-studio.jpg') },
      }),
    });
  }
  if (path === '/') {
    const application = { '@id': home + '#software' };
    graph.push(
      site,
      {
        '@type': 'WebPage', '@id': home + '#webpage', name: 'atASSET', url: home,
        isPartOf: website, publisher, mainEntity: application,
        hasPart: publicFeatures.map(feature => ({
          '@type': 'WebPage', '@id': publicSiteUrl(feature.path) + '#webpage',
          url: publicSiteUrl(feature.path), name: feature.title,
        })),
        inLanguage: 'en-ZA', description: homeDescription,
      },
      {
        ...software, description: homeDescription,
        audience: homeFeatures.map(({ audience }) => ({ '@type': 'Audience', audienceType: audience })),
        featureList: homeFeatures.flatMap(({ features }) => features.map(({ name }) => name)),
      },
    );
  } else {
    const trail = [{ name: 'Home', item: home }];
    if (path === '/marketplace/browse') trail.push({ name: labels['/marketplace'], item: publicSiteUrl('/marketplace') });
    trail.push({ name: labels[path], item: url });
    if (path === '/valuation') graph.push(organization, site);
    const service = services[path];
    const mainEntity = service ? {
      '@type': 'Service', name: service, provider: publisher, areaServed: 'South Africa', url,
    } : path === '/about-us' || path === '/contact-us' ? publisher : undefined;
    graph.push({
      '@type': path === '/about-us' ? 'AboutPage' : path === '/contact-us' ? 'ContactPage' : 'WebPage',
      name: labels[path], url, inLanguage: 'en-ZA',
      ...(path === '/valuation' && {
        description: 'Estimate current asset value from replacement cost, age, usage and condition using depreciation.',
        relatedLink: publicSiteUrl('/features/asset-values'),
      }),
      isPartOf: website, publisher, mainEntity,
      breadcrumb: {
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((entry, i) => ({ '@type': 'ListItem', position: i + 1, ...entry })),
      },
    });
  }

  return <Graph graph={graph} />;
}

function Graph({ graph }: { graph: Record<string, unknown>[] }) {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
