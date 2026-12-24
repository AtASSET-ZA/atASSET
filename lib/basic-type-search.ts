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

// Keep the display name separate from the option used for selection and storage.
export function createBasicPickerSearch<T>(
  options: T[],
  describe: (option: T) => BasicType & { group?: string },
) {
  const counts = new Map<string, number>();
  const rows = options.flatMap(option => {
    const { label, aliases, group } = describe(option);
    const seen = new Set<string>();
    return [label, ...aliases].flatMap((raw, index) => {
      const name = raw.trim().replace(/\s+/g, ' ');
      const key = name.toLowerCase();
      // Internal catalogue keys remain searchable through the family index.
      if (!name || (index && name.includes('_')) || seen.has(key)) return [];
      seen.add(key);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const title = index ? name.replace(/\b[a-z]/g, c => c.toUpperCase()) : label;
      return [{ option, title, key, label, group, isAlias: index !== 0 }];
    });
  });
  const choices = rows.map(({ option, title, key, label, group, isAlias }) => ({
    option, title, group,
    label: isAlias && counts.get(key)! > 1 ? `${title} (${label})` : title,
  }));
  const byName = createBasicTypeSearch(choices, row => ({
    label: row.title, aliases: [], group: row.group,
  }));
  const byFamily = createBasicTypeSearch(options, describe);
  return (query: string): { option: T; label: string }[] => {
    const matches = byName(query);
    if (!query.trim()) return matches;
    // A mixed query can span multiple names, e.g. "diesel vurkhyser".
    const shown = new Set(matches.map(row => row.option));
    return [...matches, ...byFamily(query).filter(option => !shown.has(option))
      .map(option => ({ option, label: describe(option).label }))];
  };
}
