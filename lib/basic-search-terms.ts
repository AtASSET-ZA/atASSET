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
