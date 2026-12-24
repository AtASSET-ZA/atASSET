import type { SectorKey } from './equipment-types';

// Public brand links often refer to broader groups than the Basic price bands.
// Match within the sector only. An exact family key also works without a rule.
const groups: Record<SectorKey, Record<string, RegExp>> = {
  agricultural: {
    tractors: /^(compact|small_field|big_field|articulated|orchard_vineyard)_tractor$/,
    combines: /_combine_harvester$/,
    forage_harvesters: /_forage_harvester$/,
    self_propelled_sprayers: /^self_propelled_sprayer$/,
    balers: /^(round_baler|small_square_baler|large_square_baler|baler_wrapper)$/,
    planters: /_planter$/,
    mowers: /_(hay_mower|mower_conditioner)$/,
    seed_drills: /_seed_drill$/,
    fertilizer_spreaders: /_fertiliser_spreader$/,
    tillage_implements: /^(plough|chisel_plough|ripper_subsoiler|field_cultivator|inter_row_cultivator|disc_harrow|tine_harrow|power_harrow|rotary_tiller|land_roller)$/,
    trailers: /_trailer$/,
  },
  construction: {
    excavators: /_excavator$/,
    tlbs_backhoes: /^backhoe_loader$/,
    wheel_loaders: /^(compact_)?wheel_loader$/,
    skid_steers: /^skid_steer_loader$/,
    graders: /^motor_grader$/,
    rollers_compactors: /(_roller|_plate_compactor|^compaction_rammer)$/,
    dumpers: /(_dump_truck|_dumper|_dump_carrier)$/,
    telehandlers: /_telehandler$/,
  },
  industrial: {
    forklifts: /_forklift$/,
    generators: /^(container_generator|diesel_generator_set|gas_generator_set|inverter_generator|portable_diesel_generator|portable_petrol_generator|trailer_generator)$/,
    compressors: /_air_compressor$/,
    warehouse_equipment: /(_pallet_(truck|stacker|jack)|_lift_table|^order_picker|^reach_truck|^turret_truck|^warehouse_tow_tractor|^pallet_inverter)$/,
    industrial_pumps: /(_pump|_pump_set)$/,
    lighting_towers: /_lighting_tower$/,
  },
  motor: {
    bakkies_ldvs: /_cab_bakkie$/,
    cars_suvs: /^(hatchback|sedan_fastback|coupe|convertible|station_wagon|suv_crossover|mpv_people_carrier)$/,
    light_commercial_vehicles: /^(compact_panel_van|panel_van|crew_van|refrigerated_van)$/,
    trucks: /(_truck|^truck_tractor|^truck_chassis_cab|^truck_street_sweeper|^truck_aerial_platform)$/,
    trailers: /_trailer$/,
    buses: /(bus|coach)$/,
    motorcycles: /(_motorcycle|^scooter)$/,
    quadbikes: /_quad$/,
    side_by_sides: /_side_by_side$/,
  },
};

export type BrandLink = { sector: SectorKey; family: string; name: string };

export function basicBrandLookup(links: BrandLink[]) {
  const index = new Map<string, Set<string>>();
  for (const { sector, family, name } of links) {
    const key = sector + '/' + family;
    if (!index.has(key)) index.set(key, new Set());
    index.get(key)!.add(name);
  }
  return (sector: SectorKey, family: string) => {
    const names = new Set(index.get(sector + '/' + family));
    for (const [group, pattern] of Object.entries(groups[sector])) {
      if (!pattern.test(family)) continue;
      for (const name of index.get(sector + '/' + group) ?? []) names.add(name);
    }
    return [...names];
  };
}

export function matchesBasicGroup(sector: SectorKey, group: string, family: string) {
  return group === family || (Object.hasOwn(groups[sector], group) && groups[sector][group].test(family));
}
