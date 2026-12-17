import type { MaintenanceCatalogue, MaintenanceFamily, MaintenanceItem } from './maintenance-catalogue';
import { withBasicTypeNames } from './basic-type-names.ts';
import type { SectorKey } from './equipment-types';

export function maintenanceType(f: MaintenanceFamily) {
  const sectorKey = f.sector as SectorKey;
  if (!['agricultural','industrial','construction','motor'].includes(sectorKey))
    return { label: f.label, aliases: [f.familyKey] };
  return withBasicTypeNames({
    sectorKey, familyKey: f.familyKey, familyLabel: f.label, basicCatalogue: f.source === 'basic',
  }).basicType;
}

function component(id: string): MaintenanceItem {
  const words = id.replaceAll('_', ' ').replace(/\b(pto|gnss|uv|lpg)\b/g, s => s.toUpperCase());
  const label = words[0].toUpperCase() + words.slice(1);
  return { id, label, checkLabel: label, serviceLabel: label, description: '' };
}
// Work labels describe the service area without claiming a replacement took place.
const serviceLabels: Record<string,string> = {
  grease_points: 'Lubricate grease points',
  calibration: 'Calibration check and adjustment',
  cleaning_and_hygiene: 'Clean and sanitise contact surfaces',
  battery: 'Battery and terminal service',
  tyres: 'Tyre pressure and tread checks',
  wheel_bearings: 'Wheel bearing service',
  wheel_nuts: 'Wheel nut torque check',
  hitch_and_safety_chains: 'Coupling and safety chain service',
  drive_chains: 'Drive chain lubrication and tension',
  chain_or_belt_drive: 'Final drive tension and wear',
  gearbox_oil: 'Gearbox oil service',
  sweeps: 'Sweep wear and mounting bolts',
  points_and_tines: 'Point and tine wear',
  nozzles: 'Nozzle cleaning and spray pattern',
  strainers_and_filters: 'Strainer and filter service',
  air_filter: 'Air filter service',
  egg_trays: 'Egg tray cleaning',
  humidity_sensor: 'Humidity sensor accuracy check',
  temperature_sensor: 'Temperature sensor accuracy check',
  propeller_where_fitted: 'Propeller and hub service where fitted',
  anodes_where_fitted: 'Anode wear check where fitted',
  fifth_wheel: 'Fifth wheel lubrication and locking mechanism',
  electrical_cables: 'Cable and connector condition',
  blades: 'Blade wear and fasteners',
  mast_and_lift_chains: 'Mast and lift chain service',
  pressure_gauge: 'Pressure gauge accuracy check',
};
const split = (s: string) => s.split(' ').filter(Boolean);

