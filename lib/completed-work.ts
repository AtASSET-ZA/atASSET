import { checklistOptions, buildMaintenanceWorkSnapshot, type MaintenanceChecklist, type MaintenanceWorkSnapshot } from './maintenance-catalogue';
import { maintenanceCatalogueSeed } from './maintenance-catalogue-seed';

type Mode = 'serviced' | 'checked';
type Choice = { id:string; label:string; description:string };
const defaults = new Map(maintenanceCatalogueSeed.profiles.map(p=>[p.key,new Map(p.items.map(i=>[i.id,i]))]));

// Only offer actions for components present on this asset. The first action retains
// the original ID. A second action needs a distinct history ID but shares its parts.
const service:Record<string,string[]> = {
  engine_oil:['Engine oil changed','Engine oil topped up'],
  oil_filter:['Oil filter replaced'],
  fuel_filters:['Fuel filters replaced'],
  air_filter:['Air filter cleaned','Air filter replaced'],
  cabin_filter:['Cabin filter replaced'],
  fanbelts:['Fan belt replaced','Fan belt adjusted'],
  coolant:['Coolant replaced','Coolant topped up'],
  cooling_system:['Cooling system flushed','Coolant topped up'],
  hydraulic_oil_and_filters:['Hydraulic oil changed','Hydraulic filters replaced','Hydraulic oil topped up'],
  hydraulic_hoses:['Hydraulic hoses replaced','Hydraulic hoses repaired'],
  hydraulic_hoses_and_seals:['Hydraulic hoses replaced','Hydraulic seals replaced'],
  brakes:['Brakes adjusted','Brakes repaired'],
  battery:['Battery replaced','Battery terminals cleaned'],
  battery_and_charger:['Battery replaced','Charger repaired','Battery terminals cleaned'],
  battery_and_connections:['Battery replaced','Battery connections cleaned'],
  tyres:['Tyres replaced','Tyre pressure adjusted'],
  tyres_or_tracks:['Tyres replaced','Tracks replaced','Tyre pressure adjusted'],
  bearings:['Bearings replaced','Bearings greased'],
  wheel_bearings:['Wheel bearings replaced','Wheel bearings greased'],
  wheel_nuts:['Wheel nuts tightened'],
  drive_belts_and_chains:['Drive belts replaced','Drive chains replaced','Drive chains lubricated'],
  mast_and_lift_chains:['Mast lubricated','Lift chains lubricated','Lift chains replaced'],
  grease_points:['Grease points lubricated'],
  lubrication:['Moving parts lubricated'],
  gearbox:['Gearbox serviced','Gearbox oil changed'],
  alignment:['Alignment adjusted'],
  tension:['Tension adjusted'],
  cleaning:['Equipment cleaned'],
  cleaning_and_hygiene:['Contact surfaces cleaned and sanitised'],
  calibration:['Equipment calibrated'],
  communication_test:['Communication tested'],
  software_updates:['Software updated'],
  engine_service:['Engine serviced'],
  condensate_drain:['Condensate drained'],
  filters:['Filters replaced','Filters cleaned'],
  strainers:['Strainers cleaned','Strainers replaced'],
  hitch_and_safety_chains:['Hitch serviced','Safety chains replaced'],
  frame_and_welds:['Frame repaired','Welds repaired'],
  fasteners:['Fasteners tightened','Fasteners replaced'],
  pins_and_bushes:['Pins replaced','Bushes replaced'],
  linkage_pins_and_bushes:['Linkage pins replaced','Linkage bushes replaced'],
  blades:['Blades sharpened','Blades replaced'],
  nozzles:['Nozzles cleaned','Nozzles replaced'],
  controls:['Controls repaired'],
  electrical_connections:['Electrical connections cleaned','Electrical connections tightened'],
  fuel_system:['Fuel system serviced'],
  electrical_cables:['Electrical cables replaced'],
  seed_delivery:['Seed delivery adjusted'],
  synchronisation:['Timing adjusted'],
  mountings:['Mountings tightened','Mountings replaced'],
  mounting_points:['Mounting points repaired'],
  fuel_lines:['Fuel lines replaced'],
  access_ladder:['Access ladder repaired'],
  wear_edges:['Wear edges replaced'],
  cutting_and_picking_parts:['Cutting parts replaced','Picking parts replaced'],
  pickup_or_cutting_parts:['Pickup serviced','Cutting parts replaced'],
  impeller_or_pumping_element:['Impeller replaced','Pumping element replaced'],
  net_or_twine_unit:['Net wrapping unit serviced','Twine unit serviced'],
  knotters_or_net_wrap_mechanism:['Knotters serviced','Net wrapping unit serviced'],
  belts_or_chain_slats:['Belts replaced','Chain slats replaced'],
  drive_chain_or_shafts:['Drive chain replaced','Drive shafts serviced'],
  chain_or_belt_drive:['Drive chain lubricated','Drive chain replaced','Drive belt replaced'],
  emergency_lighting:['Emergency lights tested'],
  safety_locks:['Safety locks tested'],
  connectors:['Connectors cleaned','Connectors replaced'],
  pump:['Pump serviced','Pump replaced'],
  seals:['Seals replaced'],
  wiring:['Wiring repaired'],
  spark_plugs:['Spark plugs replaced'],
  hydraulic_seals:['Hydraulic seals replaced'],
  twine_or_net_routing:['Twine or net routing adjusted'],
};
const checks:Record<string,string> = {
  inspection_visible_damage:'Checked for visible damage and loose parts',
  inspection_safe_operation:'Checked for faults during use',
  brakes:'Brakes checked for proper stopping',
  steering:'Steering checked for excess play',
  battery:'Battery and terminals checked for damage',
  air_filter:'Air filter checked',
  pto_guards:'PTO guards checked for damage',
  drive_belts_and_chains:'Drive belts and chains checked for wear',
  pickup_tines:'Pickup tines checked for damage', rollers:'Rollers checked for wear',
  fasteners:'Fasteners checked for looseness', bale_chamber:'Bale chamber checked for damage',
  inspection_lights:'Lights, indicators and reflectors checked, where fitted',
  inspection_horn:'Horn and warning devices checked, where fitted',
  inspection_visibility:'Mirrors and visibility checked, where fitted',
  inspection_restraints:'Seat belt and mounting checked, where fitted',
  engine_oil:'Engine oil level checked',oil_filter:'Oil filter checked for leaks',
  hydraulic_oil:'Hydraulic oil level checked',hydraulic_oil_and_filters:'Hydraulic oil level checked',
  transmission_oil:'Transmission oil level checked',front_axle_oil:'Front axle oil level checked',
  gearbox_oil:'Gearbox oil level checked',coolant:'Coolant level checked',
  cooling_system:'Cooling system checked for leaks',fuel_system:'Fuel system checked for leaks',
  bearings:'Bearings checked for wear',wheel_bearings:'Wheel bearings checked for wear',
  hydraulic_hoses:'Hydraulic hoses checked for damage',fanbelts:'Fan belt checked for wear',
  fluid_leaks:'Checked for fluid leaks',leaks:'Checked for leaks',leaks_where_applicable:'Checked for leaks',
  tyres:'Tyre pressure and wear checked',tyres_or_tracks:'Tyres or tracks checked for wear',
  frame_and_welds:'Frame and welds checked for cracks',battery_and_charger:'Battery and charger checked',
  pickup_or_cutting_parts:'Pickup or cutting mechanism checked',
  net_or_twine_unit:'Net or twine feed checked',pulsator:'Pulsator operation checked',
  drive_motor:'Drive motor checked for unusual vibration',
};
const priority=['engine_oil','oil_filter','fuel_filters','air_filter','cabin_filter','fanbelts','coolant','grease_points','bearings'];
const road = new Set('cars_suvs bakkies vans buses_coaches prime_movers chassis road_freight cold_truck tippers delivery_cranes road_recovery road_tankers municipal_vehicles jetting sweepers_road concrete_trucks aerial_trucks road_work_vehicles emergency_vehicles cold_van specialist_vans motorcycles motorhomes special_passenger'.split(' '));
const replaceable=/(?:filter|bearing|hose|blade|belt|chain|liner|seal|knife|knives|wiper|spark_plug|cable|brush|teeth|tine|wheel|pad|wire|nozzle|disc|scraper|lamp|roller|sprocket|pin|bush|spring|diaphragm|gasket|electrode|wear_plate|ploughshare|flail|cutting_edge|abrasive|rope|shear_bolt|jaw_plate|anode)s?$/;
const cleanable=/(?:vents|ducts|screens|tank|trays|hopper|intake|heat_exchangers|optics|condenser|evaporator|grille|surfaces|feed_trough)$/;
const repairable=/(?:ladder|arm|frame|guard|cover|hull|deck|platform|brace|rail|boom|gate|bracket|door|body|mount|handle|housing|chute|anchor|light|spout|support|restraint|latch|lid|flooring|board|seat|wiring|exhaust|pipework|structure|strap|lever|cage|bucket|ramp|socket)s?$/;
const testable=/(?:interlock|control|switch|gauge|sensor|stop|device|alarm|lowering|exit|display|valve|sprinkler|timer|scale|detector)s?$/;
function actions(id:string,name:string,mode:Mode) {
  const key=id.replace(/_where_(fitted|applicable)$/,'');
  const qualifier=id===key?'':', where '+id.split('_').pop();
  const noun=name.replace(/,? where (fitted|applicable)$/i,'');
  const verb=replaceable.test(key)?'replaced':cleanable.test(key)?'cleaned':repairable.test(key)?'repaired':testable.test(key)?'tested':'serviced';
  const labels=mode==='checked' ? [checks[key] ?? noun+' checked'] : service[key] ?? [noun+' '+(/_oil$/.test(key)?'changed':verb)];
  return labels.map(label=>label+qualifier);
}

