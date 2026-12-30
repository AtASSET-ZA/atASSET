import type { AdVatLabel } from './ad-studio';

export type AdvertDetails = {
  title: string; year: string; usage: string; usageUnit: 'hours' | 'km' | 'percent' | 'none';
  condition: string; askingPrice: string; vatLabel: AdVatLabel; location: string;
  description: string; contactName: string; phone: string; email: string; businessName: string;
};
export type AdvertEstimate = {
  id: string; title: string; year: string; usage: string; usageUnit: AdvertDetails['usageUnit'];
  condition: string; valueExVat: number; createdAt: string;
  realisticSellingPriceExVat?: number; sellingPriceNeedsReview?: boolean;
};
// Only tolerate spelling corrections on a known register asset. Keep model codes exact.
function minorTitleCorrection(original: string, edited: string): boolean {
  const words = (title: string) => title.trim().toLowerCase().split(/\s+/);
  const before = words(original);
  const after = words(edited);
  if (before.length !== after.length || !edited.trim()) return false;
  const changes = before.flatMap((word, i) => word === after[i] ? [] : [i]);
  if (!changes.length) return true;
  if (changes.length > 1) return false;
  const index = changes[0];
  const a = before[index], b = after[index];
  if (/\d/.test(a + b) || Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function estimateMatchesAdvert(estimate: AdvertEstimate | null, details: AdvertDetails, sourceId = ''): boolean {
  return Boolean(estimate && Number.isFinite(estimate.valueExVat) && estimate.valueExVat > 0
    && (estimate.title === details.title || (sourceId && estimate.id === `asset:${sourceId}` && minorTitleCorrection(estimate.title, details.title)))
    && estimate.year === details.year
    && estimate.usage === details.usage && estimate.usageUnit === details.usageUnit
    && estimate.condition === details.condition);
}
export function advertDetailsError(details: AdvertDetails): string {
  if (!details.title.trim()) return 'Enter the machinery title.';
  if (!Number.isFinite(Number(details.askingPrice)) || Number(details.askingPrice) <= 0) return 'Enter an asking price greater than zero.';
  if (details.year && (!/^\d{4}$/.test(details.year) || Number(details.year) < 1900 || Number(details.year) > new Date().getFullYear() + 1)) return 'Enter a valid year, or leave it blank.';
  if (details.usageUnit !== 'none' && details.usage && (!Number.isFinite(Number(details.usage)) || Number(details.usage) < 0 || (details.usageUnit === 'percent' && Number(details.usage) > 100))) return 'Enter valid usage for the selected unit.';
  if (!details.contactName.trim() || !details.phone.trim()) return 'Enter a contact name and phone number.';
  return '';
}

export type AdvertFieldErrors = Partial<Record<keyof AdvertDetails | 'photos', string>>;
export function advertStepErrors(details: AdvertDetails, step: 1 | 2, photoCount = 0): AdvertFieldErrors {
  const errors: AdvertFieldErrors = {};
  if (step === 1) {
    if (!details.title.trim()) errors.title = 'Enter the listing title.';
    if (!Number.isFinite(Number(details.askingPrice)) || Number(details.askingPrice) <= 0) errors.askingPrice = 'Enter an asking price greater than zero.';
    if (Number(details.askingPrice) > 999999999999) errors.askingPrice = 'The asking price is too large.';
    if (details.year && (!/^\d{4}$/.test(details.year) || Number(details.year) < 1900 || Number(details.year) > new Date().getFullYear() + 1)) errors.year = 'Enter a valid year, or leave it blank.';
    if (details.usageUnit !== 'none' && details.usage && (!Number.isFinite(Number(details.usage)) || Number(details.usage) < 0 || (details.usageUnit === 'percent' && Number(details.usage) > 100))) errors.usage = 'Enter valid usage for the selected unit.';
  } else {
    if (!photoCount) errors.photos = 'Add at least one photo.';
    if (!details.contactName.trim()) errors.contactName = 'Enter a contact name.';
    if (!details.phone.trim()) errors.phone = 'Enter a phone number.';
    if (details.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) errors.email = 'Enter a valid email address, or leave it blank.';
  }
  return errors;
}

export function advertGuidance(errors: AdvertFieldErrors, submitted: AdvertFieldErrors) {
  const required = (['title', 'askingPrice', 'photos', 'contactName', 'phone'] as const)
    .filter(key => errors[key]);
  const invalid = required.find(key => submitted[key])
    ?? (['year', 'usage', 'email'] as const).find(key => errors[key] && submitted[key]);
  return {
    field: invalid ?? required[0],
    colour: invalid ? 'red' : 'orange',
    ready: !Object.keys(errors).length,
  };
}
