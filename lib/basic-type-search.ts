export type BasicIdentity = { brand: string; model: string };

export function cleanTerm(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export function compactTerm(value: string) {
  return cleanTerm(value).replaceAll(' ', '');
}

// Never correct digits or short model codes. Allow one substitution, missing
// letter, extra letter or adjacent transposition in longer alphabetic names.
export function nearWord(a: string, b: string) {
  if (!/^[a-z]{5,}$/.test(a) || !/^[a-z]{5,}$/.test(b) || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.length > b.length
    ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && b[i] === a[i + 1] && a.slice(i + 2) === b.slice(i + 2));
}

export function brandResolver(names: string[]) {
  const brands = new Map<string, string>();
  for (const name of names) {
    const key = compactTerm(name);
    if (key) brands.set(key, name);
  }
  // Prefer a complete make over an abbreviation, even for multi-word names.
  const lengths = new Set([...brands.keys()].map(key => key.length));
  return (input: string) => {
    const words = cleanTerm(input).split(' ');
    for (const fuzzy of [false, true]) {
      for (let size = Math.min(words.length, 5); size > 0; size--) {
        for (let start = 0; start + size <= words.length; start++) {
          const part = words.slice(start, start + size).join('');
          if (!part || (fuzzy && (part.length < 5 || /\d/.test(part)))) continue;
          let brand = brands.get(part);
          if (!brand && fuzzy && [part.length, part.length + 1, part.length - 1].some(n => lengths.has(n))) {
            const similar = [...brands.keys()].filter(key => nearWord(part, key));
            if (similar.length === 1) brand = brands.get(similar[0]);
          }
          if (brand) {
            const rest = [...words.slice(0, start), ...words.slice(start + size)].join(' ');
            return { brand, rest };
          }
        }
      }
    }
    return { brand: '', rest: cleanTerm(input) };
  };
}

export type BasicType = {
  label: string;
  aliases: string[];
  displayAliases?: string[];
  brands?: string[];
  familyKey?: string;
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
    const { label, aliases, group, brands = [] } = describe(option);
    const brandTerms = brands.map(brand => {
      const value = normalise(brand);
      return value + ' ' + value.replaceAll(' ', '');
    });
    const name = normalise(label);
    const names = [name, ...aliases.map(normalise)];
    const phrases = new Set([...names, ...names.map(text => text.replaceAll(' ', ''))]);
    const text = [...phrases].join(' ');
    return { option, label, name, phrases, text, brandTerms, grouped: text + ' ' + normalise(group ?? '') };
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
    for (const { option, name, phrases, text, grouped, brandTerms } of entries) {
      let score: number;
      if (name === query) score = 0;
      else if (whole.some(form => phrases.has(form))) score = 1;
      else if (whole.some(form => name.startsWith(form))) score = 2;
      else if (matches(name)) score = 3;
      else if (matches(text)) score = 4;
      else if (matches(grouped)) score = 5;
      // A single manufacturer must account for all remaining words.
      else if (brandTerms.some(brand => matches(brand + ' ' + grouped))) score = 6;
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

export function basicCardDescription(title: string, english: string, category: string, sector: string) {
  return [english, category, sector].find(text => text && normalise(text) !== normalise(title)) || 'Asset type';
}

// Keep normal browsing alphabetical. For broad brand queries start with the
// most relevant equipment groups, using the original order to break ties.
const priorities = [
  /^(compact|orchard_vineyard|small_field|big_field|articulated)_tractor$/, /_harvester$/,
  /_planter$/, /_sprayer$/, /_baler$|^baler_wrapper$/,
  /_bakkie$/, /^(suv_crossover|hatchback|sedan_fastback)$/, /_van$/, /^truck_tractor$/,
  /_excavator$/, /^backhoe_loader$/, /_loader$/, /^motor_grader$/, /_dump_truck$/,
  /_forklift$/, /_generator(_set)?$/, /_air_compressor$/, /_pump$/,
];

function priority(key: string) {
  const rank = priorities.findIndex(pattern => pattern.test(key));
  return rank < 0 ? priorities.length : rank;
}

// Browse curated names, but search the full vocabulary and return one card per family.
export function createBasicPickerSearch<T>(
  options: T[],
  describe: (option: T) => BasicType & { group?: string },
) {
  const byFamily = createBasicTypeSearch(options, describe);
  const resolve = brandResolver(options.flatMap(option => describe(option).brands ?? []));
  const vocabulary = new Set<string>();
  const searchOnly = new Map<T, Set<string>>();
  const choices = options.flatMap(option => {
    const { label, aliases, displayAliases = [] } = describe(option);
    for (const phrase of [label, ...aliases]) {
      for (const word of normalise(phrase).split(' ')) vocabulary.add(word);
    }
    const hidden = new Set(aliases.map(normalise));
    for (const name of displayAliases) hidden.delete(normalise(name));
    searchOnly.set(option, hidden);
    return [label, ...displayAliases.map(name => name.replace(/(^|\s)[a-z]/g, c => c.toUpperCase()))]
      .map(title => ({ option, label: title }));
  });
  const byName = createBasicTypeSearch(choices, row => ({ label: row.label, aliases: [] }));
  const browse = byName('');
  return (query: string, modelFamilies?: ReadonlySet<string>) => {
    const term = normalise(query);
    if (!term) return browse;
    const titles = new Map<T, string>();
    for (const row of byName(query)) {
      // Broad keywords like "trekker" should show the standard tractor titles.
      if (!titles.has(row.option) && !searchOnly.get(row.option)?.has(term)) {
        titles.set(row.option, row.label);
      }
    }
    const { brand, rest } = resolve(query);
    const resolved = [brand, rest].join(' ').trim();
    let results = byFamily(query);
    if (!results.length && brand) results = byFamily(resolved);
    if (!results.length && !modelFamilies?.size && rest) {
      const corrected = rest.split(' ').map(word => {
        if (word.length < 5 || vocabulary.has(word)) return word;
        const alternatives = [...vocabulary].filter(candidate => nearWord(word, candidate));
        return alternatives.length === 1 ? alternatives[0] : word;
      }).join(' ');
      if (corrected !== rest) results = byFamily(brand + ' ' + corrected);
    }
    if (brand && !rest) {
      results.sort((a, b) => priority(describe(a).familyKey ?? '') - priority(describe(b).familyKey ?? ''));
    }
    if (modelFamilies?.size) {
      const seen = new Set(results);
      const ranked = new Map([...modelFamilies].map((key, i) => [key, i]));
      const rank = (option: T) => ranked.get(describe(option).familyKey ?? '') ?? Infinity;
      const matches = byFamily('').filter(option => !seen.has(option) && rank(option) < Infinity);
      results.push(...matches.sort((a, b) => rank(a) - rank(b)));
    }
    return results.map(option => ({
      option, label: titles.get(option) ?? describe(option).label,
    }));
  };
}

// Offer a separate brand search only. A partial make must never turn into
// an exact model match or silently select an asset for the user.
export function basicFallbackBrand(names: string[], query: string): string {
  const { brand, rest } = brandResolver(names)(query);
  if (brand) return rest ? brand : '';
  const [prefix, ...remaining] = cleanTerm(query).split(' ');
  if (!remaining.length || !/^[a-z]{3,}$/.test(prefix)) return '';
  const matches = new Set(names.filter(name => compactTerm(name).startsWith(prefix)));
  return matches.size === 1 ? [...matches][0] : '';
}
