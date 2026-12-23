import { discoveryTypeNames } from './basic-type-names';
import { BASIC_USAGE_FAMILIES } from './basic-usage-profiles';

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const aliases = new Map<string, Set<string>>();
const labels = new Map(BASIC_USAGE_FAMILIES.map(([,key,label]) => [key, label]));
for (const [key, names] of discoveryTypeNames()) {
  const family = [names[0], labels.get(key) ?? '', key].map(compact).filter(Boolean);
  for (const name of [...names, ...family]) {
    const term = compact(name);
    if (!term) continue;
    const matches = aliases.get(term) ?? new Set<string>();
    for (const label of family) matches.add(label);
    aliases.set(term, matches);
  }
}

// Pass a single bound JSON value to list, summary and facet queries. Only the
// caller's permitted columns are searched. No user input becomes SQL or regex.
export function discoveryTerms(input: string) {
  const words = input.slice(0, 120).toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const terms = [];
  for (let i = 0; i < words.length;) {
    let term = words[i++];
    // Match TS-90 as a unit without swallowing a separate four-digit year.
    if (/^[a-z]{1,3}$/.test(term) && /^\d/.test(words[i] ?? '') && !/^(19|20)\d\d$/.test(words[i])) {
      term += words[i++];
    }
    for (let end = Math.min(words.length, i + 3); end > i; end--) {
      const phrase = term + words.slice(i, end).join('');
      if (aliases.has(phrase)) { term = phrase; i = end; break; }
    }
    const types = aliases.get(term) ?? aliases.get(term.replace(/s$/, ''));
    terms.push({ term, types: [...(types ?? [])] });
  }
  return JSON.stringify(terms);
}

export function discoveryMatch(param: string, type: string, fields: string, model: string) {
  const clean = (sql: string) => "regexp_replace(lower(coalesce((" + sql + ")::text,'')), '[^a-z0-9|]', '', 'g')";
  const values = 'jsonb_array_elements(' + param + '::jsonb) as q(item)';
  return {
    where: `not exists (select 1 from ${values}
      where strpos(${clean(fields)}, item->>'term') = 0
        and not ((item->'types') ? ${clean(type)}))`,
    rank: `exists (select 1 from ${values} where item->>'term' = ${clean(model)}) desc,`,
  };
}
