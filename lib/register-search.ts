// Parse complete status words before matching free text. "Not insured" must
// never satisfy "insured", even when those words appear in notes or group names.
const statusAliases = {
  insured: 'insured', uninsured: 'not-insured', 'not insured': 'not-insured', 'no insurance': 'not-insured',
  financed: 'financed', unfinanced: 'not-financed', 'not financed': 'not-financed', 'no finance': 'not-financed',
  licensed: 'licensed', licenced: 'licensed', unlicensed: 'not-licensed', unlicenced: 'not-licensed',
  'not licensed': 'not-licensed', 'not licenced': 'not-licensed', 'no licence': 'not-licensed', 'no license': 'not-licensed',
  mapped: 'mapped', unmapped: 'not-mapped', 'not mapped': 'not-mapped',
} as const;
const synonyms = [
  ['tractor', 'trekker'], ['truck', 'lorry', 'vragmotor'], ['bakkie', 'pickup'],
  ['trailer', 'sleepwa'], ['licence', 'license'], ['kilometres', 'kilometers', 'km'],
  ['hours', 'hrs', 'ure'], ['serial', 'vin'], ['registration', 'reg'],
];
const phrases = new RegExp('\\b(?:' + Object.keys(statusAliases).sort((a,b) => b.length-a.length).join('|') + ')\\b', 'g');

export function registerQuery(normalized: string) {
  const statuses: (typeof statusAliases[keyof typeof statusAliases])[] = [];
  const words = normalized.replace(phrases, phrase => {
    statuses.push(statusAliases[phrase as keyof typeof statusAliases]);
    return ' ';
  }).trim().split(/\s+/).filter(Boolean);
  const terms = words.map(word => synonyms.find(group => group.includes(word)) ?? [word]);
  return {
    statuses,
    hasTerms: terms.length > 0,
    matches(text: string) {
      return terms.every(group => group.some(term =>
        group.length > 1 && term.length <= 3 ? text.split(/\s+/).includes(term) : text.includes(term))) ||
        (words.length > 1 && text.includes(words.join('')));
    },
  };
}
