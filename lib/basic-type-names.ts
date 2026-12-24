import type { SectorKey } from './equipment-types';
import { agricultural, agriculturalCardNames } from './basic-type-names/agricultural.ts';
import { construction, constructionCardNames } from './basic-type-names/construction.ts';
import { industrial, industrialCardNames } from './basic-type-names/industrial.ts';
import { motor, motorCardNames } from './basic-type-names/motor.ts';

// Server only. Send just the requested sector's aliases alongside the available options.
// Tuple format is [picker label, ...search aliases]. Neither is a new valuation family.
type Names = readonly [string, ...string[]];
const catalogue: Record<SectorKey, Record<string, Names>> = { agricultural, construction, industrial, motor };

const cardNames: Record<SectorKey, Record<string, string[]>> = {
  agricultural: agriculturalCardNames,
  construction: constructionCardNames,
  industrial: industrialCardNames,
  motor: motorCardNames,
};

// Public families can still be offered in Basic, including when the detailed catalogue is off.
// Keep their broad labels. A search match must never imply a more specific price band.
const publicAliases: Record<SectorKey, Record<string, readonly string[]>> = {
  agricultural: {
    tractors: ['trekker', 'plaastrekker', 'boordtrekker', 'wingerdtrekker', 'orchard tractor', 'vineyard tractor', 'compact tractor', 'small tractor', 'large tractor', 'articulated tractor'],
    combines: ['combine harvester', 'stroper', 'graanstroper'],
    forage_harvesters: ['voerstroper', 'kuilvoerkerwer', 'silage chopper'],
    self_propelled_sprayers: ['selfloopspuit', 'selfaangedrewe spuit'],
    balers: ['baalmasjien', 'hooibaler', 'rondebaler', 'blokbaler', 'round baler', 'square baler'],
    planters: ['mielieplanter', 'ryplanter', 'maize planter'],
    mowers: ['grassnyer', 'hooisnyer', 'tolsnyer'],
    seed_drills: ['saadboor', 'saaimasjien', 'seeder'],
    fertilizer_spreaders: ['kunsmisstrooier', 'fertiliser spreader'],
    tillage_implements: ['ghrop', 'grop', 'tine tiller', 'cultivator', 'tandbewerker', 'plough', 'ploeg', 'harrow', 'ripper'],
    trailers: ['sleepwa', 'plaaswa'],
    telehandlers: ['telescopic handler', 'teleskopiese laaier'],
  },
  construction: {
    excavators: ['graafmasjien', 'digger'],
    tlbs_backhoes: ['trekkerlaaigraaf', 'tractor loader backhoe'],
    wheel_loaders: ['voorlaaier', 'front end loader', 'FEL'],
    skid_steers: ['skid loader', 'bobcat'],
    graders: ['padskraper', 'motor grader'],
    rollers_compactors: ['padroller', 'verdigter'],
    dumpers: ['stortingstrok', 'dump truck'],
    telehandlers: ['telescopic handler', 'teleskopiese laaier'],
  },
  industrial: {
    forklifts: ['vurkhyser', 'fork truck'],
    generators: ['kragopwekker', 'genset'],
    compressors: ['kompressor', 'lugkompressor'],
    warehouse_equipment: ['pallet jack', 'reach truck', 'pakhuis'],
    industrial_pumps: ['pomp', 'water pump'],
    lighting_towers: ['ligtoring', 'light tower'],
  },
  motor: {
    cars_suvs: ['motorvoertuig', 'motorcar', 'sedan', 'hatchback', 'luikrug'],
    bakkies_ldvs: ['pickup', 'dubbelkajuit', 'enkelkajuit', 'single cab', 'double cab'],
    light_commercial_vehicles: ['LCV', 'panel van', 'paneelwa'],
    trucks: ['vragmotor', 'trok', 'lorrie', 'lorry'],
    trailers: ['sleepwa', 'treiler'],
    buses: ['busse', 'minibus', 'coach'],
    boats: ['boot', 'bote', 'motorboot', 'ski boat', 'speedboat'],
  },
};

type Family = {
  sectorKey: SectorKey;
  familyKey: string;
  familyLabel: string;
  managedOption?: boolean;
  basicCatalogue?: unknown;
};

export function withBasicTypeNames<T extends Family>(family: T) {
  const { sectorKey, familyKey, familyLabel } = family;
  const names = family.basicCatalogue ? catalogue[sectorKey] : publicAliases[sectorKey];
  const entry = Object.hasOwn(names, familyKey) ? names[familyKey] : undefined;
  // An explicit admin name takes precedence. Never rewrite the underlying catalogue,
  // option ID, profile or family label used for condition, extras and saved estimates.
  const label = family.basicCatalogue && !family.managedOption && entry ? entry[0] : familyLabel;
  const aliases = new Set([familyLabel, ...(entry ?? [])]);
  aliases.delete(label);
  if (!familyKey.startsWith('custom_')) aliases.add(familyKey);
  const displayAliases = family.basicCatalogue && entry && !family.managedOption
    ? cardNames[sectorKey][familyKey] ?? []
    : [];
  return { ...family, basicType: { label, aliases: [...aliases], displayAliases } };
}

// Index both the picker and stored family names. Aliases never alter the saved type.
export function discoveryTypeNames() {
  const entries: [string, readonly string[]][] = [];
  for (const sector of Object.keys(catalogue) as SectorKey[]) {
    for (const [key, names] of Object.entries(catalogue[sector])) {
      entries.push([key, names]);
    }
    for (const [key, aliases] of Object.entries(publicAliases[sector])) {
      entries.push([key, [key.replaceAll('_', ' '), ...aliases]]);
    }
  }
  return entries;
}
