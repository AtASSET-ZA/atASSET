/** Presentation only. Original Marketplace and register records retain their wording. */
export function knownDetail(value: string | undefined | null): string {
  const text = value?.trim() || '';
  return /^(?:(?:year|brand|model|usage|condition)\s+)?(?:unknown|not set|not saved|not supplied|not available)(?:\s+(?:year|brand|model|usage|condition))?$/i.test(text) ? '' : text;
}

// Legacy imports sometimes combine a generated label and a user-entered name.
// Prefer the more complete wording when the two describe the same equipment.
function equipmentName(value: string): string {
  const words = value.replace(/\b(?:unknown|specs[- ]based valuation)\b/gi, ' ')
    .replace(/^[\s·:–-]+|[\s·:–-]+$/g, '').split(/\s+/);
  const keys = words.map(word => word.toLowerCase().replace(/(\d),(?=\d)/g, '$1.').replace(/-/g, ''));
  const key = keys.join('');
  const half = key.length / 2;
  if (half >= 4 && key.slice(0, half) === key.slice(half)) {
    let length = 0;
    for (let i = 0; i < words.length; i++) {
      length += keys[i].length;
      if (length === half) return words.slice(i + 1).join(' ');
    }
  }
  return words.join(' ');
}

export function discoveryTitle(brand: string, model: string, fallback: string): string {
  const make = knownDetail(brand);
  const name = equipmentName(knownDetail(model));
  const type = equipmentName(knownDetail(fallback));
  if (make && (!name || name.toLowerCase() === make.toLowerCase())) {
    if (!type || /^(asset|equipment)$/i.test(type) || type.toLowerCase() === make.toLowerCase()) return make;
    return type.toLowerCase().startsWith(make.toLowerCase() + ' ') ? type : `${make} · ${type}`;
  }
  const includesMake = name.toLowerCase().startsWith(make.toLowerCase() + ' ')
    || name.toLowerCase() === make.toLowerCase();
  return equipmentName(includesMake ? name : `${make} ${name}`) || type || 'Asset';
}

export function advertTitle(advert: { title: string; brand: string; model: string; type: string; year: string; usage: string; condition: string }): string {
  const title = knownDetail((advert.title || '').replace(/^year\s+(?:unknown|not saved)\b\s*[-:·]?\s*/i, ''));
  if (!title) return discoveryTitle(advert.brand, advert.model, advert.type);
  const [name, ...details] = title.split(/\s*[·•]\s*/);
  const year = knownDetail(advert.year);
  const prefix = year && name.startsWith(year + ' ') ? year + ' ' : '';
  const base = equipmentName(name.slice(prefix.length));
  const generic = !base || /^(asset|equipment|atasset listing)$/i.test(base)
    || [advert.brand, advert.type, advert.model].some(part => knownDetail(part).toLowerCase() === base.toLowerCase());
  const displayName = prefix + (generic ? discoveryTitle(advert.brand, advert.model, advert.type) : base);
  if (!details.length) return displayName;
  // Older advert titles copied the fact values into a dot-separated suffix.
  const comparable = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const facts = [advert.year, advert.usage, advert.condition].map(value => comparable(knownDetail(value)));
  return [displayName, ...details.filter(detail => knownDetail(detail) && !facts.includes(comparable(detail))
    && !(detail.trim() + ' worked' === advert.usage))].join(' · ');
}

/** Surface conflicting equipment specifications without guessing which value is correct. */
export function advertReviewNote(title: string, description = ''): string {
  const towers = /\b(\d+)\s*[-– ]?\s*towers?\b/gi;
  const count = Array.from(title.matchAll(towers))[0]?.[1];
  const other = Array.from(description.matchAll(towers)).find(match => count && Number(match[1]) !== Number(count));
  return other ? `Check the tower count with the advertiser. The title says ${count} and the advert description says ${other[1]}.` : '';
}
