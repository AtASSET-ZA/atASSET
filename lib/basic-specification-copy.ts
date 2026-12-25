import type { BasicSpecificationLevel } from './basic-estimate';
import type { SectorKey } from './equipment-types';

// Display examples only. Compare versions of the same type, never infer a
// specification level from a model name, price, size or aftermarket accessory.
type Copy = Record<BasicSpecificationLevel, string>;
type Rule = readonly [family: RegExp, entry: string, standard: string, premium: string];

const rules: Record<SectorKey, Rule[]> = {
  agricultural: [
    [/^potato_digger$/, 'Simple lifting mechanism with few adjustments.', 'Typical features such as adjustable digging depth.', 'Extra factory features such as hydraulic controls.'],
    [/^(?:cane_loader|tractor_front_loader|orchard_platform|bale_handler)$/, 'Simple lift controls with few adjustments.', 'Usual lift and positioning controls.', 'Enhanced hydraulic or precision controls.'],
    [/tractors?$/, 'Simple transmission and manual controls.', 'Typical gearing and hydraulic controls for this tractor.', 'Upgraded transmission or automated headland controls.'],
    [/planter|seed_drill|transplanter/, 'Simple spacing and depth adjustments.', 'Typical seed or plant placement controls.', 'Precision placement or electronic row monitoring.'],
    [/drone/, 'Basic flight and spray controls.', 'Typical route planning and spray settings.', 'Enhanced terrain tracking or targeted spraying.'],
    [/sprayer|spreader|irrigator|firefighting/, 'Simple manual flow settings.', 'Typical rate and coverage adjustments.', 'Automatic rate or section control.'],
    [/baler|wrapper/, 'Simple controls for forming or wrapping bales.', 'Typical bale settings and cycle controls.', 'Automatic bale monitoring or cycle adjustments.'],
    [/harvester|header|windrower|digger|lifter|shaker|puller|topper/, 'Few adjustments for different crop conditions.', 'Typical crop handling and height adjustments.', 'Enhanced crop sensing or automatic adjustments.'],
    [/trailer|grain_cart|tender|wagon/, 'Simple load body with few adjustments.', 'Typical loading and discharge features.', 'Upgraded body or assisted unloading system.'],
    [/livestock|crush|handling_crate|shearing|milking|calf_feeder|incubator|cooling_tank/, 'Simple construction with few settings.', 'Usual adjustments for daily livestock work.', 'Enhanced handling features or built-in monitoring.'],
    [/grain|conveyor|mill|mixer|crop_|sheller|chipper/, 'Simple feed and operating controls.', 'Typical adjustments for feed or output.', 'Enhanced feed control or automatic monitoring.'],
    [/.+/, 'Simple implement with few working adjustments.', 'Usual working adjustments for this implement.', 'Reinforced parts or extra adjustment options.'],
  ],
  construction: [
    [/bucket|attachment|grab|pulveriser|demolition_cutter|ripper|forks|scaffold/, 'Simple frame and standard mounting points.', 'Usual fittings and wear protection.', 'Reinforced construction or upgraded wear parts.'],
    [/survey|total_station|level|laser$|theodolite/, 'Basic measurement and setup features.', 'Typical alignment and measurement functions.', 'Enhanced precision or digital data capture.'],
    [/excavator|loader|bulldozer|grader|telehandler/, 'Simple operator controls and hydraulics.', 'Typical hydraulic settings and operator comfort.', 'Precision controls or built-in operator assistance.'],
    [/crane|lift|hoist|platform|placing_boom/, 'Simple controls for lifting and lowering.', 'Typical positioning and movement controls.', 'Fine positioning or enhanced load monitoring.'],
    [/truck|dumper|carrier|tanker/, 'Simple body and driving controls.', 'Usual cab and load handling features.', 'Enhanced cab features or payload monitoring.'],
    [/roller|compactor|rammer/, 'Few adjustments for different surfaces.', 'Typical settings for compaction work.', 'Enhanced vibration control or compaction monitoring.'],
    [/paver|milling|stabiliser|sprayer|spreader|marker|screed/, 'Simple manual application settings.', 'Typical surface and working adjustments.', 'Precision guidance or automated adjustments.'],
    [/mixer|pump|shotcrete|placer|crusher|screen|trommel|conveyor|feeder/, 'Simple material handling controls.', 'Typical feed and output adjustments.', 'Enhanced flow control or automatic monitoring.'],
    [/rig|trencher|pile_driver/, 'Simple position and feed controls.', 'Usual depth and operating adjustments.', 'Precision positioning or automatic feed control.'],
    [/.+/, 'Simple tool with few operating settings.', 'Typical controls and adjustments for this tool.', 'Upgraded drive or precision controls.'],
  ],
  industrial: [
    [/forklift|reach_stacker|reach_truck|turret_truck|order_picker/, 'Simple mast and lift controls.', 'Typical lift and tilt controls for this model.', 'Precision lift controls or height presets.'],
    [/manual_pallet|manual_mobile|gravity_|chain_block|lever_hoist|workshop_gantry|air_receiver/, 'Simple build with few adjustments.', 'Usual fittings and construction for this type.', 'Upgraded materials or reinforced components.'],
    [/lift|crane|hoist|pallet|leveller|tow_tractor/, 'Simple load handling controls.', 'Usual positioning and movement controls.', 'Enhanced positioning or load monitoring.'],
    [/generator|energy_storage|lighting_tower/, 'Basic output controls and indicators.', 'Typical output settings and monitoring.', 'Automatic controls or remote monitoring.'],
    [/pump|compressor|air_|power_pack|water_booster|blower/, 'Simple flow or pressure controls.', 'Typical pressure settings and gauges.', 'Automatic output regulation or digital monitoring.'],
    [/chiller|boiler|heater|cooling|freezer|oven|prover|ice_machine|dehumidifier/, 'Simple temperature controls.', 'Typical temperature and timing settings.', 'Programmable cycles or precision temperature control.'],
    [/welder|plasma_cutter/, 'Simple power adjustments.', 'Typical output and material settings.', 'Programmable settings or automatic output control.'],
    [/cnc|edm|laser|lathe|drill|grinder|saw|planer|sander|mill|guillotine|router|cutter|press_brake/, 'Basic tooling and adjustment options.', 'Typical tooling and precision settings.', 'Upgraded tooling or precision positioning.'],
    [/balancer|tyre_changer|alignment|diagnostic|aircon_service/, 'Core service functions only.', 'Typical setup and service functions.', 'Assisted setup or advanced diagnostics.'],
    [/washer|sweeper|scrubber|cleaner|polisher|blaster|carpet_extractor/, 'Simple cleaning controls.', 'Typical cleaning settings for this machine.', 'Automatic settings or enhanced cleaning systems.'],
    [/sealer|wrapper|packer|labell|filling|bagging|capping|strapping|cartoning/, 'Simple packing controls with manual setup.', 'Typical product and cycle adjustments.', 'Automatic changeover or product detection.'],
    [/print|laminator|ironer|sewing|stitch|overlocker|embroidery|garment|textile|creaser|booklet/, 'Basic material and finish settings.', 'Usual speed and finish adjustments.', 'Programmable jobs or automatic material handling.'],
    [/.+/, 'Simple controls with few operating settings.', 'Usual adjustments for the production process.', 'Programmable controls or automatic monitoring.'],
  ],
  motor: [
    [/caravan|camper|motorhome|camping_trailer/, 'Simple interior with essential fittings.', 'Typical sleeping and storage layout.', 'Upgraded interior or integrated living facilities.'],
    [/trailer|dolly/, 'Simple chassis and load fittings.', 'Typical body and load securing features.', 'Upgraded suspension or specialised body fittings.'],
    [/motorcycle|scooter|quad|trike|side_by_side|golf_cart|utility_cargo_cart|tuk|three_wheeler/, 'Simple controls and basic seating.', 'Typical suspension and rider comfort.', 'Upgraded suspension or electronic assistance.'],
    [/truck|tanker|sweeper|fire_|ambulance|hearse|platform|refrigerated/, 'Simple cab and work equipment.', 'Typical cab and working features for this vehicle.', 'Upgraded cab or specialised factory equipment.'],
    [/bus|coach|shuttle/, 'Simple seating and interior trim.', 'Typical seating and passenger comfort.', 'Upgraded seating or climate control.'],
    [/.+/, 'Entry trim with basic cabin features.', 'Typical comfort and convenience features.', 'High-end trim or extra driver assistance features.'],
  ],
};

export function basicSpecificationCopy(sector: SectorKey, familyKey: string): Copy | null {
  if (!familyKey || familyKey.startsWith('custom_')) return null;
  const rule = rules[sector]?.find(([pattern]) => pattern.test(familyKey));
  if (!rule) return null;
  const [, entry, standard, premium] = rule;
  return { entry, standard, premium };
}
