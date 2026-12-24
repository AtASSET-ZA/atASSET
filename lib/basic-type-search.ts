export type BasicType = {
  label: string;
  aliases: string[];
};

const alphabetical = new Intl.Collator('en-ZA', { numeric: true, sensitivity: 'base' });

function normalise(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b([a-z])[./-](?=[a-z]\b)/g, '$1') // D/C, T.L.B.
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function wordForms(word: string) {
  const forms = [word];
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
    forms.push(word.slice(0, -1)); // tractors, trekkers, bakkies
    if (word.endsWith('ies')) forms.push(word.slice(0, -3) + 'y'); // lorries
    if (/(ses|xes|ches|shes)$/.test(word)) forms.push(word.slice(0, -2));
  }
  return forms;
}

// Index once per list. All aliases point to the original option, never extra choices.
export function createBasicTypeSearch<T>(
  options: T[],
  describe: (option: T) => BasicType & { group?: string },
) {
  const entries = options.map(option => {
    const { label, aliases, group } = describe(option);
    const name = normalise(label);
    const names = [name, ...aliases.map(normalise)];
    const phrases = new Set([...names, ...names.map(text => text.replaceAll(' ', ''))]);
    const text = [...phrases].join(' ');
    return { option, label, name, phrases, text, grouped: text + ' ' + normalise(group ?? '') };
  }).sort((a, b) => alphabetical.compare(a.label, b.label));

  return (input: string) => {
    const query = normalise(input);
    if (!query) return entries.map(entry => entry.option);
    const terms = query.split(' ').map(wordForms);
    const whole = terms.length === 1 ? terms[0] : [query, query.replaceAll(' ', '')];
    const matches = (text: string) => terms.every(forms =>
      forms.some(form => text.startsWith(form) || text.includes(' ' + form)));

    const results = [];
    const partial = [];
    for (const { option, name, phrases, text, grouped } of entries) {
      let score: number;
      if (name === query) score = 0;
      else if (whole.some(form => phrases.has(form))) score = 1;
      else if (whole.some(form => name.startsWith(form))) score = 2;
      else if (matches(name)) score = 3;
      else if (matches(text)) score = 4;
      else if (matches(grouped)) score = 5;
      else {
        // Retain partial and split-compound searches without mixing e.g. extractors
        // into tractor results when there are already direct word matches.
        if (terms.every(forms => forms.some(form => grouped.includes(form)))) partial.push(option);
        continue;
      }
      results.push({ option, score });
    }
    if (!results.length) return partial;
    // Stable sort keeps each rank alphabetical. Category-only hits come last.
    return results.sort((a, b) => a.score - b.score).map(result => result.option);
  };
}

// Prefer names that distinguish closely related types over shared search terms.
// These are ordering hints only. Never add a synonym to a different family.
const preferredNames = new Map<string, string[]>([
  ['Baler - Wrapper Combination', ['Baler Wrapper', 'Kombibaler', 'Combi Baler']],
  ['Baler - Round', ['Round Baler', 'Rondebaler', 'Rolbaler']],
  ['Baler - Large Square', ['Large Square Baler', 'Groot Vierkantbaler', 'Big Square Baler']],
  ['Baler - Small Square', ['Small Square Baler', 'Klein Vierkantbaler', 'Conventional Baler']],
  ['Tractor - Small', ['Small Tractor', 'Klein Trekker', 'Utility Tractor']],
  ['Tractor - Large', ['Large Field Tractor', 'Groot Trekker', 'Big Tractor']],
  ['Tractor - Compact', ['Compact Tractor', 'Kompakte Trekker', 'Mini Tractor']],
  ['Tractor - Orchard & Vineyard', ['Orchard Tractor', 'Vineyard Tractor', 'Boordtrekker']],
  ['Tractor - Articulated', ['Articulated Tractor', 'Kniktrekker', 'Knikstuurtrekker']],
  ['Auger - Grain', ['Grain Auger', 'Graanawegaar', 'Graanboor']],
  ['Excavator - Mini', ['Mini Excavator', 'Mini Digger', 'Mini Graafmasjien']],
  ['Bakkie - Double Cab', ['Double Cab Bakkie', 'Double Cab Pickup', 'Dubbelkajuit']],
  ['Tiller - Tine (Field Cultivator)', ['Tine Tiller', 'Ghrop', 'Tandbewerker']],
  ['Tiller - Rotary', ['Rotary Tiller', 'Rotavator', 'Grondfrees']],
  ['Truck - Tractor', ['Mechanical Horse', 'Prime Mover', 'Trekmotor']],
  ['Forklift - Electric', ['Electric Forklift', 'Elektriese Vurkhyser', 'Battery Forklift']],
]);

// Shared descriptors are good search terms but poor standalone equipment names.
const descriptors = new Set([
  'gemonteer', 'gemonteerde', 'gedra', 'driepunt', 'three point', '3 point', '3pt',
  'gesleep', 'gesleepte', 'sleep', 'getrek', 'towed', 'pull type', 'drawn',
  'selfaangedrewe', 'selflopend', 'selfloper', 'sleepwaens', 'trokke',
]);
const broadNames = new Set(['vragmotor', 'lorrie', 'lorry', 'trok', 'sleepwa', 'treiler', 'plaaswa', 'trekkerwa', 'farm wagon', 'vurkhyser', 'vurkheftruck', 'fork truck']);

// Display only. Do not mutate search order, remove searchable terms or change IDs.
export function basicAliasLine(label: string, aliases: readonly string[], input: string) {
  const compact = (s: string) => s.replaceAll(' ', '');
  const title = normalise(label);
  const query = normalise(input);
  const terms = query.split(' ').map(wordForms);
  const preferred = preferredNames.get(label) ?? [];
  const seen = new Set([compact(title)]);
  const choices: { text: string; rank: number; order: number }[] = [];
  for (const raw of aliases) {
    if (raw.includes('_')) continue;
    const text = raw.trim().replace(/\s+/g, ' ');
    const name = normalise(text);
    const key = compact(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const words = name.split(' ');
    const rank = !query ? 4 : compact(query) === key ? 0
      : terms.every(forms => forms.some(form => words.includes(form))) ? 1
      : terms.every(forms => forms.some(form => words.some(word => word.startsWith(form)))) ? 2
      : terms.every(forms => forms.some(form => key.includes(form))) ? 3 : 4;
    // A single category word such as "baler" is useful only when searched.
    if (rank === 4 && (title.split(' ').includes(name) || descriptors.has(name) || key.length < 3)) continue;
    const index = preferred.findIndex(value => value.toLowerCase() === text.toLowerCase());
    const display = preferred[index] ?? text.replace(/\b[a-z]/g, letter => letter.toUpperCase());
    choices.push({ text: display, rank, order: index < 0 ? preferred.length + Number(broadNames.has(name)) : index });
  }
  return choices.sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, 3).map(choice => choice.text).join(' · ');
}
