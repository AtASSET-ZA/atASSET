import loadTs from './helpers/load-ts.cjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import reportTheme from './helpers/report-theme.cjs';
const { REPORT_THEME_CSS } = reportTheme;

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const reportRoute = read('lib/fuel-report.ts') + read('app/api/fuel/report/route.ts');
const fuelLedger = read('lib/fuel-ledger.ts');
const fuelIssueRoute = read('app/api/fuel-scan/storage/[publicFuelStorageCode]/issue/route.ts');

function loadReportHelpers() {
  const start = reportRoute.indexOf('type ReportFormat');
  const end = reportRoute.indexOf('function styled(');
  assert.notEqual(start, -1, 'report helper start marker must exist');
  assert.notEqual(end, -1, 'report helper end marker must exist');

  const helperSource = `${reportRoute.slice(start, end)}\nmodule.exports = { buildReportHtml, fuelAssetInsights, calculateFuelConsumption, calculateAssetDieselBeforeFill, eventIssuedDateTime, eventWorkActivityLabel, eventWorkAreaLabel, renderFuelEventTable, eventGaugeIncrease, assetDieselBeforeFillFormula };`;
  const output = ts.transpileModule(helperSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    fileName: 'fuel-report-helpers.ts',
  }).outputText;
  const compiled = { exports: {} };
  Function('module', 'exports', 'REPORT_THEME_CSS', output)(compiled, compiled.exports, REPORT_THEME_CSS);
  return compiled.exports;
}

const helpers = loadReportHelpers();

test('fuel report retains the actual activity and never substitutes the supplier for a missing work area', () => {
  const event = fuelEvent({ sourceType: 'fuel_slip', fuelSlipSupplierName: 'Engen George', activityText: 'Delivering feed to Farm A', workAreaText: '' });
  assert.equal(helpers.eventWorkActivityLabel(event), 'Delivering feed to Farm A');
  assert.equal(helpers.eventWorkAreaLabel(event), '-');
});

function fuelEvent(overrides = {}) {
  return {
    id: 'event-1',
    storageId: 'storage-1',
    storageName: 'Main Diesel Tank',
    storagePublicCode: 'FUEL-ONE',
    eventType: 'asset_issue',
    sourceType: '',
    sourceLabel: '',
    fuelSlipId: '',
    fuelSlipTargetType: '',
    fuelSlipSupplierName: '',
    fuelSlipFuelType: '',
    fuelSlipDocumentDate: '',
    fuelSlipDocumentTime: '',
    fuelSlipExtractionStatus: '',
    fuelSlipReviewRequired: false,
    fuelSlipReviewStatus: '',
    totalAmount: null,
    documentFileUrl: '',
    paymentMethod: '',
    cardNumberMasked: '',
    assetId: 'asset-1',
    assetTitle: '2023 Toyota Hilux Single Cab',
    assetPlateLabel: 'A4P-001218',
    assetSerialNumber: 'VIN-TEST-12345',
    litres: 60.3,
    storageLevelBefore: 2108.6,
    storageLevelAfter: 2048.3,
    assetFuelPercentBefore: 25,
    assetFuelPercentAfter: 100,
    assetUsageReading: 111683,
    assetUsageMetric: 'km',
    operatorName: 'Gerald',
    activityText: 'Transport workers to town',
    workAreaText: 'Skimmelkrans Boerdery',
    note: 'Verified fuel movement',
    latitude: -34.024051,
    longitude: 22.383678,
    locationText: '',
    isLateEntry: false,
    issueDate: '2026-08-15',
    issueTime: '16:49',
    issueTimeRecorded: true,
    issueAtIso: '2026-08-15T14:49:00.000Z',
    entryAddedAtIso: '2026-08-15T14:49:00.000Z',
    addedByUserId: 'user-1',
    addedByName: 'Gerald',
    addedByEmail: '',
    lateEntryReason: '',
    evidenceType: '',
    evidenceReference: '',
    evidenceStatus: '',
    evidenceFileName: '',
    evidenceFileUrl: '',
    tankBalanceTreatment: '',
    linkedAdjustmentEventId: '',
    linkedMissingEntryEventId: '',
    adjustmentKind: '',
    idempotencyKey: '',
    gpsCaptureStatus: 'captured',
    workUseExcluded: false,
    workUseExclusionReason: '',
    createdAtIso: '2026-08-15T14:49:00.000Z',
    ...overrides,
  };
}