export function partKey(id:string) {
  return id.replace(/__work_[0-9]+$/,'');
}

export function completionOptions(c:MaintenanceChecklist,mode:Mode):Choice[] {
  const base=checklistOptions(c,mode);
  const original=defaults.get(c.profileKey);
  const components=new Map(c.items.map(i=>[i.id,i]));
  const overrides=new Set(c.customItems?.filter(i=>i.mode===mode).map(i=>i.sourceId));
  const electric=c.power==='electric' || ['forklifts_electric','warehouse_electric','lighting_electric'].includes(c.profileKey);
  const external=c.power==='external';
  const engine=/^(engine_oil|oil_filter|engine_service|spark_plugs?|exhaust|fuel_.*|fanbelts|alternator)(?:_where_fitted)?$/;
  const result:Choice[]=[];
  const labels=new Set<string>();
  const ids=new Set<string>();
  function add(item:Choice) {
    const label=item.label.toLowerCase();
    if (!labels.has(label) && !ids.has(item.id)) {
      result.push(item); labels.add(label); ids.add(item.id);
    }
  }
  const field=mode==='checked'?'checkLabel':'serviceLabel';
  const customised=(id:string)=>overrides.has(id)||id.startsWith('asset_custom_')||
    (components.has(id) && components.get(id)?.[field]!==original?.get(id)?.[field]);
  // Give the owner's wording priority if it matches a default action.
  for (const option of base) if (customised(option.id)) add(option);
  function include(option:Choice) {
    const {id}=option;
    if (customised(id)) return;
    if ((electric || external) && engine.test(id)) return;
    if (c.power==='diesel' && /^spark_plug/.test(id)) return;
    const component=components.get(id);
    if (!component && !checks[id]) { add(option); return; }
    const inspecting = mode === 'checked';
    if (id === 'tyres_or_tracks') {
      const gear = c.runningGear ?? (c.profileKey === 'tractors' ? 'wheels' : undefined);
      if (gear) {
        if (inspecting) add({...option,label:gear === 'tracks' ? 'Track tension and wear checked' : 'Tyre pressure and wear checked'});
        else if (gear === 'tracks') add({...option,id:id+'__work_1',label:'Tracks replaced'});
        else {
          add({...option,label:'Tyres replaced'});
          add({...option,id:id+'__work_2',label:'Tyre pressure adjusted'});
        }
        return;
      }
    }
    const names=actions(id,component?.label??option.label,mode);
    if (id === 'inspection_safe_operation') {
      if (['tractors','articulated_tractor'].includes(c.profileKey)) names[0]='Hydraulic lift checked for smooth movement, where fitted';
      else if (c.profileKey.includes('baler')) names[0]='Bale formation and release checked';
      else if (road.has(c.profileKey)) names[0]='Checked for warning lights with the engine running';
      else if (c.profileKey.includes('pump')) names[0]='Pump checked for unusual noise and vibration';
      else if (c.profileKey==='generators') names[0]='Generator output checked under load';
      else if (c.profileKey.includes('trailer')) names[0]='Coupling checked for secure attachment';
    }
    if (c.profileKey==='baler' && c.family.balerType && id==='knotters_or_net_wrap_mechanism') {
      if (c.family.balerType==='round') {
        if (inspecting) add({...option,label:'Net or twine feed checked'});
        else {
          add({...option,id:id+'__work_1',label:'Net wrapping unit serviced'});
          add({...option,id:id+'__work_2',label:'Twine unit serviced'});
        }
      } else add({...option,label:inspecting?'Knotters checked for wear':'Knotters serviced'});
      return;
    }
    if (mode==='serviced' && id==='brakes' && road.has(c.profileKey)) names.push('Brake pads replaced');
    names.forEach((label,index)=>add({...option,id:index?id+'__work_'+index:id,label}));
  }
  for (const item of base) include(item);
  const hasEngine=components.has('engine_oil')||components.has('engine_oil_where_fitted');
  if (hasEngine && c.power==='petrol' && !components.has('spark_plugs') && !components.has('spark_plug')) {
    add({id:'work_spark_plugs',label:mode==='checked'?'Spark plugs checked':'Spark plugs replaced',description:''});
  }
  if (hasEngine && c.power==='diesel' && !components.has('fuel_filters')) {
    add({id:'work_fuel_filter',label:mode==='checked'?'Fuel filter checked':'Fuel filter replaced',description:''});
  }
  if (mode==='checked') {
    for (const item of c.items) {
      if (ids.has(item.id)||overrides.has(item.id)) continue;
      if (checks[item.id] || checks[item.id.replace(/_where_fitted$/,'')] ||
          /^(air_filter|battery_and_connections|electrical_connections|alternator|exhaust|connectors|twine_guides|knotters|bale_chamber|knotters_or_net_wrap_mechanism|rammer_shoe|bellows|milk_hoses|teat_cup_liners|vacuum_gauge|propellers|wiring|access_ladder|braces|toe_boards|locking_pins|strainers|impeller_or_pumping_element|safety_devices|spray_tips|seat_belts|suspension|drive_belts|fuel_lines|fuel_hoses)$/.test(item.id)) include(item);
    }
    if (/^(pumps|pumps_trailed|submersibles|diaphragm_pumps|hose_pumps)$/.test(c.profileKey)) add({id:'inspection_flow',label:'Pump flow checked',description:''});
    if (c.profileKey.includes('trailer') && components.has('lights_and_reflectors')) add({id:'inspection_plug',label:'Trailer plug checked',description:''});
    if (components.has('battery_and_charger') || (electric && components.has('battery'))) add({id:'inspection_charging',label:'Charging system checked',description:''});
    if (components.has('cooling_system') && components.has('engine_oil') && !components.has('coolant')) add({id:'inspection_coolant',label:'Coolant level checked, where fitted',description:''});
  }
  const rank=(item:Choice)=>{
    if (item.label.startsWith('Engine oil topped')) return 45;
    if (item.id==='work_fuel_filter') return 2;
    const index=priority.indexOf(partKey(item.id).replace(/_where_fitted$/,''));
    return item.id==='inspection_safe_operation'?100:index<0?50:index;
  };
  return result.sort((a,b)=>rank(a)-rank(b));
}

