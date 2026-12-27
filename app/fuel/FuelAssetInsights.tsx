import ListPagination from '../../components/ListPagination';
import { useEffect, useRef, useState } from 'react';
import type { fuelAssetInsights } from '../../lib/fuel-report';
import styles from './page.module.css';

type Insights = ReturnType<typeof fuelAssetInsights>;
const number = (value: number) => value.toLocaleString('en-ZA', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

type Check = Insights['checks'][number];
export type CorrectionField = Check['field'] | 'assetFuelPercentAfter';

type LinkedSlip = { id: string; assetId: string; slipNumber: string; recordStatus: string; documentDate: string; assetFuelPercentAfter: number | null };
type Props<T extends LinkedSlip> = {
  assetId: string;
  title: string;
  metric: string;
  slips: T[];
  onCorrect?: (id:string)=>void;
  onEdit: (slip: T, field: CorrectionField) => void;
};

const pageSize = 5;
const dateOptions = { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' } as const;

function ReviewFills<T extends LinkedSlip>({assetId, metric, slips, onEdit, onCorrect, data}: Props<T> & {data: Insights}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const linked = new Map(slips.filter(s => s.assetId === assetId && s.recordStatus === 'active').map(s => [s.id, s]));
  const meter = metric === 'hours' ? 'operating hours' : metric === 'km' ? 'kilometres' : 'kilometres or operating hours';
  // A storage issue has no editable purchase price. Explain unavailable costs
  // in the calculation instead of sending the owner to an unrelated form.
  const checks = data.checks.filter(check => check.field !== 'totalAmount' || check.slipId);
  const flagged = new Set(checks.map(check => check.id));
  for (const metric of data.metrics) {
    if (!metric.low && !metric.high) continue;
    const ids = new Set(metric.latestFillIds);
    for (const fill of data.fills) {
      if (!ids.has(fill.id) || flagged.has(fill.id)) continue;
      checks.push({id:fill.id, slipId:fill.slipId, time:fill.time, source:fill.source, recordedTime:'',
        metric:metric.metric, field:'litres', reason:'Check the ' + fill.litres.toLocaleString('en-ZA') + ' L recorded for this fill.'});
      flagged.add(fill.id);
    }
  }
  function storageLink(check: {id:string}) {
    const fill = data.fills.find(row=>row.id === check.id);
    const params = new URLSearchParams({view: 'storage', storageFill: check.id, fillAsset: assetId});
    if (fill?.storageId) {
      params.set('tank',fill.storageId);
      params.set('history','1');
      params.set('editFill','1');
    }
    return '/fuel?' + params;
  }
  const excluded = data.checks?.some(check => check.field === 'documentTime');
  const rows = checks.map(check => {
    const unit = check.metric === 'hours' ? 'operating hours' : check.metric === 'km' ? 'kilometres' : meter;
    const message = check.field === 'totalAmount' ? 'Check the missing or zero fuel amounts.'
      : check.field === 'reading' && check.reason.startsWith('Record ') ? 'Enter the ' + unit + ' at the time of filling.'
      : check.field === 'reading' && check.reason.startsWith('Check readings that did not increase') ? 'Check that the ' + unit + ' increased between fills.'
      : check.reason;
    return {message, check};
  });
  const count = checks.length;
  const start = page * pageSize;
  const pages = Math.ceil(count / pageSize);
  async function edit(id: string, field: CorrectionField) {
    setError(false);
    const slip = linked.get(id);
    if (slip) return onEdit(slip, field);
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    try {
      const response = await fetch('/api/fuel?' + new URLSearchParams({insightsAsset: assetId, reviewSlip: id}),
        {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw Error();
      const result: {slip: T} = await response.json();
      if (result.slip.id !== id || result.slip.assetId !== assetId || result.slip.recordStatus !== 'active') throw Error();
      if (!controller.signal.aborted) onEdit(result.slip, field);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  return <>
    {excluded && <p className={styles.fuelWatch}>Same-day fills with an unclear order were excluded from consumption.</p>}
    {!data.metrics.length && <p>{count
      ? 'Check the flagged entries before calculating consumption.'
      : 'Record two full tanks (100%) and the ' + meter + ' at each fill.'}</p>}
    {data.metrics.length > 0 && data.waiting > 0 &&
      <p>{data.waiting} partial {data.waiting === 1 ? 'refuel' : 'refuels'} awaiting the next full tank.</p>}
    {count > 0 && <button type="button" className={styles.reviewToggle} aria-expanded={open} disabled={loading}
      onClick={() => { setOpen(!open); setPage(0); setError(false); }}>
      {open ? 'Hide review' : 'Review entries'}
    </button>}
    {open && count > 0 && <div className={styles.fillReview}>
      <ul>
        {rows.slice(start, start + pageSize).map(({message, check}) => {
          const id = check.slipId;
          const slip = id ? linked.get(id) : undefined;
          return <li key={check.id}>
            <div><strong>{check.source}{slip?.slipNumber && ' · ' + slip.slipNumber}</strong>
              {check.time !== null && ' · ' + new Date(check.time).toLocaleDateString('en-GB', dateOptions)}
            </div>
            <div>{message}</div>
            {id ? <button type="button" disabled={loading} className={styles.slipEditSection}
              onClick={() => void edit(id, check.field)}>Edit slip</button>
              : onCorrect ? <button type="button" className={styles.slipEditSection} onClick={()=>onCorrect(check.id)}>Edit fuel use</button>
              : <a className={styles.slipEditSection} href={storageLink(check)}>Edit fuel use</a>}
          </li>;
        })}
      </ul>
      {error && <p role="alert">Couldn’t open this slip. Refresh the register and try again.</p>}
      {pages > 1 && <ListPagination compact label="Fuel records to review" itemCount={count} itemLabel="record"
        page={page + 1} pageCount={pages} pageSize={pageSize} disabled={loading} onPageChange={next => setPage(next - 1)} />}
    </div>}
    <ConsumptionHelp data={data} metric={metric} />
  </>;
}

function ConsumptionHelp({data, metric}: {data: Insights; metric: string}) {
  const quantity = (value:number) => value.toLocaleString('en-ZA',{maximumFractionDigits:3});
  return <details className={styles.consumptionHelp}>
    <summary>How is this calculated?</summary>
    {data.metrics.map(m => {
      const km = m.metric === 'km';
      const unit = km ? 'km' : 'hours';
      // Do not imply that the meter ran continuously across excluded records.
      const ranges: {start:number; end:number}[] = [];
      for (const {startReading,endReading} of m.readings) {
        const last = ranges[ranges.length - 1];
        if (last && last.end === startReading) last.end = endReading;
        else ranges.push({start:startReading,end:endReading});
      }
      const volumes = m.addedLitres ?? [];
      const rounded = Math.abs(Number(m.average.toFixed(2)) - m.average) > 1e-8;
      return <div key={m.metric} className={styles.consumptionBreakdown}>
        <dl>
          <div><dt>Meter readings</dt><dd>{ranges.map(({start,end},i)=>
            <span key={i}>{quantity(start)} → {quantity(end)} {unit}</span>)}</dd></div>
          <div><dt>{ranges.length > 1 ? 'Fuel added between full tanks' : 'Fuel added after the first full tank'}</dt>
            <dd>{volumes.length > 1 && volumes.length <= 4 && volumes.map(value=>quantity(value)+' L').join(' + ') + ' = '}
              {quantity(m.litres)} L</dd></div>
        </dl>
        <strong>{quantity(m.litres)} L ÷ {quantity(m.usage)} {unit}{km ? ' × 100' : ''} {rounded ? '≈' : '='} {number(m.average)} {km ? 'L/100 km' : 'L/hour'}</strong>
        {m.cost === null ? <p>Cost per {km ? 'km' : 'hour'} is unavailable because fuel costs are missing or zero.</p>
          : m.priced < m.intervals && <p>Cost uses {m.priced} of {m.intervals} intervals with complete prices.</p>}
      </div>;
    })}
    {!data.metrics.length && <div className={styles.consumptionBreakdown}>
      <p>Count all fuel added after the first full tank through the next full tank, including partial refuels.</p>
      {metric !== 'km' && <strong>Litres ÷ hours worked = L/hour</strong>}
      {metric !== 'hours' && <strong>Litres ÷ kilometres travelled × 100 = L/100 km</strong>}
    </div>}
  </details>;
}

export function FuelAssetInsights<T extends LinkedSlip>({assetId, title, metric, slips, onEdit, onCorrect}: Props<T>) {
  const [data, setData] = useState<Insights | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setData(null);
    async function load() {
      const response = await fetch('/api/fuel?insightsAsset=' + encodeURIComponent(assetId), {
        credentials: 'include', cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const result: Insights = await response.json();
      if (!Array.isArray(result.metrics) || !Array.isArray(result.issues)) throw Error();
      if (!controller.signal.aborted) setData(result);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [assetId, attempt, slips]);
  return <section className={styles.fuelInsights} aria-label={title ? 'Fuel consumption · ' + title : 'Asset fuel consumption'} aria-live="polite">
    <h4>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M2 21h14M4 21V4q0-1 1-1h8q1 0 1 1v17M4 10h10m0 3h2q1 0 1 1v3a2 2 0 0 0 4 0V8l-4-4m4 7h-2V6"/>
      </svg>
      Fuel consumption
    </h4>
    {failed ? <p>Couldn’t load fuel use. <button type="button" className={styles.slipEditSection}
      onClick={() => retry(n => n+1)}>Try again</button></p> : !data ? <p>Checking fill history…</p> : <>
      {data.metrics.map(m => {
        const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
        const costUnit = m.metric === 'km' ? 'km' : 'hour';
        return <div key={m.metric}>
          <dl className={styles.consumptionMetrics} data-average="true">
            <div><dt>Average consumption</dt><dd>{number(m.average)} {unit}</dd></div>
            <div><dt>{m.metric === 'km' ? 'Distance travelled' : 'Hours worked'}</dt>
              <dd>{m.usage.toLocaleString('en-ZA')} {m.metric}</dd></div>
            <div><dt>Fuel cost per {costUnit}</dt><dd>{m.cost === null ? 'Unavailable' : 'R' + number(m.cost)}</dd></div>
          </dl>
          {m.low && <p className={styles.fuelWatch}>Lower consumption · {number(m.rate)} {unit} on the latest interval.
            Check for a missed fill or lighter work. The recorded litres still count.</p>}
          {m.high && <p className={styles.fuelWatch}>Check higher consumption · {number(m.rate)} {unit} on the latest fill interval.</p>}
        </div>;
      })}
      <ReviewFills assetId={assetId} metric={metric} title={title} slips={slips} onEdit={onEdit} onCorrect={onCorrect} data={data} />
    </>}
  </section>;
}

type StorageFill = {
  storageId: string; tank: string; asset: string; date: string; time: string | null;
  litres: number; operator: string; reading: number | null; metric: string; level: number | null;
};

export function StorageFillReview({id, assetId, tanks, onManage}: {
  id: string; assetId: string; tanks: string[]; onManage: (id: string) => void;
}) {
  const [fill, setFill] = useState<StorageFill | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch('/api/fuel?' + new URLSearchParams({insightsAsset: assetId, storageFill: id}),
        {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw Error();
      const result: StorageFill = await response.json();
      if (!controller.signal.aborted) setFill(result);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, assetId]);
  return <section className={styles.fuelInsights} aria-label="Selected storage fill" aria-live="polite">
    {failed ? <p>Couldn’t open this fill. It may no longer be available.</p> : !fill ? <p>Opening storage fill…</p> : <>
      <h4>{fill.tank} · {fill.asset}</h4>
      <dl className={styles.consumptionMetrics}>
        <div><dt>Fill date and time</dt><dd>{fill.time === null
          ? new Date(fill.date).toLocaleString('en-GB', {...dateOptions, hour:'2-digit', minute:'2-digit'})
          : fill.date + (fill.time ? ' · ' + fill.time.slice(0,5) : '')}</dd></div>
        <div><dt>Fuel issued</dt><dd>{fill.litres} L</dd></div>
        <div><dt>Meter reading</dt><dd>{fill.reading == null ? 'Not recorded' : fill.reading + ' ' + fill.metric}</dd></div>
        <div><dt>After filling</dt><dd>{fill.level == null ? 'Not recorded' : fill.level + '%'}</dd></div>
        <div><dt>Operator</dt><dd>{fill.operator || 'Not recorded'}</dd></div>
      </dl>

      {tanks.includes(fill.storageId) && <button type="button" className={styles.slipEditSection}
        onClick={() => onManage(fill.storageId)}>Open fuel history</button>}
    </>}
    <a className={styles.slipEditSection} href="/fuel?view=slips">Back to Fuel Slips</a>
  </section>;
}