test('litres before fill uses the captured gauge increase', () => {
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent()), 20.1);
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent({ litres: 70, assetFuelPercentBefore: 10 })), 7.778);
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent({ assetFuelPercentBefore: 100, assetFuelPercentAfter: 100 })), null);
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent({ assetFuelPercentBefore: null })), null);
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent({ assetFuelPercentAfter: 75 })), null);
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent({ assetFuelPercentBefore: -10 })), null);
  assert.equal(helpers.calculateAssetDieselBeforeFill(fuelEvent({ litres: 0 })), null);
});

test('PDF fuel entries use seven readable columns and preserve every detail underneath', () => {
  const html = helpers.renderFuelEventTable([
    fuelEvent(),
    fuelEvent({
      id: 'event-2',
      isLateEntry: true,
      issueDate: '2026-07-01',
      issueTimeRecorded: false,
      entryAddedAtIso: '2026-08-16T08:15:00.000Z',
      lateEntryReason: 'Paper log captured later',
      evidenceStatus: 'evidence_supplied_review_required',
      tankBalanceTreatment: 'already_reflected',
    }),
  ]);

  assert.equal((html.match(/<th>/g) ?? []).length, 7);
  assert.equal((html.match(/class="assetReportFuelEventGroup"/g) ?? []).length, 2);
  assert.equal((html.match(/colspan="7"/g) ?? []).length, 4);
  assert.equal((html.match(/class="assetReportFuelIdentityRow"/g) ?? []).length, 2);
  assert.match(html, /Serial \/ VIN: <b>VIN-TEST-12345<\/b>/);
  assert.match(html, /Register \/ plate ID: <b>A4P-001218<\/b>/);
  assert.match(html, /Storage balance/);
  assert.match(html, /2[\s,]?108[,.]6 L to 2[\s,]?048[,.]3 L/);
  assert.match(html, /25% to 100%/);
  assert.match(html, /75% · Filled to full/);
  assert.match(html, /Estimated fuel left in asset before filling/);
  assert.match(html, /Transport workers to town/);
  assert.match(html, /Skimmelkrans Boerdery/);
  assert.match(html, /GPS -34\.024051, 22\.383678/);
  assert.match(html, /Paper log captured later/);
  assert.match(html, /Evidence supplied/);
  assert.match(html, /Already reflected/);
});

test('fuel-slip entries use the document date rather than the later upload date', () => {
  const event = fuelEvent({
    sourceType: 'fuel_slip',
    fuelSlipDocumentDate: '2026-08-10',
    fuelSlipDocumentTime: '08:30',
    createdAtIso: '2026-08-17T12:00:00.000Z',
    entryAddedAtIso: '2026-08-17T12:00:00.000Z',
  });

  assert.match(helpers.eventIssuedDateTime(event), /10 Aug 2026/);
  assert.match(helpers.eventIssuedDateTime(event), /08:30/);
  assert.doesNotMatch(helpers.eventIssuedDateTime(event), /17 Aug 2026/);
  assert.match(helpers.renderFuelEventTable([event]), /Entry Added On/);
  assert.match(helpers.renderFuelEventTable([event]), /17 Aug 2026/);
});

test('fuel-slip activity and work-area columns contain the fields named by their headers', () => {
  const event = fuelEvent({
    sourceType: 'fuel_slip',
    fuelSlipSupplierName: 'Example Fuel Supplier',
    fuelSlipFuelType: 'diesel',
    activityText: 'Planting',
    workAreaText: 'Block S2',
  });

  assert.equal(helpers.eventWorkActivityLabel(event), 'Planting');
  assert.equal(helpers.eventWorkAreaLabel(event), 'Block S2');
});

