import type { MarketplaceListing } from './marketplace';

// Only call this with the published inventory. Never index prototypes or management previews.
export function searchableAdvert(item: MarketplaceListing) {
  return item.publishedBy === 'asset-register' && Boolean(item.id && item.title.trim())
    && !/^(?:test|demo|sample|qa)(?:\s|[-_:]|$)/i.test(item.title.trim())
    && Number.isFinite(item.askingPriceExVat) && item.askingPriceExVat > 0;
}

export function advertPath(id: string) {
  return '/marketplace/browse?' + new URLSearchParams({ listing: id });
}
