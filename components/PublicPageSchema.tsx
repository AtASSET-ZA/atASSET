import { ATASSET_CONTACT_EMAIL } from '../lib/email-brand';
import type { PublicFeature } from '../lib/public-features';
import { homeDescription, homeFeatures } from '../lib/home-features';
import { publicSiteUrl } from '../lib/public-site-url';

const home = publicSiteUrl('/');
const publisher = { '@id': home + '#organization' };
const website = { '@id': home + '#website' };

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
  return <Graph graph={[{
    '@type': 'WebPage', '@id': url + '#webpage', url, name: feature.title,
    description: feature.description, inLanguage: 'en-ZA', isPartOf: website, publisher,
    about: { '@type': 'SoftwareApplication', '@id': home + '#software', name: 'atASSET', url: home },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: home },
        { '@type': 'ListItem', position: 2, name: feature.title, item: url },
      ],
    },
  }]} />;
}

export default function PublicPageSchema({ path }: { path: keyof typeof labels }) {
  const url = publicSiteUrl(path);
  const graph: Record<string, unknown>[] = [];
  if (path === '/' || path === '/about-us' || path === '/contact-us') {
    graph.push({
      '@type': 'Organization', ...publisher, name: 'atASSET', url: home,
      logo: publicSiteUrl('/brand/atasset-icon.png'),
      areaServed: 'South Africa',
      ...(path === '/contact-us' && { email: ATASSET_CONTACT_EMAIL, telephone: '+27625721650' }),
      ...(path === '/about-us' && {
        founder: { '@type': 'Person', name: 'Kuyler Chris Geldenhuys', image: publicSiteUrl('/about/kuyler-geldenhuys-studio.jpg') },
      }),
    });
  }
  if (path === '/') {
    const application = { '@id': home + '#software' };
    graph.push(
      { '@type': 'WebSite', ...website, name: 'atASSET', url: home, publisher, inLanguage: 'en-ZA' },
      {
        '@type': 'WebPage', '@id': home + '#webpage', name: 'atASSET', url: home,
        isPartOf: website, publisher, mainEntity: application, inLanguage: 'en-ZA', description: homeDescription,
      },
      {
        '@type': 'SoftwareApplication', ...application, name: 'atASSET', url: home, publisher,
        description: homeDescription, inLanguage: 'en-ZA',
        applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser',
        audience: homeFeatures.map(({ audience }) => ({ '@type': 'Audience', audienceType: audience })),
        featureList: homeFeatures.flatMap(({ features }) => features.map(({ name }) => name)),
      },
    );
  } else {
    const trail = [{ name: 'Home', item: home }];
    if (path === '/marketplace/browse') trail.push({ name: labels['/marketplace'], item: publicSiteUrl('/marketplace') });
    trail.push({ name: labels[path], item: url });
    const service = services[path];
    const mainEntity = service ? {
      '@type': 'Service', name: service, provider: publisher, areaServed: 'South Africa', url,
    } : path === '/about-us' || path === '/contact-us' ? publisher : undefined;
    graph.push({
      '@type': path === '/about-us' ? 'AboutPage' : path === '/contact-us' ? 'ContactPage' : 'WebPage',
      name: labels[path], url, isPartOf: website, publisher, mainEntity,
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