test('work-use exclusions stay visible without changing physical litres', () => {
  const event = fuelEvent({
    litres: 42.5,
    workUseExcluded: true,
    workUseExclusionReason: 'Generator serving normal houses',
  });
  const html = helpers.renderFuelEventTable([event]);

  assert.match(html, /42[,.]5 L/);
  assert.match(html, /Excluded from work use/);
  assert.match(html, /Generator serving normal houses/);
});

test('complete reports are not silently capped and scan responses stay intentionally small', () => {
  assert.ok(fuelLedger.includes('const limit = options.limit === undefined ? null'));
  assert.ok(fuelLedger.includes('return limit === null ? sortedEvents : sortedEvents.slice(0, limit)'));
  assert.ok(fuelLedger.includes("const eventDateExpression = `coalesce(${fuelSlipReportDateSql('fs')}, e.issue_at, e.created_at)`"));
  assert.match(fuelLedger, /filter \+= ` and \$\{eventDateExpression\} >=/);
  assert.match(fuelLedger, /filter \+= ` and \$\{eventDateExpression\} </);
  assert.match(fuelIssueRoute, /storageId: access\.storage\.id,\s+limit: 20,/);
  assert.doesNotMatch(fuelIssueRoute, /recentEvents\.slice\(0, 20\)/);
});

test('the printable report does not claim a false one-page count', () => {
  const html = helpers.buildReportHtml({
    title: 'Fuel Ledger Report',
    subtitle: 'All fuel movements.',
    generatedAt: '17 Aug 2026, 14:50',
    ownerEmail: 'owner@example.com',
    ownerDetails: {
      businessName: 'Example Farm',
      contactDetails: '012 345 6789',
      businessEmail: 'owner@example.com',
      locationAddress: 'George, Western Cape',
    },
    logoUrl: '',
    dateRangeLabel: 'All available entries',
    storageName: 'All storage units + slips',
    storageCode: 'All storage QR codes + slips',
    storageFuelType: 'All fuel types',
    totalIssued: 60.3,
    totalWorkUseIssued: 60.3,
    totalExcludedIssued: 0,
    totalStockIn: 0,
    currentLitres: 2048.3,
    storageCount: 1,
    eventCount: 1,
    events: [fuelEvent()],
    xlsxUrl: '/api/fuel/report?format=xlsx',
  });

  assert.doesNotMatch(html, /Page 1 of 1/);
  assert.match(html, /Complete fuel ledger/);
  assert.doesNotMatch(html, /nth-child\((?:1[1-9]|[2-9][0-9])\)/);
  assert.match(html, /page-break-inside: avoid/);
  assert.match(html, /Work-use Recorded/);
  assert.match(html, /not, by itself, a tax determination/);
});


test('each identity stays inside its own entry and escapes missing or unsafe identifiers', () => {
  const html = helpers.renderFuelEventTable([
    fuelEvent({assetTitle:'Tractor One',assetSerialNumber:'VIN<one>',activityText:'Plant maize'}),
    fuelEvent({assetTitle:'Tractor Two',assetSerialNumber:'',activityText:'Spray field'}),
  ]);
  const groups = html.match(/<tbody[\s\S]*?<\/tbody>/g);
  assert.match(groups[0], /Tractor One/);
  assert.match(groups[0], /VIN&lt;one&gt;/);
  assert.match(groups[0], /Plant maize/);
  assert.doesNotMatch(groups[0], /Tractor Two|Spray field/);
  assert.match(groups[1], /Serial \/ VIN: <b>Not recorded/);
  assert.match(groups[1], /Tractor Two/);
});


