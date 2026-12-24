// Display guidance only. Keep catalogue keys and depreciation inputs stable.
export const sourceLabels = {
  suggested: 'atASSET category estimate',
  owner: 'Owner-provided price',
  dealer: 'Dealer quotation',
  existing: 'Existing asset price',
};
export type PriceSource = keyof typeof sourceLabels;

export function restoredSource(value: unknown): PriceSource {
  return typeof value === 'string' && Object.hasOwn(sourceLabels, value) ? value as PriceSource : 'existing';
}

export const wearNotes: Record<string, string> = {
  '75_100': 'Nearly new',
  '50_75': 'Good life left',
  '25_50': 'Noticeable wear',
  below_25: 'Replace soon',
  replacement_required: 'Replace now',
};

function profile(key: string, sector: string, structureFirst: boolean) {
  if (/(^|_)trailer(s)?$/.test(key) || key.includes('trailer_')) return [
    'Fixed bed', 'Standard braking and suspension', 'Specialised loading or suspension',
    'frame, drawbar and welds', 'coupling, brakes and suspension', 'tyres, bearings and brake linings',
  ];
  if (structureFirst || /^(mounted|trailed)_/.test(key)) return [
    'Simple fixed setup', 'Adjustable working settings', 'Precision or automated controls',
    'frame and mounting points', 'moving parts and adjustment mechanisms', 'contact surfaces, edges and joints',
  ];
  if (sector === 'agricultural' && /(^|_)tractor$/.test(key)) return [
    'Manual gears and simple controls', 'Power steering and standard hydraulics', 'Powershift, guidance or premium cab',
    'engine, gearbox, hydraulics and PTO', 'chassis, panels and cab if fitted', 'tyres, brakes and clutch',
  ];
  if (/forklift|telehandler/.test(key)) return [
    'Basic lift functions', 'Standard reach and tilt', 'Precision load controls',
    'drive, lift and steering', 'mast or boom, frame and carriage', 'forks, tyres and lift bearings',
  ];
  if (/excavator|backhoe|dozer|wheel_loader/.test(key)) return [
    'Basic hydraulic controls', 'Standard cab and hydraulics', 'Grade control or advanced hydraulics',
    'engine, drive and hydraulics', 'frame, arms and welds', 'pins, cutting edges and tracks or tyres',
  ];
  if (/generator/.test(key)) return [
    'Manual start', 'Electric start and monitoring', 'Automatic transfer and remote monitoring',
    'starting and output under load', 'mounts, frame and housing', 'belts, filters and connections',
  ];
  if (sector === 'motor') return [
    'Entry trim and simple controls', 'Mainstream trim and comfort features', 'Top trim or driver assistance',
    'drive system, steering and brakes', 'body, chassis and interior', 'tyres, brake pads and suspension',
  ];
  return [
    'Essential functions only', 'Standard features for this type', 'Specialised features or automation',
    'main functions under normal use', 'structure, supports and housing', 'parts that wear during normal use',
  ];
}

export function ownerGuidance(key: string, sector: string, name: string, structureFirst: boolean) {
  const [entry, standard, premium, operation, structure, wear] = profile(key, sector, structureFirst);
  return {
    levels: { entry, standard, premium },
    questions: [
      `Check the ${operation}. How would you rate them?`,
      `Check the ${structure}. What condition are they in?`,
      `How much life remains across the ${wear}? Give costly parts more weight.`,
      `Which service logs, invoices or maintenance records do you have for this ${name}?`,
      `What repairs does this ${name} need before normal use?`,
    ],
  };
}

export function marketDifference(ideal: number, selling: number) {
  if (!(ideal > 0) || !Number.isFinite(ideal) || !Number.isFinite(selling)) return null;
  const change = Math.round((selling - ideal) * 100) / 100;
  return { amount: Math.abs(change), percent: (Math.abs(change) / ideal * 100).toFixed(2),
    direction: change < 0 ? 'below' : change > 0 ? 'above' : 'equal' };
}
