import { adminRetainers, ownerHosting, rand } from './hosting-pricing';

// Display-only service rates, shared by Home, Subscriptions, signup and staff review.
export const uploadRates = { remote: 'R250', visit: 'R450', travel: 'R7.50' } as const;

export type Setup = 'custom' | 'assisted' | 'self' | 'visit' | 'inspection';
export type Admin = 'self' | '2' | '5' | '10' | 'custom';

export function estimateCode(offer: string, setup: Setup, admin: Admin, host: boolean, hostRange?: number) {
  return [offer, setup, admin, host ? (hostRange === undefined ? 'host' : 'host-' + hostRange) : 'none'].join('.');
}

// Only service choices travel in this code. Paid Owner signups may save it
// for follow-up. It never sets a price or authorises a charge.
export function readEstimate(code: string | null | undefined, selectedOffer?: string) {
  if (!code || code.length > 80) return null;
  const [offer, setup, admin, clients, ...extra] = code.split('.');
  const range = /^host-([1-4])$/.exec(clients);
  if (extra.length || (!range && clients !== 'host' && clients !== 'none')) return null;
  const hostRange = range ? Number(range[1]) : undefined;
  const host = clients !== 'none';
  const owner = /^owner-band-([1-3])-(monthly|annual)$/.exec(offer);
  const business = /^business-standard-(monthly|annual)$/.test(offer);
  if (!owner && !business && offer !== 'owner-enterprise') return null;
  if (selectedOffer !== undefined && selectedOffer !== offer && !(selectedOffer === 'free' && !business)) return null;
  if (setup !== 'self' && setup !== 'assisted' && setup !== 'visit' && setup !== 'inspection' && setup !== 'custom') return null;
  if (admin !== 'self' && admin !== 'custom' && admin !== '2' && admin !== '5' && admin !== '10') return null;
  if (business ? setup === 'visit' || setup === 'inspection' : host || setup === 'custom') return null;

  const yearly = offer.endsWith('-annual');
  const retainer = adminRetainers.find(plan => String(plan.hours) === admin);
  const services: { label: string; price: string }[] = [];
  const addUpload = () => {
    if (setup === 'assisted') services.push({ label: 'Remote upload help', price: uploadRates.remote + '/hour' });
    if (setup === 'visit') services.push({ label: 'Asset recording visit', price: uploadRates.visit + '/hour + ' + uploadRates.travel + '/km' });
    if (setup === 'inspection') services.push({ label: 'Inspection or valuation', price: 'Separate quote' });
    if (setup === 'custom') services.push({ label: 'Setup help', price: 'Separate quote' });
  };
  if (!business) addUpload();
  if (retainer) services.push({ label: `Admin help · up to ${retainer.hours} hours`, price: rand(retainer.cents) + '/month' });
  if (admin === 'custom') services.push({ label: 'Monthly admin help', price: 'Custom quote' });
  if (host) {
    // A combined count cannot determine a fee based on individual client registers.
    const rangeLabel = hostRange ? ' · ' + (ownerHosting[hostRange - 1]?.range ?? '301+') + ' assets' : '';
    services.push({ label: 'Client hosting' + rangeLabel, price: 'Separate quote' });
  }
  if (business) addUpload();

  return {
    audience: business ? 'business' as const : 'owner' as const,
    offer, yearly, setup: setup as Setup, admin: admin as Admin, host, hostRange,
    band: owner ? Number(owner[1]) - 1 : business ? null : ownerHosting.length,
    services, monthlyAdminCents: retainer?.cents ?? 0, editHref: '/pricing?resume=' + encodeURIComponent(code),
  };
}

export type PackageEstimate = NonNullable<ReturnType<typeof readEstimate>>;
