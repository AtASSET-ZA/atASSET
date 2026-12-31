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
  emphasis?: string;
  dot: [number, number];
  line: string;
  contrast?: string;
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
        dot: [191.25, 218.875], line: 'M191.25 218.875V182.22Q191.25 165.75 166.28 159.91T131.75 131.75V90.31' },
      { title: 'Fuel', destination: 'fuel', detail: 'Last fill', emphasis: '60 ℓ diesel',
        dot: [662.47, 270.41], line: 'M662.47 270.41V152.47Q662.47 131.75 684.78 131.75H685.31Q707.09 131.75 707.09 109.97V79.16',
        contrast: 'M662.47 270.41V140.78' },
      { title: 'Paperwork', destination: 'paperwork', detail: 'Licence expires in', emphasis: '24 days',
        dot: [130.69, 393.66], line: 'M130.69 393.66V537.63', contrast: 'M130.69 393.66V475.47' },
      { title: 'Maintenance', destination: 'maintenance', detail: 'Next service in', emphasis: '1 200 km',
        dot: [597.13, 386.22], line: 'M597.13 386.22V466.44Q597.13 496.19 626.88 496.19H677.34Q707.09 496.19 707.09 525.94V536.56' },
    ],
  },
  shed: {
    label: 'Shed', alt: 'Empty steel shed with open doors and a green digital mesh on the roof and side.',
    file: 'shed', width: 1536, height: 1024, frame: [42, 33, 750],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R850 000',
        dot: [226, 209], line: 'M161 47H198Q226 47 226 75V209' },
      { title: 'Insurance', destination: 'paperwork', detail: 'Cover renews in', emphasis: '32 days',
        dot: [610, 223], line: 'M680 47H638Q610 47 610 75V223' },
      { title: 'Paperwork', destination: 'register', detail: 'Building plans on file',
        dot: [155, 399], line: 'M131 544V502C131 480 155 480 155 458V399' },
      { title: 'Maintenance', destination: 'maintenance', detail: 'Roof check in', emphasis: '14 days',
        dot: [683, 399], line: 'M707 544V502C707 480 683 480 683 458V399' },
    ],
  },
  laptop: {
    label: 'Laptop', alt: 'Open laptop with a green digital mesh across the screen and keyboard.',
    file: 'laptop', width: 1536, height: 1024, frame: [94, 80, 650],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R18 500',
        dot: [226, 147], line: 'M161 47H198Q226 47 226 75V147' },
      { title: 'Warranty', destination: 'register', detail: 'Warranty expires in', emphasis: '8 months',
        dot: [493, 147], line: 'M680 47H521Q493 47 493 75V147' },
      { title: 'Paperwork', destination: 'paperwork', detail: 'Purchase invoice saved',
        dot: [252, 412], line: 'M131 544V440Q131 412 159 412H252' },
      { title: 'Costs', destination: 'costs', detail: 'Battery replacement', emphasis: 'R1 250',
        dot: [582, 415], line: 'M707 544V494Q707 466 679 466H610Q582 466 582 438V415' },
    ],
  },
  drill: {
    label: 'Drill', alt: 'Cordless drill with a green digital mesh over the motor and battery.',
    file: 'drill', width: 1199, height: 1312, frame: [189, 28, 444],
    shortcuts: [
      { title: 'Asset Value', destination: 'value', detail: 'R2 450',
        dot: [292, 111], line: 'M161 47H264Q292 47 292 75V111' },
      { title: 'Repairs', destination: 'maintenance', detail: 'Chuck replaced', emphasis: '12 days ago',
        dot: [556, 106], line: 'M680 47H584Q556 47 556 75V106' },
      { title: 'Paperwork', destination: 'paperwork', detail: 'Receipt and warranty saved',
        dot: [452, 312], line: 'M131 544V340Q131 312 159 312H452' },
      { title: 'Costs', destination: 'costs', detail: 'Repair cost', emphasis: 'R380',
        dot: [526, 437], line: 'M707 544V465Q707 437 679 437H526' },
    ],
  },
};

export { icons, previews };
