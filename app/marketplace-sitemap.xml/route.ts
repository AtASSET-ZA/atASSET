import { listPublishedMarketplaceAssetListings } from '../../lib/marketplace-db';
import { advertPath, searchableAdvert } from '../../lib/marketplace-search';
import { publicSiteUrl } from '../../lib/public-site-url';

export const dynamic = 'force-dynamic';

export async function GET() {
  const items = await listPublishedMarketplaceAssetListings({ viewerUserId: null, exposeContact: false });
  const urls = new Set(items.filter(searchableAdvert).map(item => publicSiteUrl(advertPath(item.id))));
  // The only variable part is a URLSearchParams-encoded ID.
  const entries = Array.from(urls, url => '<url><loc>' + url + '</loc></url>');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries.join('\n') + '</urlset>', {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