// Derive defaults only. The admin editor and saved catalogues use ordinary, independent profiles.
// Inherit common component IDs so per-asset overrides and historical entries remain meaningful.
export function buildMaintenanceDefaults(seed: MaintenanceCatalogue) {
  const profiles = new Map(seed.profiles.map(p => [p.key, p]));
  const assignments = new Map<string,string>();
  const engine = 'engine_oil oil_filter fuel_filters air_filter coolant battery';
  const tow = 'drawbar tyres wheel_bearings brakes_where_fitted lights_and_reflectors';
  function variant(key: string, families: string, base: string, add: string, omit = '') {
    const parent = profiles.get(base);
    if (base && !parent) throw Error('Unknown parent ' + base);
    const excluded = new Set(split(omit));
    const items = new Map(parent?.items.filter(i => !excluded.has(i.id)).map(i => [i.id, { ...i }]));
    for (const id of split(add)) if (!items.has(id)) items.set(id, component(id));
    profiles.set(key, { key, label: profiles.get(key)?.label ?? component(key).label, items: [...items.values()] });
    for (const family of split(families)) {
      if (assignments.has(family)) throw Error('Duplicate maintenance assignment ' + family);
      assignments.set(family, key);
    }
  }
  // Farm equipment
  for (const key of ['tractors','articulated_tractor'])
    variant(key, '', key, 'transmission_oil front_axle_oil linkage_pins_and_bushes fluid_leaks');
  variant('tine_cultivators','field_cultivator cultivators inter_row_cultivator','tillage','sweeps tine_clamps springs_where_fitted');
  variant('tine_harrows','tine_harrow tine_harrows','','tines tine_clamps frame_and_welds hitch folding_pins fasteners');
  variant('rippers','ripper_subsoiler subsoilers_rippers','tillage','shanks wear_plates');
  variant('stone_pickers','rock_picker','','pickup_tines conveyor_chains hopper bearings guards hydraulic_hoses hitch tyres');
  variant('aerators','pasture_aerator','','spikes_or_tines bearings roller frame_and_welds hitch fasteners');
  variant('rotary_hoes','rotary_hoes','','rotor_or_spider_wheels bearings frame_and_welds hitch fasteners');
  variant('transplanter','transplanters','transplanter','');
  variant('auger_diggers','tractor_post_hole_digger post_hole_diggers earth_auger_attachment augers_diggers','','auger_flights cutting_teeth pilot_bit drive_unit mounting_points pins_and_bushes guards');
  variant('grain_combines','small_combine_harvester medium_combine_harvester large_combine_harvester combines','harvesting_engine','concave sieves grain_elevator unloading_auger brakes tyres_or_tracks steering');
  variant('forage_harvesters','self_propelled_forage_harvester forage_harvesters','harvesting_engine','cutterhead_knives shear_bar discharge_spout brakes tyres steering');
  variant('root_lifters','potato_digger onion_lifter groundnut_digger bean_puller','','lifting_shares depth_wheels_where_fitted mounting_points frame_and_welds fasteners shaker_web_where_fitted');
  variant('maize_heads','maize_header maize_headers','headers','deck_plates snapping_rolls gathering_chains','knives_and_cutting_sections guards_and_hold_downs reel_or_gathering_chains');
  variant('pickup_heads','combine_pickup_header forage_pickup_header pick_up_headers','headers','pickup_tines pickup_belts','knives_and_cutting_sections guards_and_hold_downs reel_or_gathering_chains');
  variant('hay_baling_engine','','hay_baling_engine','tyres steering brakes cutterbar','pto_guards');
  variant('round_balers','round_baler round_balers','baler','pickup_tines belts_or_chain_slats net_or_twine_unit','knotters_or_net_wrap_mechanism');
  variant('square_balers','small_square_baler large_square_baler small_square_balers large_square_balers','baler','knotters needles plunger twine_guides','knotters_or_net_wrap_mechanism twine_or_net_routing rollers');
  for (const mount of ['mounted','trailed']) {
    const base = 'crop_application_' + mount;
    variant('airblast_' + mount, mount + '_orchard_sprayer',base,'fan_and_guard air_deflectors gearbox_oil','boom_or_fan');
    variant('boom_' + mount, mount + '_boom_sprayer',base,'boom_sections breakaway_joints section_valves','boom_or_fan');
    variant('blower_' + mount, mount + '_orchard_blower','orchard_maintenance_' + mount,'fan_and_guard air_ducts','cutting_or_sweeping_parts');
    variant('sweeper_' + mount, mount + '_orchard_sweeper','orchard_maintenance_' + mount,'brushes_or_fingers height_rollers','cutting_or_sweeping_parts');
  }
  variant('crop_application_engine','','crop_application_engine','tyres brakes steering hydraulic_hoses');
  variant('orchard_pruners','orchard_pruner','','cutting_blades blade_mounts drive_unit guards hydraulic_hoses_where_fitted mounting_points');
  variant('orchard_weeders','orchard_weeder','','working_tools mounting_points frame_and_welds hydraulic_hoses_where_fitted guards fasteners');
  variant('grain_bags','grain_bagger grain_bag_extractor grain_baggers grain_extractors','grain_postharvest','bag_guides tyres hitch','screens drive_motor');
  variant('airblast','mist_blowers_airblast_sprayers','crop_application','fan_and_guard air_deflectors','boom_or_fan');
  variant('spreader_mounted','','spreader_mounted','agitator vanes','conveyor drive_chains');
  variant('flail_mowers','flail_mulcher flail_mulchers','orchard_maintenance','flails rotor rear_roller guards','cutting_or_sweeping_parts');
  variant('slashers','slasher slashers crop_haulm_topper','','blades blade_bolts rotor gearbox_oil guards mounting_points drive_shaft');
  variant('chippers','pto_wood_chipper wood_chippers','','chipper_knives anvil feed_rollers_where_fitted discharge_chute bearings guards emergency_stops drive_belts_where_fitted');
  variant('powered_chippers','engine_wood_chipper','chippers',engine + ' exhaust');
  variant('orchard_lifts','orchard_platform','access','frame_and_welds tyres');
  variant('handling_ramps','livestock_loading_ramp','livestock','side_rails','restraints safety_guards');
  variant('livestock_feeders','livestock_self_feeder','','hopper feed_trough metering_gate weather_cover frame_and_welds fasteners cleaning');
  variant('incubators','egg_incubator','','temperature_sensor humidity_sensor egg_trays turning_mechanism_where_fitted fan_where_fitted heater vents electrical_cables cleaning_and_hygiene');
  variant('milking','portable_milking_machine','','teat_cup_liners pulsator vacuum_pump vacuum_gauge milk_hoses seals cleaning_and_hygiene');
  variant('calf_feeders','automatic_calf_feeder','','teats mixing_bowl dosing_pump hoses temperature_controls sensors cleaning_and_hygiene');
  variant('milk_tanks','milk_cooling_tank','refrigeration','agitator outlet_valve lid_seals cleaning_and_hygiene','door_seals cleaning');
  variant('ice_machines','cube_ice_machine flake_ice_machine','refrigeration','water_filter water_inlet_valve ice_bin','door_seals');
  variant('mill','hammer_mill hammer_mills','','hammers screens rotor bearings drive_belts guards fasteners cleaning');
  variant('roller_mill','feed_roller_mill','mill','rollers roller_gap_adjuster','hammers screens rotor');
  variant('pellet_mill','feed_pellet_mill pelletizers','mill','die rollers feed_screw','hammers screens rotor');
  variant('mixers','stationary_feed_mixer feed_mixers','','mixing_auger_or_paddles liners bearings gearbox discharge_gate guards cleaning');
  variant('mixer_wagon','feed_mixer_wagon','mixers',tow + ' hydraulic_hoses pto_guards');
  variant('feed_wagons','feedout_wagon self_loading_forage_wagon feedout_wagons forage_wagons','feeding',tow + ' hydraulic_hoses');
  variant('bale_unrollers','bale_unroller bale_unrollers','','bale_supports drive_mechanism pins_and_bushes mounting_points hydraulic_hoses_where_fitted guards');
  variant('auger_conveyors','grain_auger industrial_screw_conveyor','','auger_flights tube_or_trough bearings drive_mechanism guards mountings cleaning');
  variant('grain_conveyors','grain_conveyor','conveyors','');
  variant('grain_dryers','grain_dryer','','fan heat_source temperature_controls moisture_sensor_where_fitted air_screens grain_discharge guards cleaning');
  variant('crop_washers','crop_washer','','wash_tank spray_nozzles water_pump strainers hoses brushes_or_drum guards cleaning');
  variant('reel_irrigation','hose_reel_irrigator cable_drawn_irrigator irrigation_reels','','drum hose_or_cable rewind_drive sprinkler seals pressure_gauge tyres hitch guards');
  variant('spray_races','livestock_spray_race','','spray_nozzles pump filters hoses tank valves frame_and_welds drainage');
  variant('grain_carts','grain_cart grain_carts seed_fertiliser_tender','transport','discharge_auger_or_conveyor guards drive_mechanism');
  variant('farm_tanks','slurry_tankers water_bowsers diesel_bowsers','transport','tank_mountings valves delivery_hoses leaks','load_restraints');

  // Construction and handling
  variant('excavators','mini_excavator tracked_excavator wheeled_excavator long_reach_excavator high_reach_demolition_excavator excavators','earthmoving','slew_ring bucket_linkage boom_and_stick travel_motors');
  variant('graders','motor_grader graders','earthmoving','circle_drive mouldboard cutting_edges steering brakes','working_edges');
  variant('dozer','bulldozer','earthmoving','tracks blade_edges rollers sprockets','working_edges undercarriage_or_tyres');
  variant('backhoes','backhoe_loader tlbs_backhoes','earthmoving','stabilisers loader_arms backhoe_linkage brakes steering tyres','undercarriage_or_tyres');
  variant('water_cart','off_road_water_tanker','hauling','tank_mountings water_pump spray_bar valves hoses','tipping_hydraulics body_and_tailgate');
  variant('towed_rollers','towed_impact_roller towed_grid_roller','','drawbar frame_and_welds roller_surface axle bearings fasteners grease_points');
  variant('rammers','compaction_rammer','','rammer_shoe bellows spring_assembly fasteners handles controls drive_unit');
  variant('plates','forward_plate_compactor reversible_plate_compactor','compaction','base_plate vibration_mounts','scrapers compaction_surface');
  variant('road_rollers','tandem_road_roller smooth_drum_soil_roller padfoot_soil_roller combination_road_roller','compaction',engine + ' steering brakes hydraulic_hoses drum_mounts');
  variant('tyre_rollers','pneumatic_tyre_roller','road_rollers','tyres wheel_nuts','drum_mounts vibration_mechanism drive_belts compaction_surface');
  variant('pavers','tracked_asphalt_paver wheeled_asphalt_paver','roads',engine + ' screed augers hopper tyres_or_tracks brakes');
  variant('road_mills','road_milling_machine road_recycler_stabiliser','roads',engine + ' rotor cutting_picks spray_nozzles tyres_or_tracks brakes','working_tools feed_mechanism conveyors');
  variant('soil_stabiliser','tractor_soil_stabiliser','','rotor cutting_picks drive_gearbox bearings pto_guards mounting_points guards');
  variant('bitumen','portable_bitumen_sprayer','','tank pump spray_bar_or_lance spray_nozzles valves hoses filters controls');
  variant('bitumen_trailer','trailed_bitumen_sprayer','bitumen',tow);
  variant('drum_mixers','portable_concrete_mixer skip_fed_concrete_mixer tractor_concrete_mixer','','mixing_drum mixing_blades drive_mechanism bearings tipping_mechanism guards frame_and_welds cleaning');
  variant('tow_mixers','towable_concrete_mixer','drum_mixers',tow);
  variant('loader_mixers','self_loading_concrete_mixer','drum_mixers',engine + ' loader_arms hydraulic_hoses tyres steering brakes');
  variant('concrete_pumps','stationary_concrete_pump grout_pump shotcrete_machine','concrete','hopper pumping_element couplings','mixing_drum_or_hopper mixing_blades');
  variant('tow_pumps','trailer_concrete_pump','concrete_pumps',tow);
  variant('boom_pumps','truck_concrete_boom_pump','concrete_pumps',engine + ' boom outriggers tyres brakes steering');
  variant('placing_boom','concrete_placing_boom','','boom_and_welds pins_and_bushes delivery_lines couplings hydraulic_hoses controls mountings');
  variant('pokers','concrete_poker_vibrator','','vibrator_head shaft_or_cable seals couplings drive_unit controls cleaning');
  variant('floats','walk_behind_power_float ride_on_power_float','finishing','blades pitch_adjuster gearbox','blades_or_screed vibration_mechanism');
  variant('trenchers','walk_behind_trencher ride_on_trencher pipeline_trencher','trenching','sprockets boom','drill_tooling');
  variant('drilling','directional_drilling_rig piling_drill_rig anchor_drilling_rig','trenching','rotary_head mast','teeth_and_cutting_chain');
  variant('pile_drivers','solar_pile_driver pile_driving_rig','trenching','hammer guides mast','teeth_and_cutting_chain drill_tooling');
  variant('tower_cranes','tower_crane luffing_tower_crane self_erecting_tower_crane','cranes','mast_connections hoist_motor electrical_cables','outriggers hydraulic_hoses');
  variant('crawler_cranes','lattice_crawler_crane telescopic_crawler_crane','cranes',engine + ' tracks rollers','outriggers');
  variant('mobile_cranes','all_terrain_crane rough_terrain_crane truck_crane city_crane carry_deck_crane','cranes',engine + ' tyres steering');
  variant('scissors','slab_scissor_lift rough_terrain_scissor_lift','access','scissor_arms tyres brakes');
  variant('trailer_lifts','trailer_boom_lift','access',tow);
  variant('material_hoist','ladder_material_hoist','','guide_rails carriage winch_and_cable mounting_points brakes limit_switches controls');
  variant('suspended_platform','suspended_work_platform','access','suspension_ropes hoists brakes anchors','stabilisers hydraulic_hoses pins_and_bushes');
  variant('buckets','excavator_bucket loader_bucket','','wear_edges teeth_where_fitted mounting_points pins_and_bushes frame_and_welds');
  variant('fork_attachments','loader_pallet_forks','','fork_tines locking_pins carriage mounting_points frame_and_welds');
  variant('breaker','hydraulic_breaker_attachment','','tool_and_retainer bushings seals mounting_points hydraulic_hoses couplers grease_points');
  variant('ripper_attachment','excavator_ripper','','shank tooth mounting_points pins_and_bushes frame_and_welds');
  variant('loader_arms','tractor_front_loader tractor_front_end_loaders bale_handler bale_handlers','attachments','lift_arms cylinders locking_pins','working_tools wear_edges');
  variant('screens','mobile_screen mobile_trommel','crushing','screen_media support_rollers_or_mounts','wear_liners screens');
  variant('jaw_crushers','mobile_jaw_crusher','crushing','jaw_plates toggle_plate','screens');
  variant('cone_crushers','mobile_cone_crusher','crushing','mantle concave lubrication','screens');
  variant('impact_crushers','mobile_impact_crusher','crushing','blow_bars rotor','screens');
  variant('core_drills','core_drill_rig handheld_core_drill','cutting','core_bit spindle','blade_or_cutting_wire drive_belts');
  variant('petrol_breakers','petrol_breaker','demolition','spark_plug air_filter fuel_lines','hoses_or_electrical_cable');
  variant('survey_optical','dumpy_level theodolite','','lenses_and_optics levelling_screws tripod_and_mounting bubble_level calibration carry_case');
  variant('satellite_rover','survey_gnss_rover','survey','antenna pole_and_clamp connectors','lenses_and_optics tripod_and_mounting');
  variant('pallet_jacks','manual_pallet_jack','','forks load_rollers steering_wheels pump hydraulic_seals release_valve tiller bearings');
  variant('fixed_tables','fixed_lift_table','warehouse','anchors safety_stops','wheels_and_rollers');
  variant('tow_tractors','warehouse_tow_tractor','','hitch drive_unit brakes tyres steering controls battery_and_connections');
  variant('gas_forklifts','gas_counterbalance_forklift','forklifts','engine_oil oil_filter air_filter spark_plugs fuel_hoses regulator coolant');
  variant('container_handlers','container_reach_stacker','forklifts',engine + ' boom_wear_pads spreader twist_locks load_indicators','forks_and_carriage mast_and_lift_chains rollers');
  variant('manual_hoists','lever_hoist manual_chain_block','','hooks_and_latches load_chain sprockets brakes housing fasteners');
  variant('engine_lifts','engine_crane','','hook_and_latch boom hydraulic_cylinder pump pins_and_bushes castors frame_and_welds');
  variant('gravity_conveyors','gravity_roller_conveyor','','rollers bearings axles frame_and_welds fasteners end_stops');
  variant('bucket_elevators','industrial_bucket_elevator','conveyors','buckets belt_or_chain pulleys_or_sprockets','belt_or_rollers');

  // Stationary plant and workshop equipment
  variant('vacuum_packers','chamber_vacuum_packer external_vacuum_sealer','','sealing_bar lid_gasket vacuum_pump filters controls electrical_cables cleaning');
  variant('fillers','liquid_filling_machine pouch_filling_machine cup_filling_sealing_machine tube_filling_sealing_machine','packaging','filling_nozzles dosing_unit product_hoses');
  variant('wrappers','orbital_wrapper robot_pallet_wrapper rotary_arm_pallet_wrapper turntable_pallet_wrapper','packaging','film_carriage stretch_rollers emergency_stops','seals_or_cutting_parts');
  variant('generator_trailers','trailer_generator','generators',tow);
  variant('oil_free','oil_free_air_compressor','compressed_air','air_end','oil_and_separator_where_applicable');
  variant('air_dryers','desiccant_air_dryer refrigerated_air_dryer','','filters condensate_drains heat_exchanger_or_desiccant valves pressure_controls pipework leaks');
  variant('gas_separation','nitrogen_generator oxygen_generator','','inlet_filters separation_unit valves pressure_controls purity_sensor pipework leaks');
  variant('portable_compressors','towable_jobsite_air_compressor','compressed_air',tow + ' engine_service_where_fitted');
  variant('hydraulic_units','hydraulic_power_pack','','hydraulic_oil filters reservoir pump motor valves hydraulic_hoses couplings leaks');
  variant('diaphragm_pumps','diaphragm_transfer_pump','','diaphragms valve_seats check_valves seals couplings hoses mountings leaks');
  variant('hose_pumps','hose_pump','','pump_hose rollers_or_shoes bearings gearbox drive_motor couplings leaks');
  variant('submersibles','borehole_pump sewage_pump submersible_drainage_pump','','impeller seals intake electrical_cables motor discharge_connection float_switch_where_fitted');
  variant('vacuums','industrial_vacuum_cleaner commercial_vacuum_cleaner','','filters collection_bag_or_bin suction_hoses seals motor electrical_cables wheels cleaning');
  variant('washers','cold_water_pressure_washer hot_water_pressure_washer','','pump seals pressure_hose lance trigger nozzles inlet_filter controls leaks');
  variant('sweepers','ride_on_sweeper walk_behind_sweeper','cleaning','hopper dust_skirts','squeegee tank_seals pump suction_hoses');
  variant('polishers','floor_polisher','','pad_holder brushes_or_pads drive_motor handles controls electrical_cables');
  variant('blasters','dry_ice_blaster','','hopper feed_mechanism air_hoses nozzle couplings controls seals');
  variant('steam_cleaners','steam_cleaner','','heater water_tank valves seals pressure_hose nozzle safety_controls electrical_cables');
  variant('boilers','steam_boiler hot_water_boiler thermal_oil_heater','heating_cooling','pressure_gauge relief_valve heating_unit','fans');
  variant('forming','pipe_bending_machine plate_roller power_press press_brake section_roller sheet_metal_folder ironworker','metalworking','dies_or_rolls drive_system','spindle cutting_tools coolant_system tool_holders');
  variant('shears','sheet_metal_guillotine','forming','blades hold_downs back_gauge','dies_or_rolls');
  variant('laser_cutting','metal_sheet_laser_cutter tube_laser_cutter','metalworking','optics nozzle fume_extraction','spindle cutting_tools tool_holders');
  variant('waterjet','waterjet_cutter','metalworking','orifice mixing_tube pump seals pressure_lines','spindle cutting_tools tool_holders coolant_system');
  variant('edm','sinker_edm wire_edm','metalworking','electrode_or_wire dielectric_filters','spindle cutting_tools tool_holders coolant_system');
  variant('grinders','bench_grinder surface_grinder cylindrical_grinder','metalworking','grinding_wheels flanges','cutting_tools guides_and_slides tool_holders coolant_system');
  variant('stick_welders','stick_welder','','leads_and_connectors electrode_holder return_clamp cooling_vents controls electrical_cables');
  variant('spot_welders','resistance_spot_welder','stick_welders','electrode_tips arms cooling_system','electrode_holder');
  variant('tig','tig_welder','welding','tungsten_electrodes cups','wire_feed_where_fitted');
  variant('plasma','handheld_plasma_cutter cnc_plasma_table','welding','nozzle electrode air_filter','wire_feed_where_fitted');
  variant('sanders','wood_belt_disc_sander wide_belt_sander wood_drum_sander wood_edge_sander','woodworking','abrasives rollers','blades_or_cutting_tools feed_rollers tool_mounting');
  variant('panel_press','wood_panel_press','','platens pressure_system frame_and_welds controls guards emergency_stops');
  variant('wheel_balancers','car_wheel_balancer truck_wheel_balancer','','shaft cones clamps sensors display guards calibration electrical_cables');
  variant('tyre_changers','car_tyre_changer truck_tyre_changer','vehicle_workshop','bead_breaker jaws mounting_head','calibration working_tools');
  variant('parts_washers','parts_washer','','tank filter pump hoses lid seals cleaning');
  variant('hand_fillers','manual_sausage_filler','','cylinder piston_seal filling_tubes gears handle mounting_points cleaning_and_hygiene');
  variant('bread_slicers','bread_slicer','bakery','blades blade_guides crumb_tray');
  variant('dough_mixers','spiral_dough_mixer planetary_food_mixer','bakery','bowl mixing_tools safety_interlocks');
  variant('fabric_cutters','fabric_cutting_machine','textiles','blades tool_mounting','needles_and_cutters thread_guides');
  variant('ironing','garment_press flatwork_ironer vacuum_ironing_table','laundry','working_surface covers safety_controls','drum_or_working_surface door_interlocks');
  variant('paper_cutters','digital_cutting_table powered_paper_guillotine vinyl_cutter','printing','blades blade_holders','print_heads_or_rollers');
  variant('heat_press','transfer_heat_press','','heated_platen pressure_mechanism temperature_controls timer electrical_cables guards');
  variant('floor_scrapers','walk_behind_floor_scraper ride_on_floor_scraper','surface','scraper_blade blade_holder wheels','grinding_or_scraping_tools dust_extraction');
  variant('shot_blasters','floor_shot_blaster','surface','blast_wheel liners shot_separator','grinding_or_scraping_tools tool_mounting');
  variant('aircon_service','vehicle_aircon_service_machine','','service_hoses couplers filter_drier vacuum_pump weighing_scales pressure_gauges electrical_cables calibration');
  variant('clothes_dryer','commercial_tumble_dryer','laundry','lint_screen exhaust_duct','hoses filters');
  variant('food_slicers','deli_slicer meat_bandsaw','food','blade blade_guides_or_carriage','blades_or_mixing_tools');
  variant('brine_injectors','brine_injector','food','needles pump filters hoses','blades_or_mixing_tools');
  variant('smoking_chambers','meat_smoking_chamber','oven','smoke_generator exhaust_duct racks');
  variant('recycling_cutters','industrial_waste_shredder plastic_granulator plastic_pulveriser','recycling','cutters rotor screens_where_fitted','blades_or_press_plate hydraulics');

  // Road vehicles, trailers and marine equipment
  variant('quad_drive','utility_quad sport_quad youth_quad quadbikes','off_road_recreation','drive_chain_or_shafts','chain_or_belt_drive drive_shafts');
  variant('boats','boats','','hull_and_transom steering_where_fitted controls battery_where_fitted navigation_lights_where_fitted bilge_pump_where_fitted fuel_hoses_where_fitted propeller_where_fitted drive_oil_where_fitted cooling_water_intake_where_fitted anodes_where_fitted engine_service_where_fitted');
  variant('prime_movers','truck_tractor','road_freight','fifth_wheel air_lines trailer_electrical_socket','body_and_tailgate load_restraints');
  variant('chassis','truck_chassis_cab','road_freight','chassis_mountings','body_and_tailgate load_restraints');
  variant('tippers','tipper_truck','road_freight','hydraulic_hoses hoist_cylinder hinge_pins');
  variant('delivery_cranes','crane_delivery_truck','road_freight','outriggers boom hydraulic_hoses hook_and_latch');
  variant('sweepers_road','truck_street_sweeper compact_street_sweeper','municipal_vehicles','brushes suction_hoses hopper water_sprays');
  variant('jetting','jetting_truck combination_jet_vac_truck','municipal_vehicles','pressure_pump hose_reel nozzles tank_mountings');
  variant('concrete_trucks','concrete_mixer_truck','road_work_vehicles','mixing_drum support_rollers discharge_chute gearbox','body_equipment');
  variant('aerial_trucks','truck_aerial_platform','road_work_vehicles','platform_and_gates boom outriggers emergency_lowering','body_equipment');
  variant('boat_trailers','boat_trailer','light_trailers','winch_and_strap bunks_or_rollers bow_stop','hydraulic_hoses');
  variant('cable_trailers','cable_drum_trailer','service_trailers','spindle retaining_pins drum_supports','doors_and_seals body_equipment');
  variant('converter_dollies','converter_dolly','freight_trailers','fifth_wheel air_lines','kingpin_or_coupling landing_legs hydraulic_hoses load_restraints');
  variant('auger_trailers','auger_bulk_trailer','bulk_trailers','auger_flights drive_unit guards','tailgate');
  variant('container_trailers','skeletal_container_trailer container_sidelifter_trailer','freight_trailers','twist_locks');
  variant('light_trailers','','light_trailers','','hydraulic_hoses');
  variant('side_by_side','utility_side_by_side sport_side_by_side youth_side_by_side side_by_sides','off_road_recreation','seat_belts roll_cage','chain_or_belt_drive');

  const assigned = new Set(seed.families.map(f => f.familyKey));
  for (const key of assignments.keys()) {
    if (!assigned.has(key)) throw Error('Unknown maintenance family ' + key);
  }
  for (const profile of profiles.values()) {
    for (const item of profile.items) {
      if (serviceLabels[item.id]) item.serviceLabel = serviceLabels[item.id];
    }
  }
  const families = seed.families.map(f => ({
    ...f, label: maintenanceType(f).label, profileKey: assignments.get(f.familyKey) ?? f.profileKey,
  }));
  return { ...seed, profiles: [...profiles.values()], families };
}