test('gauge increases use percent labels for full and partial fills and omit invalid readings', () => {
  assert.equal(helpers.eventGaugeIncrease(fuelEvent()), '75% · Filled to full');
  assert.equal(helpers.eventGaugeIncrease(fuelEvent({assetFuelPercentBefore: 25, assetFuelPercentAfter: 75})), '50% · Partial fill');
  for (const values of [{assetFuelPercentBefore: null}, {assetFuelPercentAfter: 101}, {assetFuelPercentBefore: 80, assetFuelPercentAfter: 75}]) {
    assert.equal(helpers.eventGaugeIncrease(fuelEvent(values)), '');
  }
});

test('Excel remaining-fuel estimate uses fractional percentage cells and the same ratio as PDF', () => {
  const formula = helpers.assetDieselBeforeFillFormula(8);
  assert.match(formula, /L8<1,M8=1/);
  assert.doesNotMatch(formula, /[LM]8[<=>]100/);
  assert.match(formula, /ROUND\(F8\*L8\/\(M8-L8\),3\)/);
  const litres = 60.3, before = 0.25, after = 1;
  assert.equal(Math.round(litres * before / (after - before) * 1000) / 1000,
    helpers.calculateAssetDieselBeforeFill(fuelEvent()));
});

test('recorded issue dates remain distinct without late-entry labels', () => {
  const html = helpers.renderFuelEventTable([fuelEvent({ isLateEntry: true, latitude: null, longitude: null, issueDate: '2026-07-01', issueTimeRecorded: false, entryAddedAtIso: '2026-08-16T08:15:00.000Z', lateEntryReason: 'Paper log captured later' })]);
  assert.doesNotMatch(html, /late[ -]entr/i);
  assert.match(html, /2026-07-01/);
  assert.match(html, /16 Aug 2026/);
  assert.match(html, /GPS not recorded/);
  assert.match(html, /Paper log captured later/);
});

function consumptionEvents(rows, daysApart = 1) {
  return rows.map((row, index) => fuelEvent({
    id: `fill-${index}`, createdAtIso: `2026-08-${String(index * daysApart + 1).padStart(2, '0')}T10:00:00Z`,
    assetUsageReading: 1000 + index * 100, litres: 10, ...row,
  }));
}

test('consumption excludes the first fill, includes partial fills, and weights by distance', () => {
  const records = consumptionEvents([
    { litres: 90 }, { litres: 5, assetFuelPercentAfter: 60 },
    { litres: 15 }, { litres: 40, assetUsageReading: 1600, workUseExcluded: true },
    { litres: 20, assetUsageReading: 1700, assetFuelPercentAfter: 80 },
  ]);
  assert.deepEqual(helpers.calculateFuelConsumption(records.reverse()), [{ metric: 'km', litres: 60, usage: 600, intervals: 2, average: 10 }]);
});

test('hour consumption uses litres per hour and cannot mix assets or meter units', () => {
  assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([
    { assetUsageMetric: 'hours', assetUsageReading: 10 },
    { assetUsageMetric: 'hours', assetUsageReading: 15, litres: 20 },
  ])), [{ metric: 'hours', litres: 20, usage: 5, intervals: 1, average: 4 }]);
  assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([{}, { assetId: 'other' }])), []);
  assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([{}, { assetUsageMetric: 'hours' }])), []);
});

test('invalid records break intervals and later full fills establish a new baseline', () => {
  for (const invalid of [
    { assetUsageReading: null }, { assetUsageReading: 1000 }, { assetUsageReading: 900 },
    { assetUsageMetric: '' }, { litres: 0 }, { litres: NaN },
    { fuelSlipReviewRequired: true }, { fuelSlipExtractionStatus: 'needs_review' },
  ]) {
    const result = helpers.calculateFuelConsumption(consumptionEvents([{}, invalid, {}, {}]));
    assert.equal(result.length, 1);
    // A reset full fill may anchor the next interval; invalid data never contributes fuel.
    assert.ok(result[0].intervals >= 1);
    assert.ok(Number.isFinite(result[0].average));
    assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([{}, invalid])), []);
  }
  assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([{}, { createdAtIso: '' }, {}])), []);
});

