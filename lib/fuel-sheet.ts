import { calculatePurchaseValue } from './fuel-slip-number';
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
  fuelType: 'Fuel type',
};
export const slipLabels = {
  serial: labels.serial,
  supplierName: 'Supplier / garage',
  date: labels.date,
  fuelType: 'Fuel type',
  litres: labels.litres,
  pricePerLitre: 'Price per litre',
  totalAmount: 'Total amount',
  before: labels.before,
  after: labels.after,
  unit: labels.unit,
  reading: labels.reading,
  operator: labels.operator,
  activity: labels.activity,
  place: labels.place,
  notes: labels.notes,
  slipNumber: 'Slip number',
  transactionNumber: 'Transaction number',
  paymentMethod: 'Payment method',
  cardType: 'Card type',
  cardLast4: 'Card last 4',
  supplierVatNumber: 'Supplier VAT number',
  vatIncluded: 'VAT included',
  vatRate: 'VAT rate',
  vatAmount: 'VAT amount',
  merchantNumber: 'Merchant number',
  terminalNumber: 'Terminal number',
  siteNumber: 'Site number',
};
export type Column = keyof typeof labels | keyof typeof slipLabels;
export const slipFuels = ['Diesel', 'Petrol', 'Paraffin', 'AdBlue'];
export type FuelRow = Partial<Record<Column, string>>;
// Recognise whole labels only. Leave unknown values intact for correction in the sheet.
const fuelAliases = [
  [
    'Diesel',
    [
      'diesel',
      'diesel 10ppm',
      'diesel 50ppm',
      'diesel 500ppm',
      '10ppm diesel',
      '50ppm diesel',
      '500ppm diesel',
      'diesel 10 ppm',
      'diesel 50 ppm',
      'diesel 500 ppm',
      'diesel 50',
      'diesel 10',
      'dsl',
      'diesiel',
    ],
  ],
  [
    'Petrol',
    [
      'petrol',
      'petrol 93',
      'petrol 95',
      'unleaded',
      'unleaded 93',
      'unleaded 95',
      'ulp',
      'ulp 93',
      'ulp 95',
      'ulp93',
      'ulp95',
      'gasoline',
      'petrol unleaded',
    ],
  ],
  ['Paraffin', ['paraffin', 'paraffien', 'parafin', 'kerosene', 'illuminating paraffin']],
  ['AdBlue', ['adblue', 'ad blue', 'ad-blue', 'def', 'diesel exhaust fluid']],
] as const;
const unitAliases = [
  ['Hours', ['hours', 'h', 'hr', 'hrs', 'hour', 'engine hours', 'machine hours', 'ure', 'uur']],
  ['km', ['km', 'kms', 'kilometre', 'kilometres', 'kilometer', 'kilometers', 'odometer', 'kilos']],
  ['Percentage', ['percentage', 'percent', '%', 'pct', 'persentasie']],
  ['N/A', ['n/a', 'na', 'n.a.', 'not applicable', 'none', 'nvt', 'n.v.t.']],
] as const;

export function fuelCellValue(key: Column, input: string, typing = false): string {
  const value = typing ? input : input.trim();
  if (key === 'date') {
    const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
    const date = value.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    if (date) return date[1].padStart(2, '0') + '/' + date[2].padStart(2, '0') + '/' + date[3];
    if (/^\d{8}$/.test(value) || (typing && /^(?:\d{3,8}|\d{2}\/\d{3,6})$/.test(value)))
      return value
        .replaceAll('/', '')
        .replace(/^(\d\d)(?=\d)/, '$1/')
        .replace(/^(\d\d\/\d\d)(?=\d)/, '$1/');
  }
  if (key === 'time') {
    if (/^\d{4}$/.test(value)) return value.slice(0, 2) + ':' + value.slice(2);
    if (/^\d{3}$/.test(value))
      return typing && Number(value.slice(0, 2)) <= 23
        ? value.slice(0, 2) + ':' + value.slice(2)
        : '0' + value[0] + ':' + value.slice(1);
    if (/^\d:\d{2}$/.test(value)) return '0' + value;
  }
  if (!typing && (key === 'fuelType' || key === 'unit')) {
    const alias = value.toLowerCase().replace(/\s+/g, ' ');
    for (const [name, list] of key === 'fuelType' ? fuelAliases : unitAliases)
      if (list.some((item) => item === alias)) return name;
  }
  return value;
}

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
  fuelType: 'Diesel',
};

