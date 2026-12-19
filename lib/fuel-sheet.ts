import { levelErrors } from './fuel-recording';

export const labels = {
  serial: 'Serial number',
  date: 'Date',
  time: 'Time',
  litres: 'Litres',
  before: 'Before %',
  after: 'After %',
  unit: 'Usage unit',
  reading: 'Reading',
  operator: 'Operator',
  activity: 'Activity',
  place: 'Place',
  notes: 'Notes',
  balance: 'Tank balance',
};
export type Column = keyof typeof labels;
export type FuelRow = Partial<Record<Column, string>>;
export const columns = Object.keys(labels) as Column[];
export const maxEntries = 500;
export const balances = {
  Deduct: 'not_yet_reflected',
  'Already reflected': 'already_reflected',
  'Not sure': 'not_sure',
} as const;
export const units = { Hours: 'hours', km: 'km', Percentage: 'percentage', 'N/A': 'none' } as const;
export const example: FuelRow = {
  serial: 'MF-001',
  date: '15/12/2025',
  time: '08:30',
  litres: '120',
  before: '20',
  after: '95',
  unit: 'Hours',
  reading: '3200',
  operator: 'Johan',
  activity: 'Ploughing',
  place: 'North field',
  notes: '',
  balance: 'Deduct',
};

export function fromCells(cells: string[][], start = 0) {
  if (!cells.length || !cells[0].length) throw Error('Enter at least one fuel record.');
  const header = cells[0].map((value) =>
    columns.find((k) => labels[k].toLowerCase() === value.trim().toLowerCase()),
  );
  const hasHeader = header.includes('serial') || header.filter(Boolean).length >= 2;
  if (
    hasHeader &&
    (header.includes(undefined) || !header.includes('serial') || new Set(header).size !== header.length)
  )
    throw Error('Use unique template headings including Serial number. Remove unknown columns.');
  const keys = hasHeader ? header : columns.slice(start);
  const rows = cells.slice(hasHeader ? 1 : 0);
  if (!rows.length || rows.length > maxEntries) throw Error('Enter 1 to ' + maxEntries + ' records.');
  return rows.map((row) => {
    if (row.length > keys.length) throw Error('Extra cells found. Check the template column order.');
    return Object.fromEntries(row.map((value, i) => [keys[i]!, value.trim()])) as FuelRow;
  });
}

export function serialKey(serial: string) {
  return serial.trim().toUpperCase();
}

export function serialIndex<T extends { serialNumber: string }>(assets: T[]) {
  const index = new Map<string, T | null>();
  for (const asset of assets) {
    const key = serialKey(asset.serialNumber || '');
    if (key) index.set(key, index.has(key) ? null : asset);
  }
  return index;
}

export function parseEntry(row: FuelRow) {
  function field(key: Column) {
    const value = row[key] ?? '';
    if (typeof value !== 'string') throw Error('Use text for ' + labels[key] + '.');
    return value.trim();
  }
  function choice<T extends string>(key: Column, options: Record<string, T>) {
    const match = Object.keys(options).find((k) => k.toLowerCase() === field(key).toLowerCase());
    if (!match) throw Error('Choose ' + labels[key] + ': ' + Object.keys(options).join(', ') + '.');
    return options[match];
  }
  const serial = serialKey(field('serial'));
  if (!serial) throw Error('Enter the serial number.');
  const issueDate = field('date').replace(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/,
    (_, d, m, y) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'),
  );
  const day = new Date(issueDate + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== issueDate)
    throw Error('Use DD/MM/YYYY for the date.');
  const issueTime = field('time').replace(/^(\d):/, '0$1:');
  if (issueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(issueTime))
    throw Error('Use HH:MM or leave time blank.');
  if (Date.parse(issueDate + 'T' + (issueTime || '00:00') + ':00+02:00') > Date.now())
    throw Error('Choose a date and time in the past.');
  const volume = field('litres').replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(volume) || !(Number(volume) > 0))
    throw Error('Enter positive litres with up to three decimals.');
  const levels = {
    assetFuelPercentBefore: field('before').replace(/%$/, ''),
    assetFuelPercentAfter: field('after').replace(/%$/, ''),
  };
  const error = Object.values(levelErrors(levels))[0];
  if (error) throw Error(error);
  const usageMetric = choice('unit', units);
  const reading = field('reading')
    .replace(',', '.')
    .replace(usageMetric === 'percentage' ? /%$/ : /$/, '');
  if (
    usageMetric === 'none'
      ? reading !== ''
      : !/^\d+(\.\d{1,2})?$/.test(reading) || (usageMetric === 'percentage' && +reading > 100)
  )
    throw Error('Check the reading. Leave it blank for N/A.');
  const operatorName = field('operator'),
    activityText = field('activity'),
    workAreaText = field('place'),
    note = field('notes');
  if (operatorName.length < 2) throw Error('Enter the operator or N/A.');
  if (activityText.length < 3 || /^(work|other|general|fuel|activity|n\/?a|none)$/i.test(activityText))
    throw Error('Enter a specific activity.');
  if (!workAreaText) throw Error('Enter a place, route or work area.');
  if (
    operatorName.length > 100 ||
    activityText.length > 160 ||
    workAreaText.length > 180 ||
    note.length > 2000
  )
    throw Error(
      'Shorten operator, activity, place or notes (100, 160, 180 and 2000 characters respectively).',
    );
  return {
    serial,
    issueDate,
    issueTime: issueTime || null,
    issueTimeRecorded: !!issueTime,
    litres: Number(volume),
    ...levels,
    usageMetric,
    usageReading: reading ? Number(reading) : null,
    operatorName,
    activityText,
    workAreaText,
    note,
    tankBalanceTreatment: choice('balance', balances),
  };
}
