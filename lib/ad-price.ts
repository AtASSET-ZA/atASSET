import type { AdBrandSnapshot, AdLanguage, AdVatLabel } from './ad-studio';
import { formatAssetCardPrice } from './pricing-vat';

export function advertVatLabel(language: AdLanguage, basis: AdVatLabel): string {
  if (basis === 'vat-included') return language === 'af' ? 'BTW ingesluit' : 'VAT included';
  if (basis === 'no-vat') return language === 'af' ? 'Geen BTW' : 'No VAT';
  return language === 'af' ? '+ BTW' : '+ VAT';
}

// Use the same presentation for preview, saved listing, custom fields and copied captions.
// The underlying amount stays ex VAT for storage and selling-price comparisons.
export function advertPrice(valueExVat: number, brand?: Pick<AdBrandSnapshot, 'language' | 'vatLabel'> | null) {
  const amount = formatAssetCardPrice(Number.isFinite(valueExVat) ? valueExVat : 0, brand?.vatLabel === 'vat-included')
    .replace(/\u00a0/g, ' ');
  const vat = advertVatLabel(brand?.language ?? 'en', brand?.vatLabel ?? 'plus-vat');
  return { amount, vat, text: `${amount} ${vat}` };
}
