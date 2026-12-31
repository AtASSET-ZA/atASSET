// Public examples, independent of the visitor's own register and documents.
export const assetNames = ['hilux', 'shed', 'laptop', 'drill'] as const;
export type ShowcaseAsset = typeof assetNames[number];

const wrench = 'M21 5A6 6 0 0 1 14 13L6 21A2.5 2.5 0 0 1 2.5 17.5L10.5 9.5A6 6 0 0 1 18 2L14 6L17 9Z';
const icons = {
  'Asset Value': 'M2 19 10 11 15 15 23 5M16 5H23V12',
  Fuel: 'M2 22h13M4 22V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v18M4 10h10m0 3h1.7a2 2 0 0 1 2 2v3.5a1.9 1.9 0 0 0 3.8 0V8L18 4.5M19 5.5V9a1 1 0 0 0 1 1h1.5',
  Paperwork: 'M6 2H14L20 8V22H4V2ZM14 2V8H20M8 12H16M8 16H16',
  Maintenance: wrench,
  Repairs: wrench,
  Insurance: 'M12 2C10 3.7 6.6 4.9 3.7 5.3V11C3.7 16.7 7.3 20 12 22C16.7 20 20.3 16.7 20.3 11V5.3C17.4 4.9 14 3.7 12 2ZM8.5 11.8 10.9 14.1 15.6 9.3',
  Warranty: 'M19 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM9 9l2 2 4-4M7.6 14.6 6 22l6-2.8 6 2.8-1.6-7.4',
  Costs: 'M3 6.15V18c0 1.66 1.34 3 3 3h13a2 2 0 0 0 2-2V9.5a2 2 0 0 0-2-2H5.3C2.55 7.5 2.2 4.1 5 3.69L17 2.1v5.4M21 12h-4.5a2.35 2.35 0 1 0 0 4.7H21',
};

const previews = {
  value: { href: '#owner-asset-values', preview: 'Asset Values' },
  fuel: { href: '#owner-fuel', preview: 'Fuel Management' },
  paperwork: { href: '#owner-paperwork', preview: 'Paperwork' },
  register: { href: '#owner-asset-register', preview: 'Asset Register' },
  maintenance: { href: '#owner-maintenance', preview: 'Maintenance' },
  costs: { href: '#owner-costs-budgets', preview: 'Costs & Budgets' },
};

// Positions and paths are local to a single 816 × 612 drawing. The four
// buttons stay at the same corners while the endpoints follow each object.
interface Shortcut {
  title: keyof typeof icons;
  destination: keyof typeof previews;
  detail: string;
  shortDetail?: string;
  emphasis?: string;
  dot: [number, number];
  line: string;
}

interface Example {
  label: string;
  alt: string;
  file: string;
  width: number;
  height: number;
  frame: [left: number, top: number, width: number];
  shortcuts: [Shortcut, Shortcut, Shortcut, Shortcut];
}

export const examples: Record<ShowcaseAsset, Example> = {
  hilux: {
    label: 'Hilux', alt: 'Toyota Hilux with a green digital mesh over the load bed and rear wheel.',
    file: 'digital-hilux', width: 1536, height: 1024, frame: [0, 24.48, 816],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R272 723', emphasis: 'incl. VAT',
        dot: [198.533, 167.183], line: 'M198.533 167.183V125.208Q198.533 100.208 173.533 100.208H165Q140 100.208 140 75.208V30.5' },
      { title: 'Fuel', destination: 'fuel', detail: 'Last fill', emphasis: '60 ℓ diesel',
        dot: [653.92, 216.986], line: 'M653.92 216.986V113.953Q653.92 92.413 675.46 92.413H675.46Q697 92.413 697 70.873V30.5' },
      { title: 'Paperwork', destination: 'paperwork', detail: 'Licence expires in', emphasis: '24 days',
        dot: [140.008, 336.095], line: 'M140.008 336.095L140 489.5' },
      { title: 'Maintenance', destination: 'maintenance', detail: 'Next service in', emphasis: '1 200 km',
        dot: [590.775, 328.905], line: 'M590.775 328.905V400.262Q590.775 425.262 615.775 425.262H672Q697 425.262 697 450.262V489.5' },
    ],
  },
  shed: {
    label: 'Shed', alt: 'Empty steel shed with open doors and a green digital mesh on the roof and side.',
    file: 'shed', width: 1536, height: 1024, frame: [42, -21, 750],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R850 000',
        dot: [226, 155], line: 'M140 31H198Q226 31 226 59V155' },
      { title: 'Insurance', destination: 'paperwork', detail: 'Cover renews in', emphasis: '32 days',
        dot: [610, 169], line: 'M697 31H638Q610 31 610 59V169' },
      { title: 'Paperwork', destination: 'register', detail: 'Building plans on file',
        dot: [155, 345], line: 'M140 490V425C140 403 155 403 155 381V345' },
      { title: 'Maintenance', destination: 'maintenance', detail: 'Roof check in', emphasis: '14 days',
        dot: [683, 345], line: 'M697 490V425C697 403 683 403 683 381V345' },
    ],
  },
  laptop: {
    label: 'Laptop', alt: 'Open laptop with a green digital mesh across the screen and keyboard.',
    file: 'laptop', width: 1536, height: 1024, frame: [88, 62, 662],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R18 500',
        dot: [223, 130], line: 'M140 31H199Q223 31 223 55V130' },
      { title: 'Warranty', destination: 'register', detail: 'Warranty expires in', shortDetail: 'Expires in', emphasis: '8 months',
        dot: [494, 130], line: 'M697 31H518Q494 31 494 55V130' },
      { title: 'Paperwork', destination: 'paperwork', detail: 'Purchase invoice saved',
        dot: [249, 401], line: 'M140 490V427Q140 401 166 401H249' },
      { title: 'Costs', destination: 'costs', detail: 'Battery replacement', emphasis: 'R1 250',
        dot: [585, 401], line: 'M697 490V470Q697 449 676 449H606Q585 449 585 428V401' },
    ],
  },
  drill: {
    label: 'Drill', alt: 'Cordless drill with a green digital mesh over the motor and battery.',
    file: 'drill', width: 1199, height: 1312, frame: [189, -16, 444],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R2 450',
        dot: [292, 68], line: 'M140 31H272Q292 31 292 51V68' },
      { title: 'Repairs', destination: 'maintenance', detail: 'Chuck replaced', emphasis: '12 days ago',
        dot: [556, 68], line: 'M697 31H576Q556 31 556 51V68' },
      { title: 'Paperwork', destination: 'paperwork', detail: 'Receipt and warranty saved',
        dot: [425, 312], line: 'M140 490V392Q140 368 164 368H401Q425 368 425 344V312' },
      { title: 'Costs', destination: 'costs', detail: 'Repair cost', emphasis: 'R380',
        dot: [526, 393], line: 'M697 490V421Q697 393 669 393H526' },
    ],
  },
};

export { icons, previews };