test('document and late issue dates take precedence over upload dates', () => {
  const records = consumptionEvents([
    { sourceType: 'fuel_slip', fuelSlipDocumentDate: '2026-01-01', fuelSlipDocumentTime: '', createdAtIso: '2026-10-01T10:00:00Z' },
    { isLateEntry: true, issueDate: '2026-01-05', issueTimeRecorded: false, createdAtIso: '2026-09-01T10:00:00Z' },
  ]);
  assert.equal(helpers.calculateFuelConsumption(records)[0].average, 10);
  records[1].issueDate = '2026-01-01';
  // Distinct readings establish the order even if neither entry supplied a time.
  assert.equal(helpers.calculateFuelConsumption([...records].reverse())[0].average, 10);
  records[1].assetUsageReading = records[0].assetUsageReading;
  assert.deepEqual(helpers.calculateFuelConsumption(records), []);
});

test('partial-only and unknown-unit history never fabricate consumption', () => {
  assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([{ assetFuelPercentAfter: 75 }, { assetFuelPercentAfter: 80 }])), []);
  assert.deepEqual(helpers.calculateFuelConsumption(consumptionEvents([{ assetUsageMetric: '' }, { assetUsageMetric: '' }])), []);
  assert.deepEqual(helpers.calculateFuelConsumption([]), []);
});

test('asset rates include partial purchases and only fully priced intervals contribute to cost', () => {
  const {metrics,issues} = helpers.fuelAssetInsights(consumptionEvents([
    {totalAmount: 999}, {assetFuelPercentAfter: 60, litres: 5, totalAmount:100},
    {litres:15, totalAmount:300}, {totalAmount:null}, {totalAmount:200}, {litres:12, totalAmount:240},
  ]).reverse());
  const [km] = metrics;
  assert.equal(km.rate,12);
  assert.equal(km.baseline,10);
  assert.equal(km.high,true);
  assert.equal(km.cost,840/400);
  assert.equal(km.priced,3);
  assert.deepEqual(km.trend,[10,10,10,12]);
  assert.match(issues.join(' '),/missing or zero/);
});

test('hourly rates require sufficient history for an alert and exclude invalid gaps', () => {
  const events = consumptionEvents([{}, {assetUsageReading:null}, {}, {litres:500,totalAmount:10000},
    {assetFuelPercentAfter:75}], 5).map(e => ({...e,assetUsageMetric:'hours'}));
  const {metrics:[hours],issues} = helpers.fuelAssetInsights(events);
  assert.equal(hours.rate,5);
  assert.equal(hours.cost,100);
  assert.equal(hours.high,false);
  assert.equal(hours.baseline,null);
  assert.match(issues.join(' '),/kilometres or hours/);
  assert.match(issues.join(' '),/Partial fills/);
  assert.match(helpers.fuelAssetInsights(events.slice(0,2)).issues.join(' '), /Two full tanks/);
});