// Resolve new actions without rewriting old labels in offline drafts or historical snapshots.
export function completedSnapshot(c:MaintenanceChecklist,mode:MaintenanceWorkSnapshot['mode'],selected:string[]) {
  if (mode==='repaired') return buildMaintenanceWorkSnapshot(c,mode,selected);
  const options=completionOptions(c,mode).filter(i=>selected.includes(i.label));
  const snapshot=buildMaintenanceWorkSnapshot(c,mode,selected.filter(label=>!options.some(i=>i.label===label)));
  for (const {id,label} of options) if (!snapshot.items.some(i=>i.id===id)) snapshot.items.push({id,label,action:mode});
  return snapshot;
}

const aliases=[['tyre','tire'],['grease','lubricat'],['fan belt','fanbelt'],['air filter','air cleaner'],['changed','change'],['replace','new','fitted'],['coolant','antifreeze'],['check','inspect']];
export function matchesWork(query:string,...terms:string[]) {
  const words=terms.join(' ').toLowerCase().replace(/[-_]/g,' ');
  const expanded=[words,...aliases.filter(group=>group.some(s=>words.includes(s))).flat()].join(' ');
  return query.trim().toLowerCase().replace(/[-_]/g,' ').split(/\s+/).every(word=>expanded.includes(word));
}
