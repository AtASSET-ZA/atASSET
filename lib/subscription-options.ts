/** Public pricing choices; legacy links still lead to a current account option. */
export type PricingAudience = 'owner' | 'business-packages' | 'business-hosting' | 'free-business' | 'business';

export function pricingAudience(value?: string): PricingAudience | null {
  if (value === 'owner' || value === 'business-packages' || value === 'business-hosting') return value;
  if (value === 'business' || value === 'paid-business' || value === 'dealer') return 'business';
  if (value === 'free-business' || value === 'middleman') return 'free-business';
  return null;
}
