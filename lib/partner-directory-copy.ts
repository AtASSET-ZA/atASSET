import { dealerOrSupplier } from './asset-partner-labels';
import type { Audience } from './register-paperwork';
import type { SettingsIconName } from '../components/SettingsDetailIcon';

function specialisation(title: string, focus: string, singular: string, icon: SettingsIconName, servicesExample: string) {
  const plural = focus.toLowerCase();
  const item = singular.toLowerCase();
  const article = /^[aeiou]/.test(item) ? 'an' : 'a';
  return {
    title, focus, icon, servicesExample, singular,
    heading: focus === 'Brands' ? 'Brands supplied or serviced' : focus,
    hint: 'Which ' + plural + ' do you work with?',
    all: 'All ' + plural, specific: 'Specific ' + plural,
    allHint: 'We work with all ' + plural + '.',
    specificHint: 'Enter your ' + plural + '.',
    instruction: 'Enter one ' + item + ' at a time and click Add.',
    label: singular + (singular === 'Vehicle type' || singular === 'Speciality' ? '' : ' name'),
    placeholder: 'Enter ' + article + ' ' + item + (singular === 'Vehicle type' || singular === 'Speciality' ? '' : ' name'),
    added: focus + ' you’ve added',
  };
}

const general = specialisation('Business services', 'Specialities', 'Speciality', 'assignments', 'Consulting, sales, support');
const byAudience = {
  Financier: specialisation('Finance', 'Finance providers', 'Finance provider', 'costs', 'Asset finance, refinancing, settlement quotes'),
  Accountant: specialisation('Accounting', 'Accounting systems', 'Accounting system', 'assignments', 'Asset registers, depreciation, disposal accounting'),
  Dealer: specialisation(dealerOrSupplier.title, 'Brands', 'Brand', 'listings', 'Sales, trade-ins, parts, repairs'),
  Insurer: specialisation('Insurance', 'Insurers', 'Insurer', 'approvals', 'Cover reviews, policy updates, claims assistance'),
  'Licence renewal partner': specialisation('Licensing', 'Vehicle types', 'Vehicle type', 'licensing', 'Licence renewals, registrations, ownership transfers'),
};

export function partnerDirectoryCopy(audience: Audience | null | undefined, subtype: string) {
  if (subtype === 'contributor' || audience === 'Owner') return general;
  if (audience) return byAudience[audience];
  if (subtype === 'accounting-services' || subtype === 'accountant') return byAudience.Accountant;
  if (subtype === 'insurance-services') return byAudience.Insurer;
  if (subtype === 'finance-services') return byAudience.Financier;
  if (subtype === 'licensing-services') return byAudience['Licence renewal partner'];
  if (subtype === 'external-business' || subtype?.endsWith('-dealer')) return byAudience.Dealer;
  return general;
}
