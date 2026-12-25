import type { SectorKey } from './equipment-types';
import { matchesBasicGroup } from './basic-brand-search.ts';
import { BASIC_USAGE_FAMILIES } from './basic-usage-profiles.ts';
import { brandResolver, cleanTerm, compactTerm, nearWord, type BasicIdentity } from './basic-search-terms.ts';

export type ModelSearchRow = {
  family: string;
  brand: string;
  model?: string;
  names: string[];
  types: string[];
  power?: number | null;
};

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
  excavators: {
    mini: 'mini_excavator', compact: 'mini_excavator', crawler: 'tracked_excavator',
    tracked: 'tracked_excavator', wheeled: 'wheeled_excavator', longreach: 'long_reach_excavator',
  },
  wheel_loaders: { compact: 'compact_wheel_loader', standard: 'wheel_loader' },
  dumpers: { articulated: 'articulated_dump_truck', rigid: 'rigid_dump_truck', site: 'site_dumper' },
  telehandlers: { fixed: 'fixed_telehandler', rotating: 'rotating_telehandler' },
  forklifts: {
    diesel: 'diesel_counterbalance_forklift', electric: 'electric_counterbalance_forklift',
    petrol: 'gas_counterbalance_forklift', gas: 'gas_counterbalance_forklift', lpg: 'gas_counterbalance_forklift',
    roughterrain: 'rough_terrain_forklift', articulated: 'articulated_forklift', sideloader: 'side_loader_forklift',
  },
  compressors: { screw: 'screw_air_compressor', piston: 'piston_air_compressor', centrifugal: 'centrifugal_air_compressor' },
  generators: { inverter: 'inverter_generator', gas: 'gas_generator_set', portablepetrol: 'portable_petrol_generator',
    portablediesel: 'portable_diesel_generator', trailer: 'trailer_generator', container: 'container_generator' },
  balers: { round: 'round_baler', smallsquare: 'small_square_baler', largesquare: 'large_square_baler' },
  combines: { small: 'small_combine_harvester', medium: 'medium_combine_harvester', large: 'large_combine_harvester' },
  trucks: { tipper: 'tipper_truck', dropside: 'dropside_truck', trucktractor: 'truck_tractor',
    rollback: 'rollback_truck', concretemixer: 'concrete_mixer_truck', refrigerated: 'refrigerated_truck' },
  trailers: { sidetipper: 'side_tipper_trailer', lowbed: 'lowbed_trailer', tautliner: 'tautliner_trailer' },
  buses: { minibus: 'minibus', midibus: 'midibus', coach: 'coach', citybus: 'city_bus', commuter: 'commuter_bus' },
  motorcycles: { adventure: 'adventure_dual_purpose_motorcycle', scooter: 'scooter', sport: 'sports_motorcycle',
    touring: 'touring_motorcycle', cruiser: 'cruiser_motorcycle' },
};

function classify(row: ModelSearchRow, group: string[]) {
  const types = row.types.filter(Boolean).map(compactTerm);
  const specific = types.map(type => subtypes[row.family]?.[type] || group.find(key => compactTerm(key) === type))
    .filter((key): key is string => !!key && group.includes(key));
  if (specific.length) return [...new Set(specific)];
  if (row.family === 'tractors') {
    // Field equipment overlaps in size. Use kW only for ordering, never
    // to assign a price band or lock out a second plausible field size.
    const field = ['small_field_tractor', 'big_field_tractor'];
    if (Number(row.power) >= 100) field.reverse();
    if (types.includes('field') || types.includes('fieldtractor')) return field;
    if (Number(row.power) > 0) return [...field, ...group.filter(key => !field.includes(key))];
  }
  if (row.family === 'generators' && types.includes('diesel')) return group.filter(key => key.includes('diesel'));
  return group;
}

function modelLabel(row: ModelSearchRow) {
  const value = (row.model || row.names[0] || '').trim();
  const brand = row.brand.trim();
  if (value.toLowerCase().startsWith(brand.toLowerCase() + ' ')) return value.slice(brand.length).trim();
  return value;
}

