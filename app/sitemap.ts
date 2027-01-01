import type { MetadataRoute } from 'next';
import { publicFeatures } from '../lib/public-features';
import { publicSiteUrl } from '../lib/public-site-url';

// Only list permanent public pages. Shared assets and account routes can contain customer data.
const publicPages = [
  '/',
  ...publicFeatures.map(feature => feature.path),
  '/valuation',
  '/marketplace',
  '/marketplace/browse',
  '/asset-discovery',
  '/selling-fees',
  '/pricing',
  '/about-us',
  '/contact-us',
  '/privacy-policy',
  '/terms-of-service',
];

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages.map((path) => ({ url: publicSiteUrl(path) }));
}
