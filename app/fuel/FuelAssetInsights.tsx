import { useEffect, useState } from 'react';
import type { fuelAssetInsights } from '../../lib/fuel-report';
import styles from './page.module.css';

type Insights = ReturnType<typeof fuelAssetInsights>;
const number = (value: number) => value.toLocaleString('en-ZA', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

type Check = Insights['checks'][number];
export type CorrectionField = Check['field'] | 'assetFuelPercentAfter';

type Props = {assetId:string; title:string; metric:string; slips:readonly unknown[]};
const dateOptions = { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' } as const;

function ConsumptionSummary({data, metric}: {data: Insights; metric:string}) {
  const canComplete = data.hasAnchor && !data.checks.some(check => check.field !== 'totalAmount');
  return <>
    {!data.metrics.length && <p>{canComplete
      ? 'Fill your tank to 100% again to calculate consumption.'
      : 'Insufficient information to calculate consumption.'}</p>}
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
          <div><dt>Fuel added between full tanks</dt>
            <dd>{volumes.length > 1 && volumes.length <= 4 && volumes.map(value=>quantity(value)+' L').join(' + ') + ' = '}
              {quantity(m.litres)} L</dd></div>
        </dl>
        <strong>{quantity(m.litres)} L ÷ {quantity(m.usage)} {unit}{km ? ' × 100' : ''} {rounded ? '≈' : '='} {number(m.average)} {km ? 'L/100 km' : 'L/hour'}</strong>
        {m.cost === null ? <p>Cost per {km ? 'km' : 'hour'} is unavailable because fuel costs are missing or zero.</p>
          : m.priced < m.intervals && <p>Cost uses {m.priced} of {m.intervals} intervals with complete prices.</p>}
        {data.waiting > 0 && <p>The average covers completed fills. Partial fills count when the tank is full again.</p>}
      </div>;
    })}
    {!data.metrics.length && <div className={styles.consumptionBreakdown}>
      <p>Record the meter reading at each fill. All fuel added between two full tanks counts, including partial fills and the final top-up.</p>
      {metric !== 'km' && <strong>Litres ÷ hours worked = L/hour</strong>}
      {metric !== 'hours' && <strong>Litres ÷ kilometres travelled × 100 = L/100 km</strong>}
    </div>}
  </details>;
}

export function FuelAssetInsights({assetId, title, metric, slips}: Props) {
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
        </div>;
      })}
      <ConsumptionSummary data={data} metric={metric} />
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