type Hit = { score: number; rank: number; identities: Map<string, BasicIdentity> };

export function createBasicModelLookup(sector: SectorKey, rows: ModelSearchRow[]) {
  const families = BASIC_USAGE_FAMILIES.filter(([key]) => key === sector).map(([, family]) => family);
  const groups = new Map<string, string[]>();
  const resolve = brandResolver(rows.map(row => row.brand));
  const index = rows.map(row => {
    const { family, brand } = row;
    if (!groups.has(family)) groups.set(family, families.filter(key => matchesBasicGroup(sector, family, key)));
    const model = modelLabel(row);
    const make = compactTerm(brand);
    const names = new Set<string>();
    for (const raw of [model, ...row.names]) {
      const name = compactTerm(raw);
      if (!name || name === make) continue;
      names.add(name);
      if (name.startsWith(make)) names.add(name.slice(make.length));
    }
    // Keep GD-6, GD 6 and GD6 searchable even inside a longer variant.
    const text = row.names.map(raw => {
      const term = cleanTerm(raw);
      return term + ' ' + term.replace(/([a-z]) (?=[0-9])/g, '$1');
    }).join(' ');
    return { family, brand, make, model, names: [...names], text, targets: classify(row, groups.get(family)!) };
  });

  return (input: string) => {
    const { brand, rest } = resolve(input);
    const make = compactTerm(brand);
    const cab = rest.match(/\b(double cab|single cab|extended cab|dubbelkajuit|enkelkajuit|extra cab)\b/);
    const query = cab ? rest.replace(cab[0], '').trim() : rest;
    const code = compactTerm(query);
    const words = query.split(' ');
    const hits = new Map<string, Hit>();
    const empty = { families: [] as string[], identities: {} as Record<string, BasicIdentity> };
    if (!code) return empty;
    for (const row of index) {
      if (make && make !== row.make) continue;
      const exact = row.names.includes(code);
      const prefix = !exact && row.names.some(name => name.startsWith(code));
      const parts = !exact && !prefix && words.every(word => row.text.startsWith(word) || row.text.includes(' ' + word));
      const fuzzy = !exact && !prefix && !parts && row.names.some(name => nearWord(code, name));
      if (!exact && !prefix && !parts && !fuzzy) continue;
      const score = exact ? 0 : prefix ? 1 : parts ? 2 : 3;
      let targets = row.targets;
      if (cab && sector === 'motor') {
        if (row.family !== 'bakkies_ldvs') continue;
        const requested = /double|dubbel/.test(cab[0]) ? 'double' : /single|enkel/.test(cab[0]) ? 'single' : 'extended';
        targets = targets.filter(key => key === requested + '_cab_bakkie');
        if (!targets.length) continue;
      }
      for (const [rank, key] of [row.family, ...targets].entries()) {
        let hit = hits.get(key);
        if (!hit || score < hit.score) {
          hit = { score, rank, identities: new Map() };
          hits.set(key, hit);
        }
        if (hit.score !== score) continue;
        hit.rank = Math.min(hit.rank, rank);
        const identity = { brand: row.brand, model: row.model };
        hit.identities.set(row.make + '/' + compactTerm(row.model), identity);
      }
    }
    const sorted = [...hits].sort(([, a], [, b]) => a.score - b.score || a.rank - b.rank);
    const result = empty;
    for (const [key, hit] of sorted) {
      if (sorted[0][1].score === 0 && hit.score > 0) continue;
      result.families.push(key);
      const [identity] = hit.identities.values();
      if (hit.identities.size === 1 && identity.model && (hit.score === 0 ||
          (hit.score === 2 && code.startsWith(compactTerm(identity.model))))) result.identities[key] = identity;
      else if (brand) result.identities[key] = { brand, model: '' };
    }
    return result;
  };
}

export function createBasicModelSearch(sector: SectorKey, rows: ModelSearchRow[]) {
  const lookup = createBasicModelLookup(sector, rows);
  return (query: string) => lookup(query).families;
}
