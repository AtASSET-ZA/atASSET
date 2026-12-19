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
};
export const slipLabels = {
  serial: labels.serial,
  tank: 'Tank code',
  supplierName: 'Supplier / garage',
  date: labels.date,
  time: labels.time,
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
export const slipUnits = ['Hours', 'km', 'N/A'];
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
    keysInOrder.find((k) => headings[k]?.toLowerCase() === value.trim().toLowerCase()),
  );
  const hasHeader = header.includes('serial') || header.filter(Boolean).length >= 2;
  if (
    hasHeader &&
    (header.includes(undefined) ||
      (!header.includes('serial') && !(slips && header.includes('tank'))) ||
      new Set(header).size !== header.length)
  )
    throw Error('Use unique template headings including Serial number. Remove unknown columns.');
  // Full template rows follow the download order. Partial ranges follow the visible sheet.
  const templateRange = !start && cells.some((row) => row.length === keysInOrder.length || (visible && row.length > visible.length));
  const keys = hasHeader ? header : (visible && !templateRange ? visible : keysInOrder).slice(start);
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

function parseFill(row: FuelRow, slip: boolean) {
  const headings = { ...labels, ...slipLabels };
  function field(key: Column) {
    const value = row[key] ?? '';
    if (typeof value !== 'string') throw Error('Use text for ' + headings[key] + '.');
    return value.trim();
  }
  function choice<T extends string>(key: Column, options: Record<string, T>) {
    const match = Object.keys(options).find((k) => k.toLowerCase() === field(key).toLowerCase());
    if (!match) throw Error('Choose ' + headings[key] + ': ' + Object.keys(options).join(', ') + '.');
    return options[match];
  }
  const serial = serialKey(field('serial'));
  const tank = slip ? serialKey(field('tank')) : '';
  if (!serial && !tank)
    throw Error(slip ? 'Enter a serial number or tank code.' : 'Enter the serial number.');
  if (serial && tank) throw Error('Use either a serial number or a tank code, never both.');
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
  const common = {
    serial,
    tank,
    issueDate,
    issueTime: issueTime || null,
    issueTimeRecorded: !!issueTime,
    litres: Number(volume),
    choice,
    field,
  };
  if (tank) {
    if (
      (['before', 'after', 'unit', 'reading', 'operator', 'activity', 'place'] as const).some((k) => field(k))
    )
      throw Error('Leave levels, usage and work details blank for tank purchases.');
    return {
      ...common,
      assetFuelPercentBefore: '',
      assetFuelPercentAfter: '',
      usageMetric: 'none' as const,
      usageReading: null,
      operatorName: '',
      activityText: '',
      workAreaText: '',
      note: field('notes'),
    };
  }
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
  if (
    !activityText ||
    (!slip &&
      (activityText.length < 3 || /^(work|other|general|fuel|activity|n\/?a|none)$/i.test(activityText)))
  )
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
  const { choice, field, tank, ...fill } = parseFill(row, false);
  return { ...fill, tankBalanceTreatment: choice('balance', balances) };
}

export function parseSlip(row: FuelRow) {
  const fill = parseFill(row, true);
  const { field, usageMetric, usageReading } = fill;
  if (usageMetric === 'percentage') throw Error('Choose Hours, km or N/A.');
  function text(key: keyof typeof slipLabels, size: number) {
    const value = field(key);
    if (value.length > size) throw Error(slipLabels[key] + ' exceeds ' + size + ' characters.');
    return value;
  }
  const supplierName = text('supplierName', 180);
  if (!supplierName) throw Error('Enter the supplier or garage.');
  const fuelType = slipFuels.find((v) => v.toLowerCase() === field('fuelType').toLowerCase());
  if (!fuelType) throw Error('Choose Diesel, Petrol, Paraffin or AdBlue.');
  const cardLast4 = field('cardLast4');
  if (cardLast4 && !/^\d{4}$/.test(cardLast4)) throw Error('Use only the last four card digits.');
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
      throw Error('Check ' + slipLabels[key] + '.');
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
    throw Error('Enter a positive price per litre or total amount.');
  if (
    Math.abs(+calculatePurchaseValue(purchase, 'totalAmount') - +purchase.totalAmount) >
    0.0051 + fill.litres * 0.00005
  )
    throw Error('Check litres, price and total. Leave price or total blank to calculate it.');
  const vatRate = decimal('vatRate', 4),
    vatAmount = decimal('vatAmount', 2);
  if (+vatRate > 100 || +vatAmount > +purchase.totalAmount) throw Error('Check the VAT rate and amount.');
  const vat = field('vatIncluded').toLowerCase();
  if (vat && vat !== 'yes' && vat !== 'no') throw Error('Choose Yes or No for VAT included.');
  return {
    serial: fill.serial,
    tank: fill.tank,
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
