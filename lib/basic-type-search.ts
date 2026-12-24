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

// Browse curated names, but search the full vocabulary and return one card per family.
export function createBasicPickerSearch<T>(
  options: T[],
  describe: (option: T) => BasicType & { group?: string },
) {
  const byFamily = createBasicTypeSearch(options, describe);
  const searchOnly = new Map<T, Set<string>>();
  const choices = options.flatMap(option => {
    const { label, aliases, displayAliases = [] } = describe(option);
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
    const results = byFamily(query);
    if (modelFamilies?.size) {
      const seen = new Set(results);
      for (const option of byFamily('')) {
        const key = describe(option).familyKey;
        if (key && modelFamilies.has(key) && !seen.has(option)) results.push(option);
      }
    }
    return results.map(option => ({
      option, label: titles.get(option) ?? describe(option).label,
    }));
  };
}
