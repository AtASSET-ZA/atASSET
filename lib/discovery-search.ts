import { discoveryTypeNames } from './basic-type-names';
import { BASIC_USAGE_FAMILIES } from './basic-usage-profiles';

import { compact, tokens } from './discovery-query';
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

const dictionary = Object.fromEntries(Array.from(aliases, ([key, types]) => [key, [...types]]));
export function aliasesForTypes(types:string[]) {
  const included = new Set(types.map(compact));
  return Object.fromEntries(Object.entries(dictionary).filter(([,values])=>values.some(t=>included.has(t))));
}

export function discoveryTerms(input:string) {
  return JSON.stringify(tokens(input,dictionary));
}

export function discoveryMatch(param: string, type: string, fields: string, model: string) {
  const clean = (sql: string) => "regexp_replace(lower(coalesce((" + sql + ")::text,'')), '[^a-z0-9|]', '', 'g')";
  const values = 'jsonb_array_elements(' + param + '::jsonb) as q(item)';
  return {
    where: `not exists (select 1 from ${values}
      where strpos(${clean(fields)}, item->>'term') = 0
        and not ((item->'types') ? ${clean(type)}))`,
    rank: `(select sum(case when item->>'term' = ${clean(model)} then 2
          when item->>'term' = any(string_to_array(${clean(fields)}, '|')) then 1 else 0 end)
          from ${values}) desc,`,
  };
}
