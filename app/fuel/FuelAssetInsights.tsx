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
  onEdit: (slip: T, field: CorrectionField) => void;
};

const pageSize = 5;
const dateOptions = { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric' } as const;

function ReviewFills<T extends LinkedSlip>({assetId, metric, slips, onEdit, data}: Props<T> & {data: Insights}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const linked = new Map(slips.filter(s => s.assetId === assetId && s.recordStatus === 'active').map(s => [s.id, s]));
  const meter = metric === 'hours' ? 'operating hours' : metric === 'km' ? 'kilometres' : 'kilometres or operating hours';
  const checks = data.checks ?? [];
  const groups = new Map<string, Check[]>();
  for (const check of checks) {
    const unit = check.metric === 'hours' ? 'operating hours' : check.metric === 'km' ? 'kilometres' : meter;
    const message = check.field === 'documentTime' ? check.recordedTime
      ? 'These fills have the same time. Please check their times.'
      : 'Multiple fills were recorded on the same day. Add the missing time if known.'
      : check.field === 'totalAmount' ? 'Check the missing or zero fuel amounts.'
      : check.field === 'reading' && check.reason.startsWith('Record ') ? 'Enter the ' + unit + ' at the time of filling.'
      : check.field === 'reading' && check.reason.startsWith('Check ') ? 'Check that the ' + unit + ' increased between fills.'
      : check.reason;
    if (!groups.has(message)) groups.set(message, []);
    groups.get(message)!.push(check);
  }
  const rows = Array.from(groups, ([message, items]) => items.map(check => ({message, check}))).flat();
  const count = checks.length || linked.size;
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
    <div className={styles.consumptionNotice}>
      <div>
        <strong>{data.metrics.length ? 'Some fills need attention' : 'More information needed'}</strong>
        <p>{!checks.length ? 'Record two full tanks (100%). Enter the ' + meter + ' at each fill, including partial fills.'
          : groups.size === 1 ? rows[0].message : 'Review the highlighted fills to complete the calculation.'}</p>
      </div>
      {count > 0 && <button type="button" aria-expanded={open} disabled={loading}
        onClick={() => { setOpen(!open); setPage(0); setError(false); }}>
        {open ? 'Hide missing information' : 'Review missing information (' + count + ')'}
      </button>}
    </div>
    {open && <div className={styles.fillReview}>
      {!checks.length && <p>Only mark a tank as 100% if it was filled completely. If these levels are correct, record the next full fill.</p>}
      <ul>
        {!checks.length && Array.from(linked.values()).slice(start, start + pageSize).map(slip => (
          <li key={slip.id}>
            <div>{slip.documentDate}{slip.slipNumber && ' · ' + slip.slipNumber}
              <p>After filling · {slip.assetFuelPercentAfter == null ? 'Not recorded' : slip.assetFuelPercentAfter + '%'}</p>
            </div>
            <button type="button" className={styles.slipEditSection} onClick={() => onEdit(slip, 'assetFuelPercentAfter')}>Edit slip</button>
          </li>
        ))}
        {rows.slice(start, start + pageSize).map(({message, check}, index) => {
          const id = check.slipId;
          const slip = id ? linked.get(id) : undefined;
          const day = check.field === 'documentTime' && check.time != null
            ? new Date(check.time + 7200000).toISOString().slice(0, 10) : '';
          const comparisons = data.comparisons?.[day];
          return <li key={check.id}>
            {groups.size > 1 && (!index || rows[start + index - 1].message !== message) && <strong>{message}</strong>}
            <div><strong>{check.source}{slip?.slipNumber && ' · ' + slip.slipNumber}</strong>
              {check.time !== null && ' · ' + new Date(check.time).toLocaleDateString('en-GB', dateOptions)}
              {check.field === 'documentTime' && ' · ' + (check.recordedTime?.slice(0, 5) || 'Time missing')}
            </div>
            {id ? <button type="button" disabled={loading} className={styles.slipEditSection}
              onClick={() => void edit(id, check.field)}>Edit slip</button>
              : <a className={styles.slipEditSection} href={'/fuel?' + new URLSearchParams({view: 'storage', storageFill: check.id, fillAsset: assetId})}>View in Fuel Storage</a>}
            {!!comparisons?.length && <details className={styles.fillComparison}>
              <summary>Compare recorded times ({comparisons.length})</summary>
              {comparisons.map(fill => <p key={fill.id}>{fill.time} · {fill.source}</p>)}
            </details>}
          </li>;
        })}
      </ul>
      {error && <p role="alert">Couldn’t open this slip. Refresh the register and try again.</p>}
      {pages > 1 && <nav aria-label="Fuel records to review">
        <button type="button" disabled={loading || !page} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page + 1} of {pages}</span>
        <button type="button" disabled={loading || page + 1 === pages} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </div>}
  </>;
}

export function FuelAssetInsights<T extends LinkedSlip>({assetId, title, metric, slips, onEdit}: Props<T>) {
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
  return <section className={styles.fuelInsights} aria-label="Asset fuel consumption" aria-live="polite">
    <h4>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M2 21h14M4 21V4q0-1 1-1h8q1 0 1 1v17M4 10h10m0 3h2q1 0 1 1v3a2 2 0 0 0 4 0V8l-4-4m4 7h-2V6"/>
      </svg>
      Fuel consumption · {title}
    </h4>
    {failed ? <p>Couldn’t load fuel use. <button type="button" className={styles.slipEditSection}
      onClick={() => retry(n => n+1)}>Try again</button></p> : !data ? <p>Checking fill history…</p> : <>
      {data.metrics.map(m => {
        const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
        const costUnit = m.metric === 'km' ? 'km' : 'hour';
        return <div key={m.metric}>
          <dl className={styles.consumptionMetrics}>
            <div><dt>Average consumption</dt><dd>{number(m.average)} {unit}</dd></div>
            <div><dt>Fuel cost per {costUnit}</dt><dd>{m.cost === null ? 'Unavailable' : 'R' + number(m.cost) + '/' + costUnit}</dd>
              {m.priced < m.intervals && <small>{m.priced} of {m.intervals} intervals priced</small>}</div>
            <div><dt>{m.metric === 'km' ? 'Distance travelled' : 'Hours worked'}</dt>
              <dd>{m.usage.toLocaleString('en-ZA')} {m.metric}</dd></div>
          </dl>
          {m.high && <p className={styles.fuelWatch}>Check higher consumption · {number(m.rate)} {unit} on the latest fill interval.</p>}
        </div>;
      })}
      {(!data.metrics.length || !!data.checks?.length) &&
        <ReviewFills assetId={assetId} metric={metric} title={title} slips={slips} onEdit={onEdit} data={data} />}
      <details className={styles.consumptionHelp}>
        <summary>How is this calculated?</summary>
        <p>We count fuel added after a full tank up to and including the next full tank (100%), including partial fills.
          We use all recorded slips and storage fills for this asset, including non-work use.</p>
        {(data.metrics.length ? data.metrics.some(m => m.metric === 'km') : metric !== 'hours') &&
          <p>Litres divided by kilometres travelled, multiplied by 100, gives L/100 km.</p>}
        {(data.metrics.length ? data.metrics.some(m => m.metric === 'hours') : metric !== 'km') &&
          <p>Litres divided by hours worked gives L/hour.</p>}
        <p>We divide fuel cost by distance or hours for complete intervals with known costs. Fills after the last full tank count at the next full tank.</p>
        {data.metrics.map(m => {
          const unit = m.metric === 'km' ? 'L/100 km' : 'L/hour';
          return <div key={m.metric}>
          <p>{m.intervals} full-to-full {m.intervals === 1 ? 'interval' : 'intervals'} · {number(m.litres)} L</p>
          <p>

            Latest interval ending {new Date(m.ended).toLocaleDateString('en-GB', { timeZone:'Africa/Johannesburg', day:'numeric', month:'short', year:'numeric' })} · {number(m.rate)} {unit}
            {m.change !== null && m.baseline !== null && <> · {Math.abs(m.change) < 0.5 ? 'In line with' :
              Math.round(Math.abs(m.change)) + (m.change > 0 ? '% above' : '% below')} the previous {m.compared} intervals’ average of {number(m.baseline)} {unit}</>}
          </p>
          {m.trend.length > 1 && <p>Oldest to latest ({unit}) · {m.trend.map(number).join(' → ')}</p>}
        </div>;
      })}
      </details>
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
          : fill.date + ' · ' + (fill.time.slice(0, 5) || 'Time missing')}</dd></div>
        <div><dt>Fuel issued</dt><dd>{fill.litres} L</dd></div>
        <div><dt>Meter reading</dt><dd>{fill.reading == null ? 'Not recorded' : fill.reading + ' ' + fill.metric}</dd></div>
        <div><dt>After filling</dt><dd>{fill.level == null ? 'Not recorded' : fill.level + '%'}</dd></div>
        <div><dt>Operator</dt><dd>{fill.operator || 'Not recorded'}</dd></div>
      </dl>
      <p>Historical fills are read-only. Managing the tank won’t change this record.</p>
      {tanks.includes(fill.storageId) && <button type="button" className={styles.slipEditSection}
        onClick={() => onManage(fill.storageId)}>Manage tank</button>}
    </>}
    <a className={styles.slipEditSection} href="/fuel?view=slips">Back to Fuel Slips</a>
  </section>;
}
