import { relevance, tokens, type TypeAliases } from './discovery-query';
import type { MarketplaceListing } from './marketplace';

export const listingOrders = [
  { value: 'default', label: 'Best match / newest' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'asc', label: 'Price: Lowest to highest' },
  { value: 'desc', label: 'Price: Highest to lowest' },
] as const;
export type ListingOrder = typeof listingOrders[number]['value'];

export function browseListings(items: MarketplaceListing[], query: string, aliases: TypeAliases, order: ListingOrder,
  fields: (listing: MarketplaceListing) => string[]) {
  const terms = tokens(query, aliases);
  const matches = items.map(listing => {
    const values = terms.length ? fields(listing) : [];
    const rank = terms.length ? Math.max(...[listing.familyKey, listing.familyLabel, listing.assetKind]
      .map(type => relevance(terms, type || '', listing.modelName, values))) : 0;
    return { listing, rank, date: Date.parse(listing.publishedAtIso) || 0 };
  }).filter(item => item.rank >= 0);

  return matches.sort((a, b) => {
    const price = a.listing.askingPriceExVat - b.listing.askingPriceExVat;
    if (price && (order === 'asc' || order === 'desc')) return order === 'asc' ? price : -price;
    if (order === 'default' && a.rank !== b.rank) return b.rank - a.rank;
    return (order === 'oldest' ? a.date - b.date : b.date - a.date) || a.listing.id.localeCompare(b.listing.id);
  }).map(item => item.listing);
}