test('price warnings compare only earlier completed purchases of the same grade within 90 days', () => {
  const source = read('lib/fuel-price.ts');
  const target = {};
  new Function('exports', ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(target);
  const current = {id:'now',fuelType:'Diesel 50ppm',documentDate:'2026-12-23',documentTime:'10:00',litres:10,totalAmount:230};
  const prior = [210,190,200].map((totalAmount,i)=>({...current,id:String(i),documentDate:'2026-12-20',totalAmount}));
  const warn = target.fuelPriceWarning;
  assert.match(warn(current,prior),/15%.*20.00/);
  assert.equal(warn({...current,totalAmount:229},prior),null);
  for (const patch of [{fuelType:'Diesel 10ppm'}, {recordStatus:'voided'}, {reviewRequired:true}, {documentDate:'2026-12-24'},
    {documentDate:'2026-02-01'}, {documentDate:current.documentDate,documentTime:''}, {id:current.id}]) {
    assert.equal(warn(current,[prior[0],prior[1],{...prior[2],...patch}]),null);
  }
});

test('review identifies the affected slip and storage fills without inventing missing prices for open intervals', () => {
  const records = consumptionEvents([
    { sourceType: 'fuel_slip', fuelSlipId: 's1', fuelSlipDocumentDate: '2026-08-02', fuelSlipDocumentTime: '' },
    {assetUsageReading:1000,litres:11}, {assetUsageReading: null}, {totalAmount: 200}, {totalAmount: 0},
    {assetFuelPercentAfter: 50, totalAmount: null},
  ]);
  const {checks, metrics} = helpers.fuelAssetInsights(records);
  assert.deepEqual(checks.map(c => c.id), ['fill-0','fill-2','fill-4']);
  assert.equal(checks[0].slipId, 's1');
  assert.equal(checks[1].slipId, null);
  assert.match(checks[0].reason, /same-day/);
  assert.match(checks[1].reason, /kilometres or hours/);
  assert.equal(metrics[0].usage, 100);
  assert.equal(metrics[0].cost, null);
});

test('same full tanks use different consumption units for kilometres and hours', () => {
  for (const metric of ['km','hours']) {
    const events = consumptionEvents([{}, {litres: 500, totalAmount: 10000}], 5)
      .map(event => ({...event, assetUsageMetric: metric}));
    const {metrics: [result], checks} = helpers.fuelAssetInsights(events);
    assert.equal(result.average, metric === 'km' ? 500 : 5);
    assert.equal(result.usage, 100);
    assert.equal(result.cost, 100);
    assert.deepEqual(checks, []);
  }
});

test('review routes distinguish ambiguous times from missing readings for both meter types', () => {
  for (const metric of ['hours', 'km']) {
    const fills = consumptionEvents([
      {sourceType:'fuel_slip', fuelSlipId:'a', fuelSlipDocumentDate:'2026-08-02', fuelSlipDocumentTime:''},
      {assetUsageReading:1000,litres:11}, {assetUsageReading:null}, {litres:0}, {fuelSlipReviewRequired:true},
      {}, {totalAmount:0},
    ]).map((fill, i) => ({...fill, assetUsageMetric: metric, assetUsageReading: i >= 5 ? 1000 + i : fill.assetUsageReading}));
    const {checks} = helpers.fuelAssetInsights(fills);
    assert.deepEqual(checks.map(c => c.field), ['documentTime', 'reading', 'litres', 'review', 'totalAmount']);
    assert.ok(checks.every(c => c.metric === metric));
    assert.equal(checks[0].recordedTime, '');
    assert.equal(helpers.fuelAssetInsights(fills).comparisons['2026-08-02'][0].time, '12:00');
    assert.equal(checks[1].slipId, null);
    fills[0].fuelSlipDocumentDate = '';
    assert.equal(helpers.fuelAssetInsights(fills).checks[0].field, 'documentDate');
  }
});

test('same-day review keeps recorded times for comparison without counting them as missing', () => {
  for (const assetUsageMetric of ['km', 'hours']) {
    const events = consumptionEvents(['', '10:02', '10:03', '11:02', '11:03'].map((time, index) => ({
      sourceType: 'fuel_slip', fuelSlipDocumentDate: '2026-12-19', fuelSlipDocumentTime: time,
      fuelSlipId: String(index), assetUsageMetric, totalAmount: 100, assetUsageReading: 100 + index * (assetUsageMetric === 'hours' ? 0.01 : 1),
    })));
    const review = helpers.fuelAssetInsights(events);
    assert.deepEqual(review.checks.map(c => c.slipId), ['0']);
    assert.deepEqual(review.comparisons['2026-12-19'].map(c => c.time), ['10:02','10:03','11:02','11:03']);
    assert.equal(review.metrics.length, 0);
    events[0].fuelSlipDocumentTime = '10:02';
    const tied = helpers.fuelAssetInsights(events);
    assert.deepEqual(tied.checks.map(c => c.slipId), ['0','1']);
    events[0].fuelSlipDocumentTime = '00:00';
    const fixed = helpers.fuelAssetInsights(events);
    assert.deepEqual(fixed.checks, []);
    assert.equal(fixed.metrics[0].intervals, 4);
  }
});

test('impossible meter jumps are reviewable but excluded from cards, prices and reports', () => {
  for (const metric of ['hours','km']) for (const slip of [true,false]) {
    const events = consumptionEvents([2999,8600,8610,8612].map((reading,i) => {
      const date = '2026-07-' + (10 + i);
      return {assetUsageMetric:metric,assetUsageReading:reading,litres:50,totalAmount:100,
        ...(slip ? {sourceType:'fuel_slip',fuelSlipId:String(i),fuelSlipDocumentDate:date,fuelSlipDocumentTime:'10:00'}
          : {createdAtIso:date+'T08:00:00Z'})};
    }));
    const bad = events.slice(0,2);
    assert.deepEqual(helpers.calculateFuelConsumption(bad),[]);
    const {checks,metrics} = helpers.fuelAssetInsights(events);
    assert.equal(checks.length,1);
    assert.equal(checks[0].field,'reading');
    assert.equal(checks[0].slipId,slip?'1':null);
    assert.match(checks[0].reason, metric==='km'?/200 km\/h/:/time between fills/);
    assert.equal(metrics[0].usage,2);
    assert.equal(metrics[0].cost,50);
    assert.deepEqual(metrics[0].readings,[{startReading:8610,endReading:8612}]);
    events[1].assetUsageReading=3004;
    assert.equal(helpers.fuelAssetInsights(bad).metrics[0].usage,5);
  }
});

test('same-day 2 999 to 8 600 hours and impossible partial fills never yield a rate', () => {
  const events = consumptionEvents([2999,8600].map(assetUsageReading => ({
    assetUsageMetric:'hours',assetUsageReading,litres:50,isLateEntry:true,issueDate:'2026-07-10',issueTimeRecorded:false,
  })));
  assert.deepEqual(helpers.fuelAssetInsights(events).metrics,[]);
  assert.equal(helpers.fuelAssetInsights(events).checks[0].field,'reading');
  events[1].assetUsageReading=3019;
  assert.equal(helpers.fuelAssetInsights(events).metrics[0].usage,20);
  const partial={...events[1],id:'partial',assetFuelPercentAfter:70};
  events[1].assetUsageReading=3025;
  assert.deepEqual(helpers.calculateFuelConsumption([events[0],partial,events[1]]),[]);
});

test('date-only mixed fills allow the full possible window while timed readings use elapsed time', () => {
  for (const assetUsageMetric of ['hours','km']) {
    const rate = assetUsageMetric==='hours'?1:200;
    const events = consumptionEvents([
      {sourceType:'fuel_slip',fuelSlipDocumentDate:'2026-08-01',fuelSlipDocumentTime:'',assetUsageReading:0},
      {createdAtIso:'2026-08-02T00:00:00Z',assetUsageReading:26*rate},
    ]).map(e=>({...e,assetUsageMetric}));
    assert.equal(helpers.calculateFuelConsumption(events)[0].usage,26*rate);
    events[0].fuelSlipDocumentTime='01:00';
    assert.deepEqual(helpers.calculateFuelConsumption(events),[]);
    events[1].assetUsageReading=25*rate;
    assert.equal(helpers.calculateFuelConsumption(events)[0].usage,25*rate);
  }
});

test('date-only slips with an impossible daily span can be reviewed without entering times', () => {
  for (const assetUsageMetric of ['km','hours']) {
    const fills = consumptionEvents([2999,8600].map((assetUsageReading,i)=>({
      assetUsageMetric,assetUsageReading,sourceType:'fuel_slip',fuelSlipDocumentDate:'2026-07-10',
      fuelSlipDocumentTime:'',fuelSlipId:String(i),
    })));
    const {checks,metrics} = helpers.fuelAssetInsights(fills);
    assert.equal(metrics.length,0);
    assert.deepEqual(checks.map(c=>c.field),['reading','reading']);
    assert.match(checks[0].reason,/too far apart/);
  }
});

for (const metric of ['hours','km']) {
  test(metric + ': edits, deletions and backdated partial fills recalculate without reusing suspect readings',()=>{
    const fill = (reading,litres=10,level=100)=>({assetUsageMetric:metric,assetUsageReading:reading,litres,assetFuelPercentAfter:level});
    const scale = metric==='km'?100:1;
    const insights = rows=>helpers.fuelAssetInsights(consumptionEvents(rows));
    for (const bad of [99,100]) {
      const result=insights([fill(100),fill(bad),fill(110)]);
      assert.equal(result.status,'Insufficient information');
      assert.match(result.fills[1].outcome,/Excluded/);
      assert.equal(insights([fill(100),fill(bad),fill(110),fill(120)]).metrics[0].usage,10);
    }
    const entries=consumptionEvents([fill(100),{...fill(105,20,70),sourceType:'fuel_slip',fuelSlipId:'s1',
      fuelSlipDocumentDate:'2026-08-02',fuelSlipDocumentTime:'12:00'},fill(110,60)]);
    const result=helpers.fuelAssetInsights(entries.slice().reverse());
    assert.equal(result.metrics[0].average,8*scale);
    assert.equal(result.status,'Reliable');
    assert.match(result.fills[0].outcome,/Starting/);
    assert.match(result.fills[1].outcome,/Counted/);
    assert.equal(helpers.fuelAssetInsights([entries[0],entries[2]]).metrics[0].average,6*scale);
    entries[2].litres=65;
    assert.equal(helpers.fuelAssetInsights(entries).metrics[0].average,8.5*scale);
    entries[2].assetTankLitres=60;
    assert.equal(helpers.fuelAssetInsights(entries).metrics.length,0);
    assert.match(helpers.fuelAssetInsights(entries).checks.at(-1).reason,/capacity/);
    const duplicate={...entries[1],id:'storage',sourceType:'desktop_late_entry',isLateEntry:true,issueTimeRecorded:false,issueDate:'2026-08-02'};
    const pair=helpers.fuelAssetInsights([entries[0],entries[1],duplicate]);
    assert.equal(pair.checks.filter(c=>c.reason.includes('duplicate')).length,2);
    assert.equal(pair.metrics.length,0);
    const low=insights([fill(100),fill(110),fill(120),fill(130),fill(140,3)]);
    assert.equal(low.metrics[0].low,true);
    assert.equal(low.status,'Check entries');
    assert.equal(low.metrics[0].litres,33);
  });
}

test('date-only slip PDFs keep the South African calendar date across month and year boundaries', () => {
  for (const [fuelSlipDocumentDate, expected] of [
    ['2026-08-30', '30 Aug 2026'], ['2026-03-06', '6 Mar 2026'], ['2026-01-01', '1 Jan 2026'],
  ]) {
    const event = fuelEvent({ sourceType:'fuel_slip', fuelSlipDocumentDate, fuelSlipDocumentTime:'' });
    assert.equal(helpers.eventIssuedDateTime(event).replace(/^0/, ''), expected);
  }
});

test('PDF and Excel show signed stock adjustments and preserve ordinary issue volumes', () => {
  const {buildFuelWorkbook} = loadTs('lib/fuel-report.ts', {
    './report-theme.ts': reportTheme, './simple-xlsx.ts': {reportExcelDate: () => 0},
  });
  for (const [eventType, before, after, litres, expected] of [
    ['adjustment', 7092, 7000, 92, -92], ['adjustment', 7000, 7000, 0, 0],
    ['adjustment', 6990, 7000, 10, 10], ['asset_issue', 7060, 7000, 60, 60],
    ['adjustment', null, null, 4, 4],
  ]) {
    const event = fuelEvent({eventType, storageLevelBefore:before, storageLevelAfter:after, litres});
    assert.ok(helpers.renderFuelEventTable([event]).includes('<strong>'+expected+' L</strong>'));
    const sheets = buildFuelWorkbook({events:[event], ownerDetails:{}, storageOnly:true});
    assert.equal(sheets[1].rows.at(-1)[5].value, expected);
  }
});