export const slipExample: FuelRow = {
  ...example,
  supplierName: 'Main Road Garage',
  fuelType: 'Diesel',
  pricePerLitre: '22.50',
  totalAmount: '2700.00',
  slipNumber: '00125',
  paymentMethod: 'Card',
  cardLast4: '0123',
};

export function fromCells(cells: string[][], start = 0, slips = false, visible?: Column[]) {
  const headings: Partial<Record<Column, string>> = slips ? slipLabels : labels;
  const keysInOrder = Object.keys(headings) as Column[];
  if (!cells.length || !cells[0].length) throw Error('Enter at least one fuel record.');
  const header = cells[0].map((value) =>
    // Recognise the retired column in older templates without shifting the other cells.
    slips && value.trim().toLowerCase() === 'time' ? 'time' :
      keysInOrder.find((k) => headings[k]?.toLowerCase() === value.trim().toLowerCase()),
  );
  const hasHeader = header.includes('serial') || header.filter(Boolean).length >= 2;
  if (
    hasHeader &&
    (header.includes(undefined) || !header.includes('serial') || new Set(header).size !== header.length)
  )
    throw Error('Use unique template headings including Serial number. Remove unknown columns.');
  // Full template rows follow the download order. Partial ranges follow the visible sheet.
  const templateRange =
    !start &&
    cells.some(
      (row) =>
        row.length === keysInOrder.length ||
        (!slips && row.length === keysInOrder.length - 1 && !visible?.includes('fuelType')) ||
        (visible && row.length > visible.length),
    );
  const keys = hasHeader ? header : (visible && !templateRange ? visible : keysInOrder).slice(start);
  const rows = cells.slice(hasHeader ? 1 : 0);
  if (!rows.length || rows.length > maxEntries) throw Error('Enter 1 to ' + maxEntries + ' records.');
  return rows.map((row) => {
    if (row.length > keys.length) throw Error('Extra cells found. Check the template column order.');
    return Object.fromEntries(
      row.map((value, i) => {
        const key = keys[i]!;
        return [key, fuelCellValue(key, value)];
      }).filter(([key]) => !slips || key !== 'time'),
    ) as FuelRow;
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

type Report = (key: Column, message: string) => void;
function rejectField(_key: Column, message: string): never {
  throw Error(message);
}

// The editor collects every issue. Server callers stop on the first invalid field.
export function checkFuelRow(row: FuelRow, slips: boolean) {
  const errors: FuelRow = {};
  const report: Report = (key, message) => {
    errors[key] ??= message;
  };
  const parsed = slips ? readSlip(row, report) : readEntry(row, report);
  return { errors, metric: parsed.usageMetric, entry: Object.keys(errors).length ? undefined : parsed };
}

function parseFill(row: FuelRow, slip: boolean, report: Report) {
  const headings = { ...labels, ...slipLabels };
  function field(key: Column) {
    const value = row[key] ?? '';
    if (typeof value !== 'string') {
      report(key, 'Use text for ' + headings[key] + '.');
      return '';
    }
    return fuelCellValue(key, value);
  }
  function choice<T extends string>(key: Column, options: Record<string, T>) {
    const match = Object.keys(options).find((k) => k.toLowerCase() === field(key).toLowerCase());
    if (!match) report(key, 'Choose ' + headings[key] + ': ' + Object.keys(options).join(', ') + '.');
    return match ? options[match] : '';
  }
  const serial = serialKey(field('serial'));
  if (!serial) report('serial', 'Enter the serial number.');
  const issueDate = field('date').replace(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/,
    (_, d, m, y) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'),
  );
  const day = new Date(issueDate + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== issueDate)
    report('date', field('date') ? 'Use DD/MM/YYYY for the date.' : 'Enter a date.');
  const issueTime = slip ? '' : field('time').replace(/^(\d):/, '0$1:');
  if (issueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(issueTime))
    report('time', 'Use HH:MM or leave time blank.');
  if (Date.parse(issueDate + 'T' + (issueTime || '00:00') + ':00+02:00') > Date.now())
    report(
      issueTime && issueDate === new Date(Date.now() + 7200000).toISOString().slice(0, 10) ? 'time' : 'date',
      slip ? 'Choose today or an earlier date.' : 'Choose a date and time in the past.',
    );
  const volume = field('litres').replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(volume) || !(Number(volume) > 0))
    report('litres', 'Enter positive litres with up to three decimals.');
  const common = {
    serial,
    issueDate,
    issueTime: issueTime || null,
    issueTimeRecorded: !!issueTime,
    litres: Number(volume),
    choice,
    field,
  };
  const levels = {
    assetFuelPercentBefore: field('before').replace(/%$/, ''),
    assetFuelPercentAfter: field('after').replace(/%$/, ''),
  };
  const levelsInvalid = levelErrors(levels);
  if (levelsInvalid.assetFuelPercentBefore) report('before', levelsInvalid.assetFuelPercentBefore);
  if (levelsInvalid.assetFuelPercentAfter) report('after', levelsInvalid.assetFuelPercentAfter);
  const usageMetric = choice('unit', units);
  const reading = field('reading')
    .replace(',', '.')
    .replace(usageMetric === 'percentage' ? /%$/ : /$/, '');
  if (
    usageMetric === 'none'
      ? reading !== ''
      : !/^\d+(\.\d{1,2})?$/.test(reading) || (usageMetric === 'percentage' && +reading > 100)
  )
    report('reading', 'Check the reading. Leave it blank for N/A.');
  const operatorName = field('operator'),
    activityText = field('activity'),
    workAreaText = field('place'),
    note = field('notes');
  if (operatorName.length < 2) report('operator', 'Enter the operator or N/A.');
  if (
    !activityText ||
    (!slip &&
      (activityText.length < 3 || /^(work|other|general|fuel|activity|n\/?a|none)$/i.test(activityText)))
  )
    report('activity', 'Enter a specific activity.');
  if (!workAreaText) report('place', 'Enter a place, route or work area.');
  if (operatorName.length > 100) report('operator', 'Use at most 100 characters.');
  if (activityText.length > 160) report('activity', 'Use at most 160 characters.');
  if (workAreaText.length > 180) report('place', 'Use at most 180 characters.');
  if (note.length > 2000) report('notes', 'Use at most 2000 characters.');
  return {
    ...common,
    ...levels,
    usageMetric,
    usageReading: reading ? Number(reading) : null,
    operatorName,
    activityText,
    workAreaText,
    note,
  };
}

export function parseEntry(row: FuelRow) {
  return readEntry(row, rejectField);
}

function readEntry(row: FuelRow, report: Report) {
  const { choice, field, ...fill } = parseFill(row, false, report);
  return { ...fill, expectedFuelType: field('fuelType'), tankBalanceTreatment: choice('balance', balances) };
}

export function parseSlip(row: FuelRow) {
  return readSlip(row, rejectField);
}

function readSlip(row: FuelRow, report: Report) {
  if (
    ['tank', 'tankCode', 'storageId', 'fuelStorageId', 'publicFuelStorageCode'].some((key) =>
      Reflect.get(row, key),
    ) ||
    ('targetType' in row && row.targetType !== 'asset')
  ) {
    throw Error('Fuel slips require an asset serial number. Record deliveries in Fuel Storage.');
  }
  const fill = parseFill(row, true, report);
  const { field, usageMetric, usageReading } = fill;
  if (usageMetric === 'percentage') report('unit', 'Choose Hours, km or N/A.');
  function text(key: keyof typeof slipLabels, size: number) {
    const value = field(key);
    if (value.length > size) report(key, slipLabels[key] + ' exceeds ' + size + ' characters.');
    return value;
  }
  const supplierName = text('supplierName', 180);
  if (!supplierName) report('supplierName', 'Enter the supplier or garage.');
  const fuelType = slipFuels.find((v) => v.toLowerCase() === field('fuelType').toLowerCase());
  if (!fuelType) report('fuelType', 'Choose Diesel, Petrol, Paraffin or AdBlue.');
  const cardLast4 = field('cardLast4');
  if (cardLast4 && !/^\d{4}$/.test(cardLast4)) report('cardLast4', 'Use only the last four card digits.');
  function decimal(key: 'pricePerLitre' | 'totalAmount' | 'vatRate' | 'vatAmount', precision: number) {
    const value = field(key)
      .replace(',', '.')
      .replace(key === 'vatRate' ? /%$/ : /$/, '');
    if (!value) return '';
    if (
      !/^\d+(\.\d+)?$/.test(value) ||
      (value.split('.')[1]?.length || 0) > precision ||
      !Number.isSafeInteger(Math.round(+value * 10 ** precision))
    )
      report(key, 'Check ' + slipLabels[key] + '.');
    return value;
  }
  const purchase = {
    litres: field('litres').replace(',', '.'),
    pricePerLitre: decimal('pricePerLitre', 4),
    totalAmount: decimal('totalAmount', 2),
  };
  purchase.totalAmount ||= calculatePurchaseValue(purchase, 'totalAmount');
  purchase.pricePerLitre ||= calculatePurchaseValue(purchase, 'pricePerLitre');
  if (+purchase.totalAmount <= 0 || +purchase.pricePerLitre <= 0)
    report(
      field('totalAmount') && (!field('pricePerLitre') || +purchase.totalAmount <= 0)
        ? 'totalAmount'
        : 'pricePerLitre',
      'Enter a positive price per litre or total amount.',
    );
  else if (
    Math.abs(+calculatePurchaseValue(purchase, 'totalAmount') - +purchase.totalAmount) >
    0.0051 + fill.litres * 0.00005
  )
    report('totalAmount', 'Check litres, price and total. Leave price or total blank to calculate it.');
  const vatRate = decimal('vatRate', 4),
    vatAmount = decimal('vatAmount', 2);
  if (+vatRate > 100) report('vatRate', 'VAT rate cannot exceed 100%.');
  if (+purchase.totalAmount > 0 && +vatAmount > +purchase.totalAmount)
    report('vatAmount', 'VAT cannot exceed the total.');
  const vat = field('vatIncluded').toLowerCase();
  if (vat && vat !== 'yes' && vat !== 'no') report('vatIncluded', 'Choose Yes or No for VAT included.');
  return {
    serial: fill.serial,
    usageMetric,
    litres: fill.litres,
    supplierName,
    fuelType,
    documentDate: fill.issueDate,
    documentTime: fill.issueTime,
    pricePerLitre: +purchase.pricePerLitre,
    totalAmount: +purchase.totalAmount,
    assetFuelPercentBefore: fill.assetFuelPercentBefore,
    assetFuelPercentAfter: fill.assetFuelPercentAfter,
    usageNotApplicable: usageMetric === 'none',
    odometerReading: usageMetric === 'km' ? usageReading : null,
    hourMeterReading: usageMetric === 'hours' ? usageReading : null,
    operatorName: fill.operatorName,
    operatorNotApplicable: /^n\/?a$/i.test(fill.operatorName),
    activityText: fill.activityText,
    workAreaText: fill.workAreaText,
    note: text('notes', 1000),
    slipNumber: text('slipNumber', 120),
    transactionNumber: text('transactionNumber', 120),
    supplierVatNumber: text('supplierVatNumber', 40),
    vatRate: vatRate ? +vatRate : null,
    vatAmount: vatAmount ? +vatAmount : null,
    vatIncluded: vat ? vat === 'yes' : null,
    paymentMethod: text('paymentMethod', 80),
    cardType: text('cardType', 80),
    cardLast4,
    merchantNumber: text('merchantNumber', 80),
    terminalNumber: text('terminalNumber', 80),
    siteNumber: text('siteNumber', 80),
  };
}
