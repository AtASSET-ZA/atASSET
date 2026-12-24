import type { SectorKey } from './equipment-types';
import { matchesBasicGroup } from './basic-brand-search.ts';
import { BASIC_USAGE_FAMILIES } from './basic-usage-profiles.ts';

export type ModelSearchRow = {
  family: string;
  brand: string;
  names: string[];
  types: string[];
};

function normalise(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Narrow only on explicit catalogue classifications. Power and model numbers
// alone do not establish a tractor's price band.
const subtypes: Record<string, Record<string, string>> = {
  tractors: {
    orchard: 'orchard_vineyard_tractor', compact: 'compact_tractor', articulated: 'articulated_tractor',
  },
  bakkies_ldvs: {
    singlecab: 'single_cab_bakkie', scab: 'single_cab_bakkie',
    extendedcab: 'extended_cab_bakkie', extracab: 'extended_cab_bakkie',
    doublecab: 'double_cab_bakkie', crewcab: 'double_cab_bakkie', dcab: 'double_cab_bakkie',
  },
  cars_suvs: {
    hatch: 'hatchback', hatchback: 'hatchback', sedan: 'sedan_fastback', fastback: 'sedan_fastback',
    suv: 'suv_crossover', crossover: 'suv_crossover', coupe: 'coupe', convertible: 'convertible',
    cabriolet: 'convertible', stationwagon: 'station_wagon', estate: 'station_wagon', mpv: 'mpv_people_carrier',
  },
  light_commercial_vehicles: { panelvan: 'panel_van', crewvan: 'crew_van', minibus: 'minibus' },
};

export function createBasicModelSearch(sector: SectorKey, rows: ModelSearchRow[]) {
  const families = BASIC_USAGE_FAMILIES.filter(([key]) => key === sector).map(([, family]) => family);
  const groups = new Map<string, string[]>();
  const index = rows.map(({ brand, family, names, types }) => {
    if (!groups.has(family)) {
      groups.set(family, families.filter(key => matchesBasicGroup(sector, family, key)));
    }
    const specific = types.filter(Boolean).map(type => subtypes[family]?.[normalise(type).replaceAll(' ', '')]).filter(Boolean);
    const targets = specific.length ? specific : groups.get(family)!;
    const make = normalise(brand);
    const terms = new Set<string>();
    for (const name of names) {
      const text = normalise(name);
      if (!text || text === make) continue;
      terms.add(text);
      terms.add(text.replaceAll(' ', ''));
    }
    return { family, targets, brand: make + ' ' + make.replaceAll(' ', ''), text: [...terms].join(' ') };
  });

  return (query: string) => {
    const words = normalise(query).split(' ');
    const result = new Set<string>();
    const matches = (source: string, word: string) => source.startsWith(word) || source.includes(' ' + word);
    for (const { family, targets, brand, text } of index) {
      // Keep all terms on one record and leave brand-only queries to the local picker.
      const modelWords = words.filter(word => !matches(brand, word));
      if (!text || !modelWords.length) continue;
      if (!modelWords.every(word => matches(text, word)) && !matches(text, modelWords.join(''))) continue;
      result.add(family);
      for (const key of targets) result.add(key);
    }
    return [...result];
  };
}
