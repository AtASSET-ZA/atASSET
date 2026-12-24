// The browser receives aliases only for equipment types in the owner's register.
export const compact = (value:string) => (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
export type TypeAliases = Record<string,string[]>;

export function tokens(input:string, aliases:TypeAliases) {
  const words = input.slice(0,120).toLowerCase()
    .replace(/\bj[.\s-]*d\b/g,"john deere")
    .replace(/\bn[.\s-]*h\b/g,"new holland")
    .replace(/\bm[.\s-]*f\b/g,"massey ferguson")
    .match(/[a-z0-9]+/g) ?? [];
  const terms = [];
  for(let i=0;i<words.length;) {
    let term=words[i++];
    // Keep model codes such as TS-90 together, but leave a year as its own term.
    if (/^[a-z]{1,3}$/.test(term) && /^\d/.test(words[i] ?? "") && !/^(19|20)\d\d$/.test(words[i])) {
      term += words[i++];
    }
    for(let end=Math.min(words.length,i+3);end>i;end--) {
      const phrase=term+words.slice(i,end).join("");
      if(Array.isArray(aliases[phrase])) {term=phrase;i=end;break;}
    }
    const types=aliases[term] ?? aliases[term.replace(/s$/,"")];
    terms.push({term,types:Array.isArray(types)?types:[]});
  }
  return terms;
}

export function relevance(terms:ReturnType<typeof tokens>, type:string, model:string, fields:string[]) {
  if (!terms.length) return 0;
  const values=fields.map(compact);
  let rank=0;
  for(const {term,types} of terms) {
    if(!types.includes(compact(type)) && !values.some(s=>s.includes(term))) return -1;
    if(term===compact(model)) rank+=2;
    else if(values.includes(term)) rank++;
  }
  return rank;
}
