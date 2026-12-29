export const provinces = ["Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo", "Mpumalanga", "Northern Cape", "North West", "Western Cape"];

export function splitEntries(raw = "") {
  return raw.split(",").map(value => value.trim().replace(/\s+/g, " ")).filter(Boolean);
}

// Treat spacing, case and dashes as cosmetic. Keep punctuation like + and & in business names.
export function entryKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[\s\u2010-\u2015-]+/g, "");
}

function serviceKey(value: string) {
  return entryKey(value.replace(/\b(licen)se\b/gi, "$1ce").replace(/\b(claim)s?\s+assistance$/i, "$1 assistance"))
    .replace(/ies$/, "y").replace(/([^siu])s$/, "$1");
}

export function uniqueEntries(values: string[], suggestions?: string[]) {
  const key = suggestions ? serviceKey : entryKey;
  const names = new Map(suggestions?.map(item => [key(item), item]));
  const result = new Map<string, string>();
  for (const value of values) {
    const id = key(value);
    if (id && !result.has(id)) result.set(id, names.get(id) ?? value);
  }
  return Array.from(result.values());
}

export function selectedProvinces(area: string) {
  const keys = new Set(splitEntries(area).map(entryKey));
  return provinces.filter(name => keys.has(entryKey(name)));
}

export function specificEntries(raw: string, all: string) {
  return uniqueEntries(splitEntries(raw)).filter(item =>
    entryKey(item) !== entryKey(all) &&
    !(/^(all|any)(machinery)?brands?$/.test(entryKey(item))));
}
